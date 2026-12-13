import { describe, expect, it } from "vitest";
import type { SaldoCuenta } from "../types/dominio";
import {
  agruparPorRaiz,
  crearSaldoTotal,
  indexarSaldos,
  ordenarSaldos,
  raizDeSaldo,
  rutaSaldo,
} from "./saldos";

function saldo(
  datos: Partial<SaldoCuenta> &
    Pick<SaldoCuenta, "cuenta_id" | "cuenta_nombre" | "tipo">,
): SaldoCuenta {
  return {
    libro_id: "libro",
    libro_nombre: "Casa",
    moneda: "ARS",
    parent_id: null,
    archived: 0,
    saldo: 0,
    cantidad_movimientos: 0,
    ...datos,
  };
}

const activos = saldo({
  cuenta_id: "act",
  cuenta_nombre: "Activos",
  tipo: "activo",
  saldo: 100,
});
const efectivo = saldo({
  cuenta_id: "ef",
  cuenta_nombre: "Efectivo",
  tipo: "activo",
  parent_id: "act",
  saldo: 50,
});
const caja = saldo({
  cuenta_id: "caja",
  cuenta_nombre: "Caja",
  tipo: "activo",
  parent_id: "act",
  saldo: 25,
});
const subcaja = saldo({
  cuenta_id: "sub",
  cuenta_nombre: "Sub",
  tipo: "activo",
  parent_id: "caja",
  saldo: 5,
});
const TODOS = [activos, efectivo, caja, subcaja];

describe("crearSaldoTotal", () => {
  it("suma la cuenta y todos sus descendientes", () => {
    const total = crearSaldoTotal(TODOS);
    expect(total("act")).toBe(180);
    expect(total("caja")).toBe(30);
    expect(total("ef")).toBe(50);
    expect(total("sub")).toBe(5);
  });

  it("devuelve 0 para una cuenta inexistente", () => {
    expect(crearSaldoTotal(TODOS)("no-existe")).toBe(0);
  });

  it("incluye cuentas archivadas en el acumulado", () => {
    const archivada = { ...efectivo, archived: 1 };
    const total = crearSaldoTotal([activos, archivada, caja, subcaja]);
    expect(total("act")).toBe(180);
  });
});

describe("rutaSaldo y raizDeSaldo", () => {
  it("arma la ruta desde la raíz", () => {
    const porId = indexarSaldos(TODOS);
    expect(rutaSaldo(subcaja, porId)).toEqual(["Activos", "Caja", "Sub"]);
    expect(raizDeSaldo(subcaja, porId).cuenta_id).toBe("act");
  });

  it("corta si falta un ancestro en el índice", () => {
    const huerfano = saldo({
      cuenta_id: "huerfano",
      cuenta_nombre: "Huérfano",
      tipo: "gasto",
      parent_id: "inexistente",
    });
    const porId = indexarSaldos([huerfano]);
    expect(rutaSaldo(huerfano, porId)).toEqual(["Huérfano"]);
    expect(raizDeSaldo(huerfano, porId).cuenta_id).toBe("huerfano");
  });
});

describe("agruparPorRaiz", () => {
  it("agrupa hijos bajo su raíz y ordena por tipo", () => {
    const pasivos = saldo({
      cuenta_id: "pas",
      cuenta_nombre: "Pasivos",
      tipo: "pasivo",
      saldo: 10,
    });
    const tarjeta = saldo({
      cuenta_id: "tarj",
      cuenta_nombre: "Tarjeta",
      tipo: "pasivo",
      parent_id: "pas",
      saldo: 20,
    });
    const porId = indexarSaldos([...TODOS, pasivos, tarjeta]);

    const grupos = agruparPorRaiz([efectivo, caja, subcaja, tarjeta], porId);
    expect(grupos.map((grupo) => grupo.raiz.cuenta_id)).toEqual([
      "act",
      "pas",
    ]);
    expect(grupos[0].hijos.map((hijo) => hijo.cuenta_id)).toEqual([
      "ef",
      "caja",
      "sub",
    ]);
  });

  it("agrupa bajo un padre archivado que no está entre los visibles", () => {
    const archivada = saldo({
      cuenta_id: "arc",
      cuenta_nombre: "Archivada",
      tipo: "activo",
      archived: 1,
    });
    const hija = saldo({
      cuenta_id: "hija",
      cuenta_nombre: "Hija",
      tipo: "activo",
      parent_id: "arc",
    });
    const grupos = agruparPorRaiz([hija], indexarSaldos([archivada, hija]));
    expect(grupos[0].raiz.cuenta_id).toBe("arc");
  });
});

describe("ordenarSaldos", () => {
  it("ordena por tipo y luego por ruta", () => {
    const ingreso = saldo({
      cuenta_id: "ing",
      cuenta_nombre: "Sueldo",
      tipo: "ingreso",
    });
    const gasto = saldo({
      cuenta_id: "gto",
      cuenta_nombre: "Alimentos",
      tipo: "gasto",
    });
    const porId = indexarSaldos([...TODOS, ingreso, gasto]);
    const orden = ordenarSaldos([ingreso, gasto, efectivo], porId);
    expect(orden.map((s) => s.cuenta_id)).toEqual(["ef", "ing", "gto"]);
  });
});
