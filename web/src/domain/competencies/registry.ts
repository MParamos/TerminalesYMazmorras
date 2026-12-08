import { DIG_4ESO_ANDALUCIA_FRAMEWORK } from "./frameworks/dig4EsoAndalucia";
import type { CompetencyFramework } from "./types";

/**
 * Registro central de marcos de corrección competencial disponibles.
 *
 * Para añadir un nuevo curso o comunidad autónoma en el futuro:
 * 1. Crear un archivo declarativo en `frameworks/<nuevoCurso>.ts`.
 * 2. Añadir la constante a este array `COMPETENCY_FRAMEWORKS`.
 */
export const COMPETENCY_FRAMEWORKS: readonly CompetencyFramework[] = [
  DIG_4ESO_ANDALUCIA_FRAMEWORK,
];

export function getCompetencyFrameworkById(id: string | null | undefined): CompetencyFramework | null {
  if (!id) return null;
  return COMPETENCY_FRAMEWORKS.find((fw) => fw.id === id) ?? null;
}
