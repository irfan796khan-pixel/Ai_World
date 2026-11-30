# Bake the girl's retargeted actions into the app's moves.json format (kimodo_moves.json).
# Track = how much each bone turned from her T-pose, in the app's "her frame":
#   Blender armature (Z-up) -> glTF (Y-up) -> app holder turned 180 deg around Y.
#   Blender quat (w,x,y,z) -> app [x,y,z,w] = [-x, z, y, w]
# Key names: in the app's frame the ".R" bones sit at +x, and the app gives +x bones the "Left" keys.
import bpy, json
from mathutils import Vector

KEYS = {"spine":"Hips","spine.001":"Spine","spine.002":"Spine1","spine.003":"Spine2","spine.004":"Neck","spine.006":"Head"}
for app_side, bl_side in (("Left", "R"), ("Right", "L")):
    for app, bl in (("Shoulder","shoulder"),("Arm","upper_arm"),("ForeArm","forearm"),("Hand","hand"),
                    ("UpLeg","thigh"),("Leg","shin"),("Foot","foot"),("ToeBase","toe")):
        KEYS[f"{bl}.{bl_side}"] = app_side + app

def bake(T, action, hold_end=0.0):
    sc = bpy.context.scene
    T.animation_data.action = action
    f0, f1 = int(action.frame_range[0]), int(action.frame_range[1])
    tb = T.data.bones
    restq = {n: tb[n].matrix_local.to_quaternion() for n in KEYS if n in tb}
    h = tb["spine"].head_local.z if tb["spine"].head_local.z > 0.1 else 1.0
    hip0 = tb["spine"].head_local.copy()
    tracks = {KEYS[n]: [] for n in restq}
    hx, hy, hz = [], [], []
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        for n, rq in restq.items():
            pq = T.pose.bones[n].matrix.to_quaternion()
            d = pq @ rq.inverted()
            if d.w < 0: d = -d
            tracks[KEYS[n]] += [round(-d.x, 5), round(d.z, 5), round(d.y, 5), round(d.w, 5)]
        p = T.pose.bones["spine"].head - hip0          # Blender armature space
        hx.append(-p.x / h); hy.append(p.z / h); hz.append(p.y / h)
    n = len(hy)
    # keep her in place: remove the slow drift (walks travel), keep the sway
    for arr in (hx, hz):
        a0, a1 = arr[0], arr[-1]
        for i in range(n): arr[i] -= a0 + (a1 - a0) * (i / max(1, n - 1))
    hipXZ = []
    for i in range(n): hipXZ += [round(hx[i], 5), round(hz[i], 5)]
    return {"duration": round(n / 30, 4), "frames": n, "hipY": [round(v, 5) for v in hy], "hipXZ": hipXZ, "tracks": tracks, "once": True}

def bake_all(T, names, path):
    clips = {}
    for nm in names:
        a = bpy.data.actions.get(nm)
        if a: clips[nm] = bake(T, a)
    json.dump({"fps": 30, "source": "NVIDIA Kimodo (Kimodo-SOMA-RP-v1), retargeted in Blender", "clips": clips},
              open(path, "w"), separators=(",", ":"))
    return list(clips)
