// Book embeddings — the background job that gives every book a vector.
//
// Called by pg_cron every 10 minutes (sql/migration_43_book_embeddings.sql),
// never by the app. Each call claims a run (fn_embed_next_batch returns the next
// books and the exact text to embed), sends the texts to Gemini in batches of
// 100, saves the vectors (fn_embed_save) and releases the run (fn_embed_end).
//
// Model: gemini-embedding-001, 768 dimensions, SEMANTIC_SIMILARITY — the pilot's
// winner (2026-11-07). Text-only by design: genre, themes, moods and author are
// scored separately so their weights stay tunable.
//
// Auth: x-cron-secret = EMBED_CRON_SECRET (deployed with --no-verify-jwt).
// Secrets: EMBED_CRON_SECRET, GEMINI_API_KEY. SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are injected automatically.
// Test: curl -X POST <url> -H "x-cron-secret: ..." -d '{"wait":true,"limit":20}'

import { createClient } from 'npm:@supabase/supabase-js@2';

const MODEL = 'gemini-embedding-001';
const DIMS = 768;
const PER_REQUEST = 100;
const TIME_BUDGET_MS = 120_000;

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

type Item = { book_id: string; input: string; text_hash: string };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function embed(key: string, texts: string[]): Promise<number[][]> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:batchEmbedContents`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          requests: texts.map(text => ({
            model: `models/${MODEL}`,
            content: { parts: [{ text }] },
            taskType: 'SEMANTIC_SIMILARITY',
            outputDimensionality: DIMS,
          })),
        }),
      },
    );
    if (res.ok) {
      const json = await res.json();
      return (json.embeddings ?? []).map((e: { values: number[] }) => e.values);
    }
    const body = (await res.text()).slice(0, 200);
    if (res.status !== 429 && res.status < 500) throw new Error(`Gemini ${res.status}: ${body}`);
    await sleep(2000 * attempt * attempt);
  }
  throw new Error('Gemini kept failing (rate limit or server errors)');
}

async function run(limit?: number) {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return { note: 'GEMINI_API_KEY not set' };

  const { data, error } = await admin.rpc('fn_embed_next_batch', limit ? { p_limit: limit } : {});
  if (error) throw error;
  const items = (data ?? []) as Item[];
  if (items.length === 0) {
    await admin.rpc('fn_embed_end', { p_note: 'nothing to do' });
    return { saved: 0, note: 'nothing to do' };
  }

  let saved = 0;
  let note = '';
  const started = Date.now();
  try {
    for (let i = 0; i < items.length; i += PER_REQUEST) {
      if (Date.now() - started > TIME_BUDGET_MS) { note = 'time budget reached; '; break; }
      const chunk = items.slice(i, i + PER_REQUEST);
      const vectors = await embed(key, chunk.map(c => c.input));
      const payload = chunk
        .map((c, k) => ({ id: c.book_id, hash: c.text_hash, v: vectors[k] }))
        .filter(p => Array.isArray(p.v) && p.v.length === DIMS);
      const { data: n, error: saveError } = await admin.rpc('fn_embed_save', { p_items: payload, p_model: MODEL });
      if (saveError) throw saveError;
      saved += Number(n ?? 0);
    }
    note += `ok: ${saved} of ${items.length} embedded`;
  } catch (e) {
    note = `error after ${saved}: ${e instanceof Error ? e.message : JSON.stringify(e)}`;
    console.error('[embed-books]', e);
  } finally {
    await admin.rpc('fn_embed_end', { p_note: note });
  }
  return { saved, note };
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const secret = Deno.env.get('EMBED_CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }
  let body: { wait?: boolean; limit?: number } = {};
  try { body = await req.json(); } catch { /* empty body is fine */ }
  const limit = body.limit ? Math.min(Math.max(Number(body.limit), 1), 2000) : undefined;
  const job = run(limit).catch(e => {
    console.error('[embed-books] run failed', e);
    return { saved: 0, note: 'run failed' };
  });
  if (!body.wait && typeof EdgeRuntime !== 'undefined') {
    EdgeRuntime.waitUntil(job);
    return new Response(JSON.stringify({ accepted: true }), { status: 202 });
  }
  return new Response(JSON.stringify(await job), { status: 200, headers: { 'Content-Type': 'application/json' } });
});
