import json, sys, numpy as np
sys.path.insert(0, '.')
from meshy_bake import bake, slerp
MOVES = '/home/claude/ai_world/moves.json'
P = open('pdir').read().strip()
src = {'idle': ('anims/243.glb', 'Idle 3'), 'walking': ('anims/1.glb', 'Walking Woman'),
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
