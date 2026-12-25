import { useCallback, useSyncExternalStore } from "react";

export type Tema = "light" | "dark";

const CLAVE = "theme";
let temaActual: Tema | null = null;
const oyentes = new Set<() => void>();

export function temaGuardado(): Tema | null {
  const valor = localStorage.getItem(CLAVE);
  return valor === "light" || valor === "dark" ? valor : null;
}

export function temaDelSistema(): Tema {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function aplicarTema(tema: Tema): void {
  document.documentElement.classList.toggle("dark", tema === "dark");
  // El tile claro contrasta sobre tema oscuro y el oscuro sobre tema claro.
  const icono = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icono) icono.href = tema === "dark" ? "/logo-light.svg" : "/logo-dark.svg";
  // La barra del sistema móvil debe seguir al tema, no quedar fija en verde.
  const barra = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (barra) barra.content = tema === "dark" ? "#0D150E" : "#235B2B";
}

/** Aplica el tema antes del primer render y fija el estado compartido. */
export function inicializarTema(): Tema {
  temaActual = temaGuardado() ?? temaDelSistema();
  aplicarTema(temaActual);
  return temaActual;
}

function leerTema(): Tema {
  if (temaActual === null) {
    temaActual = temaGuardado() ?? temaDelSistema();
  }
  return temaActual;
}

function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

function notificar(): void {
  for (const oyente of oyentes) oyente();
}

export function useTheme() {
  const tema = useSyncExternalStore(suscribir, leerTema, leerTema);

  const alternar = useCallback(() => {
    const siguiente: Tema = tema === "dark" ? "light" : "dark";
    temaActual = siguiente;
    aplicarTema(siguiente);
    localStorage.setItem(CLAVE, siguiente);
    notificar();
  }, [tema]);

  return { tema, alternar };
}
