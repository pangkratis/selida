/**
 * Keeps the number of decoded sprite sheets low. A sheet is small on disk but 5 to 13 MB
 * once decoded (width x height x 4), so only BUDGET distinct sheets may be mounted at a
 * time. Every view that mounts sheets holds them here; past the budget the least recently
 * used holder that isn't busy (playing) is asked to let go and fall back to its still PNG.
 * Busy holders are never evicted, so a playing moment always wins, even over budget.
 */
const BUDGET = 3;

type Holder = { keys: string[]; busy: boolean; at: number; evict: () => void };

let nextId = 1;
const holders = new Map<number, Holder>();
const listeners = new Set<() => void>();

const decodedKeys = () => new Set([...holders.values()].flatMap(h => h.keys));

function enforce() {
    while (decodedKeys().size > BUDGET) {
        const idle = [...holders.entries()].filter(([, h]) => !h.busy).sort((a, b) => a[1].at - b[1].at);
        if (idle.length === 0) break;
        const [id, h] = idle[0];
        holders.delete(id);
        h.evict();
    }
    listeners.forEach(l => l());
}

export type SheetHold = {
    /** Mark as playing (never evicted) or idle (may be evicted when space is needed). */
    setBusy: (busy: boolean) => void;
    release: () => void;
};

/** Holds `keys` decoded until release(); `evict` is called if the cache takes them back. */
export function holdSheets(keys: string[], evict: () => void, busy = true): SheetHold {
    const id = nextId++;
    holders.set(id, { keys, busy, at: Date.now(), evict });
    enforce();
    return {
        setBusy: b => {
            const h = holders.get(id);
            if (!h) return;
            h.busy = b;
            h.at = Date.now();
            if (!b) enforce();
        },
        release: () => {
            if (holders.delete(id)) listeners.forEach(l => l());
        },
    };
}

/** For the debug panel: which sheets are decoded right now. */
export const decodedSheets = () => [...decodedKeys()];
export const sheetBudget = BUDGET;
export function onSheetsChange(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
}
