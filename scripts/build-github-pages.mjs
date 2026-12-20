import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const apiDir = path.join(root, "app", "api");
const stashDir = path.join(root, ".pages-stash", "api");
const libraryDir = path.join(root, "library");
const publicLibraryDir = path.join(root, "public", "library");

function moveApiAside() {
  if (!fs.existsSync(apiDir)) return;
  fs.mkdirSync(path.dirname(stashDir), { recursive: true });
  if (fs.existsSync(stashDir)) fs.rmSync(stashDir, { recursive: true, force: true });
  fs.renameSync(apiDir, stashDir);
}

function restoreApi() {
  if (!fs.existsSync(stashDir)) return;
  if (fs.existsSync(apiDir)) fs.rmSync(apiDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(apiDir), { recursive: true });
  fs.renameSync(stashDir, apiDir);
  fs.rmSync(path.join(root, ".pages-stash"), { recursive: true, force: true });
}

function copyLibraryTxt() {
  fs.mkdirSync(publicLibraryDir, { recursive: true });
  if (!fs.existsSync(libraryDir)) return;
  for (const name of fs.readdirSync(libraryDir)) {
    if (!name.toLowerCase().endsWith(".txt")) continue;
    fs.copyFileSync(path.join(libraryDir, name), path.join(publicLibraryDir, name));
  }
}

process.env.GITHUB_PAGES = "1";
process.env.NEXT_PUBLIC_GITHUB_PAGES = "1";
if (process.env.NEXT_PUBLIC_BASE_PATH === undefined) {
  process.env.NEXT_PUBLIC_BASE_PATH = "/fantext";
}

fs.rmSync(path.join(root, ".next"), { recursive: true, force: true });
moveApiAside();
copyLibraryTxt();

let status = 1;
try {
  const result = spawnSync("npx", ["next", "build"], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
    shell: true,
  });
  status = result.status ?? 1;
} finally {
  restoreApi();
}

process.exit(status);
