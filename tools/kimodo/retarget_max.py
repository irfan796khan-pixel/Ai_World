# Retarget a Kimodo BVH armature (Kimodo_Source) onto a Rigify-style rig (Max / girl).
# Direction matching per bone + full hips frame, yaw-aligned to the target, hips motion scaled by leg height.
import bpy
from mathutils import Vector, Matrix

SRC_DIR_CHILD = {
 "Hips":"Spine1","Spine1":"Spine2","Spine2":"Chest","Chest":"Neck1","Neck1":"Neck2","Neck2":"Head","Head":"HeadEnd",
 "LeftShoulder":"LeftArm","LeftArm":"LeftForeArm","LeftForeArm":"LeftHand","LeftHand":"LeftHandMiddle1",
 "RightShoulder":"RightArm","RightArm":"RightForeArm","RightForeArm":"RightHand","RightHand":"RightHandMiddle1",
 "LeftLeg":"LeftShin","LeftShin":"LeftFoot","LeftFoot":"LeftToeBase","LeftToeBase":"LeftToeEnd",
 "RightLeg":"RightShin","RightShin":"RightFoot","RightFoot":"RightToeBase","RightToeBase":"RightToeEnd"}

MAX_MAP = {"Hips":"spine","Spine1":"spine.001","Spine2":"spine.002","Chest":"spine.003","Neck1":"spine.004","Neck2":"spine.005","Head":"spine.006",
 "LeftShoulder":"shoulder.L","LeftArm":"upper_arm.L","LeftForeArm":"forearm.L","LeftHand":"hand.L",
 "RightShoulder":"shoulder.R","RightArm":"upper_arm.R","RightForeArm":"forearm.R","RightHand":"hand.R",
 "LeftLeg":"thigh.L","LeftShin":"shin.L","LeftFoot":"foot.L","LeftToeBase":"toe.L",
 "RightLeg":"thigh.R","RightShin":"shin.R","RightFoot":"foot.R","RightToeBase":"toe.R"}

def _frame(up, side):
    up = up.normalized(); x = side.normalized()
    fwd = up.cross(x).normalized(); x = fwd.cross(up).normalized()
    return Matrix((x, fwd, up)).transposed()

def _flat(v):
    v = v.copy(); v.z = 0
    return v.normalized()

def retarget(S, T, mapping=MAX_MAP, action_name="retargeted", hips_t="spine", spine_t="spine.001",
             legL_t="thigh.L", legR_t="thigh.R", toeL_t="toe.L", toeR_t="toe.R", footL_t="foot.L", footR_t="foot.R",
             dir_child=None):
    dir_child = dir_child or SRC_DIR_CHILD
    sc = bpy.context.scene
    SW = S.matrix_world
    def sp(n): return SW @ S.pose.bones[n].head
    tb = T.data.bones
    # --- where does the target really face? use the toes (foot -> toe) ---
    t_fwd = _flat((tb[toeL_t].head_local - tb[footL_t].head_local) + (tb[toeR_t].head_local - tb[footR_t].head_local))
    t_left = Vector((0,0,1)).cross(t_fwd)          # the character's own left side
    swapped = (tb[legL_t].head_local - tb[legR_t].head_local).dot(t_left) < 0
    if swapped:  # rig is mirrored: ".L" bones sit on the character's right side
        sw = lambda n: n.replace(".L", ".#").replace(".R", ".L").replace(".#", ".R")
        mapping = {k: sw(v) for k, v in mapping.items()}
        legL_t, legR_t = legR_t, legL_t
    mapping = {s:t for s,t in mapping.items() if s in S.pose.bones and t in tb}
    t2s = {t:s for s,t in mapping.items()}
    # target hips frame: up + anatomical left
    TF = _frame(tb[spine_t].head_local - tb[hips_t].head_local, tb[legL_t].head_local - tb[legR_t].head_local)
    act = S.animation_data.action
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    sc.frame_set(f0)
    # source facing at first frame, also from the toes
    s_fwd = _flat((sp("LeftToeBase") - sp("LeftFoot")) + (sp("RightToeBase") - sp("RightFoot")))
    yaw = s_fwd.rotation_difference(t_fwd).to_matrix()
    s_hh = sp("Hips").z - min(sp("LeftToeBase").z, sp("RightToeBase").z)
    t_hh = tb[hips_t].head_local.z - min(tb[toeL_t].head_local.z, tb[toeR_t].head_local.z)
    k = t_hh / s_hh
    hips0 = sp("Hips").copy()
    order = [b.name for b in tb if b.name in t2s]
    T.animation_data_create()
    act_t = bpy.data.actions.new(action_name); T.animation_data.action = act_t
    for pb in T.pose.bones: pb.rotation_mode = 'QUATERNION'
    for f in range(f0, f1+1):
        sc.frame_set(f)
        for pb in T.pose.bones: pb.matrix_basis = Matrix.Identity(4)
        bpy.context.view_layer.update()
        for tn in order:
            sn = t2s[tn]; pb = T.pose.bones[tn]
            if tn == hips_t:
                SF = _frame(sp("Spine1")-sp("Hips"), sp("LeftLeg")-sp("RightLeg"))
                R = (yaw @ SF) @ TF.inverted()
                M = R.to_4x4() @ tb[tn].matrix_local
                M.translation = tb[tn].head_local + (yaw @ (sp("Hips") - hips0)) * k
                pb.matrix = M
            else:
                ch = dir_child.get(sn)
                if not ch or ch not in S.pose.bones: continue
                sdir = yaw @ (sp(ch) - sp(sn))
                if sdir.length < 1e-6: continue
                cur = pb.matrix.copy()
                cur_dir = cur.to_3x3() @ Vector((0,1,0))
                q = cur_dir.rotation_difference(sdir)
                M = q.to_matrix().to_4x4() @ cur.to_3x3().to_4x4()
                M.translation = cur.translation
                pb.matrix = M
            bpy.context.view_layer.update()
        for pb in T.pose.bones:
            pb.keyframe_insert("rotation_quaternion", frame=f)
            if pb.name == hips_t: pb.keyframe_insert("location", frame=f)
    return {"frames":[f0,f1], "scale":k, "yaw_deg": yaw.to_euler().z*57.2958, "bones":len(order), "mirrored_rig": swapped}

