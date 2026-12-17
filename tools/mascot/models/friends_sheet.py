"""Lay out friends_render.py output as review sheets (needs Pillow, not Blender).

python friends_sheet.py <render_dir> <out_dir> [reference.png]
Writes friends-sheet-white.jpg, friends-sheet-dark.jpg and, with a reference image, friends-vs-reference.jpg.
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ORDER = ['circle', 'square', 'triangle', 'tall', 'blob']
LABEL = {'circle': 'Circle', 'square': 'Square', 'triangle': 'Triangle', 'tall': 'Tall one', 'blob': 'Blob'}
VIEWS = ['front', 'three-quarter', 'side', 'back']
POSES = ['neutral', 'happy', 'celebrate', 'sleepy', 'surprised', 'step']
BG = {'white': (255, 255, 255), 'dark': (28, 28, 30)}
INK = {'white': (30, 30, 34), 'dark': (235, 235, 240)}
SUB = {'white': (120, 120, 128), 'dark': (150, 150, 158)}


def font(size, bold=False):
    for p in (f"/usr/share/fonts/opentype/inter/Inter-{'SemiBold' if bold else 'Regular'}.otf",
              '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'):
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def on(bg, im):
    t = Image.new('RGBA', im.size, bg + (255,))
    t.alpha_composite(im.convert('RGBA'))
    return t.convert('RGB')


def sheet(src, out, mode, cell=200):
    bg = BG[mode]
    cols = len(VIEWS) + len(POSES)
    pad, gap, lab = 40, 26, 120
    line = Image.open(os.path.join(src, 'lineup.png'))
    lw = cols * cell + gap
    lh = int(line.height * lw / line.width)
    head = 90
    W = pad * 2 + lab + lw
    H = head + lh + 70 + len(ORDER) * (cell + 8) + pad
    S = Image.new('RGB', (W, H), bg)
    d = ImageDraw.Draw(S)
    d.text((pad, 30), 'Selida friends, canonical 3D models v1', font=font(30, True), fill=INK[mode])
    S.paste(on(bg, line.resize((lw, lh), Image.LANCZOS)), (pad + lab, head))
    y = head + lh + 20
    d.text((pad + lab + len(VIEWS) * cell / 2, y), 'Turnaround', font=font(20, True), fill=INK[mode], anchor='mt')
    d.text((pad + lab + len(VIEWS) * cell + gap + len(POSES) * cell / 2, y), 'Expressions and rig poses',
           font=font(20, True), fill=INK[mode], anchor='mt')
    y += 34
    for i, name in enumerate(VIEWS + POSES):
        x = pad + lab + i * cell + (gap if i >= len(VIEWS) else 0)
        d.text((x + cell / 2, y), name.replace('-', ' '), font=font(15), fill=SUB[mode], anchor='mt')
    y += 22
    for n in ORDER:
        d.text((pad, y + cell / 2), LABEL[n], font=font(20, True), fill=INK[mode], anchor='lm')
        for i, v in enumerate(VIEWS + POSES):
            kind = 'view' if v in VIEWS else 'pose'
            im = Image.open(os.path.join(src, f'{n}-{kind}-{v}.png')).resize((cell, cell), Image.LANCZOS)
            x = pad + lab + i * cell + (gap if i >= len(VIEWS) else 0)
            S.paste(on(bg, im), (x, y))
        y += cell + 8
    S.save(os.path.join(out, f'friends-sheet-{mode}.jpg'), quality=92)


def compare(src, out, ref):
    r = Image.open(ref).convert('RGB')
    s = r.width / 1237
    r = r.crop((int(200 * s), int(140 * s), int(1130 * s), int(496 * s)))
    line = on((255, 255, 255), Image.open(os.path.join(src, 'lineup.png')))
    # trim the render to its content so both rows read at the same size
    bbox = Image.eval(line.convert('L'), lambda p: 255 if p < 245 else 0).getbbox()
    line = line.crop((max(bbox[0] - 30, 0), max(bbox[1] - 30, 0), min(bbox[2] + 30, line.width), min(bbox[3] + 10, line.height)))
    W = 1600
    r = r.resize((W, int(r.height * W / r.width)), Image.LANCZOS)
    line = line.resize((W, int(line.height * W / line.width)), Image.LANCZOS)
    S = Image.new('RGB', (W + 80, r.height + line.height + 170), (255, 255, 255))
    d = ImageDraw.Draw(S)
    d.text((40, 24), 'Reference image (round 6b)', font=font(24, True), fill=(30, 30, 34))
    S.paste(r, (40, 64))
    d.text((40, 64 + r.height + 24), 'New Blender models, same lighting for all', font=font(24, True), fill=(30, 30, 34))
    S.paste(line, (40, 64 + r.height + 64))
    S.save(os.path.join(out, 'friends-vs-reference.jpg'), quality=92)


if __name__ == '__main__':
    src, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    for m in BG:
        sheet(src, out, m)
    if len(sys.argv) > 3:
        compare(src, out, sys.argv[3])
