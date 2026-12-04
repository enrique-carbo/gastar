import type { Cuenta, TipoCuenta } from "../types/dominio";

/** Cadena de ancestros desde la raíz hasta la cuenta. */
export function rutaCuenta(
  cuenta: Cuenta,
  porId: Map<string, Cuenta>,
): Cuenta[] {
  const partes: Cuenta[] = [cuenta];
  let actual = cuenta;
  let guarda = 0;
  while (actual.parent_id && guarda < 30) {
    const padre = porId.get(actual.parent_id);
    if (!padre) break;
    partes.unshift(padre);
    actual = padre;
    guarda += 1;
  }
  return partes;
}

export function etiquetaCuenta(
  cuenta: Cuenta,
  porId: Map<string, Cuenta>,
): string {
  return rutaCuenta(cuenta, porId)
    .map((c) => c.nombre)
    .join(" / ");
}

/** Primera cuenta de la ruta: la raíz del árbol al que pertenece. */
export function raizCuenta(cuenta: Cuenta, porId: Map<string, Cuenta>): Cuenta {
  return rutaCuenta(cuenta, porId)[0];
}

/**
 * Efecto de un asiento sobre el saldo natural de una cuenta.
 * activo/gasto: origen resta, destino suma.
 * pasivo/ingreso/patrimonio: se invierte (origen suma, destino resta).
 */
export function efectoEnSaldo(
  tipo: TipoCuenta,
  esOrigen: boolean,
  unidades: number,
): number {
  const signoFlujo = esOrigen ? -1 : 1;
  const signoNatural = tipo === "activo" || tipo === "gasto" ? 1 : -1;
  return signoFlujo * signoNatural * unidades;
}
