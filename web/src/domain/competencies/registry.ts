/**
 * Central registry of curriculum competency frameworks available to the batch corrector.
 */
import { DIG_4ESO_ANDALUCIA_FRAMEWORK } from "./frameworks/dig4EsoAndalucia";
import type { CompetencyFramework } from "./types";

/**
 * Registered competency grading frameworks in selector display order.
 *
 * To add a new course or regional curriculum in the future:
 * 1. Create a declarative framework file under `frameworks/<newCourse>.ts`.
 * 2. Append the exported constant to this `COMPETENCY_FRAMEWORKS` array.
 */
export const COMPETENCY_FRAMEWORKS: readonly CompetencyFramework[] = [
  DIG_4ESO_ANDALUCIA_FRAMEWORK,
];

/**
 * Looks up a registered competency framework by its stable `id`, returning `null`
 * when `id` is empty or does not match any registered framework.
 */
export function getCompetencyFrameworkById(id: string | null | undefined): CompetencyFramework | null {
  if (!id) return null;
  return COMPETENCY_FRAMEWORKS.find((fw) => fw.id === id) ?? null;
}
