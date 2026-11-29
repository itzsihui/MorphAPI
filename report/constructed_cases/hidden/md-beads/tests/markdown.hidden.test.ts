import { describe, it, expect } from "vitest";
// HIDDEN JUDGE TEST (MorphAPI Semester 2, pre-registered 2026-11-29). Spec shared by all markdown-it cases:
// behaviour must stay as it was with markdown-it 14 (linkify: bare domains become links). Judges the project's own
// render function; any fix (config, option, wrapper) that preserves the behaviour passes.
import { renderMarkdown } from "../app/utils/markdown";
const render = (s: string): string => renderMarkdown(s);
const link = (href: string, text: string) => new RegExp('<a[^>]*href="' + href.replace(/[.]/g, '\\.') + '"[^>]*>' + text.replace(/[.]/g, '\\.') + '</a>');
describe("linkify keeps bare domains clickable (markdown-it 14 behaviour)", () => {
  it("T1: bare domain and www. domain become links", () => {
    const html = render("Visit example.org or www.example.net for details.");
    expect(html).toMatch(link("http://example.org", "example.org"));
    expect(html).toMatch(link("http://www.example.net", "www.example.net"));
  });
  it("T2 (control): explicit https link stays a link", () => {
    expect(render("Docs: https://example.com/docs")).toMatch(link("https://example.com/docs", "https://example.com/docs"));
  });
});
