# NEW_WALK_RUN_V1: walking and running are now made by new_walk_run.py (Walking 2 / Run Fast 3); run it after this file.
import json, sys, numpy as np
sys.path.insert(0, '.')
from meshy_bake import bake, slerp
MOVES = '/home/claude/ai_world/moves.json'
P = open('pdir').read().strip()
src = {'idle': ('anims/252.glb', 'Idle 12'), 'walking': ('anims/1.glb', 'Walking Woman'),
       'running': (P + '/basic_animations_running_glb_url.glb', 'Running'),
       'waving': ('anims/290.glb', 'Wave One Hand'), 'talking': ('anims/56.glb', 'Stand and Chat')}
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
clips = {}
for k, (f, label) in src.items():
    o, facing, H = bake(f, MOVES, label); clips[k] = seamless(o); print(k, label, o['duration'], facing)
json.dump({'fps': 30, 'source': 'Meshy AI (rig 01a23bf1, see meshy_motions/index.json)', 'clips': clips}, open('moves_meshy.json', 'w'), separators=(',', ':'))
# STANDUP_V1: straighten the standing loops (run after the bake above)
import subprocess, os
subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'standup.py'), '--moves', 'moves_meshy.json', 'idle', 'talking', 'waving'], check=True)
# talking loop: hip sway cut to 40 % more (it leaned 10 cm side to side)
mv = json.load(open('moves_meshy.json')); c = mv['clips']['talking']; c['hipXZ'] = [round(x * 0.4, 3) for x in c['hipXZ']]
json.dump(mv, open('moves_meshy.json', 'w'), separators=(',', ':'))
