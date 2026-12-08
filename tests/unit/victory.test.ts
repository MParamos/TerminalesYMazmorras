/**
 * Unit tests for victory completion checks (`progressChecklist.ts`), localized victory
 * messages (`translations.ts`), and graceful headless degradation of `playVictoryFanfare`.
 */

import { describe, expect, test } from "bun:test";
import { isChecklistComplete } from "../../web/src/domain/progressChecklist";
import { t, TRANSLATIONS } from "../../web/src/i18n/translations";
import { playVictoryFanfare } from "../../web/src/ui/victoryFanfare";

describe("Modal de victoria y fanfarria heroica", () => {
  test("isChecklistComplete devuelve true solo cuando todos los hitos están completados", () => {
    expect(isChecklistComplete([])).toBe(false);
    expect(
      isChecklistComplete([
        { id: "easy_trampa", done: true },
        { id: "easy_refugio", done: false },
      ]),
    ).toBe(false);
    expect(
      isChecklistComplete([
        { id: "easy_trampa", done: true },
        { id: "easy_refugio", done: true },
      ]),
    ).toBe(true);
  });

  test("las traducciones de victoria interpolan nombre, título y modo en es, en y fr", () => {
    for (const lang of ["es", "en", "fr"] as const) {
      const msg = t(lang, "victory_message", {
        name: "Lola Mento",
        title: TRANSLATIONS[lang].app_title,
        difficulty: TRANSLATIONS[lang].difficulty_hard_title,
      });
      expect(msg).toContain("Lola Mento");
      expect(msg).toContain(TRANSLATIONS[lang].app_title);
      expect(msg).toContain(TRANSLATIONS[lang].difficulty_hard_title);
    }
  });

  test("playVictoryFanfare degrada de forma segura sin AudioContext (entorno sin navegador)", () => {
    expect(playVictoryFanfare()).toBe(false);
  });
});
