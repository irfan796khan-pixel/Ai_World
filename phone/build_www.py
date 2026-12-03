"""PHONE_APP_V1: copies the room into the Android app (android/app/src/main/assets/www) with the phone brain added.
Run after tools/export_phone_prompts.py. Uses the packed 16 MB model (the 77 MB original is left out)."""
import os, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "android", "app", "src", "main", "assets", "www")
shutil.rmtree(WWW, ignore_errors=True)
os.makedirs(WWW)
html = open(os.path.join(ROOT, "Girl_Room.html"), encoding="utf-8").read()
inject = ('<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
          '  <script src="phone_brain.js"></script>\n')
assert "<head>" in html
html = html.replace("<head>", "<head>\n  " + inject, 1)
html = html.replace("['Girl_character_mixamo_packed.glb', 'Girl_character_mixamo.glb']", "['Girl_character_mixamo_packed.glb']")
# PHONE_SPEED_V1 (Imran: "slow on phone"): the phone draws far fewer pixels and lighter shadows (laptop page unchanged).
SPEED = [
    ("new THREE.WebGLRenderer({ antialias: true })", "new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })"),
    ("renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));", "renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));"),
    ("renderer.shadowMap.type = THREE.PCFSoftShadowMap;", "renderer.shadowMap.type = THREE.PCFShadowMap;"),
    ("dirLight.shadow.mapSize.width = 2048;", "dirLight.shadow.mapSize.width = 1024;"),
    ("dirLight.shadow.mapSize.height = 2048;", "dirLight.shadow.mapSize.height = 1024;"),
    ("function animate() {\n  requestAnimationFrame(animate);",          # 30 frames a second is smooth on a phone and halves the work
     "let __lastFrame = 0;\nfunction animate(now) {\n  requestAnimationFrame(animate);\n  if (now && now - __lastFrame < 31) return; __lastFrame = now || 0;"),
]
assert '<script src="phone/phone_ui.js"></script>' in html
html = html.replace('<script src="phone/phone_ui.js"></script>', '<script src="phone_ui.js"></script>', 1)   # PHONE_UI_V1: the page loads it; in the app it sits next to index.html
html = html.replace('<script src="room/', '<script src="')   # NEW_ROOM_V1: the room scripts sit next to index.html in the app
for a, b in SPEED:
    assert a in html, a
    html = html.replace(a, b, 1)
open(os.path.join(WWW, "index.html"), "w", encoding="utf-8").write(html)
for f in ["phone/phone_brain.js", "phone/phone_ui.js", "phone/prompts.json", "Girl_character_mixamo_packed.glb", "moves.json", "quick_replies.json", "roast_script.json",
          "room/interior_room.glb", "room/room_textures.js", "room/girl_materials.js", "room/room_light_fx.js"]:   # NEW_ROOM_V1
    src = os.path.join(ROOT, f)
    if os.path.exists(src):
        shutil.copy(src, os.path.join(WWW, os.path.basename(f)))
# PHONE_MIXAMO_V1: her motions (index.json + one file per clip) must be copied into the app or they never load on the phone
# PHONE_PURE_V1 (Imran 1 Dec: "very less motion on the phone, load faster"): only 12 calm clips go into the app (no dances).
# MESHY_MOTIONS_V1 (3 Dec): the Mixamo clips are gone; the phone gets 12 calm Meshy clips instead.
MIX = os.path.join(ROOT, "meshy_motions")
PHONE_CLIPS = ["Idle 1", "Idle 3", "Short Breathe and Look Around", "Agree Gesture", "Wave One Hand", "Listening Gesture",
               "Shrug", "Talk with Hands Open", "Hand on Hip Gesture", "Big Heart Gesture", "Half Squat with Thumb Up", "Confused Scratch"]
if os.path.isdir(MIX):
    import json
    idx = json.load(open(os.path.join(MIX, "index.json"), encoding="utf-8"))
    keep = []
    for name in PHONE_CLIPS:
        c = next((c for c in idx["clips"] if c["name"] == name and not c.get("loop") and c["file"] not in [k["file"] for k in keep]), None)
        assert c, "phone clip not found: " + name
        keep.append(dict(c, random=True))
    os.makedirs(os.path.join(WWW, "meshy_motions"))
    for c in keep:
        shutil.copy(os.path.join(MIX, c["file"]), os.path.join(WWW, "meshy_motions", c["file"]))
    json.dump(dict(idx, count=len(keep), clips=keep), open(os.path.join(WWW, "meshy_motions", "index.json"), "w", encoding="utf-8"))
    print("phone motions:", len(keep), "of", len(idx["clips"]))
print("www ready:", sorted(os.listdir(WWW)))
