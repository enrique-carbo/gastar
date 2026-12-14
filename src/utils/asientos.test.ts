import { describe, expect, it } from "vitest";
import type { Asiento } from "../types/dominio";
import { filtrarAsientos } from "./asientos";

function asiento(
  datos: Partial<Asiento> & Pick<Asiento, "id" | "fecha">,
): Asiento {
  return {
    libro_id: "libro",
    monto: 100,
    cuenta_origen_id: "origen",
    cuenta_destino_id: "destino",
    origen_nombre: "Origen",
    origen_tipo: "activo",
    destino_nombre: "Destino",
    destino_tipo: "gasto",
    descripcion: "",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...datos,
  };
}

const VACIO = {
  libroId: "",
  cuentaId: "",
  desde: "",
  hasta: "",
  texto: "",
};

const DATOS = [
  asiento({ id: "1", fecha: "2026-10-01", descripcion: "Supermercado" }),
  asiento({
    id: "2",
    fecha: "2026-10-15",
    descripcion: "Nafta",
    cuenta_origen_id: "caja",
    origen_nombre: "Caja",
  }),
  asiento({
    id: "3",
    fecha: "2026-11-01",
    libro_id: "otro",
    cuenta_destino_id: "alimentos",
    destino_nombre: "Alimentos",
  }),
  asiento({
    id: "4",
    fecha: "2026-09-30",
    descripcion: "Sueldo",
    origen_nombre: "Sueldo",
  }),
];

function ids(filtros: Partial<typeof VACIO>): string[] {
  return filtrarAsientos(DATOS, { ...VACIO, ...filtros }).map((a) => a.id);
}

describe("filtrarAsientos", () => {
  it("sin filtros devuelve todo", () => {
    expect(ids({})).toEqual(["1", "2", "3", "4"]);
  });

  it("filtra por libro", () => {
    expect(ids({ libroId: "libro" })).toEqual(["1", "2", "4"]);
    expect(ids({ libroId: "otro" })).toEqual(["3"]);
  });

  it("filtra por cuenta como origen o destino", () => {
    expect(ids({ cuentaId: "caja" })).toEqual(["2"]);
    expect(ids({ cuentaId: "destino" })).toEqual(["1", "2", "4"]);
  });

  it("filtra por rango de fechas inclusivo", () => {
    expect(ids({ desde: "2026-10-01", hasta: "2026-10-15" })).toEqual([
      "1",
      "2",
    ]);
    expect(ids({ desde: "2026-10-15" })).toEqual(["2", "3"]);
    expect(ids({ hasta: "2026-09-30" })).toEqual(["4"]);
  });

  it("busca en descripción, origen y destino sin distinguir mayúsculas", () => {
    expect(ids({ texto: "super" })).toEqual(["1"]);
    expect(ids({ texto: "NAFTA" })).toEqual(["2"]);
    expect(ids({ texto: "caja" })).toEqual(["2"]);
    expect(ids({ texto: "alimentos" })).toEqual(["3"]);
    expect(ids({ texto: "   " })).toEqual(["1", "2", "3", "4"]);
  });

  it("combina los filtros", () => {
    expect(
      ids({ libroId: "libro", desde: "2026-10-01", texto: "super" }),
    ).toEqual(["1"]);
    expect(ids({ libroId: "otro", texto: "nafta" })).toEqual([]);
  });
});
