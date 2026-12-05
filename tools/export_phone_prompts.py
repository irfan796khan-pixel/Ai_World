"""PHONE_APP_V1: writes phone/prompts.json from Brain.py, so the phone brain uses the same personality,
live rules, judge, think and presentation prompts as the laptop brain. Run: python tools/export_phone_prompts.py"""
import json, os, random, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.environ.setdefault("HOME", tempfile.mkdtemp())
import Brain as B   # noqa: E402

shows = []
for fmt in B.SHOW_FORMATS:
    random.seed(fmt)
    system, user, f, _ = B.make_show(B.read_story(), "groq", "present yourself in full detail", [], prompt_only=True)
    shows.append({"system": system, "user": user, "format": f})
out = {
    "personality": B.PERSONALITY,
    "live_system": B.LIVE_RULES and (B.PERSONALITY.split("EMOTIONS:")[0].strip() + "\n" + B.LIVE_RULES),
    "judge": B.JUDGE_SYSTEM,
    "idle": B.IDLE_SYSTEM,
    "think": B.THINK_SYSTEM,
    "draw": B.DRAW_SYSTEM, "svg_tags": list(B.SVG_TAGS), "sculpt": B.SCULPT_SYSTEM, "sculpt_shapes": list(B.SCULPT_SHAPES), "sculpt_forma": B.SCULPT_FORMA_SYSTEM,   # FORMA_SCULPT_V1
    "shows": shows,
    "emotions": B.EMOTIONS, "animations": B.ANIMATIONS, "room_actions": B.ROOM_ACTIONS,
    "live_models": B.LIVE_MODELS, "live_voices": B.LIVE_VOICES, "groq_models": B.GROQ_MODELS,
    "show_rotation": B.SHOW_ROTATION, "show_backups": B.SHOW_BACKUPS, "vercel_model": B.VERCEL_DEFAULT_MODEL,
}
with open(os.path.join(ROOT, "phone", "prompts.json"), "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
print("phone/prompts.json: %d shows, personality %d chars" % (len(shows), len(out["personality"])))
