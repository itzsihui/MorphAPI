// genprobe.mjs <report.json> <out.mts> : generate the cross-version probe for every entry point the finder chose.
// Exported entries are imported; internal ones are exposed through a generated copy of their file (original untouched).
// Output keys: "<entryIndex>\u0000<input>". Records outputs and throws only.
import fs from "node:fs";
const [rep, out] = process.argv.slice(2);
const r = JSON.parse(fs.readFileSync(rep, "utf8"));
const entries = r.entries.filter((e) => (e.exportName || /^[A-Za-z_$][\w$]*$/.test(e.name)) && (e.libArgs ?? []).every((a) => a.factory));
const spec = entries.map((e) => ({ file: e.file, name: e.name, exportName: e.exportName, module: e.module, inputParam: e.inputParam, inputKind: e.inputKind, libArgs: e.libArgs ?? [] }));
fs.writeFileSync(out, `// MorphAPI generated probe (from the entry-point finder; no hand edits)
import * as fs from "node:fs"; import * as path from "node:path"; import * as os from "node:os"; import { createRequire } from "node:module"; import { pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
const ENTRIES = ${JSON.stringify(spec)};
const corpus: string[] = JSON.parse(fs.readFileSync(process.env.CORPUS as string, "utf8"));
const out: Record<string, string> = {};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mz-"));
async function load(e: any): Promise<any> {
  let file = e.file;
  if (!e.exportName) {
    const ext = path.extname(file); const copy = path.join(path.dirname(file), "__morphapi_entry_" + path.basename(file, ext) + ext);
    const add = e.module === "cjs" ? "\\nmodule.exports.__morphapi_entry = " + e.name + ";\\n" : "\\nexport { " + e.name + " as __morphapi_entry };\\n";
    fs.writeFileSync(copy, fs.readFileSync(file, "utf8") + add); file = copy;
  }
  const abs = path.resolve(file);
  const m: any = e.module === "cjs" ? require(abs) : await import(pathToFileURL(abs).href);
  const key = e.exportName ?? "__morphapi_entry";
  if (key === "module.exports") return m.default ?? m;
  return m[key] ?? m.default?.[key] ?? (key === "default" ? m : undefined);
}
for (let i = 0; i < ENTRIES.length; i++) {
  const e = ENTRIES[i]; let fn: any;
  try { fn = await load(e); } catch (err) { for (const s of corpus) out[i + "\\u0000" + s] = "LOAD-THREW: " + String((err as Error)?.message ?? err).slice(0, 200); continue; }
  if (typeof fn !== "function") { for (const s of corpus) out[i + "\\u0000" + s] = "NOT-A-FUNCTION"; continue; }
  const fixed: any[] = [];
  try { for (const a of e.libArgs) fixed[a.param] = (await load({ ...a.factory, name: a.factory.exportName }))(); }
  catch (err) { for (const s of corpus) out[i + "\\u0000" + s] = "FACTORY-THREW: " + String((err as Error)?.message ?? err).slice(0, 200); continue; }
  for (let k = 0; k < corpus.length; k++) {
    const s = corpus[k]; let arg: string = s;
    if (e.inputKind === "path") { arg = path.join(tmp, "in" + k + ".md"); fs.writeFileSync(arg, s); }
    const args: any[] = [...fixed]; args[e.inputParam] = arg;
    try { const v = await fn(...args); out[i + "\\u0000" + s] = typeof v === "string" ? v : JSON.stringify(v); }
    catch (err) { out[i + "\\u0000" + s] = "THREW: " + String((err as Error)?.message ?? err).slice(0, 200); }
  }
}
fs.writeFileSync(process.env.OUT as string, JSON.stringify(out));
`);
console.log(`${entries.length} entries -> ${out}`);
