import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pythonDir = path.join(root, "python");
const spec = path.join(pythonDir, "backend.spec");
const winPy = path.join(pythonDir, ".venv", "Scripts", "python.exe");
const unixPy = path.join(pythonDir, ".venv", "bin", "python");
const python = existsSync(winPy) ? winPy : unixPy;

if (!existsSync(python)) {
  console.error("Missing Python venv at python/.venv");
  console.error("Create it, then install deps:");
  console.error("  python -m venv python/.venv");
  console.error("  python/.venv/Scripts/python.exe -m pip install -r python/requirements.txt");
  console.error("  python/.venv/Scripts/python.exe -m pip install pyinstaller");
  process.exit(1);
}

function run(args) {
  const result = spawnSync(python, args, {
    cwd: root,
    stdio: "inherit",
    windowsHide: false,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const probe = spawnSync(python, ["-m", "PyInstaller", "--version"], {
  cwd: root,
  encoding: "utf8",
  windowsHide: true,
});
if (probe.status !== 0) {
  console.log("Installing PyInstaller into the venv…");
  run(["-m", "pip", "install", "pyinstaller"]);
}

run([
  "-m",
  "PyInstaller",
  "--noconfirm",
  "--distpath",
  path.join(pythonDir, "dist"),
  "--workpath",
  path.join(pythonDir, "build"),
  spec,
]);
