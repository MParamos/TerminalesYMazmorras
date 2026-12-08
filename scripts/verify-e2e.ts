import { withE2eEnvironment, type E2eSpec } from "./e2e/helpers";
import { uiI18nFooterSpec } from "./e2e/ui-i18n-footer.e2e";
import { hardModeLifecycleSpec } from "./e2e/hard-mode-lifecycle.e2e";
import { hardModeResumeSpec } from "./e2e/hard-mode-resume.e2e";
import { easyModeVictoryAndResumeSpec } from "./e2e/easy-mode-victory-and-resume.e2e";
import { correctorSpec } from "./e2e/corrector.e2e";

const ALL_SPECS: readonly E2eSpec[] = [
  uiI18nFooterSpec,
  hardModeLifecycleSpec,
  hardModeResumeSpec,
  easyModeVictoryAndResumeSpec,
  correctorSpec,
];

async function main(): Promise<void> {
  const filters = process.argv.slice(2).map((arg) => arg.trim().toLowerCase()).filter(Boolean);
  const selectedSpecs =
    filters.length === 0
      ? ALL_SPECS
      : ALL_SPECS.filter((spec) => filters.some((filter) => spec.name.toLowerCase().includes(filter)));

  if (selectedSpecs.length === 0) {
    const available = ALL_SPECS.map((s) => s.name).join(", ");
    throw new Error(`Ninguna spec E2E coincide con [${filters.join(", ")}]. Disponibles: ${available}`);
  }

  await withE2eEnvironment(async (env) => {
    for (const spec of selectedSpecs) {
      await spec.run(env);
    }
  });

  console.log(
    `[E2E] TODAS LAS ASERCIONES SUPERADAS (${selectedSpecs.length}/${ALL_SPECS.length} specs, 0 errores, 0 fugas de privacidad).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
