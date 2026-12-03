import json, re, sys
sys.path.insert(0, '.')
from meshy_bake import bake
MOVES = '/home/claude/ai_world/moves.json'
picks = json.load(open('picks.json'))
# kind + whether she may play it by herself while idle (calm, standing, no prop/furniture needed)
def kind(p):
    n, s = p['name'], p['sub_category']
    if s == 'Idle': return 'sit' if 'Sit' in n else 'idle'
    if s == 'LookingAround': return 'look'
    if s == 'Interacting': return 'talk' if re.search('Talk|Chat|Phone|Discuss|Listening|Answering', n) else 'gesture'
    if s == 'Transitioning': return 'sit'
    if s == 'Sleeping': return 'sleep'
    if s == 'Drinking': return 'drink'
    if s == 'PickingUpItem': return 'pickup'
    if s == 'WorkingOut': return 'workout'
    if s == 'Acting': return 'acting'
    if s == 'Jumping': return 'jump'
    if s in ('Walking',): return 'walk'
    if s == 'TurningAround': return 'turn'
    if s == 'GettingHit': return 'reaction'
    return s.lower()
ON_REQUEST_ONLY = {'sit', 'sleep', 'drink', 'pickup', 'workout', 'jump', 'walk', 'turn', 'reaction'}
NOT_RANDOM_NAMES = {'Sitting Answering Questions', 'Sit Cheer with Left Hand', 'Seated Fist Pump', 'Stand Clap and Sit Down', 'Stand Wave and Sit Down', 'Idle 14', 'Idle 5', 'Idle 2', 'Angry Stomp', 'Kick a Soccer Ball', 'Left Hand Bitten, Step Back', 'Shouting Angrily', 'Phone Call Gesture',
                    'Phone Conversation', 'Wave for Help', 'Formal Bow', 'Catching Breath', 'Happy Jump Female', 'Mirror Viewing',
                    'Head Hold in Pain', 'Headache Relief'}
BIG = {'jump', 'workout', 'walk', 'turn', 'reaction'}
clips = []
for p in picks:
    a = p['action_id']; k = kind(p)
    slug = re.sub('[^a-z0-9]+', '_', p['name'].lower()).strip('_') + '_m%d' % a if a >= 0 else 'm_%d' % -a
    o, facing, H = bake('anims/%d.glb' % a, MOVES, p['name'])
    json.dump(o, open('baked/%s.json' % slug, 'w'), separators=(',', ':'))
    clips.append({'file': slug + '.json', 'name': p['name'], 'desc': p['category'] + ' / ' + p['sub_category'], 'kind': k,
                  'loop': False, 'random': k not in ON_REQUEST_ONLY and p['name'] not in NOT_RANDOM_NAMES,
                  'big': k in BIG, 'seconds': o['duration'], 'meshy_action_id': a})
json.dump({'source': 'Meshy AI animation library (Imran\'s Meshy account), rigged on Meshy task 01a23bf1-eafc-71f2-984c-604fc37bb747, baked by tools/meshy_motions/meshy_bake.py',
           'count': len(clips), 'clips': clips}, open('baked/index.json', 'w'), indent=1)
print(len(clips), 'random', sum(c['random'] for c in clips))
# travel check (same as the fix-up run on 3 Dec): moves that carry her more than ~0.6 hip-heights are on-request only
import numpy as np
ix = json.load(open('baked/index.json'))
for c in ix['clips']:
    d = json.load(open('baked/' + c['file'])); t = float(np.abs(np.array(d['hipXZ']).reshape(-1, 2)).max())
    c['travel'] = round(t * 0.95, 2)
    if t > 0.6: c['random'] = False; c['big'] = True
json.dump(ix, open('baked/index.json', 'w'), indent=1)
