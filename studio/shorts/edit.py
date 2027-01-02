"""Edit template for the 9-step "1분미만" shorts.

    python edit.py voice  <episode.json> <work>            lines -> work/voice/*.wav
    python edit.py time   <episode.json> <work> [A|B]      voice, captions and cut times -> work/timeline_A.json
    python edit.py render <episode.json> <work> [A|B] [out.mp4] [part/parts]

A cut uses work/clips/<cut>.mp4 (or .mov) when it exists, and work/sketch/<cut>_a.png, _b.png until then, so the
same command gives the storyboard film before the shoot and the finished film after it. Per cut, "clips" in the
episode can set {"in": seconds, "speed": 1.0, "sound": 0.0-1.0}. Nothing is zoomed: a clip is only fitted to 9:16.
A line read unclearly can be slowed with "pace" (1.05 is normal).
SHORTS_FONT, SHORTS_MUSIC and SHORTS_VOICE (a Supertonic voice name) choose the font, music and voice.
"""
import json, os, subprocess, sys
import numpy as np

RATE, FPS, W, H = 48000, 30, 1080, 1920
FONT, MUSIC = os.environ.get("SHORTS_FONT", ""), os.environ.get("SHORTS_MUSIC", "")


def lines(episode, ending):
    return [row for row in episode["lines"] if row.get("ending", ending) == ending]


def key(row):
    return row["id"] + row.get("ending", "")


