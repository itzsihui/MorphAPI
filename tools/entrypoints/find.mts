// find.mts <projectDir> <library> : print the entry-point report as JSON (no LLM, no install needed)
import { findEntryPoints } from "../../packages/morphapi-core/src/entryPoints.ts";
const [dir, lib] = process.argv.slice(2);
const t0 = Date.now();
const r = findEntryPoints(dir, lib);
console.log(JSON.stringify({ ...r, ms: Date.now() - t0 }, null, 1));
