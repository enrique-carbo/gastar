import { afterEach, describe, expect, it, vi } from "vitest";
import type { Asiento, TipoCuenta } from "../types/dominio";
import {
  etiquetaMes,
  flujoMensual,
  mesActual,
  mesFin,
  mesDe,
  ultimosMeses,
} from "./estadisticas";

const LIBRO = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";

function asiento(
  libro_id: string,
  fecha: string,
  monto: number,
  origen_tipo: TipoCuenta,
  destino_tipo: TipoCuenta,
): Asiento {
  return {
    id: `${libro_id}-${fecha}-${monto}`,
    libro_id,
    fecha,
    monto,
    cuenta_origen_id: `origen-${origen_tipo}`,
    cuenta_destino_id: `destino-${destino_tipo}`,
    origen_nombre: "Origen",
    origen_tipo,
    destino_nombre: "Destino",
    destino_tipo,
    descripcion: "",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

describe("mesDe / ultimosMeses", () => {
  it("extrae AAAA-MM de una fecha", () => {
    expect(mesDe("2026-11-29")).toBe("2026-11");
  });

  it("incluye meses de años distintos en orden", () => {
    expect(ultimosMeses("2026-02", 3)).toEqual([
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
  });

  it("etiqueta el mes en UTC, sin correrlo al anterior", () => {
    expect(etiquetaMes("2026-12", "es-AR")).toBe("dic 2026");
    expect(etiquetaMes("2026-01", "es-AR")).toBe("ene 2026");
  });
});

describe("mesActual / mesFin", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("usa el mes local, no el UTC, en zonas al oeste y al este", () => {
    vi.useFakeTimers();
    vi.stubEnv("TZ", "America/Mexico_City");
    vi.setSystemTime(new Date("2027-01-01T02:00:00Z"));
    expect(mesActual()).toBe("2026-12");

    vi.stubEnv("TZ", "Europe/Madrid");
    vi.setSystemTime(new Date("2026-12-31T23:30:00Z"));
    expect(mesActual()).toBe("2027-01");
  });

  it("usa el mes actual si no hay datos", () => {
    expect(mesFin([])).toBe(mesActual());
  });

  it("usa el último mes con datos si es posterior al actual", () => {
    const futuro = asiento(LIBRO, "2030-05-01", 100, "ingreso", "activo");
    expect(mesFin([futuro])).toBe("2030-05");
  });
});

describe("flujoMensual", () => {
  const datos = [
    asiento(LIBRO, "2026-10-05", 100000, "ingreso", "activo"),
    asiento(LIBRO, "2026-10-10", 20000, "activo", "gasto"),
    asiento(LIBRO, "2026-10-15", 5000, "gasto", "activo"),
    asiento(LIBRO, "2026-11-02", 30000, "activo", "activo"),
    asiento(LIBRO, "2026-11-03", 10000, "patrimonio", "activo"),
    asiento(LIBRO, "2026-09-01", 7000, "activo", "ingreso"),
    asiento(LIBRO, "2026-08-01", 5000, "ingreso", "activo"),
    asiento(OTRO, "2026-10-20", 99999, "ingreso", "activo"),
  ];

  it("computa ingresos, gastos y flujo como la vista v_flujo_mensual", () => {
    const filas = flujoMensual(datos, LIBRO, 3, "2026-11");
    expect(filas.map((f) => f.mes)).toEqual([
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
    expect(filas[0]).toEqual({
      mes: "2026-09",
      ingresos: -7000,
      gastos: 0,
      flujo: -7000,
    });
    expect(filas[1]).toEqual({
      mes: "2026-10",
      ingresos: 100000,
      gastos: 15000,
      flujo: 85000,
    });
    expect(filas[2]).toEqual({
      mes: "2026-11",
      ingresos: 0,
      gastos: 0,
      flujo: 0,
    });
  });

  it("no mezcla libros", () => {
    const filas = flujoMensual(datos, OTRO, 3, "2026-11");
    expect(filas[1].ingresos).toBe(99999);
  });
});
