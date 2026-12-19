#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const srcDir = path.join(root, "conventions", "v1");
const targetRoot = process.argv[2] || path.resolve(root, "..", "claude-code-bootstrap");
const dstDir = path.join(targetRoot, ".repotracker");

const files = [
  ["CONVENTIONS.md", "CONVENTIONS.md"],
  [path.join("templates", "plan.md"), path.join("templates", "plan.md")],
  ["config.example.yml", "config.yml"],
];

const checkOnly = process.argv.includes("--check");
let drifted = false;

for (const [srcRel, dstRel] of files) {
  const srcPath = path.join(srcDir, srcRel);
  const dstPath = path.join(dstDir, dstRel);
  const srcContent = fs.readFileSync(srcPath, "utf8");
  const dstExists = fs.existsSync(dstPath);
  const dstContent = dstExists ? fs.readFileSync(dstPath, "utf8") : null;

  if (checkOnly) {
    if (dstContent !== srcContent) {
      console.error(`DRIFT: ${dstPath} differs from ${srcPath}`);
      drifted = true;
    }
  } else {
    fs.mkdirSync(path.dirname(dstPath), { recursive: true });
    fs.writeFileSync(dstPath, srcContent, "utf8");
    console.log(`Synced ${dstPath}`);
  }
}

if (checkOnly) {
  if (drifted) process.exit(1);
  console.log("OK: conventions/v1 matches target .repotracker/");
}
