import { describe, it, expect } from 'vitest';
// HIDDEN JUDGE TEST (MorphAPI Semester 2, pre-registered 2026-11-29). i18next 26 -> 27 case (returnEmptyString).
// Behaviour must stay as with i18next 26: an empty translation is shown as empty. Uses the project's OWN server i18n
// (exactly what src/shared/lib/i18n/server.ts does: createServerI18next(i18nConfig) from the project's config and
// locale files; server.ts itself imports Next's 'server-only' guard, which only resolves inside a Next build), which
// is what its pricing section renders: `{t('pricing.tiers.<id>.period') && <span>...}`.
import { createServerI18next } from 'next-i18next/server';
import i18nConfig from '@/shared/lib/i18n/config';
const { getT } = createServerI18next(i18nConfig);
describe('pricing tiers without a billing period stay blank (i18next 26 behaviour)', () => {
  it('T1: en and uk hobby/enterprise period are empty strings', async () => {
    for (const lng of ['en', 'uk']) {
      const { t } = await getT('marketing', { lng });
      expect(t('pricing.tiers.hobby.period')).toBe('');
      expect(t('pricing.tiers.enterprise.period')).toBe('');
    }
  });
  it('T2 (control): the pro tier keeps its period', async () => {
    expect((await getT('marketing', { lng: 'en' })).t('pricing.tiers.pro.period')).toBe('/mo');
    expect((await getT('marketing', { lng: 'uk' })).t('pricing.tiers.pro.period')).toBe('/міс');
  });
});
