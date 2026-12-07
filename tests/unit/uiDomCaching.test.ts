import { describe, expect, test } from "bun:test";
import type { MilestoneStatus, ProgressSnapshot } from "../../web/src/domain/types";
import { I18nStore } from "../../web/src/i18n/i18nStore";
import { mountMapModal } from "../../web/src/ui/mapModal";
import { mountProgressPanel } from "../../web/src/ui/progressPanel";

function makeMilestones(partial: Partial<MilestoneStatus> = {}): MilestoneStatus {
  return {
    capillaVisible: false,
    bovedaVisible: false,
    notaVisible: false,
    estatuaDestruida: false,
    monstruoDerrotado: false,
    orbe2Creado: false,
    orbe3Creado: false,
    pocionCopiada: false,
    tamborEliminado: false,
    magoOscuro: false,
    fosoFin: false,
    armaduraCreada: false,
    portalCamara: false,
    portalGrieta: false,
    firmaBiblioteca: false,
    firmaLaboratorio: false,
    firmaFoso: false,
    haraposRecogidos: false,
    pinguinoAlimentado: false,
    vidrioBendecido: false,
    robotEnsamblado: false,
    robotDerrotado: false,
    robotMataAlumno: false,
    ...partial,
  };
}

function makeSnapshot(overrides: Partial<ProgressSnapshot> = {}): ProgressSnapshot {
  return {
    difficulty: "easy",
    lang: "es",
    currentRoom: "",
    visitedRooms: [""],
    loot: {
      loot_1: { inEntrada: false, inOrigin: false },
      loot_2: { inEntrada: false, inOrigin: false },
      loot_3: { inEntrada: false, inOrigin: false },
      loot_4: { inEntrada: false, inOrigin: false },
    },
    mural: { inEntrada: false, inOrigin: false },
    bombsRemaining: [],
    signatures: [],
    milestones: makeMilestones(),
    easyMilestones: {
      trampaEliminada: false,
      refugioCreado: false,
      salaVaciaEliminada: false,
      cofreAbierto: false,
      cuadroCopiado: false,
      llaveMovida: false,
      secretoVisible: false,
      claveCreada: false,
      firmaCreada: false,
      guardianCompletado: false,
    },
    ...overrides,
  };
}

function createFakeProgressContainer() {
  let html = "";
  let innerHtmlWrites = 0;
  const attrs = new Map<string, string>();
  const dataset: Record<string, string> = {};

  const el = {
    dataset,
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    getAttribute: (k: string) => attrs.get(k) ?? null,
    get innerHTML() {
      return html;
    },
    set innerHTML(val: string) {
      html = val;
      innerHtmlWrites += 1;
    },
  };

  return {
    el: el as unknown as HTMLElement,
    get writes() {
      return innerHtmlWrites;
    },
    get html() {
      return html;
    },
  };
}

function createMapDomHarness() {
  class FakeClassList {
    private readonly set: Set<string>;
    constructor(initial: string[] = []) {
      this.set = new Set(initial);
    }
    add(...tokens: string[]) {
      for (const t of tokens) this.set.add(t);
    }
    remove(...tokens: string[]) {
      for (const t of tokens) this.set.delete(t);
    }
    contains(token: string) {
      return this.set.has(token);
    }
  }

  let treeWrites = 0;
  let treeHtml = "";
  const toggleListeners: Array<{ fn: (e: unknown) => void; capture: boolean }> = [];

  const bodyEl = {
    scrollTop: 0,
    scrollToCalls: [] as Array<{ top: number }>,
    scrollTo(opts: { top: number }) {
      this.scrollToCalls.push(opts);
      this.scrollTop = opts.top;
    },
  };

  const treeContainer = {
    addEventListener(type: string, fn: (e: unknown) => void, capture = false) {
      if (type === "toggle") toggleListeners.push({ fn, capture });
    },
    querySelectorAll: () => [],
    get innerHTML() {
      return treeHtml;
    },
    set innerHTML(v: string) {
      treeHtml = v;
      treeWrites += 1;
    },
  };

  const expandBtn = { addEventListener: () => {} };
  const collapseBtn = { addEventListener: () => {} };

  const overlay = {
    className: "",
    id: "",
    classList: new FakeClassList(["modal-overlay", "is-hidden"]),
    innerHTML: "",
    setAttribute: () => {},
    addEventListener: () => {},
    querySelector(selector: string) {
      if (selector === ".modal-body") return bodyEl;
      if (selector === "#mapTreeContainer") return treeContainer;
      if (selector === "#mapExpandAllBtn") return expandBtn;
      if (selector === "#mapCollapseAllBtn") return collapseBtn;
      return null;
    },
    querySelectorAll: () => [],
  };

  const root = {
    appendChild: () => {},
  };

  return {
    root: root as unknown as HTMLElement,
    overlay,
    bodyEl,
    treeContainer,
    toggleListeners,
    FakeClassList,
    get treeWrites() {
      return treeWrites;
    },
    get treeHtml() {
      return treeHtml;
    },
  };
}

