// Copies MediaPipe's WebAssembly files into public/ so the form check loads them from our own
// site (no third-party download, works in the iPhone app). Runs before every build.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

// npm workspaces install it in the root node_modules; a standalone install puts it here.
const pkg = [
  path.join(process.cwd(), "node_modules", "@mediapipe", "tasks-vision"),
  path.join(process.cwd(), "..", "..", "node_modules", "@mediapipe", "tasks-vision"),
].find((p) => existsSync(p));
if (!pkg) throw new Error("@mediapipe/tasks-vision is not installed");
const out = path.join(process.cwd(), "public", "mediapipe", "wasm");
mkdirSync(out, { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  const src = path.join(pkg, "wasm", f);
  if (existsSync(src)) cpSync(src, path.join(out, f));
}
console.log("mediapipe wasm copied to public/mediapipe/wasm");
