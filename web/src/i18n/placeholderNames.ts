/**
 * Localized humorous placeholder identities for the student sign-in form.
 *
 * Supplies classroom-safe pun names in Spanish, English, and French so the first/last name
 * inputs display playful examples without ever suggesting real personal data.
 */

import type { SupportedLang } from "../domain/types";

/** Pair of first and last name used as an example placeholder in the session modal. */
export interface PlaceholderIdentity {
  readonly firstName: string;
  readonly lastName: string;
}

/**
 * Thirty classroom-safe humorous pun names per supported language for randomized
 * first-name and last-name input placeholders.
 */
export const PLACEHOLDER_NAMES: Readonly<Record<SupportedLang, readonly PlaceholderIdentity[]>> = {
  es: [
    { firstName: "Esther", lastName: "Colero" },
    { firstName: "Aitor", lastName: "Tilla" },
    { firstName: "Lola", lastName: "Mento" },
    { firstName: "Zoila", lastName: "Guerra" },
    { firstName: "Aitor", lastName: "Mentas" },
    { firstName: "Ernesto", lastName: "Tirado" },
    { firstName: "Ana", lastName: "Crónica" },
    { firstName: "Susana", lastName: "Torio" },
    { firstName: "Helen", lastName: "Chufe" },
    { firstName: "Armando", lastName: "Bronca" },
    { firstName: "Elba", lastName: "Lazo" },
    { firstName: "Enrique", lastName: "Cido" },
    { firstName: "Esteban", lastName: "Dido" },
    { firstName: "Luz", lastName: "Cuesta" },
    { firstName: "Marcia", lastName: "Ana" },
    { firstName: "Zacaría", lastName: "Flores" },
    { firstName: "Dolores", lastName: "Fuertes" },
    { firstName: "Elena", lastName: "Nito" },
    { firstName: "Inés", lastName: "Queleto" },
    { firstName: "Elsa", lastName: "Pato" },
    { firstName: "Tomás", lastName: "Turón" },
    { firstName: "Armando", lastName: "Paredes" },
    { firstName: "Mario", lastName: "Neta" },
    { firstName: "Alberto", lastName: "Mate" },
    { firstName: "Elsa", lastName: "Bor" },
    { firstName: "Luz", lastName: "Rojas" },
    { firstName: "Paco", lastName: "Mer" },
    { firstName: "Leo", lastName: "Pardo" },
    { firstName: "Eva", lastName: "Fina" },
    { firstName: "Sol", lastName: "Dado" },
  ],
  en: [
    { firstName: "Hugo", lastName: "First" },
    { firstName: "Justin", lastName: "Case" },
    { firstName: "Anita", lastName: "Job" },
    { firstName: "Barry", lastName: "Cade" },
    { firstName: "Chris P.", lastName: "Bacon" },
    { firstName: "Paige", lastName: "Turner" },
    { firstName: "Robyn", lastName: "Banks" },
    { firstName: "Stan", lastName: "Dupp" },
    { firstName: "Sue", lastName: "Flay" },
    { firstName: "Tim", lastName: "Burr" },
    { firstName: "Will", lastName: "Power" },
    { firstName: "Al", lastName: "Gebra" },
    { firstName: "Barb", lastName: "Dwyer" },
    { firstName: "Bill", lastName: "Board" },
    { firstName: "Carrie", lastName: "Oakey" },
    { firstName: "Dinah", lastName: "Mite" },
    { firstName: "Earl E.", lastName: "Bird" },
    { firstName: "Frank", lastName: "Furter" },
    { firstName: "Gail", lastName: "Force" },
    { firstName: "Hazel", lastName: "Nutt" },
    { firstName: "Holly", lastName: "Wood" },
    { firstName: "Joe", lastName: "King" },
    { firstName: "Justin", lastName: "Time" },
    { firstName: "Lee", lastName: "King" },
    { firstName: "Marsha", lastName: "Mellow" },
    { firstName: "Mona", lastName: "Lott" },
    { firstName: "Noah", lastName: "Lott" },
    { firstName: "Otto", lastName: "Graph" },
    { firstName: "Penny", lastName: "Lane" },
    { firstName: "Terry", lastName: "Aki" },
  ],
  fr: [
    { firstName: "Alain", lastName: "Proviste" },
    { firstName: "Jean", lastName: "Aymar" },
    { firstName: "Eva", lastName: "Nouie" },
    { firstName: "Lara", lastName: "Menepàs" },
    { firstName: "Sébastien", lastName: "C'estbien" },
    { firstName: "Alex", lastName: "Térieur" },
    { firstName: "Alain", lastName: "Térieur" },
    { firstName: "Sarah", lastName: "Croche" },
    { firstName: "Guy", lastName: "Tarre" },
    { firstName: "Ella", lastName: "Danse" },
    { firstName: "Otto", lastName: "Graf" },
    { firstName: "Paul", lastName: "Ochon" },
    { firstName: "Sam", lastName: "Suffit" },
    { firstName: "Claire", lastName: "Voyant" },
    { firstName: "Gilles", lastName: "Dejaune" },
    { firstName: "Luc", lastName: "Ratif" },
    { firstName: "Marc", lastName: "Assin" },
    { firstName: "Maud", lastName: "Zarella" },
    { firstName: "Mélanie", lastName: "Zette" },
    { firstName: "Mehdi", lastName: "Cament" },
    { firstName: "Olympe", lastName: "Ique" },
    { firstName: "Oussama", lastName: "Lairbien" },
    { firstName: "Pierre", lastName: "Quiroule" },
    { firstName: "Rémi", lastName: "Fasol" },
    { firstName: "Jean", lastName: "Bonneau" },
    { firstName: "Sacha", lastName: "Touille" },
    { firstName: "Sophie", lastName: "Stiquée" },
    { firstName: "Terry", lastName: "Ble" },
    { firstName: "Vincent", lastName: "Time" },
    { firstName: "Yvon", lastName: "Laville" },
  ],
};

/**
 * Picks a placeholder identity for `lang`, optionally excluding the previously shown
 * identity so consecutive refreshes always vary. Safely clamps non-finite or out-of-range
 * values returned by a custom `rng`.
 */
export function pickRandomPlaceholderName(
  lang: SupportedLang,
  rng: () => number = Math.random,
  exclude?: PlaceholderIdentity,
): PlaceholderIdentity {
  const list = PLACEHOLDER_NAMES[lang];
  const pool = exclude
    ? list.filter((item) => item.firstName !== exclude.firstName || item.lastName !== exclude.lastName)
    : list;
  const source = pool.length > 0 ? pool : list;
  const raw = rng();
  const normalized = Number.isFinite(raw) ? Math.min(0.9999999, Math.max(0, raw)) : 0;
  const idx = Math.floor(normalized * source.length);
  return source[idx] ?? list[0]!;
}
