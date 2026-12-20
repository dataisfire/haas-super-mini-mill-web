"""Convert the STEP tessellation to indexed, crease-preserving browser meshes."""

import argparse
import base64
import gzip
import json
from pathlib import Path
import fast_simplification
import numpy as np


def select(index, p, f):
    """Remove overlaps in the simplified, fused vendor subassemblies."""
    x, y, z = p.T
    if index == 56:
        # Replace the simplified front controls and stack lamp by live ones.
        keep = (z <= 1256.95) & ~((y > 1173.95) & (x > 650))
        return f[keep[f].all(1)]
    if index == 77:
        # The stationary saddle includes a second, frozen copy of the ball nut.
        shaft = np.hypot(y - 168.97, z - 457.2) < 16.1
        return f[shaft[f].all(1)]
    if index == 141:
        # This single solid includes hood, back wall and roof plus a frozen
        # magazine. Retain sheet metal outside its compartment. Coordinates
        # are in mm in the supplied assembly, before aligning the spindle.
        cavity = (x > -808) & (x < -305) & (np.hypot(y - 1200.59, z - 360.935) < 377.0)
        return f[~cavity[f].all(1)]
    return f


def crease(p, f):
    # Make hard edges explicit in the index buffer. Only join triangle
    # corners across a shared edge with less than a 40 degree normal change.
    q = p[f].astype(np.float64)
    n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
    area = np.linalg.norm(n, axis=1)
    good = area > 0
    f = f[good]
    n = n[good] / area[good, None]
    a = f.ravel()
    b = np.roll(f, -1, axis=1).ravel()
    code = np.minimum(a, b).astype(np.int64) * len(p) + np.maximum(a, b)
    order = code.argsort(kind="stable")
    sorted_codes = code[order]
    i = np.where(sorted_codes[:-1] == sorted_codes[1:])[0]
    first, second = order[i], order[i + 1]
    smooth = (a[first] == b[second]) & (
        (n[first // 3] * n[second // 3]).sum(1) > np.cos(np.deg2rad(40))
    )
    first, second = first[smooth], second[smooth]

    def next_corner(c):
        return c // 3 * 3 + (c + 1) % 3

    start = np.r_[first, second]
    end = np.r_[next_corner(second), next_corner(first)]
    groups = np.arange(len(a))
    while True:
        x, y = groups[start], groups[end]
        if np.array_equal(x, y):
            break
        np.minimum.at(groups, np.maximum(x, y), np.minimum(x, y))
        groups = groups[groups]
    assert np.array_equal(a[groups], a)
    # Keep the resulting points in source-coordinate order for delta coding.
    _, reps, inverse = np.unique(groups, return_index=True, return_inverse=True)
    order = a[reps].argsort(kind="stable")
    return p[a[reps[order]]], order.argsort()[inverse].reshape(-1, 3)


def encode(v, step):
    flat = v.ravel().astype(np.int32)
    delta = flat.copy()
    delta[step:] -= flat[:-step]
    n = (delta << 1) ^ (delta >> 31)
    block = np.zeros((len(n), 5), dtype=np.uint8)
    count = np.ones(len(n), np.uint8)
    for i in range(5):
        more = n >= 128
        block[:, i] = (n & 127) + more * 128
        count += more
        n >>= 7
    return base64.b64encode(block[np.arange(5) < count[:, None]].tobytes()).decode(
        "ascii"
    )


def pack(data):
    if len(data) != 185 or "30-SMTC-ARM" not in data[142]["path"]:
        raise ValueError("Wrong assembly, expected 185 Rev 2 STEP solids")
    total = 0
    for index, body in enumerate(data):
        v = (
            np.frombuffer(base64.b64decode(body["p"]), dtype="<f4")
            .reshape(-1, 3)
            .astype("float64")
        )
        f = np.frombuffer(base64.b64decode(body["i"]), dtype="<u4").reshape(-1, 3)
        body["originalTriangles"] = len(f)
        p, inv = np.unique(np.round(v, 3), axis=0, return_inverse=True)
        f = inv.ravel()[f]
        if len(f) > 1400:
            # Retain more detail on the changer fingers, table and nose.
            fraction = 0.5 if index in (65, 117, 142) else 0.22
            p, f = fast_simplification.simplify(
                p, f, target_count=max(900, int(len(f) * fraction)), agg=4
            )
        f = select(index, p, f)
        p, f = crease(np.rint(p * 100).astype(np.int32), f)
        body.update(
            p=encode(p, 3),
            i=encode(f, 1),
            vertices=len(p),
            triangles=len(f),
            quantum=0.01,
        )
        total += len(f)
    print(len(data), "solids,", total, "triangles")
    return gzip.compress(
        json.dumps(data, separators=(",", ":")).encode(), compresslevel=9, mtime=0
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("tessellation", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    packed = pack(json.loads(args.tessellation.read_text(encoding="utf-8")))
    args.output.write_bytes(packed)
    print("Packed", len(packed), "bytes")
