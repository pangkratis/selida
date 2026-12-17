import glob, os
from PIL import Image
OUT='/mnt/project-files/mascot/clips/sheets'; os.makedirs(OUT, exist_ok=True)
FR='/tmp/fr'
def frames(d): return [Image.open(f).convert('RGBA') for f in sorted(glob.glob(f'{d}/f*.png'))]
def union(lists, cut_bottom):
    bb=[999,999,0,0]
    for fr in lists:
        for im in fr:
            b=im.getchannel('A').getbbox()
            if b: bb=[min(bb[0],b[0]),min(bb[1],b[1]),max(bb[2],b[2]),max(bb[3],b[3])]
    return [max(bb[0]-4,0), max(bb[1]-4,0), min(bb[2]+4,240), 240 if cut_bottom else min(bb[3]+2,240)]
def sheet(fr, bb, name):
    fr=[im.crop(bb) for im in fr]; w,h=fr[0].size; n=len(fr); rows=-(-n//10)
    s=Image.new('RGBA',((w+2)*10,(h+2)*rows),(0,0,0,0))
    for i,im in enumerate(fr): s.paste(im,((i%10)*(w+2),(i//10)*(h+2)))
    s.save(f'{OUT}/{name}-sheet.webp', quality=82, method=6)
    return dict(frames=n, rows=rows, w=w, h=h, bytes=os.path.getsize(f'{OUT}/{name}-sheet.webp'))
meta={}
for f in ['square','triangle','circle','tall','blob']:
    pt=frames(f'{FR}/{f}-point'); meta[(f,'point')]=sheet(pt, union([pt],False), f'{f}-point')
    if f!='square' and os.path.exists(f'{FR}/{f}-sleep/f072.png'):
        pk=frames(f'{FR}/{f}-peek'); sl=frames(f'{FR}/{f}-sleep'); bb=union([pk,sl],True)
        meta[(f,'peek')]=sheet(pk,bb,f'{f}-peek'); meta[(f,'sleep')]=sheet(sl,bb,f'{f}-sleep')
for k,v in meta.items(): print(k,v)
import json; json.dump({f'{a}-{b}':v for (a,b),v in meta.items()}, open(f'{OUT}/meta.json','w'), indent=1)
