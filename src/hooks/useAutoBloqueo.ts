import { useEffect, useRef, useSyncExternalStore } from "react";
import { estaSuspendido, suscribirSuspension } from "../utils/suspension";

/** 5 minutos sin actividad. */
export const INACTIVIDAD_MS = 5 * 60 * 1000;
/** Gracia antes de bloquear cuando la app pasa a segundo plano. */
export const GRACIA_OCULTO_MS = 30 * 1000;

const EVENTOS: (keyof DocumentEventMap)[] = [
  "pointerdown",
  "keydown",
  "touchstart",
  "wheel",
];

/**
 * Bloquea la bóveda tras inactividad o al quedar en segundo plano. Las
 * operaciones que abren diálogos nativos (backups) suspenden el bloqueo con
 * `suspenderAutoBloqueo` para no cortarlas.
 */
export function useAutoBloqueo(onBloquear: () => void): void {
  const suspendido = useSyncExternalStore(
    suscribirSuspension,
    estaSuspendido,
    estaSuspendido,
  );
  const bloquearRef = useRef(onBloquear);
  bloquearRef.current = onBloquear;

  useEffect(() => {
    if (suspendido) return;

    let inactividad: ReturnType<typeof setTimeout> | undefined;
    let oculto: ReturnType<typeof setTimeout> | undefined;

    const bloquear = () => {
      if (!estaSuspendido()) bloquearRef.current();
    };

    const reiniciarInactividad = () => {
      if (inactividad !== undefined) clearTimeout(inactividad);
      inactividad = setTimeout(bloquear, INACTIVIDAD_MS);
    };

    const programarOculto = () => {
      if (oculto !== undefined) clearTimeout(oculto);
      oculto = setTimeout(() => {
        if (document.visibilityState === "hidden") bloquear();
      }, GRACIA_OCULTO_MS);
    };

    const alCambiarVisibilidad = () => {
      if (document.visibilityState === "hidden") {
        programarOculto();
      } else {
        if (oculto !== undefined) clearTimeout(oculto);
        reiniciarInactividad();
      }
    };

    for (const evento of EVENTOS) {
      document.addEventListener(evento, reiniciarInactividad, {
        passive: true,
      });
    }
    document.addEventListener("visibilitychange", alCambiarVisibilidad);

    if (document.visibilityState === "hidden") {
      programarOculto();
    } else {
      reiniciarInactividad();
    }

    return () => {
      if (inactividad !== undefined) clearTimeout(inactividad);
      if (oculto !== undefined) clearTimeout(oculto);
      for (const evento of EVENTOS) {
        document.removeEventListener(evento, reiniciarInactividad);
      }
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
    };
  }, [suspendido]);
}
