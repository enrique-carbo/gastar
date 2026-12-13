import type { Moneda } from "../types/dominio";

export interface MarcadoresNumericos {
  decimal: string;
  grupo: string;
}

const CACHE_MARCADORES = new Map<string, MarcadoresNumericos>();

/**
 * Separadores decimales y de miles del locale (el del dispositivo si se omite).
 * Se cachea porque el input lo consulta en cada tecla.
 */
export function marcadoresNumericos(locale?: string): MarcadoresNumericos {
  const clave = locale ?? "";
  const cacheado = CACHE_MARCADORES.get(clave);
  if (cacheado) return cacheado;

  const partes = new Intl.NumberFormat(locale, {
    useGrouping: true,
  }).formatToParts(1234.5);
  const marcadores: MarcadoresNumericos = {
    decimal: partes.find((parte) => parte.type === "decimal")?.value ?? ".",
    grupo: partes.find((parte) => parte.type === "group")?.value ?? ",",
  };
  CACHE_MARCADORES.set(clave, marcadores);
  return marcadores;
}

/**
 * Convierte texto del usuario a unidades mínimas. Trunca el exceso de decimales.
 *
 * Los separadores se interpretan según el locale con el que la app formatea el
 * dinero (`Intl.NumberFormat`):
 * - Si aparecen `.` y `,`, el último es decimal y el otro separa miles. Esto
 *   acepta tanto `1.234,56` como `1,234.56` en cualquier locale.
 * - Si un separador se repite, separa miles.
 * - Si aparece una sola vez, manda el locale: en es-AR `.` separa miles
 *   (`1.234` → 1234) y en en-US es decimal (`1.234` → 1,23). La excepción: si
 *   el grupo final tiene la misma cantidad de dígitos que los decimales de la
 *   moneda, se toma como decimal (`0.01` → 0,01 en es-AR).
 */
export function aUnidadesMinimas(
  texto: string,
  decimales: number,
  locale?: string,
): number {
  const limpio = texto.trim();
  const negativo = limpio.startsWith("-") || limpio.startsWith("−");
  const digitosYSeparadores = limpio.replace(/[^0-9.,]/g, "");
  const comas = (digitosYSeparadores.match(/,/g) ?? []).length;
  const puntos = (digitosYSeparadores.match(/\./g) ?? []).length;
  const { decimal, grupo } = marcadoresNumericos(locale);

  let normalizado: string;
  if (comas > 0 && puntos > 0) {
    // Ambos: el último es el decimal y el otro separa miles.
    const sepDecimal =
      digitosYSeparadores.lastIndexOf(",") > digitosYSeparadores.lastIndexOf(".")
        ? ","
        : ".";
    const sepMiles = sepDecimal === "," ? "." : ",";
    normalizado = digitosYSeparadores
      .split(sepMiles)
      .join("")
      .replace(sepDecimal, ".");
  } else if (comas > 1 || puntos > 1) {
    normalizado = digitosYSeparadores.replace(/[.,]/g, "");
  } else if (comas === 1 || puntos === 1) {
    const separador = comas === 1 ? "," : ".";
    const digitosDespues = digitosYSeparadores
      .slice(digitosYSeparadores.indexOf(separador) + 1)
      .replace(/[^0-9]/g, "");
    const esMiles =
      separador === grupo &&
      separador !== decimal &&
      digitosDespues.length === 3 &&
      digitosDespues.length !== decimales;
    normalizado = esMiles
      ? digitosYSeparadores.split(separador).join("")
      : digitosYSeparadores.replace(separador, ".");
  } else {
    normalizado = digitosYSeparadores;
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
