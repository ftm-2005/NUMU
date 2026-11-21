"""Build Claire's whiteboard lectures: voice + word timings + board timeline.

Reads   frontend/numu-source/lectures-src/<id>.json   (the script you edit)
Writes  frontend/numu-source/src/lectures/<id>.<lang>.json / .mp3   (what the app plays)
        frontend/numu-source/src/lectures/index.json                 (the lecture library)

How the script works: each spoken line can contain markers like {a}. A drawing with
"at": "a" starts at the exact moment Claire says the word right after {a}. ElevenLabs
returns a time for every character, so the board stays in sync with her voice.

Usage (from the repo root):
    set ELEVENLABS_API_KEY=...           (PowerShell: $env:ELEVENLABS_API_KEY="...")
    python tools/build_lectures.py                # every lecture, English + Arabic
    python tools/build_lectures.py pe-ratio en    # one lecture, one language

Each line is sent to ElevenLabs once and cached in tools/.lecture-cache, so rebuilding
only pays for lines you changed. Needs ffmpeg (on PATH, or `pip install imageio-ffmpeg`).
"""
import base64, hashlib, json, os, re, shutil, subprocess, sys, urllib.request, urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "frontend" / "numu-source" / "lectures-src"
OUT = ROOT / "frontend" / "numu-source" / "src" / "lectures"
CACHE = Path(__file__).resolve().parent / ".lecture-cache"

VOICE = os.getenv("ELEVENLABS_VOICE_ID") or "gMB389pj77Qe5nErWNjd"   # Claire's voice (same default as the backend)
MODEL = os.getenv("LECTURE_MODEL") or "eleven_v4"
STABILITY = 0.5
SR = 44100
LEAD, GAP, BOARD_GAP = 0.45, 0.38, 0.75     # seconds of silence: start, between lines, after a board change
LANGS = ("en", "ar")
MARK = re.compile(r"\{([A-Za-z0-9]+)\}")

# How long each drawing takes (seconds) when the script does not say.
DUR = {"underline": 0.55, "circle": 0.75, "box": 0.9, "cross": 0.6, "line": 0.6, "arrow": 0.8,
       "icon": 1.1, "stamp": 0.45, "card": 1.7, "bar": 0.75, "series": 2.2}


def catalog():
    path = SRC / "_sources.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"university": {}, "sources": {}}


def resolve_refs(src, lang):
    """Turn the lecture's source ids into full citations (with links and licences) for one language."""
    cat = catalog()
    def look(table, key):
        if key not in cat[table]:
            sys.exit(f"{src['id']}: unknown {table} id '{key}' (add it to lectures-src/_sources.json)")
        return {"id": key, **{k: pick(v, lang) for k, v in cat[table][key].items()}}
    uni = [look("university", k) for k in src.get("university", [])]
    srcs = [look("sources", k) for k in src.get("sources", [])]
    return uni, srcs


def ffmpeg():
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        sys.exit("ffmpeg not found: install it or run `pip install imageio-ffmpeg`.")


FF = None


def key():
    k = os.getenv("ELEVENLABS_API_KEY", "").strip().strip('"')
    if not k:
        sys.exit("Set ELEVENLABS_API_KEY first.")
    return k


