import type { SaldoCuenta } from "../types/dominio";
import { TIPOS_CUENTA } from "../types/dominio";

const ORDEN_TIPO = new Map(TIPOS_CUENTA.map((tipo, indice) => [tipo, indice]));
const MAX_PROFUNDIDAD = 30;

export interface GrupoRaiz {
  raiz: SaldoCuenta;
  hijos: SaldoCuenta[];
}

/** Índice `cuenta_id` → saldo. */
export function indexarSaldos(
  saldos: SaldoCuenta[],
): Map<string, SaldoCuenta> {
  return new Map(saldos.map((saldo) => [saldo.cuenta_id, saldo]));
}

/** Hijos directos agrupados por `parent_id`. Incluye cuentas archivadas. */
export function hijosPorCuenta(
  saldos: SaldoCuenta[],
): Map<string, SaldoCuenta[]> {
  const hijos = new Map<string, SaldoCuenta[]>();
  for (const saldo of saldos) {
    if (!saldo.parent_id) continue;
    const grupo = hijos.get(saldo.parent_id) ?? [];
    grupo.push(saldo);
    hijos.set(saldo.parent_id, grupo);
  }
  return hijos;
}

/**
 * Devuelve una función que calcula el saldo acumulado de una cuenta: el propio
 * más todos sus descendientes. Memoiza dentro de la misma llamada.
 */
export function crearSaldoTotal(
  saldos: SaldoCuenta[],
): (cuentaId: string) => number {
  const porId = indexarSaldos(saldos);
  const hijos = hijosPorCuenta(saldos);
  const memo = new Map<string, number>();

  function total(cuentaId: string): number {
    const guardado = memo.get(cuentaId);
    if (guardado !== undefined) return guardado;
    const propio = porId.get(cuentaId)?.saldo ?? 0;
    const suma = (hijos.get(cuentaId) ?? []).reduce(
      (acumulado, hijo) => acumulado + total(hijo.cuenta_id),
      0,
    );
    const resultado = propio + suma;
    memo.set(cuentaId, resultado);
    return resultado;
  }

  return total;
}

/** Nombres desde la raíz hasta el saldo. Corta si falta un ancestro. */
export function rutaSaldo(
  saldo: SaldoCuenta,
  porId: Map<string, SaldoCuenta>,
): string[] {
  const partes = [saldo.cuenta_nombre];
  let actual = saldo;
  let guarda = 0;
  while (actual.parent_id && guarda < MAX_PROFUNDIDAD) {
    const padre = porId.get(actual.parent_id);
    if (!padre) break;
    partes.unshift(padre.cuenta_nombre);
    actual = padre;
    guarda += 1;
  }
  return partes;
}

/** Cuenta raíz del árbol al que pertenece el saldo. */
export function raizDeSaldo(
  saldo: SaldoCuenta,
  porId: Map<string, SaldoCuenta>,
): SaldoCuenta {
  let actual = saldo;
  let guarda = 0;
  while (actual.parent_id && guarda < MAX_PROFUNDIDAD) {
    const padre = porId.get(actual.parent_id);
    if (!padre) break;
    actual = padre;
    guarda += 1;
  }
  return actual;
}

/** Ordena por tipo (activo, pasivo, …) y después por ruta completa. */
export function ordenarSaldos(
  saldos: SaldoCuenta[],
  porId: Map<string, SaldoCuenta>,
): SaldoCuenta[] {
  return saldos.slice().sort((a, b) => {
    const tipoA = ORDEN_TIPO.get(a.tipo) ?? 0;
    const tipoB = ORDEN_TIPO.get(b.tipo) ?? 0;
    if (tipoA !== tipoB) return tipoA - tipoB;
    return rutaSaldo(a, porId)
      .join(" / ")
      .localeCompare(rutaSaldo(b, porId).join(" / "));
  });
}

/**
 * Agrupa los saldos visibles por su raíz. `porId` debe incluir también las
 * cuentas archivadas: una hija visible de un padre archivado se agrupa bajo
 * esa raíz, igual que en la vista original.
 */
export function agruparPorRaiz(
  visibles: SaldoCuenta[],
  porId: Map<string, SaldoCuenta>,
): GrupoRaiz[] {
  const grupos = new Map<string, GrupoRaiz>();
  for (const saldo of visibles) {
    const raiz = raizDeSaldo(saldo, porId);
    const grupo = grupos.get(raiz.cuenta_id) ?? { raiz, hijos: [] };
    if (saldo.cuenta_id === raiz.cuenta_id) grupo.raiz = saldo;
    else grupo.hijos.push(saldo);
    grupos.set(raiz.cuenta_id, grupo);
  }

  return [...grupos.values()].sort((a, b) => {
    const tipoA = ORDEN_TIPO.get(a.raiz.tipo) ?? 0;
    const tipoB = ORDEN_TIPO.get(b.raiz.tipo) ?? 0;
    if (tipoA !== tipoB) return tipoA - tipoB;
    return a.raiz.cuenta_nombre.localeCompare(b.raiz.cuenta_nombre);
  });
}
