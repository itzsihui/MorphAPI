// MorphAPI CI probe: the project's own entry point on markdown-it 14's fixture inputs. Records outputs only.
import * as fs from "node:fs";
import { renderArtifactMarkdown } from "./src/ui/components/artifact-preview/markdown-render.ts";
const corpus: string[] = JSON.parse(fs.readFileSync(process.env.CORPUS as string, "utf8"));
const out: Record<string, string> = {};
for (const s of corpus) { try { out[s] = String(await (renderArtifactMarkdown(s))); } catch (e) { out[s] = "THREW: " + String((e as Error)?.message ?? e).slice(0, 200); } }
fs.writeFileSync(process.env.OUT as string, JSON.stringify(out));
