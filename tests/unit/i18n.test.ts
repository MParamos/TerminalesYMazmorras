/**
 * Unit tests for `web/src/i18n/translations.ts` and `web/src/i18n/placeholderNames.ts`.
 *
 * Verifies 30 unique humorous placeholder names per language (ES/EN/FR) with exclusion
 * support, complete translation key parity across locales, URL query language detection
 * with safe fallback, and template variable interpolation.
 */

import { describe, expect, test } from "bun:test";
import type { SupportedLang } from "../../web/src/domain/types";
import {
  PLACEHOLDER_NAMES,
  pickRandomPlaceholderName,
} from "../../web/src/i18n/placeholderNames";
import {
  SUPPORTED_LANGS,
  TRANSLATIONS,
  detectInitialLang,
  t,
  type TranslationKey,
} from "../../web/src/i18n/translations";

const FORBIDDEN_GENERIC_NAMES = new Set([
  "Juan Pérez",
  "María García",
  "John Doe",
  "Jane Smith",
  "Jean Dupont",
]);

describe("i18n (translations y placeholderNames)", () => {
  test("cada idioma (es, en, fr) tiene exactamente 30 nombres ficticios humorísticos únicos", () => {
    for (const lang of SUPPORTED_LANGS) {
      const list = PLACEHOLDER_NAMES[lang];
      expect(list.length).toBe(30);

      const fullNames = new Set<string>();
      for (const item of list) {
        expect(item.firstName.trim().length).toBeGreaterThan(0);
        expect(item.lastName.trim().length).toBeGreaterThan(0);
        const full = `${item.firstName} ${item.lastName}`;
        expect(FORBIDDEN_GENERIC_NAMES.has(full)).toBe(false);
        expect(fullNames.has(full)).toBe(false);
        fullNames.add(full);
      }
      expect(fullNames.size).toBe(30);
    }
  });

  test("pickRandomPlaceholderName elige dentro del idioma indicado y respeta exclude", () => {
    const firstEs = pickRandomPlaceholderName("es", () => 0);
    expect(firstEs).toEqual(PLACEHOLDER_NAMES.es[0]!);

    const lastEn = pickRandomPlaceholderName("en", () => 0.9999);
    expect(lastEn).toEqual(PLACEHOLDER_NAMES.en[29]!);

    const excludedFr = PLACEHOLDER_NAMES.fr[0]!;
    const pickedFr = pickRandomPlaceholderName("fr", () => 0, excludedFr);
    expect(pickedFr).not.toEqual(excludedFr);
    expect(PLACEHOLDER_NAMES.fr).toContainEqual(pickedFr);
  });

  test("todas las claves de traducción existen y no están vacías en es, en y fr", () => {
    const esKeys = Object.keys(TRANSLATIONS.es) as TranslationKey[];
    for (const lang of SUPPORTED_LANGS as readonly SupportedLang[]) {
      const dict = TRANSLATIONS[lang];
      expect(Object.keys(dict).sort()).toEqual([...esKeys].sort());
      for (const key of esKeys) {
        expect(dict[key].trim().length, `Clave vacía ${lang}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  test("detectInitialLang lee ?lang=es|en|fr con fallback seguro a es", () => {
    expect(detectInitialLang("")).toBe("es");
    expect(detectInitialLang("?lang=en")).toBe("en");
    expect(detectInitialLang("?foo=1&lang=FR")).toBe("fr");
    expect(detectInitialLang("?lang=de")).toBe("es");
  });

  test("t() interpola variables y devuelve vm_hostname y zip_filename_prefix en los tres idiomas", () => {
    expect(t("es", "placeholder_example", { value: "Aitor" })).toBe("Ej.: Aitor");
    expect(t("en", "placeholder_example", { value: "Justin" })).toBe("e.g. Justin");
    expect(t("fr", "placeholder_example", { value: "Alain" })).toBe("Ex. : Alain");
    expect(t("en", "status_restoring_pct", { pct: 75 })).toBe("Restoring save (75%)...");
    expect(t("es", "vm_hostname")).toBe("simulador");
    expect(t("en", "vm_hostname")).toBe("simulator");
    expect(t("fr", "vm_hostname")).toBe("simulateur");
    expect(t("es", "zip_filename_prefix")).toBe("Terminales_Y_Mazmorras");
    expect(t("en", "zip_filename_prefix")).toBe("Dungeons_And_Terminals");
    expect(t("fr", "zip_filename_prefix")).toBe("Donjons_Et_Terminaux");
    expect(t("es", "footer_cookies_notice")).toContain("Umami");
    expect(t("en", "footer_cookies_notice")).toContain("Umami");
    expect(t("fr", "footer_cookies_notice")).toContain("Umami");
    expect(t("es", "footer_contact_prompt")).toContain("dudas");
    expect(t("en", "footer_contact_prompt")).toContain("questions");
    expect(t("fr", "footer_contact_prompt")).toContain("questions");
  });
});
