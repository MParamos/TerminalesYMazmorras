/**
 * @file Shared Playwright E2E test harness.
 *
 * Provides a local Bun HTTP server mimicking production subpath routing and
 * security headers (or targets an external `E2E_TARGET_URL`), launches headless
 * Chromium, and wraps every test page with strict zero-error, zero-4xx/5xx,
 * and zero-PII-leak assertions.
 */

import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import type { Browser, Page, Response } from "playwright-core";
import { chromium } from "playwright-core";

export const PROJECT_ROOT = resolve(import.meta.dir, "../..");
export const DIST_DIR = join(PROJECT_ROOT, "dist");
export const MPARAMOS_MAIN_DIR = resolve(PROJECT_ROOT, "../Main");
/** Production subpath prefix simulated by the local static E2E server. */
export const SUBPATH = "/docencia/4eso/digitalizacion/sistemas-operativos/terminales-y-mazmorras";

const CHROMIUM_CANDIDATES = [
  process.env.CHROMIUM_PATH,
  "/home/mparamos/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
].filter((p): p is string => Boolean(p));

const MIME_MAP: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".bin": "application/octet-stream",
  ".gz": "application/gzip",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
};

/** Mirrors the production Nginx CSP snippet (`docker/snippets/security-headers.conf`). */
const CSP_HEADER =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://stats.miguelparamos.es; worker-src 'self' blob:; media-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://stats.miguelparamos.es; object-src 'none'; frame-ancestors 'self'; base-uri 'self'";

/** Type-narrowing E2E assertion helper. */
export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`E2E ASSERTION FAILED: ${message}`);
  }
}

/** Per-page telemetry collected by `withTrackedPage` to enforce zero-error invariants. */
export interface E2eTracker {
  readonly consoleErrors: string[];
  readonly pageErrors: string[];
  readonly piiLeakRequests: string[];
  readonly failedRequests: string[];
  readonly responses: Response[];
}

/** Active E2E test environment passed to each specification. */
export interface E2eEnvironment {
  readonly browser: Browser;
  readonly baseUrl: string;
  readonly tempDownloadDir: string;
  withTrackedPage(
    run: (page: Page, tracker: E2eTracker) => Promise<void>,
    options?: { readonly assertNoPii?: RegExp },
  ): Promise<void>;
}

/** Contract implemented by every standalone or runner-invoked E2E spec. */
export interface E2eSpec {
  readonly name: string;
  readonly run: (env: E2eEnvironment) => Promise<void>;
}

/**
 * Provisions the local static server (unless `E2E_TARGET_URL` is set), a temp
 * download directory, and a headless Chromium browser, tearing everything down
 * reliably in a `finally` block.
 */
export async function withE2eEnvironment(fn: (env: E2eEnvironment) => Promise<void>): Promise<void> {
  const executablePath = CHROMIUM_CANDIDATES.find((p) => existsSync(p));
  assert(executablePath, "No se encontró un binario de Chromium para ejecutar las pruebas E2E.");

  const externalTargetUrl = process.env.E2E_TARGET_URL?.trim();
  const server = externalTargetUrl
    ? null
    : Bun.serve({
        port: 0,
        hostname: "127.0.0.1",
        fetch(req) {
          const url = new URL(req.url);
          if (url.pathname === SUBPATH) {
            return new Response(null, { status: 301, headers: { Location: `${SUBPATH}/` } });
          }
          if (url.pathname.startsWith(`${SUBPATH}/`)) {
            let rel = url.pathname.slice(`${SUBPATH}/`.length);
            if (!rel || rel.endsWith("/")) rel += "index.html";
            else if (rel === "corrector") rel = "corrector.html";
            const filePath = resolve(DIST_DIR, rel);
            if (!filePath.startsWith(DIST_DIR) || !existsSync(filePath)) {
              return new Response("Not Found", { status: 404 });
            }
            const mime = MIME_MAP[extname(filePath)] || "application/octet-stream";
            return new Response(Bun.file(filePath), {
              headers: {
                "Content-Type": mime,
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
                "Content-Security-Policy": CSP_HEADER,
              },
            });
          }
          if (url.pathname.startsWith("/video/") || url.pathname.startsWith("/img/")) {
            const decoded = decodeURIComponent(url.pathname.slice(1));
            const filePath = resolve(MPARAMOS_MAIN_DIR, decoded);
            if (filePath.startsWith(MPARAMOS_MAIN_DIR) && existsSync(filePath)) {
              const mime = MIME_MAP[extname(filePath)] || "application/octet-stream";
              return new Response(Bun.file(filePath), { headers: { "Content-Type": mime } });
            }
            return new Response(null, { status: 204 });
          }
          return new Response("Not Found", { status: 404 });
        },
      });

  const baseUrl = externalTargetUrl || `http://127.0.0.1:${server!.port}${SUBPATH}/`;
  const tempDownloadDir = mkdtempSync(join(tmpdir(), "terminales-e2e-"));
  const launchArgs: string[] = [];
  if (process.env.E2E_HOST_RESOLVER_RULES) {
    launchArgs.push(`--host-resolver-rules=${process.env.E2E_HOST_RESOLVER_RULES}`);
  }
  const browser = await chromium.launch({ executablePath, headless: true, args: launchArgs });

  const env: E2eEnvironment = {
    browser,
    baseUrl,
    tempDownloadDir,
    async withTrackedPage(run, options = {}) {
      const ctx = await browser.newContext({ acceptDownloads: true });
      const page = await ctx.newPage();
      const tracker: E2eTracker = {
        consoleErrors: [],
        pageErrors: [],
        piiLeakRequests: [],
        failedRequests: [],
        responses: [],
      };
      page.on("console", (msg) => {
        if (msg.type() === "error") tracker.consoleErrors.push(msg.text());
      });
      page.on("pageerror", (err) => tracker.pageErrors.push(err.message));
      page.on("request", (req) => {
        if (req.url().startsWith("https://stats.miguelparamos.es/")) return;
        const payload = `${req.url()} ${req.postData() ?? ""}`;
        const piiMatch = options.assertNoPii ? options.assertNoPii.test(payload) : false;
        if (piiMatch || req.method() !== "GET") {
          tracker.piiLeakRequests.push(`${req.method()} ${req.url()}`);
        }
      });
      page.on("response", (res) => {
        tracker.responses.push(res);
        if (res.status() >= 400) {
          tracker.failedRequests.push(`${res.status()} ${res.url()}`);
        }
      });

      try {
        await run(page, tracker);
        assert(
          tracker.piiLeakRequests.length === 0,
          `Fuga de PII o método no-GET detectado: ${tracker.piiLeakRequests.join(", ")}`,
        );
        assert(tracker.failedRequests.length === 0, `Peticiones HTTP fallidas: ${tracker.failedRequests.join(", ")}`);
        assert(
          tracker.consoleErrors.length === 0,
          `Errores en consola del navegador: ${tracker.consoleErrors.join(" | ")}`,
        );
        assert(
          tracker.pageErrors.length === 0,
          `Excepciones no capturadas en página: ${tracker.pageErrors.join(" | ")}`,
        );
      } finally {
        await ctx.close();
      }
    },
  };

  try {
    await fn(env);
  } finally {
    await browser.close();
    server?.stop(true);
    rmSync(tempDownloadDir, { recursive: true, force: true });
  }
}

/** Convenience wrapper allowing an individual `*.e2e.ts` file to run standalone via Bun. */
export async function runStandaloneSpec(spec: E2eSpec): Promise<void> {
  await withE2eEnvironment(async (env) => {
    await spec.run(env);
  });
}
