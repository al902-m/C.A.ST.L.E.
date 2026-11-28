import type { DockviewApi, SerializedDockview } from "dockview-react";

export const LAYOUT_KEY = "castle.dockview.layout.v1";

export function loadLayout(): SerializedDockview | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SerializedDockview;
  } catch {
    return null;
  }
}

export function saveLayout(api: DockviewApi): void {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(api.toJSON()));
  } catch {
    /* quota / private mode */
  }
}

export function clearLayout(): void {
  localStorage.removeItem(LAYOUT_KEY);
}

export function applyDefaultLayout(api: DockviewApi, ticker: string): void {
  api.addPanel({
    id: "wl",
    component: "wl",
    title: "WL",
    params: { ticker },
  });
  api.addPanel({
    id: "gp",
    component: "gp",
    title: `GP · ${ticker}`,
    params: { ticker },
    position: { referencePanel: "wl", direction: "right" },
  });
  api.addPanel({
    id: "news",
    component: "news",
    title: `NEWS · ${ticker}`,
    params: { ticker },
    position: { referencePanel: "gp", direction: "right" },
  });
  api.addPanel({
    id: "des",
    component: "des",
    title: `DES · ${ticker}`,
    params: { ticker },
    position: { referencePanel: "news", direction: "below" },
  });
  api.addPanel({
    id: "fa",
    component: "fa",
    title: `FA · ${ticker}`,
    params: { ticker },
    position: { referencePanel: "des", direction: "within" },
  });
  api.addPanel({
    id: "macro",
    component: "macro",
    title: "MACRO · CPIAUCSL",
    params: { seriesId: "CPIAUCSL", ticker },
    position: { referencePanel: "wl", direction: "below" },
    inactive: true,
  });
}
