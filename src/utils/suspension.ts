let suspensiones = 0;
const oyentes = new Set<() => void>();

function notificar(): void {
  for (const oyente of oyentes) oyente();
}

/**
 * Suspende el auto-bloqueo mientras dura una operación (por ejemplo, un
 * diálogo nativo de backup). Devuelve una función idempotente para reanudarlo.
 */
export function suspenderAutoBloqueo(): () => void {
  suspensiones += 1;
  notificar();

  let liberado = false;
  return () => {
    if (liberado) return;
    liberado = true;
    suspensiones = Math.max(0, suspensiones - 1);
    notificar();
  };
}

export function estaSuspendido(): boolean {
  return suspensiones > 0;
}

export function suscribirSuspension(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

/** Solo para tests: vuelve al estado inicial. */
export function reiniciarSuspensiones(): void {
  suspensiones = 0;
  notificar();
}
