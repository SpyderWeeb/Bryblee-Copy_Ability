"""Where a creature's body is through its clips: the lowest and highest of its deforming bones over its root, its body
bone's height, and how far the Root moves ahead (docs/adding-souls.md section 2). Read-only; game data, never committed.
usage: poses.py <game romfs> <actor> [clip,clip,...]"""
import os,sys
B=os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/'); HERE=os.path.dirname(os.path.abspath(__file__))
sys.path[:0]=[HERE,B+'work/Souls-staging/tools',B+'reference/OoT-Character-Select/tools',B+'reference/NupExplorer']
import numpy as np, gamefs, byml2, bfres, survey
import convert_anim as ca
from nupx import anim as nanim
fs=gamefs.RomFS(sys.argv[1]); act=sys.argv[2]; want=sys.argv[3].split(',') if len(sys.argv)>3 else None
row={r['__RowId']:r for r in byml2.load(fs.read('RSDB','ActorInfo.Product.111.rstbl.byml.zs'))[0]}[act]
m=bfres.Fres(fs.read('Model',f"{row['ModelProjectName']}.{row['FmdbName']}.bfres.zs")).model(); bones=list(m.bones)
par=[b.parent for b in bones]; names=[b.name for b in bones]
print(act,'scale',row.get('DebugModelScale'),'aabb',[round(float(row['ModelAabbMin'][k]),2) for k in 'XYZ'],[round(float(row['ModelAabbMax'][k]),2) for k in 'XYZ'],len(bones),'bones')
print(' ',' '.join(names[:70]))
use=[i for i,b in enumerate(bones) if b.smooth>=0 or b.rigid>=0]
root=next((names.index(n) for n in ('Skl_Root','Spine_1','Waist') if n in names),0)
W=ca.fk(par,ca.rest_locals(bones)[:,None])
print('  rest: bones y %.2f..%.2f, %s y %.2f'%(W[use,0,1,3].min(),W[use,0,1,3].max(),names[root],W[root,0,1,3]))
for a in row['AnimationResources']:
    rel=(a.get('ModelProjectName') if isinstance(a,dict) else a)+'.anim.bfres.zs'
    f=nanim.parse_anims(fs.read('Model',rel))

    for c in f:
        if want and c.name not in want: continue
        nf=int(c.frame_count)+1
        L,_=ca.clip_locals(c,bones,nf); W=ca.fk(par,L); y=W[use][:,:,1,3]
        r=W[root][:,:3,3]; z0=W[0][:,2,3]
        pick=[0,nf//4,nf//2,3*nf//4,nf-1]
        print(f"  {c.name:28s} {nf-1:4d}f low {y.min(0)[pick].round(2).tolist()} high {y.max(0)[pick].round(2).tolist()} body y {r[pick,1].round(2).tolist()} body z {r[pick,2].round(2).tolist()} root z {z0[-1]-z0[0]:.2f}")