def export_clip(T, action, path):
    """Export only the armature with one action as a small GLB (bones + animation, no mesh)."""
    import os
    T.animation_data.action = action
    for o in bpy.context.view_layer.objects: o.select_set(False)
    T.hide_set(False); T.select_set(True); bpy.context.view_layer.objects.active = T
    a0, a1 = action.frame_range
    bpy.context.scene.frame_start = int(a0); bpy.context.scene.frame_end = int(a1)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
        export_animations=True, export_animation_mode='ACTIVE_ACTIONS', export_force_sampling=True,
        export_frame_range=True, export_skins=True, export_morph=False, export_apply=False)
    return os.path.getsize(path)

def process_bvh(bvh_path, T, out_dir, **kw):
    import os
    name = os.path.splitext(os.path.basename(bvh_path))[0]
    before = set(bpy.data.objects.keys())
    bpy.ops.import_anim.bvh(filepath=bvh_path, axis_forward='-Z', axis_up='Y', rotate_mode='NATIVE', global_scale=0.01, use_fps_scale=False, update_scene_fps=False, update_scene_duration=False)
    S = [bpy.data.objects[n] for n in set(bpy.data.objects.keys()) - before][0]
    S.name = "SRC_" + name
    # Kimodo bone names use these; make retarget helper see them
    old = bpy.data.actions.get(name)
    if old: old.name = name + "_old"
    src_act0 = S.animation_data.action
    if src_act0: src_act0.name = "SRC_" + name
    r = retarget(S, T, action_name=name, **kw)
    act = T.animation_data.action
    size = export_clip(T, act, os.path.join(out_dir, name + ".glb"))
    src_act = S.animation_data.action
    bpy.data.objects.remove(S)
    if src_act and src_act.users == 0: bpy.data.actions.remove(src_act)
    r["glb_kb"] = round(size/1024)
    return r

MIX = "mixamorig:"
GIRL_MAP = {"Hips":MIX+"Hips","Spine1":MIX+"Spine","Spine2":MIX+"Spine1","Chest":MIX+"Spine2","Neck1":MIX+"Neck","Head":MIX+"Head",
 "LeftShoulder":MIX+"LeftShoulder","LeftArm":MIX+"LeftArm","LeftForeArm":MIX+"LeftForeArm","LeftHand":MIX+"LeftHand",
 "RightShoulder":MIX+"RightShoulder","RightArm":MIX+"RightArm","RightForeArm":MIX+"RightForeArm","RightHand":MIX+"RightHand",
 "LeftLeg":MIX+"LeftUpLeg","LeftShin":MIX+"LeftLeg","LeftFoot":MIX+"LeftFoot","LeftToeBase":MIX+"LeftToeBase",
 "RightLeg":MIX+"RightUpLeg","RightShin":MIX+"RightLeg","RightFoot":MIX+"RightFoot","RightToeBase":MIX+"RightToeBase"}
GIRL_KW = dict(mapping=GIRL_MAP, hips_t=MIX+"Hips", spine_t=MIX+"Spine", legL_t=MIX+"LeftUpLeg", legR_t=MIX+"RightUpLeg",
               toeL_t=MIX+"LeftToeBase", toeR_t=MIX+"RightToeBase")
# Kimodo Neck1 -> Neck2 direction: girl has one neck bone, so aim it from Neck1 to Head
SRC_DIR_CHILD_GIRL = dict(SRC_DIR_CHILD, Neck1="Head")

# The girl's file uses Rigify-style names (one neck bone, no spine.005)
GIRL_MAP = {k:v for k,v in MAX_MAP.items() if k != "Neck2"}
GIRL_KW = dict(mapping=GIRL_MAP)
