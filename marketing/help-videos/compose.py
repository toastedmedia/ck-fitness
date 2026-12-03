"""Builds the vertical how-to videos from the filmed frames (capture.mjs) and Chan's voice-overs.

Each video: navy 1080x1920 canvas, title at the top, the phone screen in the middle, a caption at the
bottom, switched in time with the voice (start times come from ElevenLabs word timings), and an end card.
Run: python3 marketing/help-videos/compose.py [name]   (needs Pillow and ffmpeg)
Final files go to ~/Downloads/Edited Videos (never into the repo).
"""
import os
import subprocess
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FRAMES = os.path.join(HERE, "frames")
AUDIO = os.path.join(HERE, "audio")
WORK = os.path.join(HERE, "out")
FINAL = os.path.expanduser("~/Downloads/Edited Videos")
FFMPEG = os.path.expanduser("~/.local/bin/ffmpeg")
FONT = os.path.expanduser("~/Documents/ck-video-edit/CalSans.ttf")
BODY = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
W, H = 1080, 1920
NAVY = (20, 21, 46)
GOLD = (201, 168, 76)

# (frame, start second, caption). The last segment runs to the end of the voice plus a short hold.
VIDEOS = {
    "plan": {
        "title": "Change your training days",
        "file": "CK Fitness - How-to - Change your training days",
        "segments": [
            ("01", 0.0, "Open My Week from the bottom bar"),
            ("02", 4.6, "In My plan, tap the days that suit you"),
            ("02b", 6.2, "In My plan, tap the days that suit you"),
            ("03", 7.5, "Use − and + for workouts a week"),
            ("03b", 9.3, "Use − and + for workouts a week"),
            ("04", 11.7, "Pick your reminder time"),
            ("05", 13.2, "Tap Save my plan. Done!"),
        ],
    },
    "bmi": {
        "title": "Understand your BMI",
        "file": "CK Fitness - How-to - Understand your BMI",
        "segments": [
            ("01", 0.0, "Your BMI is on Home and Progress"),
            ("02", 4.98, "Tap any colour to see what it means"),
            ("02b", 7.1, "Tap any colour to see what it means"),
            ("03", 9.5, "A healthy weight for your height"),
            ("03b", 10.4, "And a first goal that's doable"),
            ("04", 14.7, "Tap “What should I do?”"),
            ("04b", 15.6, "Your next three steps"),
            ("05", 16.6, "Your next three steps"),
        ],
    },
    "missed": {
        "title": "Missed a workout?",
        "file": "CK Fitness - How-to - Missed a workout",
        "segments": [
            ("01", 0.0, "Tap the day with the mark"),
            ("01b", 3.0, "Tap the day with the mark"),
            ("02", 5.66, "Tap Move it"),
            ("03", 7.3, "Choose Reschedule, Rest or Skip"),
        ],
    },
    "coach": {
        "title": "Meet Ask Coach",
        "file": "CK Fitness - How-to - Meet Ask Coach",
        "segments": [
            ("01", 0.0, "Tap Ask Coach on any page"),
            ("01b", 2.4, "A chat opens right there"),
            ("03", 6.24, "Ask anything, or tap a suggestion"),
            ("03b", 8.0, "Ask anything, or tap a suggestion"),
            ("04", 11.75, "Coach knows your plan and progress"),
            ("05", 16.62, "Tap a quick reply to keep going"),
        ],
    },
}


def font(path, size):
    return ImageFont.truetype(path, size)


def rounded(img, radius):
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, img.size[0], img.size[1]], radius, fill=255)
    out = Image.new("RGBA", img.size)
    out.paste(img, (0, 0), mask)
    return out


def wrap(draw, text, fnt, width):
    words, lines, line = text.split(), [], ""
    for w in words:
        t = f"{line} {w}".strip()
        if draw.textlength(t, font=fnt) <= width:
            line = t
        else:
            lines.append(line)
            line = w
    lines.append(line)
    return lines


