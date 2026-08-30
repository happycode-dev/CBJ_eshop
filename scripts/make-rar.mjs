import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const unpacked = path.join(root, "release", "win-unpacked");
const out = path.join(
  root,
  "release",
  `Product Photo Editor-Portable-${pkg.version}.rar`
);

function findRar() {
  const candidates = [
    "C:\\Program Files\\WinRAR\\Rar.exe",
    "C:\\Program Files (x86)\\WinRAR\\Rar.exe",
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  const found = spawnSync("where", ["Rar.exe"], {
    encoding: "utf8",
    shell: true,
  });
  const first = found.stdout?.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
  return first && existsSync(first) ? first : null;
}

if (!existsSync(unpacked)) {
  console.error("release/win-unpacked is missing. Run npm run dist:portable first.");
  process.exit(1);
}

const rar = findRar();
if (!rar) {
  console.log("WinRAR not found. Skipping .rar — use the .7z instead (usually smaller).");
  process.exit(0);
}

const result = spawnSync(
  rar,
  [
    "a",
    "-r",
    "-m5",
    "-s",
    "-md64m",
    "-ep1",
    "-o+",
    out,
    path.join(unpacked, "*"),
  ],
  { stdio: "inherit" }
);

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log(`Wrote ${out}`);
