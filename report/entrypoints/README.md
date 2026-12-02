# Automatic entry points for the cross-version check (2 Dec 2026, $0 LLM)

**Question.** In the CI experiment, I wrote a small probe by hand for each project to tell MorphAPI which function to run. Can the code property graph find those functions automatically, so the whole check (find entry point → run old vs new → diff) needs no human and no LLM?

**Code.**
- `packages/morphapi-core/src/entryPoints.ts`: the finder. It builds on the same TypeScript program and graph model as `codePropertyGraph.ts`. The rules are in the file header.
- `tools/entrypoints/find.mts`: CLI for the finder.
- `tools/entrypoints/genprobe.mjs`: generates a probe from a finder report.
- `tools/entrypoints/auto_one.sh`: the same runner as `tools/ci_experiment/ci_one.sh`, but with the generated probe and per-entry diffs.

## How it works (summary of the rules)
1. **Library objects.** These are the library's imports, anything built from them (`md = new MarkdownIt().use(...)`), and zero-argument factories that return one.
2. **Sink.** A sink is a library call inside a project function where:
   - one of the call's arguments depends on that function's parameter through data flow (option-object values and JSX don't count), and
   - the call's result reaches the function's return.
3. **Callbacks are excluded.** Functions handed to the library, such as plugins passed to `md.use(...)` or functions assigned to `md.renderer.rules.x`, are called by the library, not by the project.
4. **Lift through callers.** Then pick the innermost function on the chain that the module exports. If none is exported, use the library-calling function itself, through a generated wrapper; the original file is not modified.
5. **Input kind.** If the input reaches the library through `fs.readFile*`, the probe passes a temporary file path instead of text.

**Rule versions.** v1 was written after looking at the 6 projects I had probed by hand. I then ran it unchanged on the other 14 projects. v2 adds two rules after seeing that run:
- **R1b + R8:** a parameter typed with a library type is a library object, and the probe fills it with the project's own exported factory. This fixes the miss in mda-l2.
- **R6b:** a class method is never chosen as an internal entry point. This fixes an unrunnable pick in fragments.

Both versions' outputs are in `v1/` and `v2/`. For the 6 hand-probed projects, v1 and v2 choose the same functions.

## Result 1: does it find the same function I chose by hand? (6 projects)
| Project | Hand-picked | Finder picked | Match |
|---|---|---|---|
| VisionPay-Agent | `renderMarkdown(text)` | `renderMarkdown(text)` | yes |
| web-agent | `renderArtifactMarkdown(text)` | `renderArtifactMarkdown(text)`, plus internal `highlightCode(code)` | yes, plus one extra |
| openqase | `processMarkdown(content)` (wrapped in React `cache()`) | `processMarkdown(content)` | yes |
| edmund.dev | `renderMarkdown(markdownSource)` | `renderMarkdown(markdownSource)` | yes |
| wecount | default export `markdown(value)` | default export `markdown(value)` | yes |
| sitedown | the whole site build `sitedown(options)` | internal `mdToHtml(filePath)`, with a file-path input | different but valid: one level lower |

**Caveat.** The hand picks are my own, made with the same intuition ("the project's own render helper"), so this agreement is not independent ground truth. Result 2 is the stronger test.

## Result 2: does the fully automatic flow reproduce the CI-experiment findings?
The finder chooses the entry point, the probe is generated, and the runner installs the locked version, runs it, upgrades to 15.0.3, runs again and diffs. All 795 fixture inputs are used, as before.

| Project | Upgrade | Hand-probe result (CI experiment) | Automatic result |
|---|---|---|---|
| VisionPay-Agent | 14.3.0 → 15.0.3 | 6 outputs differ | **6 differ, the same 6 inputs; old outputs byte-identical to the hand probe on all 795** |
| web-agent | 14.1.1 → 15.0.3 | 6 differ | **6 differ, the same 6 inputs; identical on all 795.** The extra `highlightCode` entry throws on both versions because it needs a second `lang` argument, so it adds no false alarm. |
| openqase | 14.3.3 → 15.0.3 | 4 differ | **4 differ, the same 4 inputs; identical on all 795** |
| sitedown | 13.0.2 → 15.0.3 | every build crashes | **795/795 throw `md.utils.assign is not a function` on 15 and none on 13** |
| edmund.dev | 14.1.1 → 15.0.3 | probe failed (Shiki wasm under tsx) | same failure: the entry point loads Shiki's wasm, which fails under tsx. This is a runner limitation, not a finder one. |
| wecount | 15.0.0 → 15.0.3 | excluded (already on 15) | 0 differ, as expected for a patch-level upgrade |

## Result 3: the other 14 projects (not hand-probed)
| Project | Exposed? | Finder outcome | Why |
|---|---|---|---|
| mda-l2 | control | v1: missed. **v2: `renderMarkdown(md, text)` with `md` from the project's `createMarkdownIt()`** | **Auto run 14.2.0 → 15.0.3: 0 of 795 differ.** The control behaves as a control, with no false alarm. |
| fragments | control | route handler `module.exports(req, res)` only; not runnable | The real renderer is a class method `Fragment.convertData(data, fromType, toType)` that needs MIME-type arguments |
| Arena-2.0 | exposed | 2 sinks, no entry point | the renderer is a closure inside a React component |
| processmd | control | 1 sink, no entry point | the renderer is a nested default inside `processmd(options)` |
| orcbot | exposed | no sink | the rendered HTML is written to a PDF file, not returned |
| blog (rss/atom) | control | no sink | the input comes from Astro's content collection, not from a parameter |
| Eloquent-JavaScript | control | no sink | it exports a configured instance that top-level build scripts use, with no function in between |
| moraya | control | no sink | `parse` is used only to locate positions; the result isn't returned |
| prog_talk, moo-tasks, 302-AI-Studio, fincraft | 3 exposed + 1 control | not analysable | markdown-it is used only inside `.vue`/`.svelte` files, which the TypeScript program can't read |
| transcrab, Smart_Rental | control | no library import in the source | listed in package.json but unused in the analysed code |

## What this shows
- **Detection needs no human and no LLM** for projects with a plain-module renderer. On the 4 projects where the CI experiment found problems, the automatic flow found exactly the same problems.
- **The finder is fast:** median 2.1 s per project (max 6.0 s) on a full TypeScript program with no install.
- **No false alarms so far:** the one runnable control (mda-l2) and the patch-level wecount upgrade both show 0 differences.
- **Coverage is the limit, not accuracy.** Of the 20 projects, 7 have a runnable automatic entry point. The rest keep markdown-it inside UI components (React, Vue or Svelte), use it in scripts, or send the output to files. That is where the hand-written probes were also hardest.
- **Not done:** `.vue`/`.svelte` parsing, entry points that need extra arguments (`lang`, MIME types), output written to files, and side effects. Small n: one library, 20 projects.