describe("Guarda de renderizado en progressPanel y mapModal", () => {
  test("progressPanel evita reescribir innerHTML ante snapshots idénticos y re-renderiza solo ante cambios reales", () => {
    const i18n = new I18nStore("es");
    const container = createFakeProgressContainer();
    const panel = mountProgressPanel(container.el, i18n);

    expect(container.writes).toBe(1);

    const snap0 = makeSnapshot({ difficulty: "easy" });
    panel.update(snap0);
    expect(container.writes).toBe(2);

    // Sondeos repetidos con exactamente el mismo estado no deben tocar el DOM
    panel.update(snap0);
    panel.update(makeSnapshot({ difficulty: "easy" }));
    expect(container.writes).toBe(2);

    // Completar un hito sí re-renderiza
    panel.update(
      makeSnapshot({
        difficulty: "easy",
        easyMilestones: { ...snap0.easyMilestones!, trampaEliminada: true },
      }),
    );
    expect(container.writes).toBe(3);

    // Cambio de idioma re-renderiza
    i18n.setLang("en", false);
    expect(container.writes).toBe(4);

    // Reset cambia de estado a "init" y re-renderiza una vez
    panel.reset("easy");
    expect(container.writes).toBe(5);
    panel.reset("easy");
    expect(container.writes).toBe(5);
  });

  test("mapModal usa guarda de renderizado, preserva scrollTop, delega toggle en captura y resetea estado", () => {
    const prevDocument = globalThis.document;
    const prevWindow = globalThis.window;
    const harness = createMapDomHarness();

    (globalThis as Record<string, unknown>).document = {
      createElement: () => harness.overlay,
    };
    (globalThis as Record<string, unknown>).window = {
      addEventListener: () => {},
    };

    try {
      const i18n = new I18nStore("es");
      const map = mountMapModal(harness.root, i18n);

      // 1 render inicial + 1 único listener delegado en fase de captura
      expect(harness.treeWrites).toBe(1);
      expect(harness.toggleListeners.length).toBe(1);
      expect(harness.toggleListeners[0]!.capture).toBe(true);

      // open() sin cambios no reconstruye el árbol DOM
      map.open();
      expect(harness.treeWrites).toBe(1);
      expect(harness.bodyEl.scrollToCalls.at(-1)).toEqual({ top: 0 });

      // Con modal abierto y scroll desplazado, un cambio de sala re-renderiza conservando scrollTop
      harness.bodyEl.scrollTop = 180;
      map.update("hard", "sotano", ["", "sotano"], "es");
      expect(harness.treeWrites).toBe(2);
      expect(harness.bodyEl.scrollTop).toBe(180);

      // Sondeos repetidos sin cambios no tocan treeContainer.innerHTML
      map.update("hard", "sotano", ["", "sotano"], "es");
      map.update("hard", "sotano", ["", "sotano"], "es");
      expect(harness.treeWrites).toBe(2);

      // El listener delegado en fase de captura recuerda ramas plegadas al re-renderizar
      const fakeDetails = {
        tagName: "DETAILS",
        classList: new harness.FakeClassList(["map-accordion"]),
        dataset: { accordionId: "sotano" },
        open: false,
      };
      harness.toggleListeners[0]!.fn({ target: fakeDetails });

      map.update("hard", "sotano/armeria", ["", "sotano", "sotano/armeria"], "es");
      expect(harness.treeWrites).toBe(3);
      expect(harness.treeHtml).toContain('data-accordion-id="sotano"');
      expect(harness.treeHtml).not.toContain('data-accordion-id="sotano" open');

      // reset() fuerza limpieza de collapsedIds y vuelve a dejar abierto el acordeón aunque los valores coincidan
      map.reset("easy", "es");
      expect(harness.treeWrites).toBe(4);
      harness.bodyEl.scrollTop = 0;
      fakeDetails.open = false;
      harness.toggleListeners[0]!.fn({ target: fakeDetails });
      map.reset("easy", "es");
      expect(harness.treeWrites).toBe(5);
    } finally {
      (globalThis as Record<string, unknown>).document = prevDocument;
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  });
});
