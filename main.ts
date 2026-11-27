// SPDX-License-Identifier: MIT
// Driver: Node 22 runs `node /bot/main.ts`. Reads every case from
// /input/cases.json (or $MAKEFUN_INPUT_DIR), answers each case on its own
// with run() from solve.js (no cache between cases), and writes
// /output/answers.json (or $MAKEFUN_OUTPUT_DIR) as an array in case order.
// The V8 flag is set before solve.js is imported, as the house baseline does.
import { setFlagsFromString } from "node:v8";
setFlagsFromString("--no-incremental-marking");

import fs from "node:fs";
import path from "node:path";

const { run } = await import("./solve.js");

function pickDir(names, fallback) {
  for (const name of names) {
    const v = process.env[name];
    if (v) return v;
  }
  return fallback;
}

const inLoc = pickDir(["MAKEFUN_INPUT_DIR", "MAKEFUN_INPUT"], "/input");
const outLoc = pickDir(["MAKEFUN_OUTPUT_DIR", "MAKEFUN_OUTPUT"], "/output");
const inFile = inLoc.endsWith(".json") ? inLoc : path.join(inLoc, "cases.json");
const outFile = outLoc.endsWith(".json")
  ? outLoc
  : path.join(outLoc, "answers.json");

const cases = JSON.parse(fs.readFileSync(inFile, "utf8"));
const answers = new Array(cases.length);
for (let i = 0; i < cases.length; i++) {
  const c = cases[i];
  answers[i] = run(c.input !== undefined ? c.input : c);
}
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(answers));
