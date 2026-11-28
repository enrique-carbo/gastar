import type { TipoCuenta } from "../types/dominio";
import { TIPOS_CUENTA } from "../types/dominio";

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validarId(id: string): void {
  if (!UUID_V4.test(id)) throw new Error(`ID inválido: ${id}`);
}

export function validarTipoCuenta(tipo: string): TipoCuenta {
  if (!TIPOS_CUENTA.includes(tipo as TipoCuenta)) {
    throw new Error(`Tipo de cuenta inválido: ${tipo}`);
  }
  return tipo as TipoCuenta;
}

export function validarNombre(nombre: string): string {
  const limpio = nombre.trim();
  if (limpio.length === 0) throw new Error("El nombre no puede estar vacío.");
  return limpio;
}

export function validarFecha(fecha: string): string {
  const formato = /^\d{4}-\d{2}-\d{2}$/;
  if (!formato.test(fecha)) {
    throw new Error("La fecha debe tener formato YYYY-MM-DD.");
  }
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const prueba = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    prueba.getUTCFullYear() !== anio ||
    prueba.getUTCMonth() !== mes - 1 ||
    prueba.getUTCDate() !== dia
  ) {
    throw new Error(`La fecha ${fecha} no existe.`);
  }
  return fecha;
}

export function validarMontoPositivo(monto: number): number {
  if (!Number.isSafeInteger(monto) || monto <= 0) {
    throw new Error("El monto debe ser un entero positivo en unidades mínimas.");
  }
  return monto;
}
