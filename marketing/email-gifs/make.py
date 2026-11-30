# Rebuilds the email GIFs from the CK training videos in ~/Downloads/Edited Videos (macOS, ffmpeg, Pillow).
# Usage: python3 make.py ["We Miss You" ...]. Output lands next to this script's work folder: set OUT to
# choose it, then copy the .gif files to ~/Downloads/Edited Videos. Never commit the .gif files.
import os, subprocess, shutil, glob
from PIL import Image, ImageDraw, ImageFont
SRC=os.path.expanduser("~/Downloads/Edited Videos")
S=os.environ.get("OUT","/tmp/ck-email-gifs"); os.makedirs(S,exist_ok=True)
C={"steps":"CK Fitness - Nov 15 Hype - Barbell Step-Ups (Karan Aujla Courtside) - 22s v2.mp4",
   "rdl":"CK Fitness - Nov 15 Hype - Bosu Single-Leg RDL (Diljit Dealer) - 22s.mp4",
   "core":"CK Fitness - Nov 15 Hype - Core and Stability (Diljit Dealer) - 22s.mp4",
   "mix":"CK Fitness - Nov 15 Hype - Full Session Mix (Karan Aujla Courtside) - 22s.mp4",
   "track":"CK Fitness - Speed & Coordination Track Drills (April 9th).mp4"}
# name, headline, line, left (clip, start), right (clip, start)
G=[("Welcome to the App","YOUR TRAINING, IN YOUR POCKET","Free in the Chardikala Fitness app",("mix",13.8),("rdl",10.6)),
   ("New Meal Plans","EAT BETTER. TRAIN BETTER.","New meal plans are in the app",("steps",14.2),("core",6.0)),
   ("New Training","A NEW TRAINING IS READY","Open the app and press start",("mix",6.6),("core",8.6)),
   ("CK Membership","JOIN CK MEMBERSHIP","Trainings  •  Live Zoom  •  Accountability",("steps",8.6),("mix",15.4)),
   ("Weekly Motivation","SHOW UP THIS WEEK","Consistency over perfection",("track",12.4),("steps",1.4)),
   ("Free Consultation","NOT SURE WHERE TO START?","Book a free consultation",("rdl",0.4),("core",12.6)),
   ("We Miss You","WE MISS YOU","Pick up right where you left off",("mix",0.7),("rdl",2.2))]
W,VH,BH=480,300,84; PW=W//2; FPS=9; SEC=3.2
NAVY=(27,27,54); GOLD=(200,168,75)
F="/System/Library/Fonts/Supplemental/"
def font(name,size,text,maxw):
    f=ImageFont.truetype(F+name,size)
    while f.getlength(text)>maxw: size-=1; f=ImageFont.truetype(F+name,size)
    return f
def panel(clip,start,out,top):
    os.makedirs(out,exist_ok=True)
    y="(ih-%d)*%.2f"%(VH,top)
    subprocess.run(["ffmpeg","-v","error","-y","-ss",str(start),"-t",str(SEC),"-i",os.path.join(SRC,C[clip]),
      "-vf",f"fps={FPS},scale={PW}:-2:flags=lanczos,crop={PW}:{VH}:0:'{y}'",out+"/%03d.png"],check=True)
    return sorted(glob.glob(out+"/*.png"))
import sys
for name,head,line,l,r in [g for g in G if len(sys.argv)<2 or g[0] in sys.argv[1:]]:
    work=f"{S}/w/{name}"; shutil.rmtree(work,ignore_errors=True); os.makedirs(work+"/f")
    top=lambda c: 0.25 if name=="We Miss You" else (0.6 if c=="track" else 0.55)
    a=panel(*l,work+"/a",top(l[0])); b=panel(*r,work+"/b",top(r[0]))
    banner=Image.new("RGB",(W,BH),NAVY); d=ImageDraw.Draw(banner)
    d.rectangle([0,0,W,3],fill=GOLD)
    hf=font("Arial Bold.ttf",27,head,W-28); sf=font("Arial.ttf",17,line,W-28)
    d.text((W/2,32),head,font=hf,fill=GOLD,anchor="mm"); d.text((W/2,62),line,font=sf,fill=(255,255,255),anchor="mm")
    for i,(x,y) in enumerate(zip(a,b)):
        im=Image.new("RGB",(W,VH+BH),NAVY)
        im.paste(Image.open(x),(0,0)); im.paste(Image.open(y),(PW,0))
        ImageDraw.Draw(im).rectangle([PW-1,0,PW,VH],fill=GOLD)
        im.paste(banner,(0,VH)); im.save(f"{work}/f/{i:03d}.png")
    out=f"{S}/CK Fitness - Email GIF - {name} - {W}x{VH+BH}.gif"
    for colors,fps in ((128,FPS),(96,FPS),(80,8),(64,8),(64,7),(48,7)):
        subprocess.run(["ffmpeg","-v","error","-y","-framerate",str(FPS),"-i",work+"/f/%03d.png","-filter_complex",
          f"fps={fps},split[s0][s1];[s0]palettegen=max_colors={colors}:stats_mode=full[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle","-loop","0",out],check=True)
        if os.path.getsize(out)<=1_900_000: break
    print(name,round(os.path.getsize(out)/1024),"KB",colors,"colors",fps,"fps")
