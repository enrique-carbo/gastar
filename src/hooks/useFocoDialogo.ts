import { useEffect, useRef, type RefObject } from "react";
import { onBackButtonPress } from "@tauri-apps/api/app";

const ENFOCABLES =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Mantiene el foco dentro de un diálogo modal: enfoca el primer control al
 * abrir, cicla Tab/Shift+Tab, cierra con Escape y devuelve el foco al elemento
 * que lo tenía cuando se cierra. `activo` permite usar el hook en componentes
 * que se montan antes de mostrarse (por ejemplo, un diálogo con `abierto`).
 */
export function useFocoDialogo<T extends HTMLElement>(
  activo: boolean,
  alEscape?: () => void,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  const escape = useRef(alEscape);
  escape.current = alEscape;

  useEffect(() => {
    if (!activo) return;
    const contenedor = ref.current;
    if (!contenedor) return;

    const anterior =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    // `offsetParent` es null dentro de un contenedor `position: fixed`;
    // `getClientRects()` refleja si el control realmente ocupa espacio.
    const enfocables = () =>
      Array.from(
        contenedor.querySelectorAll<HTMLElement>(ENFOCABLES),
      ).filter((elemento) => elemento.getClientRects().length > 0);

    (enfocables()[0] ?? contenedor).focus();

    function alPresionar(evento: KeyboardEvent): void {
      if (evento.key === "Escape") {
        escape.current?.();
        return;
      }
      if (evento.key !== "Tab") return;

      const lista = enfocables();
      if (lista.length === 0) {
        evento.preventDefault();
        contenedor?.focus();
        return;
      }
      const primero = lista[0];
      const ultimo = lista[lista.length - 1];
      const enfocado = document.activeElement;

      if (evento.shiftKey && (enfocado === primero || enfocado === contenedor)) {
        evento.preventDefault();
        ultimo.focus();
      } else if (!evento.shiftKey && enfocado === ultimo) {
        evento.preventDefault();
        primero.focus();
      }
    }

    contenedor.addEventListener("keydown", alPresionar);
    return () => {
      contenedor.removeEventListener("keydown", alPresionar);
      if (anterior && document.contains(anterior)) anterior.focus();
    };
  }, [activo]);

  // En Android, el botón/gesto Atrás también cierra el diálogo activo. Al
  // registrar el handler se toma el control del back; al desregistrarlo se
  // restaura el comportamiento por defecto del sistema.
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    let quitar: (() => Promise<void>) | null = null;

    onBackButtonPress(() => {
      escape.current?.();
    })
      .then((listener) => {
        if (vivo) quitar = () => listener.unregister();
        else void listener.unregister();
      })
      .catch(() => {
        // En escritorio/navegador no hay botón Atrás: queda solo Escape.
      });

    return () => {
      vivo = false;
      if (quitar) void quitar();
    };
  }, [activo]);

  return ref;
}
