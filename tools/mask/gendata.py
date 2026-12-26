import json,struct
b=open('glimmerwing.glb','rb').read(); n=struct.unpack_from('<I',b,12)[0]; g=json.loads(b[20:20+n])
import numpy as np; s=np.load('glimmerwing.npz'); W=s['W']; N=s['names']
f=lambda p:[round(float(p[1]),4),round(float(p[2]),4),round(float(p[0]),4)]   # model -> Head_2's own axes: x up, y ahead, z to Link's left
S=[[[0,.105,-.035],[0,.105,-.035],.158],[[0,.12,-.14],[0,-.02,-.33],.095],[[0,-.05,-.03],[0,-.12,-.03],.055],[[-.12,-.2,-.03],[.12,-.2,-.03],.062],[[0,-.22,-.03],[0,-.5,-.03],.115]]
o='''// Made by the mask's generator (work/Bryblee-Mask, Glimmerwing): the hair's strands as the model has them, in its head
// bone's own axes (x up, y ahead, z to Link's left; metres): each strand's bones from its root, its tip last. `hold`: how
// firmly each point keeps its place on the head (1 whole, 0 free). SOLIDS: what hair lies on: Link's head, his cap, his
// neck, his shoulders and his chest, as rounded rods (end, end, radius).
export type Strand = { bones: string[]; rest: number[][]; hold: number[]; rad: number };
'''
o+='export const SOLIDS: [number[], number[], number][] = [\n'+''.join(f'  [{json.dumps(f(a))}, {json.dumps(f(c))}, {r}],\n' for a,c,r in S)+'];\nexport const STRANDS: Strand[] = [\n'
for h in g['extras']['hair']: o+=f"  {{ bones: {json.dumps([str(N[i]) for i in h['bones']])}, rad: {.014 if h['kind']=='side' else .022},\n    hold: {json.dumps(h['hold'])},\n    rest: {json.dumps([f(W[i]) for i in h['bones']]+[f(h['tip'])])} }},\n"
open('hairData.ts','w').write(o+'];\n'); print(len(o))
