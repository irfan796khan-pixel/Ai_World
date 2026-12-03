"""STANDUP_V1 (Imran 3 Dec: "standing looks like a drunk person, she looks crouched").
Meshy's standing clips are game-style: knees bent ~25-30 deg, hips 3-6 % lower, hips swaying side to side.
For standing clips this:
  1. moves the legs part of the way back to straight (LEG_KEEP of the bend is kept),
  2. halves the sideways / forward hip sway (SWAY_KEEP),
  3. sets the hip height again every frame so her lowest foot stands on the floor (her own skeleton is used for this).
Arms, head, spine, fingers are not touched. Sitting, lying, workout, jumps, walks, turns are not touched.

usage: python3 standup.py CLIP.json [more.json ...]          (changes the files in place)
       python3 standup.py --moves moves.json idle talking waving
"""
import json, sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from meshy_bake import load, qmul, qrot, qinv, slerp

LEG_KEEP = 0.35      # keep 35 % of Meshy's leg bend
SWAY_KEEP = 0.5      # keep half of the hip sway
LEGS = ['LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase']
GLB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'Girl_character_mixamo.glb')

# ---- her skeleton (same matching as Girl_Room.html prepareMocap)
j, acc = load(GLB)
nodes = j['nodes']; skin = j['skins'][0]; ibm = acc(skin['inverseBindMatrices'])
name = [n.get('name', '').replace('.', '') for n in nodes]
par = {}
for i, n in enumerate(nodes):
    for c in n.get('children', []): par[c] = i
F = np.array([0, 1, 0, 0.0])
pos = {}
for k, ji in enumerate(skin['joints']):
    M = np.linalg.inv(ibm[k].reshape(4, 4).T); pos[ji] = qrot(F, M[:3, 3])
bn = {name[ji]: ji for ji in skin['joints']}
leftIsL = pos[bn['thighL']][0] > pos[bn['thighR']][0]
S = lambda part, side: part + ('L' if (side == 'Left') == leftIsL else 'R')
m = {'Hips': 'spine', 'Spine': 'spine001', 'Spine1': 'spine002', 'Spine2': 'spine003', 'Neck': 'spine004', 'Head': 'spine006'}
for side in ('Left', 'Right'):
    for a, b in (('Shoulder', 'shoulder'), ('Arm', 'upper_arm'), ('ForeArm', 'forearm'), ('Hand', 'hand'), ('UpLeg', 'thigh'), ('Leg', 'shin'), ('Foot', 'foot'), ('ToeBase', 'toe')):
        m[side + a] = S(b, side)
key = {bn[v]: k for k, v in m.items() if v in bn}
H = pos[bn['spine']][1]
FEET = [bn[S('foot', s)] for s in ('Left', 'Right')] + [bn[S('toe', s)] for s in ('Left', 'Right')]


def lowest(tr, f):
    """lowest foot/toe height at frame f with hips at T-pose height"""
    D, P = {}, {}
    def solve(ji):
        if ji in P: return
        p = par.get(ji)
        if p is None or p not in pos: P[ji] = pos[ji].copy(); D[ji] = np.array([0, 0, 0, 1.0])
        else: solve(p); P[ji] = P[p] + qrot(D[p], pos[ji] - pos[p]); D[ji] = D[p]
        k = key.get(ji)
        if k and k in tr: D[ji] = tr[k][f]
    for ji in skin['joints']: solve(ji)
    return min(P[x][1] for x in FEET)


GROUND = None


def standup(c):
    global GROUND
    Fr = c['frames']
    tr = {k: np.array(v).reshape(-1, 4) for k, v in c['tracks'].items()}
    st = max(1, round(len(tr['Hips']) / Fr))
    tr = {k: v[::st][:Fr] for k, v in tr.items()}
    I = np.array([0, 0, 0, 1.0])
    for k in LEGS:
        if k in tr: tr[k] = np.array([slerp(I, q, LEG_KEEP) for q in tr[k]])
    if GROUND is None: GROUND = lowest({}, 0)
    xz = np.array(c['hipXZ']).reshape(-1, 2)[:Fr] * SWAY_KEEP
    hy = [round(float((GROUND - lowest(tr, f)) / H), 3) for f in range(Fr)]
    c['tracks'] = {k: [round(float(x), 4) for x in v.reshape(-1)] for k, v in tr.items()}
    c['hipY'] = hy; c['hipXZ'] = [round(float(x), 3) for x in xz.reshape(-1)]
    c['standup'] = 'v1'
    return c


if __name__ == '__main__':
    a = sys.argv[1:]
    if a and a[0] == '--moves':
        p = a[1]; mv = json.load(open(p))
        for k in a[2:]: standup(mv['clips'][k]); print('moves', k, 'hipY', min(mv['clips'][k]['hipY']), max(mv['clips'][k]['hipY']))
        json.dump(mv, open(p, 'w'), separators=(',', ':'))
    else:
        for p in a:
            c = json.load(open(p))
            if c.get('standup'): print('already', p); continue
            standup(c); json.dump(c, open(p, 'w'), separators=(',', ':')); print(p, 'hipY', min(c['hipY']), max(c['hipY']))