def card(frame_path, title, caption, step, steps):
    canvas = Image.new("RGB", (W, H), NAVY)
    d = ImageDraw.Draw(canvas)
    d.text((W // 2, 92), "CHARDIKALA FITNESS  ·  HOW TO", font=font(BODY, 26), fill=GOLD, anchor="mm")
    d.text((W // 2, 160), title, font=font(FONT, 66), fill="white", anchor="mm")
    # Phone screen with a soft shadow.
    shot = Image.open(frame_path).convert("RGB")
    ph = 1310
    pw = round(shot.width * ph / shot.height)
    shot = rounded(shot.resize((pw, ph), Image.LANCZOS), 46)
    x, y = (W - pw) // 2, 232
    shadow = Image.new("RGBA", (pw + 80, ph + 80), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([40, 50, pw + 40, ph + 40], 50, fill=(0, 0, 0, 140))
    canvas.paste(shadow.filter(ImageFilter.GaussianBlur(24)), (x - 40, y - 40), shadow.filter(ImageFilter.GaussianBlur(24)))
    canvas.paste(shot, (x, y), shot)
    ImageDraw.Draw(canvas).rounded_rectangle([x - 6, y - 6, x + pw + 6, y + ph + 6], 52, outline=(60, 62, 96), width=6)
    # Caption with the step number.
    fnt = font(FONT, 48)
    lines = wrap(d, caption, fnt, 820)
    box_h = 60 + 62 * len(lines)
    top = 1600
    d.rounded_rectangle([60, top, W - 60, top + box_h], 34, fill="white")
    d.ellipse([92, top + box_h // 2 - 32, 156, top + box_h // 2 + 32], fill=NAVY)
    d.text((124, top + box_h // 2), str(step), font=font(FONT, 36), fill="white", anchor="mm")
    for i, ln in enumerate(lines):
        d.text((186, top + 30 + 62 * i), ln, font=fnt, fill=NAVY)
    # Progress dots.
    for i in range(steps):
        cx = W // 2 + (i - (steps - 1) / 2) * 30
        d.ellipse([cx - 7, 1866, cx + 7, 1880], fill=GOLD if i < step else (70, 72, 104))
    return canvas


def end_card(title):
    canvas = Image.new("RGB", (W, H), NAVY)
    d = ImageDraw.Draw(canvas)
    d.text((W // 2, 820), "That's it!", font=font(FONT, 96), fill="white", anchor="mm")
    d.text((W // 2, 930), "More help: Profile → How-to guides", font=font(FONT, 44), fill=(200, 202, 225), anchor="mm")
    d.text((W // 2, 1000), "or tap Ask Coach", font=font(FONT, 44), fill=(200, 202, 225), anchor="mm")
    d.text((W // 2, 1180), "CHARDIKALA FITNESS", font=font(BODY, 30), fill=GOLD, anchor="mm")
    return canvas


def duration(path):
    out = subprocess.run([FFMPEG, "-i", path], capture_output=True, text=True).stderr
    t = out.split("Duration: ")[1].split(",")[0]
    h, m, s = t.split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)


def build(name):
    v = VIDEOS[name]
    work = os.path.join(WORK, name)
    os.makedirs(work, exist_ok=True)
    audio = os.path.join(AUDIO, f"{name}.mp3")
    total = duration(audio) + 0.9
    segs = v["segments"]
    step_of, step = {}, 0
    for i, (_, _, cap) in enumerate(segs):
        if i == 0 or cap != segs[i - 1][2]:
            step += 1
        step_of[i] = step
    steps = step
    lines = []
    for i, (fr, start, cap) in enumerate(segs):
        end = segs[i + 1][1] if i + 1 < len(segs) else total
        png = os.path.join(work, f"{i:02d}.png")
        card(os.path.join(FRAMES, name, f"{fr}.png"), v["title"], cap, step_of[i], steps).save(png)
        lines += [f"file '{png}'", f"duration {end - start:.3f}"]
    endpng = os.path.join(work, "end.png")
    end_card(v["title"]).save(endpng)
    lines += [f"file '{endpng}'", "duration 2.2", f"file '{endpng}'"]
    listfile = os.path.join(work, "list.txt")
    open(listfile, "w").write("\n".join(lines) + "\n")
    os.makedirs(FINAL, exist_ok=True)
    length = round(total + 2.2)
    out = os.path.join(FINAL, f"{v['file']} - {length}s Vertical.mp4")
    n = 2
    while os.path.exists(out):
        out = os.path.join(FINAL, f"{v['file']} - {length}s Vertical v{n}.mp4")
        n += 1
    subprocess.run(
        [FFMPEG, "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", listfile, "-i", audio,
         "-filter_complex", f"[0:v]fps=30,format=yuv420p,fade=t=in:st=0:d=0.3[v];[1:a]adelay=300|300,apad[a]",
         "-map", "[v]", "-map", "[a]", "-t", f"{total + 2.2:.2f}",
         "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-movflags", "+faststart",
         "-c:a", "aac", "-b:a", "160k", out],
        check=True,
    )
    print(out)


if __name__ == "__main__":
    for name in (sys.argv[1:] or VIDEOS.keys()):
        build(name)
