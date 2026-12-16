// Copies the project's own guides (FEATURES.md and docs/CK-BLUEPRINT.md) into the Admin assistant,
// so it knows every feature the docs describe. Runs before every build; keeps the old copy if the
// files cannot be read.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const out = join(here, "..", "src", "lib", "assistant", "guide.generated.ts");
try {
  const features = readFileSync(join(root, "FEATURES.md"), "utf8");
  const blueprint = readFileSync(join(root, "docs", "CK-BLUEPRINT.md"), "utf8");
  const text = `# FEATURES.md\n\n${features}\n\n# docs/CK-BLUEPRINT.md\n\n${blueprint}`;
  writeFileSync(
    out,
    `// Made by scripts/assistant-guide.mjs from FEATURES.md and docs/CK-BLUEPRINT.md. Do not edit.\nexport const ASSISTANT_GUIDE = ${JSON.stringify(text)};\n`,
  );
  console.log(`assistant guide: ${text.length} characters`);
} catch (e) {
  console.warn("assistant guide not refreshed:", e.message);
}
