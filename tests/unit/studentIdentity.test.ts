/**
 * Unit tests for `web/src/domain/studentIdentity.ts`.
 *
 * Verifies POSIX username derivation from student name and group, diacritic and symbol
 * normalization, 32-character truncation, and safe prefixing/fallback for reserved
 * system accounts, leading digits, and empty inputs.
 */

import { describe, expect, test } from "bun:test";
import { buildPosixUsername } from "../../web/src/domain/studentIdentity";

describe("studentIdentity (buildPosixUsername)", () => {
  test("construye usuario POSIX limpio a partir de nombre, apellidos y curso", () => {
    expect(
      buildPosixUsername({ firstName: "Aitor", lastName: "Tilla", group: "4º ESO B" }),
    ).toBe("aitor_tilla_4esob");

    expect(
      buildPosixUsername({ firstName: "Esther", lastName: "Colero", group: "4º ESO A" }),
    ).toBe("esther_colero_4esoa");

    expect(
      buildPosixUsername({ firstName: "Lola", lastName: "Mento", group: "" }),
    ).toBe("lola_mento");
  });

  test("normaliza tildes, eñes, símbolos y recorta a 32 caracteres POSIX", () => {
    const longUser = buildPosixUsername({
      firstName: "Zacaría Ángel",
      lastName: "Flores del Campo Peña",
      group: "4º ESO B",
    });
    expect(longUser.length).toBeLessThanOrEqual(32);
    expect(longUser).toMatch(/^[a-z_][a-z0-9_-]{0,31}$/);
    expect(longUser).not.toMatch(/[_-]$/);
    expect(longUser).toContain("zacaria");
  });

  test("protege contra cuentas reservadas del sistema y prefijos numéricos", () => {
    expect(buildPosixUsername({ firstName: "root", lastName: "", group: "" })).toBe("u_root");
    expect(buildPosixUsername({ firstName: "nobody", lastName: "", group: "" })).toBe("u_nobody");
    expect(buildPosixUsername({ firstName: "klogd", lastName: "", group: "" })).toBe("u_klogd");
    expect(buildPosixUsername({ firstName: "---", lastName: "abuild", group: "" })).toBe("u_abuild");
    expect(buildPosixUsername({ firstName: "42", lastName: "Bot", group: "" })).toBe("u_42_bot");
    expect(buildPosixUsername({ firstName: "   ", lastName: "!!!", group: "" })).toBe("aventurero");
  });
});
