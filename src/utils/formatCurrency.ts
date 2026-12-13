import type { Moneda } from "../types/dominio";

/**
 * Convierte texto del usuario a unidades mínimas. Trunca el exceso de decimales.
 *
 * Acepta `1.234,56` y `1,234.56`: si aparecen ambos separadores, el último es
 * el decimal y el otro es de miles. Con un solo separador repetido se asume
 * que separa miles; con uno solo, que es decimal (así `1.999` sigue siendo
 * `1,999` y se trunca).
 */
export function aUnidadesMinimas(
  texto: string,
  decimales: number,
): number {
  const limpio = texto.trim();
  const negativo = limpio.startsWith("-");
  const digitosYSeparadores = limpio.replace(/[^0-9.,]/g, "");
  const comas = (digitosYSeparadores.match(/,/g) ?? []).length;
  const puntos = (digitosYSeparadores.match(/\./g) ?? []).length;

  let normalizado: string;
  if (comas > 0 && puntos > 0) {
    const decimal =
      digitosYSeparadores.lastIndexOf(",") > digitosYSeparadores.lastIndexOf(".")
        ? ","
        : ".";
    const miles = decimal === "," ? "." : ",";
    normalizado = digitosYSeparadores
      .split(miles)
      .join("")
      .replace(decimal, ".");
  } else if (comas > 1 || puntos > 1) {
    normalizado = digitosYSeparadores.replace(/[.,]/g, "");
  } else {
    normalizado = digitosYSeparadores.replace(",", ".");
  }

  const [entero, fraccion = ""] = normalizado.split(".");
  const digits = entero.replace(/[^0-9]/g, "") || "0";
  const frac = fraccion
    .replace(/[^0-9]/g, "")
    .padEnd(decimales, "0")
    .slice(0, decimales);
  const unidades = Number(`${digits}${frac}`);
  if (!Number.isSafeInteger(unidades)) {
    throw new Error("El monto es demasiado grande.");
  }
  return (negativo ? -1 : 1) * unidades;
}

/**
 * Inverso de `aUnidadesMinimas` para precargar un formulario. Trabaja con
 * aritmética entera: no pasa el monto por coma flotante.
 */
export function desdeUnidadesMinimas(
  unidades: number,
  decimales: number,
): string {
  const negativo = unidades < 0;
  const absoluto = Math.abs(unidades);
  const escala = 10 ** decimales;
  const entero = Math.trunc(absoluto / escala);
  const fraccion = absoluto % escala;
  const texto =
    decimales > 0
      ? `${entero}.${String(fraccion).padStart(decimales, "0")}`
      : String(entero);
  return negativo ? `-${texto}` : texto;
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

/**
 * Igual que `formatCurrency`, pero nunca muestra el número crudo si la moneda
 * no está en el catálogo: usa el código del libro con 2 decimales. Mostrar
 * `150000` en vez de `$ 1.500,00` cambia la magnitud percibida.
 */
export function formatCurrencySeguro(
  unidades: number,
  moneda: Pick<Moneda, "codigo" | "decimales"> | undefined,
  codigo: string,
): string {
  return formatCurrency(unidades, moneda ?? { codigo, decimales: 2 });
}
