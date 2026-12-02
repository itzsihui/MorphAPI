// MorphAPI CI probe (end-to-end): build a site with sitedown from markdown-it 14's fixture inputs, one page per input,
// and record each generated page's body. Records outputs only.
import * as fs from "node:fs"; import * as path from "node:path"; import * as os from "node:os"; import { createRequire } from "node:module";
const require = createRequire(import.meta.url); const sitedown = require("./index.js");
const corpus: string[] = JSON.parse(fs.readFileSync(process.env.CORPUS as string, "utf8"));
const src = fs.mkdtempSync(path.join(os.tmpdir(), "sd-src-")), build = fs.mkdtempSync(path.join(os.tmpdir(), "sd-out-"));
corpus.forEach((s, i) => fs.writeFileSync(path.join(src, `p${i}.md`), s));
await new Promise<void>((res, rej) => sitedown({ source: src, build, silent: true, pretty: false }, (e: any) => (e ? rej(e) : res())));
const out: Record<string, string> = {};
corpus.forEach((s, i) => { const f = path.join(build, `p${i}.html`); out[s] = fs.existsSync(f) ? fs.readFileSync(f, "utf8").replace(/<head>[\s\S]*?<\/head>/, "") : "MISSING"; });
fs.writeFileSync(process.env.OUT as string, JSON.stringify(out));