def audio(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def make_voice(episode, work):
    from supertonic import TTS
    engine, name = TTS(auto_download=False), os.environ.get("SHORTS_VOICE", "F3")
    style = engine.get_voice_style(name)
    os.makedirs(f"{work}/voice", exist_ok=True)
    for row in episode["lines"]:
        sound, _ = engine.synthesize(row["say"], voice_style=style, lang="ko", speed=row.get("pace", 1.05), total_steps=14)
        engine.save_audio(sound, f"{work}/voice/raw.wav")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{work}/voice/raw.wav", "-af", "atempo=1.2,atempo=1.08", f"{work}/voice/{key(row)}.wav"], check=True)


def tight(path):
    """The line without dead air at either end and with long breaths shortened, plus where the breaths are."""
    x, hop = audio(path), 480
    level = np.array([np.sqrt((x[i:i + hop] ** 2).mean()) for i in range(0, len(x) - hop, hop)])
    loud = level > level.max() * .012
    first, last = np.where(loud)[0][[0, -1]]
    i, end, parts, breaths, total = max(0, first - 2), min(len(loud), last + 9), [], [], 0
    while i < end:
        j = i
        while j < end and loud[j] == loud[i]:
            j += 1
        if loud[i] or j - i <= 17:
            parts.append(x[i * hop:j * hop])
        else:
            parts.append(np.concatenate([x[i * hop:(i + 9) * hop], x[(j - 8) * hop:j * hop]]))
        total += len(parts[-1])
        if not loud[i] and j - i > 7:
            breaths.append((total - len(parts[-1]) / 2) / RATE)
        i = j
    y, fade = np.concatenate(parts), int(.006 * RATE)
    y[:fade] *= np.linspace(0, 1, fade)
    y[-fade:] *= np.linspace(1, 0, fade)
    return y * .1 / np.sqrt((y[np.abs(y) > 1e-3] ** 2).mean()), breaths


def make_time(episode, work, ending):
    now, sound, caps, cuts, quiet, pops = 0.0, [], [], [], [], []
    for row in lines(episode, ending):
        y, breaths = tight(f"{work}/voice/{key(row)}.wav")
        length, weight = len(y) / RATE, [sum(c.isalnum() for c in text) + .5 for text in row["cap"]]
        starts, done = [], 0
        for text, part in zip(row["cap"], weight):
            at = done / sum(weight) * length
            if done and breaths:
                near = min(breaths, key=lambda b: abs(b - at))
                at = near if abs(near - at) < .45 else at
            starts.append(now + at)
            caps.append([round(now + at, 3), text, row["step"]])
            done += part
        cuts += [[round(starts[index] if index else now, 3), name] for name, index in row["cuts"]]
        gap = np.zeros(int(row.get("gap", .1) * RATE))
        if row.get("quiet"):
            quiet.append([now, now + length + len(gap) / RATE])
        if row.get("pop"):
            pops.append(starts[-1])
        sound += [y, gap]
        now += length + len(gap) / RATE
    sound = np.concatenate(sound + [np.zeros(int(.4 * RATE))])
    sound.astype("<f4").tofile(f"{work}/voice_{ending}.raw")
    data = {"caps": caps, "cuts": cuts, "quiet": quiet, "pops": pops, "end": round(len(sound) / RATE, 3)}
    json.dump(data, open(f"{work}/timeline_{ending}.json", "w"), ensure_ascii=False, indent=1)
    return data


def clip_of(work, name):
    return next((f"{work}/clips/{name}.{ext}" for ext in ("mp4", "mov", "MP4", "MOV") if os.path.exists(f"{work}/clips/{name}.{ext}")), None)


def spans(data):
    times = [c[0] for c in data["cuts"]] + [data["end"]]
    return [(times[i], times[i + 1], c[1]) for i, c in enumerate(data["cuts"])]


def mix(episode, work, ending, data):
    voice, size = np.fromfile(f"{work}/voice_{ending}.raw", "<f4"), int(data["end"] * RATE)
    out = np.zeros(size)
    out[:len(voice)] = voice[:size] * 1.3
    if MUSIC:
        bed = audio(MUSIC)
        gain = np.ones(size)
        for a, b in data["quiet"]:
            gain[int(a * RATE):int(b * RATE)] = .1
        gain = np.convolve(gain, np.ones(1440) / 1440, "same")
        bed = np.tile(bed, size // len(bed) + 1)[:size] * .013 / np.sqrt((bed ** 2).mean())
        bed[-RATE // 2:] *= np.linspace(1, 0, RATE // 2)
        out += bed * gain
    t = np.arange(int(.09 * RATE)) / RATE
    pop = np.sin(2 * np.pi * (420 * t + 2600 * t * t)) * np.exp(-t * 45) * .05
    for at in data["pops"]:
        i = int(at * RATE)
        out[i:i + len(pop)] += pop[:size - i]
    for a, b, name in spans(data):
        option, path = episode["clips"].get(name, {}), clip_of(work, name)
        if path and option.get("sound"):
            i, n = int(a * RATE), int((b - a) * RATE)
            part = audio(path)[int(option.get("in", 0) * RATE):][:n]
            if len(part):
                out[i:i + len(part)] += part[:size - i] * .05 * option["sound"] / max(1e-4, np.sqrt((part ** 2).mean()))
    out = np.tanh(out * 1.3) / 1.3
    (out * .87 / np.abs(out).max()).astype("<f4").tofile(f"{work}/mix.raw")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", f"{work}/mix.raw", "-af", "loudnorm=I=-15:TP=-1.5", "-ar", str(RATE), f"{work}/mix_{ending}.wav"], check=True)


def render(episode, work, ending, out, part):
    import cv2
    from PIL import Image, ImageDraw, ImageFont
    data = json.load(open(f"{work}/timeline_{ending}.json"))
    cv2.setNumThreads(2)

    def fit(image):
        h, w = image.shape[:2]
        s = max(W / w, H / h)
        image = cv2.resize(image, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
        y, x = (image.shape[0] - H) // 2, (image.shape[1] - W) // 2
        return image[y:y + H, x:x + W]

    def caption(text, step, sketch):
        layer = Image.new("RGBA", (W, H))
        draw, size = ImageDraw.Draw(layer), 78
        font = ImageFont.truetype(FONT, size)
        if draw.textlength(text, font=font) > 930:
            font = ImageFont.truetype(FONT, int(size * 930 / draw.textlength(text, font=font)))
        half = draw.textlength(text, font=font) / 2
        draw.rectangle((540 - half - 26, 1500 - 54, 540 + half + 26, 1500 + 54), fill=(28, 28, 28, 225))
        draw.text((540, 1500), text, font=font, fill="white", anchor="mm")
        small = ImageFont.truetype(FONT, 28)
        note = f"촬영 전 시안 · {step}" if sketch else episode["label"]
        half = draw.textlength(note, font=small) / 2 + 20
        draw.rounded_rectangle((540 - half, 1790, 540 + half, 1836), 8, fill=(0, 0, 0, 120))
        draw.text((540, 1813), note, font=small, fill=(255, 255, 255, 230), anchor="mm")
        a = np.array(layer).astype(np.float32)
        return a[:, :, 2::-1], a[:, :, 3:] / 255

    total = int(data["end"] * FPS)
    index, count = part
    first, last = total * index // count, total * (index + 1) // count
    pipe = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-crf", "18", "-preset", "fast", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
    kept, shown, cut, still, video, picture = None, None, None, {}, None, None
    for n in range(first, last):
        now = n / FPS + 1e-6
        a, b, name = next(s for s in reversed(spans(data)) if s[0] <= now)
        path, option = clip_of(work, name), episode["clips"].get(name, {})
        if path:
            if cut != name:
                video, cut, picture, shown = cv2.VideoCapture(path), name, None, -1
                length = video.get(cv2.CAP_PROP_FRAME_COUNT) / video.get(cv2.CAP_PROP_FPS)
                if option.get("in", 0) + (b - a) * option.get("speed", 1) > length + .05:
                    raise SystemExit(f"{name}: 영상이 짧습니다. {option.get('in', 0) + (b - a) * option.get('speed', 1):.1f}초가 필요한데 {length:.1f}초입니다.")
            want = int((option.get("in", 0) + (now - a) * option.get("speed", 1)) * video.get(cv2.CAP_PROP_FPS))
            if picture is None and want > 0:
                video.set(cv2.CAP_PROP_POS_FRAMES, want)
                shown = want - 1
            while shown < want:
                ok, raw = video.read()
                if not ok:
                    break
                shown, picture = shown + 1, fit(raw) if shown + 1 >= want else picture
            base = picture
        else:
            state = "b" if now - a > (b - a) * .5 and os.path.exists(f"{work}/sketch/{name}_b.png") else "a"
            if (name, state) not in still:
                still[name, state] = fit(cv2.imread(f"{work}/sketch/{name}_{state}.png"))
            base = still[name, state]
        row = next(c for c in reversed(data["caps"]) if c[0] <= now)
        if kept is None or kept[0] != (row[0], name):
            kept = ((row[0], name), caption(row[1], row[2], not path))
        over, alpha = kept[1]
        pipe.stdin.write((base * (1 - alpha) + over * alpha).clip(0, 255).astype(np.uint8).tobytes())
    pipe.stdin.close()
    if pipe.wait():
        raise SystemExit("영상 만들기에 실패했습니다.")


def finish(episode, work, ending, out, parts):
    data = json.load(open(f"{work}/timeline_{ending}.json"))
    mix(episode, work, ending, data)
    running = [subprocess.Popen([sys.executable, __file__, "render", sys.argv[2], work, ending, f"{work}/part_{i}.mp4", f"{i}/{parts}"]) for i in range(parts)]
    if any([p.wait() for p in running]):
        raise SystemExit("영상 만들기에 실패했습니다.")
    open(f"{work}/parts.txt", "w").write("".join(f"file 'part_{i}.mp4'\n" for i in range(parts)))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", f"{work}/parts.txt", "-i", f"{work}/mix_{ending}.wav", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out], check=True)


if __name__ == "__main__":
    if len(sys.argv) < 4:
        raise SystemExit(__doc__)
    step, episode, work = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3].rstrip("/")
    ending = sys.argv[4] if len(sys.argv) > 4 else "A"
    if step == "voice":
        make_voice(episode, work)
    elif step == "time":
        data = make_time(episode, work, ending)
        print(data["end"], *(f"{name}:{b - a:.1f}" for a, b, name in spans(data)))
    elif step == "render" and len(sys.argv) > 6:
        i, n = sys.argv[6].split("/")
        render(episode, work, ending, sys.argv[5], (int(i), int(n)))
    elif step == "render":
        finish(episode, work, ending, sys.argv[5], 2)
