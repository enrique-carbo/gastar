import { afterEach, describe, expect, it, vi } from "vitest";
import type { Asiento, Cuenta, TipoCuenta } from "../types/dominio";
import {
  desglosePorCuenta,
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

function cuenta(
  id: string,
  nombre: string,
  tipo: TipoCuenta,
  parent_id: string | null = null,
): Cuenta {
  return {
    id,
    libro_id: LIBRO,
    tipo,
    parent_id,
    nombre,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    archived: 0,
    protegida: 0,
  };
}

function movimiento(
  fecha: string,
  monto: number,
  origen: { id: string; nombre: string; tipo: TipoCuenta },
  destino: { id: string; nombre: string; tipo: TipoCuenta },
  libro_id = LIBRO,
): Asiento {
  return {
    id: `${fecha}-${monto}-${origen.id}-${destino.id}`,
    libro_id,
    fecha,
    monto,
    cuenta_origen_id: origen.id,
    origen_nombre: origen.nombre,
    origen_tipo: origen.tipo,
    cuenta_destino_id: destino.id,
    destino_nombre: destino.nombre,
    destino_tipo: destino.tipo,
    descripcion: "",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

describe("desglosePorCuenta", () => {
  const INGRESOS = cuenta("ing", "Ingresos", "ingreso");
  const SUELDO = cuenta("sueldo", "Sueldo", "ingreso", "ing");
  const EXTRA = cuenta("extra", "Extra", "ingreso", "ing");
  const GASTOS = cuenta("gas", "Gastos", "gasto");
  const ALIMENTOS = cuenta("alim", "Alimentos", "gasto", "gas");
  const TRANSPORTE = cuenta("transp", "Transporte", "gasto", "gas");
  const ACTIVOS = cuenta("act", "Activos", "activo");
  const CAJA = cuenta("caja", "Caja", "activo", "act");
  const CUENTAS = [
    INGRESOS,
    SUELDO,
    EXTRA,
    GASTOS,
    ALIMENTOS,
    TRANSPORTE,
    ACTIVOS,
    CAJA,
  ];

  function ref(cuenta: Cuenta) {
    return { id: cuenta.id, nombre: cuenta.nombre, tipo: cuenta.tipo };
  }

  it("atribuye ingresos y gastos a la cuenta, con devoluciones restando", () => {
    const datos = [
      movimiento("2026-10-01", 100000, ref(SUELDO), ref(CAJA)),
      movimiento("2026-10-02", 20000, ref(EXTRA), ref(CAJA)),
      movimiento("2026-10-03", 15000, ref(CAJA), ref(ALIMENTOS)),
      movimiento("2026-10-04", 5000, ref(CAJA), ref(TRANSPORTE)),
      // Devolución del gasto: resta a Alimentos.
      movimiento("2026-10-05", 3000, ref(ALIMENTOS), ref(CAJA)),
      // Transferencia entre activos: no aparece en el desglose.
      movimiento("2026-10-06", 4000, ref(ACTIVOS), ref(CAJA)),
      // Otro libro: se ignora.
      movimiento("2026-10-07", 99999, ref(SUELDO), ref(CAJA), OTRO),
      // Fuera del rango pedido.
      movimiento("2026-09-01", 7000, ref(SUELDO), ref(CAJA)),
    ];

    const mapa = desglosePorCuenta(datos, LIBRO, ["2026-10"], CUENTAS);
    expect(mapa.get("2026-10")).toEqual({
      ingresos: [
        { cuentaId: "sueldo", nombre: "Ingresos / Sueldo", monto: 100000 },
        { cuentaId: "extra", nombre: "Ingresos / Extra", monto: 20000 },
      ],
      gastos: [
        { cuentaId: "alim", nombre: "Gastos / Alimentos", monto: 12000 },
        { cuentaId: "transp", nombre: "Gastos / Transporte", monto: 5000 },
      ],
    });
  });

  it("devuelve listas vacías para meses sin movimientos", () => {
    const mapa = desglosePorCuenta([], LIBRO, ["2026-10", "2026-11"], CUENTAS);
    expect(mapa.get("2026-10")).toEqual({ ingresos: [], gastos: [] });
    expect(mapa.get("2026-11")).toEqual({ ingresos: [], gastos: [] });
  });

  it("ordena por monto y limita a 5 cuentas", () => {
    const gastos = Array.from({ length: 7 }, (_, indice) =>
      cuenta(`g${indice}`, `Gasto ${indice}`, "gasto"),
    );
    const datos = gastos.map((gasto, indice) =>
      movimiento(
        "2026-10-01",
        (indice + 1) * 1000,
        ref(CAJA),
        ref(gasto),
      ),
    );
    const mapa = desglosePorCuenta(datos, LIBRO, ["2026-10"], gastos, 5);
    const top = mapa.get("2026-10")?.gastos ?? [];
    expect(top).toHaveLength(5);
    expect(top.map((item) => item.monto)).toEqual([
      7000, 6000, 5000, 4000, 3000,
    ]);
  });
});
