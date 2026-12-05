"""Bake a Meshy animation GLB into the Ai_World clip format (same as mixamo_motions/*.json).

Clip format: 30 fps; tracks[MixamoName] = flat [x,y,z,w,...] per frame = world turn of the bone
from its T-pose (q_world(t) * q_world_tpose^-1), in the "Mixamo frame" (character faces +Z, left = +X).
hipY / hipXZ = hip move from T-pose divided by T-pose hip height.
Meshy has no finger bones: finger tracks are made from the hand turn plus the relaxed finger curl
of the old idle clip (moves.json idle, frame 0), so her hands stay relaxed, not flat paddles.

usage: python3 meshy_bake.py in.glb out.json moves.json [label]
"""
import json, struct, sys
import numpy as np

NAME = {'Hips': 'Hips', 'Spine': 'Spine', 'Spine01': 'Spine1', 'Spine02': 'Spine2', 'neck': 'Neck', 'Head': 'Head'}
for s in ('Left', 'Right'):
    for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase'):
        NAME[s + b] = s + b
COMP = {5126: ('f', 4), 5123: ('H', 2), 5121: ('B', 1), 5125: ('I', 4)}
NC = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def qmul(a, b):
    ax, ay, az, aw = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    bx, by, bz, bw = b[..., 0], b[..., 1], b[..., 2], b[..., 3]
    return np.stack([aw*bx + ax*bw + ay*bz - az*by, aw*by - ax*bz + ay*bw + az*bx,
                     aw*bz + ax*by - ay*bx + az*bw, aw*bw - ax*bx - ay*by - az*bz], -1)


def qinv(q):
    return q * np.array([-1, -1, -1, 1.0])


def qrot(q, v):
    p = np.concatenate([v, np.zeros(v.shape[:-1] + (1,))], -1)
    return qmul(qmul(q, p), qinv(q))[..., :3]


def mat_to_q(m):
    m = m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0)
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2; return np.array([(m[2, 1]-m[1, 2])/s, (m[0, 2]-m[2, 0])/s, (m[1, 0]-m[0, 1])/s, s/4])
    i = int(np.argmax([m[0, 0], m[1, 1], m[2, 2]])); j, k = (i+1) % 3, (i+2) % 3
    s = np.sqrt(1 + m[i, i] - m[j, j] - m[k, k]) * 2
    q = np.zeros(4); q[i] = s/4; q[j] = (m[j, i]+m[i, j])/s; q[k] = (m[k, i]+m[i, k])/s; q[3] = (m[k, j]-m[j, k])/s
    return q


def slerp(a, b, u):
    d = np.dot(a, b)
    if d < 0: b, d = -b, -d
    if d > 0.9995: r = a + u*(b-a); return r/np.linalg.norm(r)
    th = np.arccos(d); return (np.sin((1-u)*th)*a + np.sin(u*th)*b)/np.sin(th)


def load(path):
    f = open(path, 'rb').read()
    jl = struct.unpack('<I', f[12:16])[0]; j = json.loads(f[20:20+jl])
    off = 20 + jl; bl = struct.unpack('<I', f[off:off+4])[0]; binb = f[off+8:off+8+bl]

    def acc(i):
        a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
        fmt, sz = COMP[a['componentType']]; n = NC[a['type']]
        start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        arr = np.frombuffer(binb, dtype='<' + fmt, count=a['count']*n, offset=start).astype(np.float64)
        return arr.reshape(a['count'], n)
    return j, acc


