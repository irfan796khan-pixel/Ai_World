"""NEW_WALK_RUN_V1 (Imran 4 Dec: "change her walking and running animation with Meshy brand new").

Puts two new Meshy library moves in as her walking and running loops in moves.json:
  walking = Walking 2   (Meshy action 566)  natural everyday walk, about 1.7 steps a second
  running = Run Fast 3  (Meshy action 530)  upright jog, about 2.6 steps a second (the old clip was a sprint)
Both made on her Meshy rig 01a23bf1-eafc-71f2-984c-604fc37bb747, then:
  1. baked onto her 65 bones (meshy_bake.py)
  2. walk in place: the forward hip travel Meshy puts in the clip is taken out (the app moves her itself)
  3. loops as Meshy made it (all keys, from the first one; no easing at the end: that made a stutter every loop)
  4. back lean set: walk 5 deg forward (95 deg), run 8 deg forward (posture.py)

usage: python3 new_walk_run.py WALK.glb RUN.glb [moves.json]
"""
import json, sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from meshy_bake import bake
from meshy_bake import slerp
import posture

def seamless(c, n=8):
    """these 5 play in a loop: ease the last frames into the first so the loop has no jump"""
    F = c['frames']; n = min(n, F // 3)
    for k, tr in c['tracks'].items():
        a = np.array(tr).reshape(F, 4)
        for i in range(n):
            w = ((i + 1) / n) ** 2; f = F - n + i
            a[f] = slerp(a[f], a[0], w * 0.95)
        c['tracks'][k] = [round(float(x), 4) for x in a.reshape(-1)]
    for key, st in (('hipY', 1), ('hipXZ', 2)):
        a = np.array(c[key]).reshape(F, st)
        for i in range(n):
            w = ((i + 1) / n) ** 2 * 0.95; f = F - n + i; a[f] = a[f] * (1 - w) + a[0] * w
        c[key] = [round(float(x), 3) for x in a.reshape(-1)]
    c.pop('once', None); return c


PICK = {'walking': ('Walking 2', 566, 5.0), 'running': ('Run Fast 3', 530, 8.0)}


def in_place(c):
    """take out the steady forward travel, keep the small side-to-side and up-down hip motion"""
    F = c['frames']; a = np.array(c['hipXZ']).reshape(F, 2)
    t = np.arange(F) / max(1, F - 1)
    a = a - (a[0] + np.outer(t, a[-1] - a[0]))   # first and last frame meet
    a = a - a.mean(0)
    c['hipXZ'] = [round(float(x), 3) for x in a.reshape(-1)]
    return c


def make(glb, moves, key):
    label, mid, lean = PICK[key]
    o, facing, H = bake(glb, moves, label, loop=True)
    o = in_place(o)   # LOOP_BAKE_V1: Meshy walk/run already loop by themselves; no seamless() (it slowed the last frames = a stutter each loop)
    o = posture.straighten(o, lean); o = posture.straighten(o, lean)
    o['label'] = label; o['meshy_id'] = mid
    return o


if __name__ == '__main__':
    walk, run = sys.argv[1], sys.argv[2]
    moves = sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'moves.json')
    mv = json.load(open(moves))
    for key, g in (('walking', walk), ('running', run)):
        mv['clips'][key] = make(g, moves, key)
        print(key, mv['clips'][key]['label'], mv['clips'][key]['duration'], 's, lean now %.1f' % posture.measure(mv['clips'][key])[0])
    json.dump(mv, open(moves, 'w'), separators=(',', ':'))
