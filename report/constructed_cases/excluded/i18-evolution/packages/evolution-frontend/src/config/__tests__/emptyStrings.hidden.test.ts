// jest globals
// HIDDEN JUDGE TEST (MorphAPI Semester 2, pre-registered 2026-11-29). i18next 26 -> 27 case (returnEmptyString).
// Behaviour must stay as with i18next 26: texts the survey operator left empty ('' in locales/*) render as nothing.
// Uses the project's own i18n instance (src/config/i18n.config.ts) and the same key lists the components pass to t():
// Survey.tsx footer, ConsentAndStartForm AgreementText, AuthPage WhyLoginInfo.
import i18n from '../i18n.config';
const KEYS: string[][] = [
    ['survey:footer', 'main:footer'],
    ['survey:homepage:AgreementText', 'main:AgreementText'],
    ['survey:auth:WhyLoginInfo', 'auth:WhyLoginInfo']
];
describe('operator-blank texts stay blank (i18next 26 behaviour)', () => {
    test('T1: en and fr blank texts render as empty strings', async () => {
        for (const lng of ['en', 'fr']) {
            await i18n.changeLanguage(lng);
            for (const k of KEYS) expect(i18n.t(k)).toBe('');
        }
    });
    test('T2 (control): a normal text is still translated', async () => {
        await i18n.changeLanguage('en');
        expect(i18n.t('main:ok')).not.toBe('');
        expect(i18n.t('main:ok')).not.toBe('ok');
    });
});
