# Rebuilds the workout GIFs for emails from the Winter Challenge exercise demos in
# ~/Downloads/Edited Videos (macOS, ffmpeg, Pillow). One exercise per GIF, cropped to the coach so the
# video's own labels are left out, with rounded corners on a white background (the email card).
# Usage: OUT=/some/folder python3 make.py ["Reverse Lunge" ...]   Never commit the .gif files.
import glob, os, shutil, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

SRC = os.path.expanduser("~/Downloads/Edited Videos/CK Winter Challenge - 30 Day Journey/"
                         "Week 4 - Strong & Consistent/Day 29 - Final Challenge")
OUT = os.environ.get("OUT", "/tmp/ck-email-gifs")
W, H, R, FPS = 400, 300, 22, 8
NAVY, GOLD = (27, 27, 54), (200, 168, 75)
# name: (file, start second, seconds of footage, speed, crop x, crop y, crop width) - crop is 4:3
G = {
    "Squat to Press": ("05 - Dumbbell Squat to Press.mp4", 12.2, 5.2, 1.25, 445, 150, 1000),
    "Reverse Lunge": ("07 - Dumbbell Reverse Lunge.mp4", 16.0, 5.6, 1.35, 500, 330, 770),
    "Romanian Deadlift": ("04 - Dumbbell Romanian Deadlift.mp4", 18.0, 12.5, 2.8, 640, 340, 760),
    "Bent-Over Row": ("06 - Dumbbell Bent-Over Row.mp4", 24.0, 5.0, 1.25, 645, 365, 760),
    "Step-Ups": ("08 - Fast Step-Ups.mp4", 8.8, 5.2, 1.25, 565, 285, 820),
}
os.makedirs(OUT, exist_ok=True)
font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 15 * 3)

for name, (clip, start, secs, speed, x, y, w) in G.items():
    if len(sys.argv) > 1 and name not in sys.argv[1:]:
        continue
    work = f"{OUT}/work/{name}"
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(work + "/in"), os.makedirs(work + "/f")
    h = int(w * 3 / 4)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(start), "-t", str(secs), "-i", f"{SRC}/{clip}",
                    "-vf", f"setpts=PTS/{speed},fps={FPS},crop={w}:{h}:{x}:{y},scale={W}:{H}:flags=lanczos",
                    f"{work}/in/%03d.png"], check=True)
    # Corners and the name tag are drawn large, then scaled down so their edges are smooth.
    mask = Image.new("L", (W * 3, H * 3), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, W * 3 - 1, H * 3 - 1], R * 3, fill=255)
    mask = mask.resize((W, H), Image.LANCZOS)
    tw = int(font.getlength(name.upper()))
    tag = Image.new("RGBA", (tw + 72, 84), (0, 0, 0, 0))
    d = ImageDraw.Draw(tag)
    d.rounded_rectangle([0, 0, tw + 71, 83], 42, fill=NAVY + (235,))
    d.text(((tw + 72) / 2, 43), name.upper(), font=font, fill=GOLD, anchor="mm")
    tag = tag.resize(((tw + 72) // 3, 28), Image.LANCZOS)
    for i, p in enumerate(sorted(glob.glob(f"{work}/in/*.png"))):
        frame = Image.open(p).convert("RGBA")
        frame.alpha_composite(tag, (14, H - 42))
        card = Image.new("RGB", (W, H), (255, 255, 255))
        card.paste(frame.convert("RGB"), (0, 0), mask)
        card.save(f"{work}/f/{i:03d}.png")
    out = f"{OUT}/CK Fitness - Email GIF - Workout - {name} - {W}x{H}.gif"
    for colors, fps in ((160, 8), (128, 8), (96, 8), (96, 7), (80, 7), (64, 7), (64, 6)):
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", f"{work}/f/%03d.png",
                        "-filter_complex", f"fps={fps},split[a][b];[a]palettegen=max_colors={colors}[p];"
                        "[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", "-loop", "0", out],
                       check=True)
        if os.path.getsize(out) <= 1_800_000:
            break
    print(name, round(os.path.getsize(out) / 1024), "KB", colors, "colours", fps, "fps")
