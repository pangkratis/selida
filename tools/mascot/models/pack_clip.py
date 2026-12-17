"""Pack rendered frames (f001.png ...) into a WebP sprite sheet (10 columns by default).

python pack_clip.py <frames_dir> <out.webp> [--cut-bottom] [--cols 10]

Keep both sides of the sheet at or under 2048 px (Android texture limits): raise --cols for long clips.

Crops every frame to the union of their visible areas (+4 px), so the friend never jumps,
and puts a 2 px transparent gutter right and below each cell (the app expects it).
Prints the numbers for constants/mascot-manifest.ts.
"""
import glob
import os
import sys

from PIL import Image

src, out = sys.argv[1], sys.argv[2]
cut = '--cut-bottom' in sys.argv
frames = [Image.open(f).convert('RGBA') for f in sorted(glob.glob(os.path.join(src, 'f*.png')))]
W, H = frames[0].size
bb = [W, H, 0, 0]
for im in frames:
    b = im.getchannel('A').getbbox()
    if b:
        bb = [min(bb[0], b[0]), min(bb[1], b[1]), max(bb[2], b[2]), max(bb[3], b[3])]
bb = [max(bb[0] - 4, 0), max(bb[1] - 4, 0), min(bb[2] + 4, W), H if cut else min(bb[3] + 2, H)]
cells = [im.crop(bb) for im in frames]
w, h = cells[0].size
n = len(cells)
cols = int(sys.argv[sys.argv.index('--cols') + 1]) if '--cols' in sys.argv else 10
rows = -(-n // cols)
sheet = Image.new('RGBA', ((w + 2) * cols, (h + 2) * rows), (0, 0, 0, 0))
for i, im in enumerate(cells):
    sheet.paste(im, ((i % cols) * (w + 2), (i // cols) * (h + 2)))
sheet.save(out, quality=82, method=6)
print(dict(frames=n, cols=cols, rows=rows, w=w, h=h, sheet=sheet.size, bytes=os.path.getsize(out)))
