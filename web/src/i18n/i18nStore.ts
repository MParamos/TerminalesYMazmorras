/**
 * In-memory reactive internationalization store for the simulator and batch grader UIs.
 *
 * Manages the active `SupportedLang` (`es` | `en` | `fr`) strictly in RAM (no `localStorage`
 * or cookies), synchronizes the `?lang=` URL query parameter, and updates declarative
 * `[data-i18n*]` DOM attributes and language flag buttons on change.
 */

import type { SupportedLang } from "../domain/types";
import { detectInitialLang, isSupportedLang, t, type TranslationKey } from "./translations";

/** Subscriber callback invoked whenever the active UI language changes. */
export type LangChangeListener = (lang: SupportedLang) => void;

/** Optional customization hooks for `I18nStore`. */
export interface I18nStoreOptions {
  /** Custom resolver for `document.title` (used e.g. by the `/corrector` page). */
  readonly pageTitle?: (lang: SupportedLang) => string;
}

/**
 * In-memory language store (no `localStorage` or cookies), synchronized with
 * `?lang=es|en|fr` matching the conventions of www.miguelparamos.com.
 */
export class I18nStore {
  private currentLang: SupportedLang;
  private readonly listeners = new Set<LangChangeListener>();
  private readonly pageTitleResolver?: (lang: SupportedLang) => string;

  constructor(
    initialSearch = typeof window !== "undefined" ? window.location.search : "",
    options?: I18nStoreOptions,
  ) {
    this.currentLang = detectInitialLang(initialSearch);
    this.pageTitleResolver = options?.pageTitle;
  }

  /** Returns the currently active UI language. */
  getLang(): SupportedLang {
    return this.currentLang;
  }

  /** Resolves a simulator translation key in the active language with optional `{var}` interpolation. */
  t(key: TranslationKey, vars?: Record<string, string | number>): string {
    return t(this.currentLang, key, vars);
  }

  /** Updates the active language, refreshes declarative DOM bindings, and notifies all subscribers. */
  setLang(lang: SupportedLang, syncUrl = true): void {
    this.currentLang = lang;
    this.applyToDocument(syncUrl);
    for (const listener of [...this.listeners]) {
      listener(lang);
    }
  }

  /** Subscribes to language changes and returns an unsubscribe callback. */
  subscribe(listener: LangChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Translates all `[data-i18n]`, `[data-i18n-html]`, and `[data-i18n-aria-label]` nodes,
   * updates `<html lang>` and `document.title`, optionally syncs `?lang=` via `replaceState`,
   * and toggles the active state on `.flag-btn[data-lang]` buttons.
   */
  applyToDocument(syncUrl = false): void {
    if (typeof document === "undefined") return;

    document.documentElement.lang = this.currentLang;
    document.title = this.pageTitleResolver
      ? this.pageTitleResolver(this.currentLang)
      : this.t("page_title");

    if (syncUrl && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("lang", this.currentLang);
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }

    document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => {
      const key = el.dataset.i18n as TranslationKey | undefined;
      if (key) el.textContent = this.t(key);
    });

    document.querySelectorAll<HTMLElement>("[data-i18n-html]").forEach((el) => {
      const key = el.dataset.i18nHtml as TranslationKey | undefined;
      if (key) el.innerHTML = this.t(key);
    });

    document.querySelectorAll<HTMLElement>("[data-i18n-aria-label]").forEach((el) => {
      const key = el.dataset.i18nAriaLabel as TranslationKey | undefined;
      if (key) el.setAttribute("aria-label", this.t(key));
    });

    document.querySelectorAll<HTMLButtonElement>(".flag-btn[data-lang]").forEach((btn) => {
      const btnLang = btn.dataset.lang;
      const active = btnLang === this.currentLang;
      btn.classList.toggle("active", active);
      btn.classList.toggle("is-dimmed", !active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  /** Binds click handlers on all `.flag-btn[data-lang]` buttons within `container`. */
  bindFlagButtons(container: ParentNode): void {
    container.querySelectorAll<HTMLButtonElement>(".flag-btn[data-lang]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const lang = btn.dataset.lang;
        if (isSupportedLang(lang)) {
          this.setLang(lang, true);
        }
      });
    });
  }
}

/** Renders the accessible ES/EN/FR flag-button selector markup for headers, modals, and footers. */
export function renderFlagSelectorHtml(ariaLabel: string): string {
  return `
    <div class="lang-selector" role="group" data-i18n-aria-label="lang_selector_aria" aria-label="${ariaLabel}">
      <button type="button" class="flag-btn flag-es" data-lang="es" title="Español" aria-label="Español"></button>
      <button type="button" class="flag-btn flag-en" data-lang="en" title="English / USA" aria-label="English"></button>
      <button type="button" class="flag-btn flag-fr" data-lang="fr" title="Français" aria-label="Français"></button>
    </div>
  `;
}
