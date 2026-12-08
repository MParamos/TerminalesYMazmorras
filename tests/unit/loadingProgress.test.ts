/**
 * Unit tests for `web/src/domain/loadingProgress.ts`.
 *
 * Verifies monotonic milestone progression up to 100% across `new`, `resume`, and `reset`
 * flows, milestone divider placement, sub-progress interpolation during ZIP transfer,
 * bounded trickle advancement below the next milestone ceiling, and percentage clamping.
 */

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  clampPercent,
  computeTricklePercent,
  getMilestoneMarkers,
  getSegmentCeiling,
  LOADING_FLOWS,
  resolveLoadingStep,
  type LoadingFlowMode,
} from "../../web/src/domain/loadingProgress";
import { SUPPORTED_LANGS, TRANSLATIONS } from "../../web/src/i18n/translations";

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...collectTsFiles(full));
    } else if (entry.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

describe("loadingProgress", () => {
  test("cada flujo (new, resume, reset) tiene hitos estrictamente crecientes hasta 100 %", () => {
    for (const mode of ["new", "resume", "reset"] as const satisfies readonly LoadingFlowMode[]) {
      const steps = LOADING_FLOWS[mode].milestones;
      expect(steps.length).toBeGreaterThanOrEqual(4);
      let prev = 0;
      for (const step of steps) {
        expect(step.percent).toBeGreaterThan(prev);
        expect(step.percent).toBeLessThanOrEqual(100);
        prev = step.percent;
      }
      expect(steps[steps.length - 1]?.percent).toBe(100);
    }
  });

  test("getMilestoneMarkers devuelve separadores estrictamente entre 0 y 100", () => {
    for (const mode of ["new", "resume", "reset"] as const) {
      const markers = getMilestoneMarkers(mode);
      expect(markers.length).toBeGreaterThanOrEqual(3);
      expect(markers.every((m) => m > 0 && m < 100)).toBe(true);
    }
  });

  test("resolveLoadingStep interpola el subprogreso de transferencia al restaurar un .zip", () => {
    expect(resolveLoadingStep("resume", "init")).toEqual({
      percent: 0,
      detailKey: "loading_step_init",
    });
    expect(resolveLoadingStep("resume", "transferring", 0).percent).toBe(50);
    expect(resolveLoadingStep("resume", "transferring", 50).percent).toBe(68);
    expect(resolveLoadingStep("resume", "transferring", 100).percent).toBe(85);
    expect(resolveLoadingStep("resume", "ready").percent).toBe(100);
  });

  test("getSegmentCeiling y computeTricklePercent avanzan sin cruzar el siguiente hito", () => {
    expect(getSegmentCeiling("new", "init")).toBe(14);
    expect(getSegmentCeiling("new", "booting")).toBe(71);
    expect(getSegmentCeiling("new", "user")).toBe(99);
    expect(getSegmentCeiling("new", "ready")).toBe(100);

    let p = 55;
    const ceiling = getSegmentCeiling("new", "booting");
    for (let i = 0; i < 40; i++) {
      const next = computeTricklePercent(p, ceiling);
      if (p < ceiling) {
        expect(next).toBeGreaterThan(p);
      } else {
        expect(next).toBe(ceiling);
      }
      expect(next).toBeLessThanOrEqual(ceiling);
      p = next;
    }
    expect(p).toBe(ceiling);
    expect(computeTricklePercent(ceiling, ceiling)).toBe(ceiling);
  });

  test("clampPercent acota valores fuera de rango y NaN", () => {
    expect(clampPercent(-10)).toBe(0);
    expect(clampPercent(150)).toBe(100);
    expect(clampPercent(Number.NaN)).toBe(0);
    expect(clampPercent(42.6)).toBe(43);
  });

  test("todas las claves de LOADING_FLOWS existen en ES/EN/FR y domain/ no importa i18n/ ni ui/", () => {
    for (const lang of SUPPORTED_LANGS) {
      const dict = TRANSLATIONS[lang];
      expect(dict.loading_step_init.length).toBeGreaterThan(0);
      for (const mode of ["new", "resume", "reset"] as const) {
        expect(dict[LOADING_FLOWS[mode].titleKey].length).toBeGreaterThan(0);
        for (const step of LOADING_FLOWS[mode].milestones) {
          expect(dict[step.detailKey].length).toBeGreaterThan(0);
        }
      }
    }

    const domainRoot = join(import.meta.dir, "../../web/src/domain");
    for (const file of collectTsFiles(domainRoot)) {
      const src = readFileSync(file, "utf8");
      expect(src).not.toMatch(/from\s+["'](?:\.\.\/)+(?:i18n|ui|corrector|vm|terminal|audit|session)\//);
    }
  });
});
