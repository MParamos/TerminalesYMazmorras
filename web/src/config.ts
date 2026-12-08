/**
 * Application-wide configuration, project metadata, and static asset URL resolution.
 *
 * Asset paths default to relative local paths for development and can be overridden
 * at build time via the injected `__BUILD_ASSETS__` global (e.g., content-hashed filenames).
 */

/** Paths to static runtime assets required by the web shell and v86 emulator. */
export interface BuiltAssetPaths {
  readonly headerLogo: string;
  readonly v86Wasm: string;
  readonly seabios: string;
  readonly vgabios: string;
  readonly initialStateGz: string;
  readonly alpinePackagesTxt: string;
  readonly thirdPartyLicenses: string;
}

/** Optional build-time asset map injected by the bundler to override `DEFAULT_ASSETS`. */
declare const __BUILD_ASSETS__: Partial<BuiltAssetPaths> | undefined;

const DEFAULT_ASSETS: BuiltAssetPaths = {
  headerLogo: "./assets/logo-terminales-mazmorras.svg",
  v86Wasm: "./assets/v86/v86.wasm",
  seabios: "./assets/v86/seabios.bin",
  vgabios: "./assets/v86/vgabios.bin",
  initialStateGz: "./assets/vm/initial_state.bin.gz",
  alpinePackagesTxt: "./ALPINE_PACKAGES.txt",
  thirdPartyLicenses: "./THIRD_PARTY_LICENSES.md",
};

const RESOLVED_ASSETS: BuiltAssetPaths =
  typeof __BUILD_ASSETS__ !== "undefined" && __BUILD_ASSETS__
    ? { ...DEFAULT_ASSETS, ...__BUILD_ASSETS__ }
    : DEFAULT_ASSETS;

/** Static branding, authorship, licensing, and resolved runtime asset configuration. */
export const APP_CONFIG = {
  title: "Terminales y Mazmorras",
  subtitle: "Aventura interactiva en terminal POSIX · 4º ESO Digitalización",
  authorName: "Miguel Páramos",
  authorUrl: "https://www.miguelparamos.com",
  copyrightYear: 2026,
  licenseName: "GNU GPLv3",
  licenseUrl: "https://www.gnu.org/licenses/gpl-3.0.html",
  licenses: {
    gplv3: "https://www.gnu.org/licenses/gpl-3.0.html",
    gplv2: "https://www.gnu.org/licenses/old-licenses/gpl-2.0.html",
    bsd2Clause: "https://opensource.org/license/bsd-2-clause",
    mit: "https://opensource.org/license/mit",
  },
  repoUrl: "https://github.com/MParamos/TerminalesYMazmorras",
  contactEmail: "hola@miguelparamos.com",
  bgVideoUrl: "/video/fondowebcomprimido.mp4",
  logoUrl: "/img/mparamos%20logo%20vectorial.svg",
  assets: RESOLVED_ASSETS,
} as const;

/**
 * Resolves an asset path against `document.baseURI` so assets load reliably
 * regardless of whether the app is hosted at a domain root or a nested subpath.
 */
export function resolveRelativeAsset(relativePath: string): string {
  return new URL(relativePath, document.baseURI).toString();
}
