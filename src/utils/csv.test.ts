import { describe, expect, it } from "vitest";
import type { Asiento, Libro, Moneda } from "../types/dominio";
import { asientosACsv, escaparCsv } from "./csv";

const LIBRO: Libro = {
  id: "l1",
  nombre: "Casa",
  descripcion: null,
  moneda: "ARS",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  archived: 0,
};

const MONEDAS: Moneda[] = [
  { codigo: "ARS", simbolo: "$", decimales: 2, nombre_i18n: "currency.ars" },
];

const ASIENTO: Asiento = {
  id: "a1",
  libro_id: "l1",
  fecha: "2026-12-24",
  monto: 1500,
  cuenta_origen_id: "c1",
  cuenta_destino_id: "c2",
  origen_nombre: "Efectivo",
  origen_tipo: "activo",
  destino_nombre: "Alimentos",
  destino_tipo: "gasto",
  descripcion: "Compra, con \"comillas\"",
  created_at: "2026-12-24T10:00:00.000Z",
  updated_at: "2026-12-24T10:00:00.000Z",
};

describe("escaparCsv", () => {
  it("deja intactos los campos simples", () => {
    expect(escaparCsv("Efectivo")).toBe("Efectivo");
  });

  it("encierra entre comillas y duplica las comillas internas", () => {
    expect(escaparCsv('Compra, con "comillas"')).toBe(
      '"Compra, con ""comillas"""',
    );
  });

  it("también escapa saltos de línea", () => {
    expect(escaparCsv("uno\ndos")).toBe('"uno\ndos"');
  });
});

describe("asientosACsv", () => {
  it("incluye cabecera, monto decimal y moneda del libro", () => {
    const csv = asientosACsv([ASIENTO], [LIBRO], MONEDAS);
    expect(csv).toBe(
      [
        "fecha,libro,moneda,monto,cuenta_origen,cuenta_destino,descripcion",
        '2026-12-24,Casa,ARS,15.00,Efectivo,Alimentos,"Compra, con ""comillas"""',
        "",
      ].join("\r\n"),
    );
  });

  it("respeta los decimales de la moneda", () => {
    const ceroDecimales: Moneda[] = [
      { codigo: "JPY", simbolo: "¥", decimales: 0, nombre_i18n: "currency.jpy" },
    ];
    const libro = { ...LIBRO, moneda: "JPY" };
    const asiento = { ...ASIENTO, monto: 1500 };
    const csv = asientosACsv([asiento], [libro], ceroDecimales);
    expect(csv.split("\r\n")[1]).toBe(
      "2026-12-24,Casa,JPY,1500,Efectivo,Alimentos,\"Compra, con \"\"comillas\"\"\"",
    );
  });
});