def tts(text):
    """Speak one line. Returns (mp3 bytes, characters, start times). Cached by text + voice + model."""
    CACHE.mkdir(exist_ok=True)
    h = hashlib.sha1(f"{MODEL}|{VOICE}|{STABILITY}|{text}".encode()).hexdigest()[:20]
    hit = CACHE / f"{h}.json"
    if hit.exists():
        d = json.loads(hit.read_text(encoding="utf-8"))
    else:
        body = {"text": text, "model_id": MODEL, "voice_settings": {"stability": STABILITY}}
        req = urllib.request.Request(
            f"https://api.elevenlabs.io/v1/text-to-speech/{VOICE}/with-timestamps?output_format=mp3_44100_128",
            data=json.dumps(body).encode(), method="POST",
            headers={"xi-api-key": key(), "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                d = json.loads(r.read())
        except urllib.error.HTTPError as e:
            sys.exit(f"ElevenLabs error {e.code}: {e.read().decode()[:400]}")
        hit.write_text(json.dumps(d), encoding="utf-8")
        print(f"    spoke {len(text)} chars")
    a = d["alignment"]
    return base64.b64decode(d["audio_base64"]), a["characters"], a["character_start_times_seconds"]


def pcm(mp3):
    raw = subprocess.run([FF, "-v", "error", "-i", "pipe:0", "-ac", "1", "-ar", str(SR), "-f", "s16le", "pipe:1"],
                         input=mp3, capture_output=True, check=True).stdout
    return raw


def silence(sec):
    return b"\x00\x00" * int(sec * SR)


def encode(raw, dest):
    subprocess.run([FF, "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "pipe:0",
                    "-b:a", "96k", str(dest)], input=raw, check=True)


def pick(value, lang):
    return value.get(lang, value.get("en", "")) if isinstance(value, dict) else value


def strip_marks(text):
    """Remove {x} markers. Returns clean text and {marker: char index}."""
    marks, out, last = {}, [], 0
    for m in MARK.finditer(text):
        out.append(text[last:m.start()])
        marks[m.group(1)] = sum(len(s) for s in out)
        last = m.end()
    out.append(text[last:])
    return "".join(out), marks


def char_time(chars, starts, index):
    """Time of the first letter at or after a character index."""
    for i in range(index, len(chars)):
        if chars[i].strip():
            return starts[i]
    return starts[-1] if starts else 0.0


def words_of(text, chars, starts, offset):
    words, i = [], 0
    for m in re.finditer(r"\S+", text):
        words.append({"w": m.group(0), "t": round(offset + char_time(chars, starts, m.start()), 3)})
    return words


def speak_line(text, lang):
    clean, marks = strip_marks(text)
    mp3, chars, starts = tts(clean)
    if "".join(chars) != clean:          # ElevenLabs normally echoes the text exactly
        print(f"    note: alignment text differs for: {clean[:50]}…")
    raw = pcm(mp3)
    dur = len(raw) / 2 / SR
    mark_t = {k: char_time(chars, starts, i) for k, i in marks.items()}
    return clean, raw, dur, chars, starts, mark_t


def text_dur(text, size):
    return max(0.5 if size < 60 else 0.6, min(2.4, 0.35 + 0.055 * len(text)))


def resolve_ops(draw, lang, seg_t0, marks, board):
    """marks: absolute time of every {marker} in the whole lecture (a drawing may wait for a later line)."""
    ops = []
    def start(item):
        at = item.get("at")
        if at and at not in marks:
            sys.exit(f"Marker {{{at}}} is used by a drawing but missing from the {lang} script.")
        return (marks[at] if at else seg_t0 + 0.15) + float(item.get("delay", 0))

    for raw in draw:
        op = {k: pick(v, lang) for k, v in raw.items() if k not in ("at", "delay", "tokens", "items", "series")}
        op["board"] = board
        t0 = start(raw)
        kind = raw["type"]
        if kind == "row":
            tokens, t = [], t0
            for tok in raw["tokens"]:
                text = pick(tok["text"], lang)
                tt0 = start(tok) if tok.get("at") else t
                d = text_dur(text, tok.get("size", raw.get("size", 30)))
                tokens.append({**{k: pick(v, lang) for k, v in tok.items() if k not in ("at", "delay")},
                               "text": text, "t0": round(tt0, 3), "t1": round(tt0 + d, 3)})
                t = tt0 + d
            op["tokens"] = tokens
            t0, t1 = tokens[0]["t0"], max(x["t1"] for x in tokens)
        elif kind in ("bars", "plot"):
            key, step = ("items", DUR["bar"]) if kind == "bars" else ("series", DUR["series"])
            items, t = [], t0
            for it in raw[key]:
                it0 = start(it) if it.get("at") else t
                items.append({**{k: pick(v, lang) for k, v in it.items() if k not in ("at", "delay")},
                              "t0": round(it0, 3), "t1": round(it0 + step, 3)})
                t = it0 + step * 0.85
            op[key] = items
            t0, t1 = min(t0, items[0]["t0"]), max(x["t1"] for x in items)
        elif kind == "text":
            t1 = t0 + float(raw.get("dur") or text_dur(op["text"], op.get("size", 30)))
        else:
            t1 = t0 + float(raw.get("dur") or DUR.get(kind, 0.8))
        op["t0"], op["t1"] = round(t0, 3), round(t1, 3)
        ops.append(op)
    return ops


def build(lecture_id, lang):
    src = json.loads((SRC / f"{lecture_id}.json").read_text(encoding="utf-8"))
    print(f"  {lecture_id} [{lang}]")
    audio = [silence(LEAD)]
    t = LEAD
    boards, ops, captions, checkins = [], [], [], []
    marks, todo = {}, []          # drawings are placed after every line is timed
    for seg in src["segments"]:
        kind = seg.get("type", "say")
        if kind == "board":
            if boards:
                audio.append(silence(BOARD_GAP)); t += BOARD_GAP
            cite = seg.get("cite")
            if cite and cite not in catalog()["sources"]:
                sys.exit(f"{lecture_id}: board cites unknown source '{cite}'")
            boards.append({"t": round(t, 3), "chapter": pick(seg.get("chapter", ""), lang),
                           "cite": pick(catalog()["sources"][cite]["short"], lang) if cite else ""})
            continue
        if not boards:
            boards.append({"t": 0.0, "chapter": ""})
        clean, raw, dur, chars, starts, mark_t = speak_line(pick(seg["say"], lang), lang)
        seg_t0 = t
        audio.append(raw)
        captions.append({"t0": round(seg_t0, 3), "t1": round(seg_t0 + dur, 3), "text": clean,
                         "words": words_of(clean, chars, starts, seg_t0)})
        for k, v in mark_t.items():
            if k in marks:
                sys.exit(f"Marker {{{k}}} is used twice in the {lang} script.")
            marks[k] = seg_t0 + v
        todo.append((seg.get("draw", []), seg_t0, len(boards) - 1))
        t += dur
        if kind == "checkin":
            reacts = {}
            for which in ("right", "wrong"):
                rc, rraw, rdur, rch, rst, _ = speak_line(pick(seg[which], lang), lang)
                name = f"{lecture_id}.{lang}.{which}.mp3"
                encode(rraw, OUT / name)
                reacts[which] = {"audio": name, "text": rc, "dur": round(rdur, 3), "words": words_of(rc, rch, rst, 0)}
            checkins.append({"t": round(t, 3), "q": pick(seg["q"], lang),
                             "options": [pick(o, lang) for o in seg["options"]], "answer": seg["answer"], **reacts})
        audio.append(silence(GAP)); t += GAP

    for draw, seg_t0, board in todo:
        ops += resolve_ops(draw, lang, seg_t0, marks, board)
    audio.append(silence(1.2)); t += 1.2
    name = f"{lecture_id}.{lang}.mp3"
    encode(b"".join(audio), OUT / name)
    university, sources = resolve_refs(src, lang)
    out = {"id": lecture_id, "lang": lang, "title": pick(src["title"], lang), "summary": pick(src.get("summary", ""), lang),
           "duration": round(t, 2), "audio": name, "voice": VOICE, "model": MODEL,
           "university": university, "sources": sources,
           "boards": boards, "ops": ops, "captions": captions, "checkins": checkins}
    (OUT / f"{lecture_id}.{lang}.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"    {t:.1f}s, {len(boards)} boards, {len(ops)} drawings, {len(checkins)} check-ins")
    return round(t, 1)


def write_index():
    lectures = []
    cat = catalog()
    for path in sorted(SRC.glob("[!_]*.json")):
        src = json.loads(path.read_text(encoding="utf-8"))
        langs = {}
        for lang in LANGS:
            built = OUT / f"{src['id']}.{lang}.json"
            if built.exists():
                langs[lang] = json.loads(built.read_text(encoding="utf-8"))["duration"]
        if langs:
            lectures.append({"id": src["id"], "lessonId": src.get("lessonId"), "lessonIds": src.get("lessonIds", [src.get("lessonId")]),
                             "order": src.get("order", 99), "title": src["title"],
                             "summary": src.get("summary", {}), "durations": langs,
                             "university": [{"school": cat["university"][k]["school"], "course": cat["university"][k]["course"]}
                                            for k in src.get("university", [])],
                             "chapters": [s["chapter"] for s in src["segments"] if s.get("type") == "board"]})
    lectures.sort(key=lambda l: l["order"])
    (OUT / "index.json").write_text(json.dumps({"lectures": lectures}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"index: {len(lectures)} lecture(s)")


def main():
    global FF
    FF = ffmpeg()
    OUT.mkdir(parents=True, exist_ok=True)
    ids = [sys.argv[1]] if len(sys.argv) > 1 else [p.stem for p in sorted(SRC.glob("[!_]*.json"))]
    langs = [sys.argv[2]] if len(sys.argv) > 2 else list(LANGS)
    for lecture_id in ids:
        for lang in langs:
            build(lecture_id, lang)
    write_index()


if __name__ == "__main__":
    main()
