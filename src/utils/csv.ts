import type { Asiento, Libro, Moneda } from "../types/dominio";
import { desdeUnidadesMinimas } from "./formatCurrency";

const ENCABEZADO = [
  "fecha",
  "libro",
  "moneda",
  "monto",
  "cuenta_origen",
  "cuenta_destino",
  "descripcion",
] as const;

/** Escapa un campo según RFC 4180 (comillas, separador y saltos de línea). */
export function escaparCsv(valor: string): string {
  return /[",\r\n]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor;
}

/**
 * Genera el CSV de los asientos en el orden recibido. El monto va como número
 * decimal con punto (sin símbolo ni separador de miles) para que la planilla
 * lo interprete como número; la moneda va en su propia columna.
 */
export function asientosACsv(
  asientos: Asiento[],
  libros: Libro[],
  monedas: Moneda[],
): string {
  const librosPorId = new Map(libros.map((l) => [l.id, l]));
  const monedasPorCodigo = new Map(monedas.map((m) => [m.codigo, m]));
  const lineas = [ENCABEZADO.join(",")];

  for (const asiento of asientos) {
    const libro = librosPorId.get(asiento.libro_id);
    const codigo = libro?.moneda ?? "";
    const decimales = monedasPorCodigo.get(codigo)?.decimales ?? 2;
    const campos = [
      asiento.fecha,
      libro?.nombre ?? "",
      codigo,
      desdeUnidadesMinimas(asiento.monto, decimales),
      asiento.origen_nombre,
      asiento.destino_nombre,
      asiento.descripcion,
    ];
    lineas.push(campos.map(escaparCsv).join(","));
  }

  return `${lineas.join("\r\n")}\r\n`;
}
