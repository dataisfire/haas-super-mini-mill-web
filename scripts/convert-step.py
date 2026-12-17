"""Tessellate a STEP assembly into a JSON mesh per solid.
Requires cadquery-ocp. Usage: python convert-step.py input.STEP output.json
"""
import sys
from OCP.STEPControl import STEPControl_Reader
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID
r=STEPControl_Reader()
if r.ReadFile(sys.argv[1]).name != 'IFSelect_RetDone':
 raise RuntimeError('STEP import failed')
r.TransferRoots()
shape=r.OneShape()
import json
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.TopLoc import TopLoc_Location
BRepMesh_IncrementalMesh(shape,0.18,False,0.22,True)
solids=[];e=TopExp_Explorer(shape,TopAbs_SOLID)
while e.More():
 solid=e.Current();f=TopExp_Explorer(solid,TopAbs_FACE);positions=[];indices=[]
 while f.More():
  face=TopoDS.Face_s(f.Current());loc=TopLoc_Location();tri=BRep_Tool.Triangulation_s(face,loc)
  if tri:
   start=len(positions)//3
   for j in range(1,tri.NbNodes()+1):
    p=tri.Node(j).Transformed(loc.Transformation());positions.extend([round(p.X(),4),round(p.Y(),4),round(p.Z(),4)])
   for j in range(1,tri.NbTriangles()+1):
    a,b,c=tri.Triangle(j).Get()
    if face.Orientation()==TopAbs_REVERSED:b,c=c,b
    indices.extend([start+a-1,start+b-1,start+c-1])
  f.Next()
 solids.append({'positions':positions,'indices':indices});e.Next()
json.dump(solids,open(sys.argv[2],'w'),separators=(',',':'))
print('Exported',len(solids),'solids',sum(len(x['indices'])//3 for x in solids),'triangles')
