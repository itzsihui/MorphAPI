import { describe, expect, it } from 'vite-plus/test';
// HIDDEN JUDGE TEST (MorphAPI Semester 2, pre-registered 2026-11-29). i18next 26 -> 27 case (returnEmptyString).
// Behaviour must stay as with i18next 26: English leaves the "thinking" label blank on purpose (the component renders
// `{t('thinking.label') && <span className="mo-label">…}`), other languages show "Moments". Uses the project's own
// per-render factory createI18n() and its real locale files.
import { createI18n, loadLocale } from './start-i18n';
describe('thinking label (i18next 26 behaviour)', () => {
  it('T1: English thinking.label stays empty', async () => {
    await loadLocale('en');
    const i18n = createI18n('en');
    expect(i18n.t('thinking.label')).toBe('');
  });
  it('T2 (control): other languages and the English title are unchanged', async () => {
    await loadLocale('en'); await loadLocale('ja');
    expect(createI18n('ja').t('thinking.label')).toBe('Moments');
    expect(createI18n('en').t('thinking.title')).toBe('Murmurs');
  });
});
