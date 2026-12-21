// The workspace pins the TypeScript compiler as `tsc6` (the
// `@typescript/typescript6` package ships only a `tsc6` bin). Workspace build
// scripts invoke a plain `tsc`, which resolves through `node_modules/.bin`
// directories up to the repo root — so ensure a root-level `tsc` entry exists,
// pointing at the pinned compiler. (Packages that depend on
// `@typescript/native` get their own `tsc` bin from that package; this shim
// only fills the gap for the rest.)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const binDir = path.join(root, "node_modules", ".bin");
const tscPath = path.join(binDir, "tsc");
const tsc6Path = path.join(binDir, "tsc6");

if (fs.existsSync(tscPath)) {
  process.exit(0);
}
if (!fs.existsSync(tsc6Path)) {
  console.error("ensure-tsc-bin: neither tsc nor tsc6 found in node_modules/.bin");
  process.exit(1);
}
if (process.platform === "win32") {
  // pnpm creates .cmd shims on Windows; a plain symlink is not executable there.
  fs.copyFileSync(tsc6Path + ".cmd", tscPath + ".cmd");
} else {
  fs.symlinkSync(path.basename(tsc6Path), tscPath);
}
console.log("ensure-tsc-bin: linked node_modules/.bin/tsc -> tsc6");
