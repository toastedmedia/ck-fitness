// usage: node render.mjs shots t1,t2,...   |  node render.mjs video fps out.mp4 [workers]
import { chromium } from "/private/tmp/ck-verify/node_modules/playwright-core/index.mjs";
import { spawn } from "node:child_process";
import fs from "node:fs";
const DIR = new URL(".", import.meta.url).pathname;
const mode = process.argv[2];
const launch = () => chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--force-device-scale-factor=1", "--disable-gpu-vsync"] });
async function page(browser) {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  p.on("pageerror", (e) => console.error("PAGE ERROR", e.message));
  await p.goto("file://" + DIR + "promo.html");
  await p.evaluate(() => window.ready);
  return p;
}
const stage = { clip: { x: 0, y: 0, width: 1920, height: 1080 } };
if (mode === "shots") {
  const b = await launch(); const p = await page(b);
  fs.mkdirSync(DIR + "shots", { recursive: true });
  for (const t of process.argv[3].split(",").map(Number)) {
    await p.evaluate((t) => window.renderFrame(t), t);
    await p.screenshot({ ...stage, path: `${DIR}shots/t${t.toFixed(2)}.jpg`, type: "jpeg", quality: 80 });
  }
  await b.close();
} else {
  const fps = +process.argv[3], out = process.argv[4], W = +(process.argv[5] || 5);
  const b = await launch();
  const dur = await (await page(b)).evaluate(() => window.DURATION);
  const N = Math.round(dur * fps), per = Math.ceil(N / W);
  fs.mkdirSync(DIR + "parts", { recursive: true });
  const t0 = Date.now();
  await Promise.all(Array.from({ length: W }, async (_, w) => {
    const p = await page(b);
    const a = w * per, z = Math.min(N, a + per);
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "png", "-i", "-",
      "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p", `${DIR}parts/p${w}.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
    for (let f = a; f < z; f++) {
      await p.evaluate((t) => window.renderFrame(t), f / fps);
      const buf = await p.screenshot({ ...stage, type: "png" });
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
      if (w === 0 && f % 60 === 0) console.log(`frame ${f}/${per} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    ff.stdin.end(); await new Promise((r) => ff.on("close", r));
  }));
  fs.writeFileSync(DIR + "parts/list.txt", Array.from({ length: W }, (_, w) => `file 'p${w}.mp4'`).join("\n"));
  await b.close();
  console.log("done", ((Date.now() - t0) / 1000).toFixed(0) + "s");
}
