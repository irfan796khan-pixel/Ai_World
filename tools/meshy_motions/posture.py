"""POSTURE_V1 (Imran 3 Dec: "posture has to be 90 degrees, walk a little like 95 degrees, check all motions").
Measures, for each clip, on her real skeleton:
  lean  = how far her back (hips -> neck) tips forward (+) / back (-), degrees from straight up (0 = 90 deg standing)
  side  = how far her back tips to her left (+) / right (-)
  knee  = average knee bend (degrees)
and can straighten the back: the whole upper body (spine, neck, head, shoulders, arms, hands, fingers) is turned
around the hips by one fixed amount per clip, so the average lean becomes the target. The motion inside the clip
(nods, bows, gestures) is kept, only the average tilt changes. Legs are not touched.
"""
import json, sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import standup as su
from meshy_bake import qmul, qrot

UPPER = ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'HeadTop_End', 'LeftEye', 'RightEye']
for s in ('Left', 'Right'):
    UPPER += [s + 'Shoulder', s + 'Arm', s + 'ForeArm', s + 'Hand']
    UPPER += [s + 'Hand' + f + str(i) for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky') for i in (1, 2, 3, 4)]
HIPS, NECK = su.bn['spine'], su.bn['spine004']


def frames(c):
    Fr = c['frames']; tr = {k: np.array(v).reshape(-1, 4) for k, v in c['tracks'].items()}
    st = max(1, round(len(tr['Hips']) / Fr)); return Fr, {k: v[::st][:Fr] for k, v in tr.items()}


def pose(tr, f):
    D, P = {}, {}
    def solve(ji):
        if ji in P: return
        p = su.par.get(ji)
        if p is None or p not in su.pos: P[ji] = su.pos[ji].copy(); D[ji] = np.array([0, 0, 0, 1.0])
        else: solve(p); P[ji] = P[p] + qrot(D[p], su.pos[ji] - su.pos[p]); D[ji] = D[p]
        k = su.key.get(ji)
        if k and k in tr: D[ji] = tr[k][f]
    for ji in su.skin['joints']: solve(ji)
    return P


REST = None
def back(P):
    v = P[NECK] - P[HIPS]
    return np.degrees(np.arctan2(v[2], v[1])), np.degrees(np.arctan2(v[0], v[1]))


def measure(c):
    global REST
    if REST is None: REST = back(pose({}, 0))
    Fr, tr = frames(c)
    L, S = [], []
    for f in range(0, Fr, max(1, Fr // 24)):
        a, b = back(pose(tr, f)); L.append(a - REST[0]); S.append(b - REST[1])
    def kb(a, b):
        return np.degrees(2 * np.arccos(np.clip(np.abs(np.sum(tr[a] * tr[b], 1)), 0, 1))).mean()
    return float(np.mean(L)), float(np.mean(S)), float((kb('LeftUpLeg', 'LeftLeg') + kb('RightUpLeg', 'RightLeg')) / 2)


def straighten(c, target=0.0):
    lean, side, _ = measure(c)
    dp, dr = np.radians(target - lean), np.radians(-side)
    # forward lean = turn around her left-right axis (x); side lean = turn around front-back axis (z)
    Rp = np.array([np.sin(dp / 2), 0, 0, np.cos(dp / 2)])
    Rr = np.array([0, 0, -np.sin(dr / 2), np.cos(dr / 2)])
    R = qmul(Rr, Rp)
    Fr, tr = frames(c)
    for k in UPPER:
        if k in tr:
            a = qmul(np.broadcast_to(R, tr[k].shape), tr[k]); tr[k] = a / np.linalg.norm(a, axis=1, keepdims=True)
    c['tracks'] = {k: [round(float(x), 4) for x in v.reshape(-1)] for k, v in tr.items()}
    c['posture'] = {'v': 1, 'was_lean': round(lean, 1), 'was_side': round(side, 1), 'target': target}
    return c


# ---- which clips get straightened, and to what
KEEP_BENT = {'Formal Bow', 'Catching Breath', 'Half Squat with Thumb Up', 'Left Hand Bitten, Step Back', 'Kick a Soccer Ball',
             'Happy Jump Female', 'Sneaky Walk'}
TARGET = {'idle': 0, 'look': 0, 'talk': 0, 'gesture': 0, 'acting': 0, 'turn': 0, 'walk': 5}   # walk: 95 deg (5 forward)
LOOPS = {'idle': 0, 'talking': 0, 'waving': 0, 'walking': 5, 'running': 8}                # NEW_WALK_RUN_V1: run 8 deg forward
SPECIAL = {'Walk Backward': 1, 'Step Back': 1, 'Walk Turn Right (female)': 5}


def run_all(root):
    ix = json.load(open(os.path.join(root, 'meshy_motions', 'index.json')))
    done = []
    for c in ix['clips']:
        if c['name'] in KEEP_BENT or c['kind'] not in TARGET: continue
        p = os.path.join(root, 'meshy_motions', c['file']); d = json.load(open(p))
        if d.get('posture'): continue
        if c['name'] in ('Idle 5', 'Idle 8', 'Idle 10', 'Idle 14') and not d.get('standup'): su.standup(d)   # wide fighting stance: legs straighter too
        straighten(d, SPECIAL.get(c['name'], TARGET[c['kind']]))
        json.dump(d, open(p, 'w'), separators=(',', ':')); done.append(c['name'])
    mp = os.path.join(root, 'moves.json'); mv = json.load(open(mp))
    for k, t in LOOPS.items():
        if not mv['clips'][k].get('posture'): straighten(mv['clips'][k], t); done.append('loop ' + k)
    json.dump(mv, open(mp, 'w'), separators=(',', ':'))
    return done


if __name__ == '__main__':
    root = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
    d = run_all(root); print(len(d), 'clips straightened')
