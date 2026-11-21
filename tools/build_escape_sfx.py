"""Make the escape room's sound effects with ElevenLabs sound generation.

Writes frontend/numu-source/src/escape/sfx/<name>.mp3. Skips files that already exist
(delete one to regenerate it). Usage: python tools/build_escape_sfx.py
"""
import json, os, sys, urllib.request, urllib.error
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "frontend" / "numu-source" / "src" / "escape" / "sfx"
SOUNDS = {
    "ambience": ("Quiet office at night in a high-rise: soft air-conditioning hum, very distant city traffic, gentle room tone, calm, seamless loop", 22),
    "whoosh": ("Soft quick camera whoosh, smooth airy swoosh for a game transition", 0.8),
    "success": ("Bright short game success chime, two rising notes, satisfying unlock sparkle", 1.2),
    "wrong": ("Short soft game error buzz, low gentle 'nope' tone, not harsh", 0.7),
    "beep": ("Single short electronic keypad button beep", 0.5),
    "safe": ("Heavy steel safe unlocking: mechanical clunk, bolts sliding, small door creak open", 2.2),
    "door": ("Wooden office door handle turning and door creaking open, then a soft whoosh of air", 2.5),
    "fanfare": ("Short triumphant game victory fanfare with bright brass and sparkles, celebratory, under three seconds", 3),
}


def main():
    key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    if not key:
        sys.exit("Set ELEVENLABS_API_KEY first.")
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (text, seconds) in SOUNDS.items():
        dest = OUT / f"{name}.mp3"
        if dest.exists():
            continue
        body = {"text": text, "duration_seconds": seconds, "prompt_influence": 0.5}
        if name == "ambience":
            body["loop"] = True
        req = urllib.request.Request("https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128",
                                     data=json.dumps(body).encode(), method="POST",
                                     headers={"xi-api-key": key, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                dest.write_bytes(r.read())
        except urllib.error.HTTPError as e:
            msg = e.read().decode()[:300]
            if name == "ambience" and "loop" in msg:      # older models: no loop flag
                body.pop("loop")
                req = urllib.request.Request(req.full_url, data=json.dumps(body).encode(), method="POST", headers=dict(req.headers))
                with urllib.request.urlopen(req, timeout=180) as r:
                    dest.write_bytes(r.read())
            else:
                sys.exit(f"{name}: ElevenLabs error {e.code}: {msg}")
        print(f"  {name}: {dest.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
