/**
 * Interactive collapsible accordion dungeon-map modal.
 *
 * Renders the known dungeon directory tree (`domain/dungeonMap.ts`) showing current,
 * visited, and unexplored rooms while keeping hidden/secret rooms concealed until discovered.
 * Preserves collapsed branch state and scroll position across live progress refreshes.
 */

import { buildVisibleMapTree, type VisibleMapNode } from "../domain/dungeonMap";
import type { GameDifficulty, SupportedLang } from "../domain/types";
import type { I18nStore } from "../i18n/i18nStore";
import { escapeHtml } from "./html";

/** Imperative controller returned by `mountMapModal`. */
export interface MapModalController {
  /** Renders any pending map state and displays the modal scrolled to the top. */
  open: () => void;
  /** Hides the dungeon map modal. */
  close: () => void;
  /** Updates difficulty, current room, visited rooms, and dungeon language; redraws if open. */
  update: (
    difficulty: GameDifficulty,
    currentRoom: string,
    visitedRooms: readonly string[],
    lang?: SupportedLang,
  ) => void;
  /** Resets visited rooms, expanded state, and render cache for a fresh or reset session. */
  reset: (difficulty: GameDifficulty, lang?: SupportedLang) => void;
}

function countDescendants(node: VisibleMapNode): number {
  let count = node.children.length;
  for (const child of node.children) {
    count += countDescendants(child);
  }
  return count;
}

/**
 * Mounts the interactive dungeon-map accordion modal into `root`.
 * Shows expandable/collapsible room folders and reveals hidden rooms only once visited.
 */
