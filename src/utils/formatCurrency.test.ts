import { describe, expect, it } from "vitest";
import {
  aUnidadesMinimas,
  desdeUnidadesMinimas,
  formatCurrency,
  formatCurrencySeguro,
} from "./formatCurrency";

const ars = { codigo: "ARS", decimales: 2 };

describe("aUnidadesMinimas", () => {
  it("convierte enteros y decimales en es-AR", () => {
    expect(aUnidadesMinimas("1500", 2, "es-AR")).toBe(150000);
    expect(aUnidadesMinimas("1500,50", 2, "es-AR")).toBe(150050);
    expect(aUnidadesMinimas("0,01", 2, "es-AR")).toBe(1);
  });

  it("interpreta el punto como miles en es-AR", () => {
    expect(aUnidadesMinimas("1.234", 2, "es-AR")).toBe(123400);
    expect(aUnidadesMinimas("1.999", 2, "es-AR")).toBe(199900);
    expect(aUnidadesMinimas("12.345.678,90", 2, "es-AR")).toBe(1234567890);
  });

  it("interpreta el punto como decimal en en-US", () => {
    expect(aUnidadesMinimas("1.234", 2, "en-US")).toBe(123);
    expect(aUnidadesMinimas("0.01", 2, "en-US")).toBe(1);
    expect(aUnidadesMinimas("1,234", 2, "en-US")).toBe(123400);
  });

  it("acepta el formato del otro locale cuando hay dos separadores", () => {
    expect(aUnidadesMinimas("1.234,56", 2, "es-AR")).toBe(123456);
    expect(aUnidadesMinimas("1,234.56", 2, "es-AR")).toBe(123456);
    expect(aUnidadesMinimas("1.234,56", 2, "en-US")).toBe(123456);
  });

  it("respeta el decimales de la moneda en un separador único", () => {
    // 0 decimales: el punto separa miles en es-AR.
    expect(aUnidadesMinimas("1.234", 0, "es-AR")).toBe(1234);
    // 3 decimales: el punto es decimal, coincida con el locale o no.
    expect(aUnidadesMinimas("1.234", 3, "es-AR")).toBe(1234);
  });

  it("conserva el signo negativo (ASCII y menos tipográfico)", () => {
    expect(aUnidadesMinimas("-1500", 2, "es-AR")).toBe(-150000);
    expect(aUnidadesMinimas("−1.234", 2, "es-AR")).toBe(-123400);
  });

  it("quita símbolos de moneda", () => {
    expect(aUnidadesMinimas("$ 1500", 2, "es-AR")).toBe(150000);
  });

  it("rechaza montos que no entran en un entero seguro", () => {
    expect(() =>
      aUnidadesMinimas("999999999999999999", 2, "es-AR"),
    ).toThrow();
  });
});

describe("desdeUnidadesMinimas", () => {
  it("es inverso de aUnidadesMinimas (incluso el prellenado en es-AR)", () => {
    for (const unidades of [0, 1, 99, 150050, 1234567890]) {
      const texto = desdeUnidadesMinimas(unidades, 2);
      expect(aUnidadesMinimas(texto, 2, "es-AR")).toBe(unidades);
    }
  });

  it("rellena decimales y respeta el signo", () => {
    expect(desdeUnidadesMinimas(150005, 2)).toBe("1500.05");
    expect(desdeUnidadesMinimas(-150050, 2)).toBe("-1500.50");
    expect(desdeUnidadesMinimas(1500, 0)).toBe("1500");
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

  it("cae al código del libro en vez de mostrar el número crudo", () => {
    const esperado = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(1500);
    expect(formatCurrencySeguro(150000, undefined, "ARS")).toBe(esperado);
  });
});
