import { describe, expect, it } from "vitest";
import { aUnidadesMinimas, formatCurrency } from "./formatCurrency";

const ars = { codigo: "ARS", decimales: 2 };

describe("aUnidadesMinimas", () => {
  it("convierte enteros y decimales", () => {
    expect(aUnidadesMinimas("1500", 2)).toBe(150000);
    expect(aUnidadesMinimas("1500,50", 2)).toBe(150050);
    expect(aUnidadesMinimas("0.01", 2)).toBe(1);
  });

  it("conserva el signo negativo", () => {
    expect(aUnidadesMinimas("-1500", 2)).toBe(-150000);
  });

  it("trunca los decimales sobrantes", () => {
    expect(aUnidadesMinimas("1.999", 2)).toBe(199);
  });

  it("rechaza montos que no entran en un entero seguro", () => {
    expect(() => aUnidadesMinimas("999999999999999999", 2)).toThrow();
  });
});

describe("formatCurrency", () => {
  it("divide por la escala de la moneda", () => {
    const esperado = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(1500);
    expect(formatCurrency(150000, ars)).toBe(esperado);
  });

  it("respeta monedas sin decimales", () => {
    const jpy = { codigo: "JPY", decimales: 0 };
    const esperado = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "JPY",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(1500);
    expect(formatCurrency(1500, jpy)).toBe(esperado);
  });
});
