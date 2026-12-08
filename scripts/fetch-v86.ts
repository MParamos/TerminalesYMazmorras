/**
 * @file Downloads and cryptographically verifies pinned v86 emulator binaries
 * and BIOS images into `web/assets/v86/` without relying on npm.
 *
 * Integrity checks:
 * - v86 npm tarball (`v86-0.5.476.tgz`): verified against a pinned SHA-512 digest.
 * - SeaBIOS and VGABIOS ROMs: verified against their exact Git blob SHA-1 hashes.
 */

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const PROJECT_ROOT = resolve(import.meta.dir, "..");
const V86_OUT_DIR = join(PROJECT_ROOT, "web/assets/v86");

/** Pinned v86 release archive URL and expected base64-encoded SHA-512 integrity hash. */
const V86_TGZ_URL = "https://registry.npmjs.org/v86/-/v86-0.5.476.tgz";
const V86_TGZ_SHA512_BASE64 =
  "3mDiu+vYHfh+iVL7KS3xNvy3s6pVma2BeA7u4i6PH1BqTAtEeKdSVPGZ6n/dgJMUc6irh9Zu7G8aMcGy7FF1Nw==";

/** Upstream BIOS ROM binaries required by v86, pinned by Git blob SHA-1. */
const BIOS_FILES: ReadonlyArray<{ name: string; url: string; gitSha1: string }> = [
  {
    name: "seabios.bin",
    url: "https://raw.githubusercontent.com/copy/v86/master/bios/seabios.bin",
    gitSha1: "8c9ab8ffea3b4e4d5fbbbe63a43ceaf2dcb501c7",
  },
  {
    name: "vgabios.bin",
    url: "https://raw.githubusercontent.com/copy/v86/master/bios/vgabios.bin",
    gitSha1: "bd393e2b5edb10c04a822fb9e7c02b7cb4ffa6f5",
  },
];

/** Computes the Git object blob SHA-1 (`blob <len>\0<bytes>`) for checksum verification. */
function computeGitBlobSha1(bytes: Uint8Array): string {
  const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`);
  const hash = createHash("sha1");
  hash.update(header);
  hash.update(bytes);
  return hash.digest("hex");
}

/** Fetches a remote resource as raw bytes, throwing on non-2xx HTTP responses. */
async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Error descargando ${url}: HTTP ${res.status}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

/** Downloads, verifies, and extracts the v86 runtime artifacts and BIOS ROMs. */
async function main(): Promise<void> {
  mkdirSync(V86_OUT_DIR, { recursive: true });

  console.log("Descargando v86@0.5.476...");
  const tgzBytes = await fetchBytes(V86_TGZ_URL);
  const actualSha512 = createHash("sha512").update(tgzBytes).digest("base64");
  if (actualSha512 !== V86_TGZ_SHA512_BASE64) {
    throw new Error(`Integridad SHA-512 inválida para v86.tgz: ${actualSha512}`);
  }

  const tmpTgz = join(V86_OUT_DIR, ".v86-tmp.tgz");
  try {
    writeFileSync(tmpTgz, tgzBytes);
    const extract = spawnSync(
      "tar",
      [
        "-xzf",
        tmpTgz,
        "--strip-components=2",
        "-C",
        V86_OUT_DIR,
        "package/build/libv86.mjs",
        "package/build/libv86.js",
        "package/build/v86.wasm",
        "package/build/v86-fallback.wasm",
      ],
      { encoding: "utf8" },
    );
    if (extract.status !== 0) {
      throw new Error(`Error extrayendo v86: ${extract.stderr}`);
    }

    const extractDts = spawnSync(
      "tar",
      ["-xzf", tmpTgz, "--strip-components=1", "-C", V86_OUT_DIR, "package/v86.d.ts"],
      { encoding: "utf8" },
    );
    if (extractDts.status !== 0) {
      throw new Error(`Error extrayendo v86.d.ts: ${extractDts.stderr}`);
    }
  } finally {
    if (existsSync(tmpTgz)) {
      rmSync(tmpTgz, { force: true });
    }
  }

  for (const bios of BIOS_FILES) {
    console.log(`Descargando ${bios.name}...`);
    const bytes = await fetchBytes(bios.url);
    const actualBlobSha1 = computeGitBlobSha1(bytes);
    if (actualBlobSha1 !== bios.gitSha1) {
      throw new Error(`Checksum Git SHA-1 inválido para ${bios.name}: ${actualBlobSha1}`);
    }
    writeFileSync(join(V86_OUT_DIR, bios.name), bytes);
  }

  console.log(`Artefactos v86 listos y verificados en ${V86_OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
