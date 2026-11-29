# Constructed post-cutoff behavioural cases (pre-registered 2026-11-29, before any agent run)

Validated (old PASS / new FAIL / reference fix PASS, judged by the hidden test via the project's own runner,
as an unprivileged user without network):

| id | project | change | hidden test | reference fix |
|---|---|---|---|---|
| md-euno | Euno-HQ/discord | markdown-it 14.3.3 -> 15.0.3 (linkify-it 6: no fuzzy links) | app/markdown.hidden.test.ts | md.linkify.set({ fuzzyLink: true }) |
| md-marky | GRVYDEV/marky | markdown-it 14.1.1 -> 15.0.3 | src/lib/markdown.hidden.test.ts | same |
| md-llmchat | STEVENTAN100/LLM-Chat | markdown-it 14.1.0 -> 15.0.3 | src/utils/markdown.hidden.test.ts | same |
| md-lemmy | LemmyNet/joinlemmy-site | markdown-it 14.1.1 -> 15.0.3 | src/shared/markdown.hidden.test.ts (jest) | same |
| md-beads | w3dev33/beads-task-issue-tracker | markdown-it 14.1.0 -> 15.0.3 | tests/markdown.hidden.test.ts | same |
| md-gisto | Gisto/Gisto | markdown-it 14.2.0 -> 15.0.3 | src/lib/markdown.hidden.test.ts | same (inside createMarkdown) |
| i18-sora | Koimsurai/sora-to-ki | i18next 26.4.0 -> 27.2.10 (returnEmptyString default false) | src/i18n/label.hidden.test.ts | returnEmptyString: true in createI18n |

Excluded candidates (with reason):
- City-of-Helsinki/kukkuu-ui: the code's key 'cms:archiveSearch.noResultsText' resolves to the raw key in both versions (namespace not loaded), so the empty string is never reached.
- Eugenech1988/react-flow-nodes: next-i18next client provider gets no config; the fix belongs in a server-only async provider that cannot be rendered in a test without re-implementing it.
- chairemobilite/evolution: depends on workspace packages from a git submodule (chaire-lib-*), not installable from a shallow clone.
- ReCoded-Org/pebble-work-capstone-project: on i18next 21, not 26.
- abutkeev/audiobooks: sets returnEmptyString explicitly, so unaffected.
- Neosku/aviutl2-catalog: no test runner.
- i18next uppercase-code and createInstance+plugin changes: no real consumer found that relies on the old behaviour.
