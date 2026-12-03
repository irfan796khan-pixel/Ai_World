import json, struct, sys, numpy as np
sys.path.insert(0, '.')
from meshy_bake import load, mat_to_q, qmul, qrot, qinv
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
j, acc = load('/home/claude/ai_world/Girl_character_mixamo.glb')
nodes = j['nodes']; skin = j['skins'][0]; ibm = acc(skin['inverseBindMatrices'])
name = [n.get('name', '').replace('.', '') for n in nodes]
par = {}
for i, n in enumerate(nodes):
    for c in n.get('children', []): par[c] = i
F = np.array([0, 1, 0, 0.0])                      # her GLB faces -Z: turn 180 to the Mixamo frame (like the app's holder)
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
def pose(clip, f):
    D = {}; P = {}
    order = [ji for ji in skin['joints']]
    def solve(ji):
        if ji in P: return
        p = par.get(ji)
        if p is None or p not in pos:
            P[ji] = pos[ji].copy(); D[ji] = np.array([0, 0, 0, 1.0])
        else:
            solve(p); P[ji] = P[p] + qrot(D[p], pos[ji] - pos[p]); D[ji] = D[p]
        k = key.get(ji)
        if k and k in clip['tracks']:
            tr = clip['tracks'][k]; st = max(1, round(len(tr) / 4 / clip['frames'])); D[ji] = np.array(tr[f*st*4:f*st*4+4])
        if k == 'Hips':
            P[ji] = P[ji] + np.array([clip['hipXZ'][f*2], clip['hipY'][f], clip['hipXZ'][f*2+1]]) * H
    for ji in order: solve(ji)
    return P
def draw(clip, title, out, n=6):
    fig, ax = plt.subplots(1, n, figsize=(2.2*n, 3.2))
    for c in range(n):
        f = min(clip['frames'] - 1, int(c * (clip['frames'] - 1) / (n - 1))); P = pose(clip, f)
        for ji in skin['joints']:
            p = par.get(ji)
            if p in P and ji in P:
                a = ax[c]; a.plot([P[p][0], P[ji][0]], [P[p][1], P[ji][1]], 'k-', lw=1.5)
        ax[c].set_xlim(-1, 1); ax[c].set_ylim(-0.1, 1.9); ax[c].set_aspect('equal'); ax[c].axis('off'); ax[c].set_title('%.1fs' % (f / 30), fontsize=8)
    fig.suptitle(title + '  (front view, her left = right side of picture)', fontsize=9); fig.savefig(out, dpi=70); plt.close(fig)
if __name__ == '__main__':
    for f in sys.argv[1:]:
        if f.startswith('moves:'):
            k = f[6:]; c = json.load(open('/home/claude/ai_world/moves.json'))['clips'][k]
        else: c = json.load(open('/home/claude/ai_world/meshy_motions/' + f)); k = c.get('label', f)
        draw(c, k, 'shots/' + f.replace(':', '_').replace('.json', '') + '.png')
        # feet check: lowest toe height through the clip
        lo = min(min(pose(c, i)[bn['toeL']][1], pose(c, i)[bn['toeR']][1]) for i in range(0, c['frames'], max(1, c['frames']//10)))
        print(f, 'lowest toe y %.3f m' % lo)
