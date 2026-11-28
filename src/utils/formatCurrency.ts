import type { Moneda } from "../types/dominio";

/** Convierte texto del usuario a unidades mínimas. Trunca el exceso de decimales. */
export function aUnidadesMinimas(
  texto: string,
  decimales: number,
): number {
  const normalizado = texto.trim().replace(",", ".");
  const [entero, fraccion = ""] = normalizado.split(".");
  const signo = entero.startsWith("-") ? -1 : 1;
  const digits = entero.replace(/[^0-9]/g, "") || "0";
  const frac = fraccion
    .replace(/[^0-9]/g, "")
    .padEnd(decimales, "0")
    .slice(0, decimales);
  const unidades = Number(`${digits}${frac}`);
  if (!Number.isSafeInteger(unidades)) {
    throw new Error("El monto es demasiado grande.");
  }
  return signo * unidades;
}

/** Muestra unidades mínimas como moneda, usando siempre la moneda del libro. */
export function formatCurrency(
  unidades: number,
  moneda: Pick<Moneda, "codigo" | "decimales">,
): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: moneda.codigo,
    minimumFractionDigits: moneda.decimales,
    maximumFractionDigits: moneda.decimales,
  }).format(unidades / 10 ** moneda.decimales);
}
