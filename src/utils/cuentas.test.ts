import { describe, expect, it } from "vitest";
import type { Cuenta, TipoCuenta } from "../types/dominio";
import { efectoEnSaldo, etiquetaCuenta, raizCuenta, rutaCuenta } from "./cuentas";

function cuenta(
  id: string,
  nombre: string,
  tipo: TipoCuenta,
  parent_id: string | null = null,
): Cuenta {
  return {
    id,
    libro_id: "11111111-1111-4111-8111-111111111111",
    tipo,
    parent_id,
    nombre,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    archived: 0,
    protegida: 0,
  };
}

describe("rutaCuenta / etiquetaCuenta", () => {
  const activos = cuenta("a0000001-0000-4000-8000-000000000001", "Activos", "activo");
  const efectivo = cuenta(
    "a0000002-0000-4000-8000-000000000002",
    "Efectivo",
    "activo",
    activos.id,
  );
  const porId = new Map([activos, efectivo].map((c) => [c.id, c]));

  it("arma la ruta desde la raíz", () => {
    expect(rutaCuenta(efectivo, porId).map((c) => c.nombre)).toEqual([
      "Activos",
      "Efectivo",
    ]);
  });

  it("corta si hay un padre inexistente", () => {
    const huerfano = cuenta(
      "a0000003-0000-4000-8000-000000000003",
      "Huérfano",
      "activo",
      "00000000-0000-4000-8000-000000000000",
    );
    expect(etiquetaCuenta(huerfano, porId)).toBe("Huérfano");
  });
});

describe("raizCuenta", () => {
  const activos = cuenta("a0000001-0000-4000-8000-000000000001", "Activos", "activo");
  const efectivo = cuenta(
    "a0000002-0000-4000-8000-000000000002",
    "Efectivo",
    "activo",
    activos.id,
  );
  const caja = cuenta(
    "a0000003-0000-4000-8000-000000000003",
    "Caja",
    "activo",
    efectivo.id,
  );
  const porId = new Map([activos, efectivo, caja].map((c) => [c.id, c]));

  it("devuelve la propia cuenta si es raíz", () => {
    expect(raizCuenta(activos, porId).id).toBe(activos.id);
  });

  it("sube hasta la raíz aunque haya varios niveles", () => {
    expect(raizCuenta(caja, porId).id).toBe(activos.id);
  });

  it("si el padre no existe, se devuelve a sí misma", () => {
    const huerfano = cuenta(
      "a0000004-0000-4000-8000-000000000004",
      "Huérfano",
      "activo",
      "00000000-0000-4000-8000-000000000000",
    );
    expect(raizCuenta(huerfano, porId).id).toBe(huerfano.id);
  });
});

describe("efectoEnSaldo", () => {
  const casos: [TipoCuenta, boolean, number][] = [
    ["activo", true, -100],
    ["activo", false, 100],
    ["gasto", true, -100],
    ["gasto", false, 100],
    ["pasivo", true, 100],
    ["pasivo", false, -100],
    ["ingreso", true, 100],
    ["ingreso", false, -100],
    ["patrimonio", true, 100],
    ["patrimonio", false, -100],
  ];

  it.each(casos)("%s con esOrigen=%s da %i", (tipo, esOrigen, esperado) => {
    expect(efectoEnSaldo(tipo, esOrigen, 100)).toBe(esperado);
  });

  it("pagar la tarjeta baja el activo y la deuda", () => {
    expect(efectoEnSaldo("activo", true, 5000)).toBe(-5000);
    expect(efectoEnSaldo("pasivo", false, 5000)).toBe(-5000);
  });

  it("comprar con tarjeta sube la deuda y el gasto", () => {
    expect(efectoEnSaldo("pasivo", true, 3000)).toBe(3000);
    expect(efectoEnSaldo("gasto", false, 3000)).toBe(3000);
  });

  it("una transferencia no cambia la suma de activos", () => {
    const total =
      efectoEnSaldo("activo", true, 5000) + efectoEnSaldo("activo", false, 5000);
    expect(total).toBe(0);
  });
});
