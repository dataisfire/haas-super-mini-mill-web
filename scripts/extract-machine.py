"""Tessellate the January 2024 Rev 2 SMM assembly in its design coordinates."""

import argparse
import hashlib
import json
import array
import base64
from pathlib import Path
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ColorType
from OCP.TDF import TDF_LabelSequence, TDF_Label
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID, TopAbs_FACE, TopAbs_REVERSED
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRep import BRep_Tool
from OCP.TopoDS import TopoDS
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.Quantity import Quantity_Color

cli = argparse.ArgumentParser(description=__doc__)
cli.add_argument("step", type=Path)
cli.add_argument("output", type=Path)
args = cli.parse_args()
if (
    hashlib.sha256(args.step.read_bytes()).hexdigest()
    != "809293fb86665633b4ad77d6487fc32519a31c14abed35ce5895d68d587cbef3"
):
    cli.error(
        "Use the original smm_solid_models_01_2024_Rev_2.STEP. The assembly index and dimensions are specific to this file."
    )
doc = TDocStd_Document(TCollection_ExtendedString("doc"))
reader = STEPCAFControl_Reader()
reader.SetNameMode(True)
reader.SetColorMode(True)
reader.ReadFile(str(args.step))
reader.Transfer(doc)
st = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
ct = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
roots = TDF_LabelSequence()
st.GetFreeShapes(roots)
out = []


def name(l):
    n = TDataStd_Name()
    l.FindAttribute(TDataStd_Name.GetID_s(), n)
    return n.Get().ToExtString()


def enc(a):
    return base64.b64encode(a.tobytes()).decode("ascii")


def walk(label, loc=TopLoc_Location(), path=""):
    ref = TDF_Label()
    if st.GetReferredShape_s(label, ref):
        loc = loc.Multiplied(st.GetLocation_s(label))
        label = ref
    path = path + "/" + name(label)
    kids = TDF_LabelSequence()
    st.GetComponents_s(label, kids)
    if kids.Length():
        for i in range(1, kids.Length() + 1):
            walk(kids.Value(i), loc, path)
        return
    shape = st.GetShape_s(label).Moved(loc)
    BRepMesh_IncrementalMesh(shape, 0.5, False, 0.28, True)
    col = Quantity_Color()
    rgb = [180, 185, 190]
    if ct.GetColor(shape, XCAFDoc_ColorType.XCAFDoc_ColorGen, col) or ct.GetColor(
        shape, XCAFDoc_ColorType.XCAFDoc_ColorSurf, col
    ):
        rgb = [
            round(col.Red() * 255),
            round(col.Green() * 255),
            round(col.Blue() * 255),
        ]
    e = TopExp_Explorer(shape, TopAbs_SOLID)
    while e.More():
        solid = e.Current()
        bounds = Bnd_Box()
        BRepBndLib.Add_s(solid, bounds)
        verts = array.array("f")
        idx = array.array("I")
        f = TopExp_Explorer(solid, TopAbs_FACE)
        while f.More():
            face = TopoDS.Face_s(f.Current())
            l = TopLoc_Location()
            tri = BRep_Tool.Triangulation_s(face, l)
            if tri:
                start = len(verts) // 3
                for j in range(1, tri.NbNodes() + 1):
                    p = tri.Node(j).Transformed(l.Transformation())
                    verts.extend((p.X(), p.Y(), p.Z()))
                for j in range(1, tri.NbTriangles() + 1):
                    a, b, c = tri.Triangle(j).Get()
                    if face.Orientation() == TopAbs_REVERSED:
                        b, c = c, b
                    idx.extend((start + a - 1, start + b - 1, start + c - 1))
            f.Next()
        out.append(
            dict(
                path=path,
                rgb=rgb,
                bounds=[round(v, 3) for v in bounds.Get()],
                p=enc(verts),
                i=enc(idx),
            )
        )
        e.Next()


for i in range(1, roots.Length() + 1):
    walk(roots.Value(i))
json.dump(out, args.output.open("w", encoding="utf-8"), separators=(",", ":"))
print(
    "Exported",
    len(out),
    "bodies",
    sum(len(base64.b64decode(b["i"])) // 12 for b in out),
    "triangles",
    flush=True,
)