export function mountMapModal(root: HTMLElement, i18n: I18nStore): MapModalController {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay is-hidden";
  overlay.id = "mapModal";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "mapModalTitle");
  overlay.innerHTML = `
    <div class="modal-card modal-card--map">
      <div class="modal-header">
        <div class="modal-header-row">
          <h2 class="modal-title" id="mapModalTitle" data-i18n="map_title">${i18n.t("map_title")}</h2>
          <button type="button" class="modal-close-btn" data-close-map data-i18n-aria-label="map_close_aria" aria-label="${i18n.t("map_close_aria")}">✕</button>
        </div>
        <div class="mparamos-line"></div>
      </div>
      <div class="modal-body map-modal-body">
        <p class="modal-intro" data-i18n="map_intro">${i18n.t("map_intro")}</p>
        <div class="map-toolbar">
          <div class="map-legend">
            <span class="map-legend-item"><span class="map-dot map-dot--current"></span><span data-i18n="map_legend_current">${i18n.t("map_legend_current")}</span></span>
            <span class="map-legend-item"><span class="map-dot map-dot--visited"></span><span data-i18n="map_legend_visited">${i18n.t("map_legend_visited")}</span></span>
            <span class="map-legend-item"><span class="map-dot map-dot--unvisited"></span><span data-i18n="map_legend_unvisited">${i18n.t("map_legend_unvisited")}</span></span>
          </div>
          <div class="map-controls">
            <button type="button" id="mapExpandAllBtn" class="btn btn-secondary btn-sm" data-i18n="map_expand_all">${i18n.t("map_expand_all")}</button>
            <button type="button" id="mapCollapseAllBtn" class="btn btn-secondary btn-sm" data-i18n="map_collapse_all">${i18n.t("map_collapse_all")}</button>
          </div>
        </div>
        <div id="mapTreeContainer" class="map-tree-container"></div>
        <p class="map-hint" data-i18n="map_hidden_hint">${i18n.t("map_hidden_hint")}</p>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-primary" data-close-map data-i18n="btn_understood">${i18n.t("btn_understood")}</button>
      </div>
    </div>
  `;

  root.appendChild(overlay);
  const bodyEl = overlay.querySelector<HTMLElement>(".modal-body");
  const treeContainer = overlay.querySelector<HTMLDivElement>("#mapTreeContainer")!;
  const expandAllBtn = overlay.querySelector<HTMLButtonElement>("#mapExpandAllBtn")!;
  const collapseAllBtn = overlay.querySelector<HTMLButtonElement>("#mapCollapseAllBtn")!;

  let currentDifficulty: GameDifficulty = "easy";
  let currentLang: SupportedLang = i18n.getLang();
  let currentRoom = "";
  let visitedRooms: readonly string[] = [""];
  let lastRenderKey = "";
  const collapsedIds = new Set<string>();

  treeContainer.addEventListener(
    "toggle",
    (event) => {
      const target = event.target as HTMLElement | null;
      if (!target || target.tagName !== "DETAILS" || !target.classList.contains("map-accordion")) {
        return;
      }
      const det = target as HTMLDetailsElement;
      const id = det.dataset.accordionId ?? "";
      if (det.open) {
        collapsedIds.delete(id);
      } else {
        collapsedIds.add(id);
      }
    },
    true,
  );

  const renderNodeHeaderInner = (node: VisibleMapNode, hasChildren: boolean): string => {
    const chevron = hasChildren
      ? `<span class="map-chevron" aria-hidden="true">▸</span>`
      : `<span class="map-leaf-bullet" aria-hidden="true">•</span>`;
    const hereBadge = node.isCurrent
      ? `<span class="map-badge map-badge--here">${escapeHtml(i18n.t("map_here_badge"))}</span>`
      : "";
    const secretBadge = node.wasHidden
      ? `<span class="map-badge map-badge--secret">${escapeHtml(i18n.t("map_secret_badge"))}</span>`
      : "";
    const subCount = hasChildren
      ? `<span class="map-subcount" aria-hidden="true">${countDescendants(node)}</span>`
      : "";
    const routeHint = `<code>${escapeHtml(node.pathFromEntrada)}/</code>`;

    return `
      ${chevron}
      <span class="map-node-name">${escapeHtml(node.name)}</span>
      ${subCount}
      ${hereBadge}
      ${secretBadge}
      <span class="map-node-path">${routeHint}</span>
    `;
  };

  const renderNode = (node: VisibleMapNode): string => {
    const stateClass = node.isCurrent
      ? "map-node--current"
      : node.isVisited
        ? "map-node--visited"
        : "map-node--unvisited";
    const hasChildren = node.children.length > 0;

    if (!hasChildren) {
      return `
        <li class="map-item map-item--leaf" data-room-id="${escapeHtml(node.id)}">
          <div class="map-node ${stateClass}">
            ${renderNodeHeaderInner(node, false)}
          </div>
        </li>
      `;
    }

    const isOpen = !collapsedIds.has(node.id);
    const childrenHtml = `<ul class="map-branch">${node.children.map(renderNode).join("")}</ul>`;

    return `
      <li class="map-item map-item--branch" data-room-id="${escapeHtml(node.id)}">
        <details class="map-accordion" data-accordion-id="${escapeHtml(node.id)}"${isOpen ? " open" : ""}>
          <summary class="map-node map-node--summary ${stateClass}">
            ${renderNodeHeaderInner(node, true)}
          </summary>
          ${childrenHtml}
        </details>
      </li>
    `;
  };

  const renderTree = () => {
    const renderKey = `${i18n.getLang()}|${currentLang}|${currentDifficulty}|${currentRoom}|${visitedRooms.join("\0")}`;
    if (renderKey === lastRenderKey) return;
    lastRenderKey = renderKey;

    const prevScrollTop = bodyEl && !overlay.classList.contains("is-hidden") ? bodyEl.scrollTop : 0;
    const tree = buildVisibleMapTree(currentDifficulty, currentRoom, visitedRooms, currentLang);
    treeContainer.innerHTML = `<ul class="map-branch map-branch--root">${renderNode(tree)}</ul>`;
    if (bodyEl && prevScrollTop > 0) {
      bodyEl.scrollTop = prevScrollTop;
    }
  };

  expandAllBtn.addEventListener("click", () => {
    collapsedIds.clear();
    treeContainer.querySelectorAll<HTMLDetailsElement>("details.map-accordion").forEach((det) => {
      det.open = true;
    });
  });

  collapseAllBtn.addEventListener("click", () => {
    treeContainer.querySelectorAll<HTMLDetailsElement>("details.map-accordion").forEach((det) => {
      const id = det.dataset.accordionId ?? "";
      // Keep the root entrance node expanded so top-level branches remain visible.
      if (id === "") {
        det.open = true;
        collapsedIds.delete(id);
      } else {
        det.open = false;
        collapsedIds.add(id);
      }
    });
  });

  const close = () => overlay.classList.add("is-hidden");
  const open = () => {
    renderTree();
    overlay.classList.remove("is-hidden");
    bodyEl?.scrollTo?.({ top: 0 });
  };

  overlay.querySelectorAll("[data-close-map]").forEach((btn) => {
    btn.addEventListener("click", close);
  });
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !overlay.classList.contains("is-hidden")) {
      close();
    }
  });

  i18n.subscribe(() => {
    renderTree();
  });

  renderTree();

  return {
    open,
    close,
    update(difficulty, room, visited, lang) {
      currentDifficulty = difficulty;
      if (lang) currentLang = lang;
      currentRoom = room;
      visitedRooms = visited;
      if (!overlay.classList.contains("is-hidden")) {
        renderTree();
      }
    },
    reset(difficulty, lang) {
      currentDifficulty = difficulty;
      if (lang) currentLang = lang;
      currentRoom = "";
      visitedRooms = [""];
      collapsedIds.clear();
      lastRenderKey = "";
      renderTree();
    },
  };
}
