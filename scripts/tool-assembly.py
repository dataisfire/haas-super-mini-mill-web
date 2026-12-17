"""Run after convert-step.py for each source. Store coordinates in micrometres."""
import json,sys
from pathlib import Path
root=Path(sys.argv[1])
def read(name):
    return json.loads((root/(name+'.json')).read_text())
def pack(source,transform,keep=lambda v:True):
    vertices=source['positions']; faces=source['indices']
    output=[]; idx=[]; seen={}
    for i in range(0,len(faces),3):
        tri=[vertices[k*3:k*3+3] for k in faces[i:i+3]]
        if not all(keep(p) for p in tri):continue
        for old,p in zip(faces[i:i+3],tri):
            if old not in seen:
                seen[old]=len(output)//3
                output.extend(round(q*1000) for q in transform(*p))
            idx.append(seen[old])
    return dict(p=output,i=idx)
nut,body=read('04-0010')
def holder(x,y,z):return x,-11.125-y,-z
def axial(x,y,z):return y,-x,z
# The thread inside the holder is hidden and overlaps the simplified tapped bore.
stud=pack(read('04-0293')[0],lambda x,y,z:axial(x+0.903-68.25,y,z),lambda p:p[0]<=-0.9029)
# ER32 family file has a generic bore. Keep the split front face and adapt the bore at runtime.
face=pack(read('ER32')[0],lambda x,y,z:axial(x-5.5+63.5,y,z),lambda p:p[0]>=5.4999)
def tool(src,tip):
    return [pack(s,lambda x,y,z:axial(x-tip,y,z)) for s in read(src)]
assembly={'nut':pack(nut,holder),'body':pack(body,holder),'stud':stud,'face':face,
          'mill':tool('03-0517',27),'drill':tool('03-1336',91)}
Path('src/scene/cad/ct40.json').write_text(json.dumps(assembly,separators=(',',':')))
for k,v in assembly.items():
    print(k,sum(len(g['i'])//3 for g in (v if isinstance(v,list) else [v])))
for code in ('04-0008','04-0009'):
    parts=[pack(part,holder) for part in read(code)]
    Path('src/scene/cad/'+code+'.json').write_text(json.dumps(parts,separators=(',',':')))
