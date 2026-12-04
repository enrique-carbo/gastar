import type { Asiento } from "../types/dominio";

/** Mes en formato AAAA-MM. La fecha del asiento ya viene validada por SQLite. */
export function mesDe(fecha: string): string {
  return fecha.slice(0, 7);
}

/**
 * Etiqueta legible del mes. Se formatea en UTC a propósito: en zonas al oeste
 * de UTC, `AAAA-MM-01T00:00:00Z` cae en el día anterior y el mes salía mal.
 */
export function etiquetaMes(mes: string, locale?: string): string {
  const fecha = new Date(`${mes}-01T00:00:00Z`);
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(fecha);
}

/** Últimos `cantidad` meses, terminando en `fin` (AAAA-MM), en orden. */
export function ultimosMeses(fin: string, cantidad: number): string[] {
  const anio = Number(fin.slice(0, 4));
  const mes = Number(fin.slice(5, 7));
  const resultado: string[] = [];
  for (let indice = cantidad - 1; indice >= 0; indice -= 1) {
    const fecha = new Date(Date.UTC(anio, mes - 1 - indice, 1));
    resultado.push(fecha.toISOString().slice(0, 7));
  }
  return resultado;
}

/** Mes local del dispositivo (no UTC: el usuario piensa en su calendario). */
export function mesActual(): string {
  const hoy = new Date();
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`;
}

/** Mes de corte: el mes actual, o el último mes con datos si es posterior. */
export function mesFin(asientos: Asiento[]): string {
  const actual = mesActual();
  return asientos.reduce(
    (fin, asiento) => {
      const mes = mesDe(asiento.fecha);
      return mes > fin ? mes : fin;
    },
    actual,
  );
}

export interface FlujoMes {
  mes: string;
  ingresos: number;
  gastos: number;
  flujo: number;
}

/**
 * Flujo mensual de un libro. Replica la vista SQL `v_flujo_mensual`:
 * una devolución reduce ingresos o gastos; transferencias y saldos iniciales
 * no cuentan. Los montos se devuelven en unidades mínimas.
 */
export function flujoMensual(
  asientos: Asiento[],
  libroId: string,
  cantidad: number,
  fin: string,
): FlujoMes[] {
  const porMes = new Map<string, FlujoMes>();
  for (const mes of ultimosMeses(fin, cantidad)) {
    porMes.set(mes, { mes, ingresos: 0, gastos: 0, flujo: 0 });
  }

  for (const asiento of asientos) {
    if (asiento.libro_id !== libroId) continue;
    const fila = porMes.get(mesDe(asiento.fecha));
    if (!fila) continue;

    if (asiento.origen_tipo === "ingreso") fila.ingresos += asiento.monto;
    if (asiento.destino_tipo === "ingreso") fila.ingresos -= asiento.monto;
    if (asiento.destino_tipo === "gasto") fila.gastos += asiento.monto;
    if (asiento.origen_tipo === "gasto") fila.gastos -= asiento.monto;
  }

  return [...porMes.values()].map((fila) => ({
    ...fila,
    flujo: fila.ingresos - fila.gastos,
  }));
}
