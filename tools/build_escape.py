"""Build Claire's walkie-talkie lines for the escape rooms.

Reads   frontend/numu-source/escape-src/<room>.json
Writes  frontend/numu-source/src/escape/<room>.<lang>.json and one mp3 per line

Uses the same voice, model and cache as the lectures (see build_lectures.py), so rebuilding only
pays for lines you changed.

Usage (repo root, ELEVENLABS_API_KEY set):  python tools/build_escape.py [room]
"""
import json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_lectures as bl

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "frontend" / "numu-source" / "escape-src"
OUT = ROOT / "frontend" / "numu-source" / "src" / "escape"


def build(room, lang):
    src = json.loads((SRC / f"{room}.json").read_text(encoding="utf-8"))
    out = {}
    for key, text in src["lines"].items():
        clean, raw, dur, chars, starts, _ = bl.speak_line(bl.pick(text, lang), lang)
        name = f"{room}.{lang}.{key}.mp3"
        bl.encode(raw, OUT / name)
        out[key] = {"audio": name, "text": clean, "dur": round(dur, 2), "words": bl.words_of(clean, chars, starts, 0)}
    (OUT / f"{room}.{lang}.json").write_text(json.dumps({"room": room, "lang": lang, "lines": out}, ensure_ascii=False,
                                                        separators=(",", ":")), encoding="utf-8")
    print(f"  {room} [{lang}] {len(out)} lines")


def main():
    bl.FF = bl.ffmpeg()
    OUT.mkdir(parents=True, exist_ok=True)
    rooms = [sys.argv[1]] if len(sys.argv) > 1 else [p.stem for p in sorted(SRC.glob("*.json"))]
    for room in rooms:
        for lang in bl.LANGS:
            build(room, lang)


if __name__ == "__main__":
    main()
