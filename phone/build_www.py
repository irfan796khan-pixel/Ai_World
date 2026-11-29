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
open(os.path.join(WWW, "index.html"), "w", encoding="utf-8").write(html)
for f in ["phone/phone_brain.js", "phone/prompts.json", "Girl_character_mixamo_packed.glb", "moves.json", "quick_replies.json", "roast_script.json"]:
    src = os.path.join(ROOT, f)
    if os.path.exists(src):
        shutil.copy(src, os.path.join(WWW, os.path.basename(f)))
print("www ready:", sorted(os.listdir(WWW)))
