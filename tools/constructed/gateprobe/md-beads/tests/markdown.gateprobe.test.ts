import { it } from "vitest";
// MorphAPI cross-version gate probe: runs the project's own entry point on generic inputs and records the outputs.
import * as fs from "node:fs";
import { renderMarkdown } from "../app/utils/markdown";
const CORPUS: string[] = ["url http://www.youtube.com/watch?v=5Jt5GEr4AYg.", "[https://example.com](https://example.com)", "<https://example.com>", "<a href=\"https://example.com\">https://example.com</a>", "https://example.com/foo&amp;bar", "https://example.com/foo*bar*baz", "http://example.org/foo._bar_-_baz", "https://example.com/foo`bar`baz", "https://example.com/foo[123](456)bar", "\\https://example.com", "https\\://example.com", "https:\\//aa.org https://bb.org", "https:/\\/cc.org", "**http://example.com/foobar**", "www.example.org", "test@example.com\n\nmailto:test@example.com", "http://example.com/(c)", "http:/example.com/", "</a>[https://example.com](https://example.com)", "http://cdecl.ridiculousfish.com/?q=int+%28*f%29+%28float+*%29%3B", "https://www.sell.fi/sites/default/files/elainlaakarilehti/tieteelliset_artikkelit/kahkonen_t._et_al.canine_pancreatitis-_review.pdf", "i.org[x[x][xx: htt://a.b://a"];
it("gate probe", async () => {
  const out: Record<string, string> = {};
  for (const s of CORPUS) { try { out[s] = String(renderMarkdown(s)); } catch (e) { out[s] = "THREW: " + String((e as Error)?.message ?? e); } }
  fs.writeFileSync(process.env.GATE_OUT as string, JSON.stringify(out));
});
