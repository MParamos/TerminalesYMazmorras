export const APP_CONFIG = {
  title: "Terminales y Mazmorras",
  subtitle: "Aventura interactiva en terminal POSIX · 4º ESO Digitalización",
  authorName: "Miguel Páramos",
  authorUrl: "https://www.miguelparamos.com",
  copyrightYear: 2026,
  licenseName: "GNU GPLv3",
  licenseUrl: "https://www.gnu.org/licenses/gpl-3.0.html",
  repoUrl: "https://github.com/MParamos/TerminalesYMazmorras",
  bgVideoUrl: "/video/fondowebcomprimido.mp4",
  logoUrl: "/img/mparamos%20logo%20vectorial.svg",
  assets: {
    v86Wasm: "./assets/v86/v86.wasm",
    seabios: "./assets/v86/seabios.bin",
    vgabios: "./assets/v86/vgabios.bin",
    initialStateGz: "./assets/vm/initial_state.bin.gz",
    alpinePackagesTxt: "./ALPINE_PACKAGES.txt",
    thirdPartyLicenses: "./THIRD_PARTY_LICENSES.md",
  },
} as const;

export function resolveRelativeAsset(relativePath: string): string {
  return new URL(relativePath, document.baseURI).toString();
}