def bake(glb, movesp, label, loop=False):
    # LOOP_BAKE_V1: loop=True samples from the first key (Meshy keys start at 1/30 s, so t=0 repeated key 1 = a held frame)
    j, acc = load(glb)
    nodes = j['nodes']; parent = {}
    for i, n in enumerate(nodes):
        for c in n.get('children', []): parent[c] = i
    name = {i: n.get('name') for i, n in enumerate(nodes)}
    idx = {v: k for k, v in name.items()}
    skin = j['skins'][0]; ibm = acc(skin['inverseBindMatrices'])
    bindR, bindP = {}, {}
    for k, ji in enumerate(skin['joints']):
        M = np.linalg.inv(ibm[k].reshape(4, 4).T)          # glTF matrices are column-major
        bindR[name[ji]] = mat_to_q(M); bindP[name[ji]] = M[:3, 3].copy()
    # facing: Mixamo frame = faces +Z, left at +X. Turn 180 deg around Y if Meshy faces -Z.
    leftx = bindP['LeftArm'][0] - bindP['RightArm'][0]
    F = np.array([0, 1, 0, 0.0]) if leftx < 0 else np.array([0, 0, 0, 1.0])
    anim = j['animations'][0]
    ch = {}
    tmax = 0
    for c in anim['channels']:
        s = anim['samplers'][c['sampler']]; t = acc(s['input'])[:, 0]; v = acc(s['output'])
        ch[(c['target']['node'], c['target']['path'])] = (t, v); tmax = max(tmax, t[-1])
    tmin = min(tv[0][0] for tv in ch.values()) if loop else 0.0
    frames = max(2, int(round((tmax - tmin) * 30)) + (1 if loop else 0))

    def local(ni, t):
        n = nodes[ni]
        def samp(path, default):
            if (ni, path) not in ch: return np.array(n.get(path, default), float)
            T, V = ch[(ni, path)]
            if t <= T[0]: return V[0]
            if t >= T[-1]: return V[-1]
            i = np.searchsorted(T, t) - 1; u = (t - T[i]) / (T[i+1] - T[i])
            return slerp(V[i], V[i+1], u) if path == 'rotation' else V[i] + u*(V[i+1]-V[i])
        return samp('translation', [0, 0, 0]), samp('rotation', [0, 0, 0, 1]), samp('scale', [1, 1, 1])

    tracks = {k: [] for k in NAME.values()}; hips = []
    for f in range(frames):
        t = tmin + f / 30.0; WR, WP, WS = {}, {}, {}

        def world(ni):
            if ni in WR: return
            tr, r, s = local(ni, t)
            if ni in parent:
                p = parent[ni]; world(p)
                WR[ni] = qmul(WR[p], r); WP[ni] = WP[p] + qrot(WR[p], tr * WS[p]); WS[ni] = WS[p] * s
            else:
                WR[ni], WP[ni], WS[ni] = r, tr, s
        for mn, an in NAME.items():
            ni = idx[mn]; world(ni)
            d = qmul(qmul(F, qmul(WR[ni], qinv(bindR[mn]))), qinv(F))
            tracks[an].append(d / np.linalg.norm(d))
        hips.append(qrot(F, WP[idx['Hips']] - bindP['Hips']))
    H = bindP['Hips'][1] - min(bindP['LeftToeBase'][1], bindP['RightToeBase'][1]) + 0.0
    H = bindP['Hips'][1] if bindP['Hips'][1] > 0 else H
    hips = np.array(hips) / H
    # some Meshy clips start with the body away from the spot (e.g. 0.5 m to the side): start every clip where she stands
    hips[:, 0] -= hips[0, 0]; hips[:, 2] -= hips[0, 2]
    # keep each turn on the same side as the frame before (q and -q are the same turn)
    for k in tracks:
        a = np.array(tracks[k])
        for i in range(1, len(a)):
            if np.dot(a[i], a[i-1]) < 0: a[i] = -a[i]
        tracks[k] = a
    # face forward: many Meshy clips (idles above all) stand turned 40-60 deg to the side. Turn the whole clip around the
    # up axis so that at the first frame her hips + chest face straight ahead. Turns inside the clip are kept.
    def yaw(q):
        x, y, z, w = q; return np.arctan2(2*(x*z + w*y), 1 - 2*(x*x + y*y))
    y0 = np.arctan2(np.sin(yaw(tracks['Hips'][0])) + np.sin(yaw(tracks['Spine2'][0])), np.cos(yaw(tracks['Hips'][0])) + np.cos(yaw(tracks['Spine2'][0])))
    R = np.array([0, np.sin(-y0 / 2), 0, np.cos(-y0 / 2)])
    for k in tracks:
        tracks[k] = qmul(np.broadcast_to(R, tracks[k].shape), tracks[k])
    hips = qrot(np.broadcast_to(R, (len(hips), 4)), hips)
    # fingers: hand turn now * (relaxed idle finger relative to idle hand)
    mv = json.load(open(movesp))['clips']['idle']['tracks']
    for k in mv:
        if 'Hand' not in k or k in ('LeftHand', 'RightHand'): continue
        hand = 'LeftHand' if k.startswith('Left') else 'RightHand'
        h0 = np.array(mv[hand][:4]); f0 = np.array(mv[k][:4])
        rel = qmul(qinv(h0), f0)
        a = qmul(tracks[hand], np.broadcast_to(rel, tracks[hand].shape))
        tracks[k] = a / np.linalg.norm(a, axis=1, keepdims=True)
    out = {'duration': round(frames / 30, 3), 'frames': frames,
           'hipY': [round(float(v), 3) for v in hips[:, 1]],
           'hipXZ': [round(float(v), 3) for p in hips for v in (p[0], p[2])],
           'tracks': {k: [round(float(x), 4) for x in v.reshape(-1)] for k, v in tracks.items()},
           'once': True, 'label': label}
    return out, ('turned 180' if leftx < 0 else 'as is'), H


if __name__ == '__main__':
    o, facing, H = bake(sys.argv[1], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else '')
    json.dump(o, open(sys.argv[2], 'w'), separators=(',', ':'))
    print(sys.argv[2], o['frames'], 'frames', facing, 'hipH', round(H, 3), 'hipY0', o['hipY'][0])
