import { buildVisibleMapTree, type VisibleMapNode } from "../domain/dungeonMap";
import type { GameDifficulty } from "../domain/types";
import type { I18nStore } from "../i18n/i18nStore";

export interface MapModalController {
  open: () => void;
  close: () => void;
  update: (difficulty: GameDifficulty, currentRoom: string, visitedRooms: readonly string[]) => void;
  reset: (difficulty: GameDifficulty) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Modal interactivo del mapa de la mazmorra.
 * Muestra el árbol de habitaciones y oculta las salas secretas hasta que el alumno entra en ellas.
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
      <div class="modal-body">
        <p class="modal-intro" data-i18n="map_intro">${i18n.t("map_intro")}</p>
        <div class="map-legend">
          <span class="map-legend-item"><span class="map-dot map-dot--current"></span><span data-i18n="map_legend_current">${i18n.t("map_legend_current")}</span></span>
          <span class="map-legend-item"><span class="map-dot map-dot--visited"></span><span data-i18n="map_legend_visited">${i18n.t("map_legend_visited")}</span></span>
          <span class="map-legend-item"><span class="map-dot map-dot--unvisited"></span><span data-i18n="map_legend_unvisited">${i18n.t("map_legend_unvisited")}</span></span>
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
  const treeContainer = overlay.querySelector<HTMLDivElement>("#mapTreeContainer")!;

  let currentDifficulty: GameDifficulty = "easy";
  let currentRoom = "";
  let visitedRooms: readonly string[] = [""];

  const renderNode = (node: VisibleMapNode): string => {
    const stateClass = node.isCurrent
      ? "map-node--current"
      : node.isVisited
        ? "map-node--visited"
        : "map-node--unvisited";
    const hereBadge = node.isCurrent
      ? `<span class="map-badge map-badge--here">${escapeHtml(i18n.t("map_here_badge"))}</span>`
      : "";
    const secretBadge = node.wasHidden
      ? `<span class="map-badge map-badge--secret">${escapeHtml(i18n.t("map_secret_badge"))}</span>`
      : "";
    const routeHint =
      node.id === ""
        ? `<code>entrada/</code>`
        : `<code>${escapeHtml(node.pathFromEntrada)}/</code>`;
    const childrenHtml =
      node.children.length > 0
        ? `<ul class="map-branch">${node.children.map(renderNode).join("")}</ul>`
        : "";

    return `
      <li class="map-item" data-room-id="${escapeHtml(node.id)}">
        <div class="map-node ${stateClass}">
          <span class="map-node-name">${escapeHtml(node.name)}</span>
          ${hereBadge}
          ${secretBadge}
          <span class="map-node-path">${routeHint}</span>
        </div>
        ${childrenHtml}
      </li>
    `;
  };

  const renderTree = () => {
    const tree = buildVisibleMapTree(currentDifficulty, currentRoom, visitedRooms);
    treeContainer.innerHTML = `<ul class="map-branch map-branch--root">${renderNode(tree)}</ul>`;
  };

  const close = () => overlay.classList.add("is-hidden");
  const open = () => {
    renderTree();
    overlay.classList.remove("is-hidden");
    overlay.querySelector<HTMLElement>(".modal-body")?.scrollTo({ top: 0 });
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
    update(difficulty, room, visited) {
      currentDifficulty = difficulty;
      currentRoom = room;
      visitedRooms = visited;
      if (!overlay.classList.contains("is-hidden")) {
        renderTree();
      }
    },
    reset(difficulty) {
      currentDifficulty = difficulty;
      currentRoom = "";
      visitedRooms = [""];
      renderTree();
    },
  };
}
