import glob, os
from PIL import Image
import sys
# python pack_all.py <frames_root>: packs <root>/<friend>-<clip>/f*.png (from friends_clip.py) into the
# app's sheets and rest PNGs. Sheets stay <= 2048 px a side (fewer columns, square peek/sleep at 0.9x).
# Print-out = the numbers for constants/mascot-manifest.ts.
D = sys.argv[1] if len(sys.argv) > 1 else '/tmp/clips'
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'assets', 'images', 'mascots', 'clips')
def frames(d): return [Image.open(f).convert('RGBA') for f in sorted(glob.glob(f'{D}/{d}/f*.png'))]
def union(lists, cut):
    W,H=lists[0][0].size; bb=[W,H,0,0]
    for fr in lists:
        for im in fr:
            b=im.getchannel('A').getbbox()
            if b: bb=[min(bb[0],b[0]),min(bb[1],b[1]),max(bb[2],b[2]),max(bb[3],b[3])]
    return [max(bb[0]-4,0),max(bb[1]-4,0),min(bb[2]+4,W),H if cut else min(bb[3]+2,H)]
def sheet(fr,bb,name,cols=10,scale=1.0):
    cells=[im.crop(bb) for im in fr]
    if scale!=1.0: cells=[im.resize((round(im.size[0]*scale),round(im.size[1]*scale)),Image.LANCZOS) for im in cells]
    w,h=cells[0].size; n=len(cells)
    while cols*(w+2)>2048: cols-=1
    rows=-(-n//cols)
    s=Image.new('RGBA',((w+2)*cols,(h+2)*rows),(0,0,0,0))
    for i,im in enumerate(cells): s.paste(im,((i%cols)*(w+2),(i//cols)*(h+2)))
    assert max(s.size)<=2048, (name, s.size)
    s.save(f'{A}/{name}-sheet.webp',quality=82,method=6)
    print(name, dict(frames=n,cols=cols,rows=rows,w=w,h=h,size=s.size))
    return cells
pk=frames('square-peek'); sl=frames('square-sleep'); bb=union([pk,sl],True)
c=sheet(pk,bb,'square-peek',scale=0.9); c[59].save(f'{A}/square-peek-rest.png')
sheet(sl,bb,'square-sleep',scale=0.9)
for f in ['square','triangle','circle','tall','blob']:
    pt=frames(f'{f}-point'); c=sheet(pt,union([pt],False),f'{f}-point'); c[0].save(f'{A}/{f}-point-rest.png')
