import { it } from "vite-plus/test";
// MorphAPI cross-version gate probe: every translation key of the project, in every locale, through the project's own
// i18n factory (the module that initialises i18next).
import * as fs from "node:fs";
import * as path from "node:path";
import { createI18n, loadLocale } from "./start-i18n";
const flat = (o: any, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, p + k + ".") : [p + k]));
it("gate probe", async () => {
  const dir = path.resolve(__dirname, "../locales");
  const lngs = fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, "common.json")));
  const keys = [...new Set(lngs.flatMap((l) => flat(JSON.parse(fs.readFileSync(path.join(dir, l, "common.json"), "utf8")))))];
  const out: Record<string, string> = {};
  for (const l of lngs) { await loadLocale(l as any); const i = createI18n(l as any); for (const k of keys) out[l + " :: " + k] = String(i.t(k, { returnObjects: false } as any)); }
  fs.writeFileSync(process.env.GATE_OUT as string, JSON.stringify(out));
});
