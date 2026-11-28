import { describe, expect, it } from "vitest";
import {
  validarFecha,
  validarId,
  validarMontoPositivo,
  validarNombre,
  validarTipoCuenta,
} from "./validaciones";

const UUID = "11111111-1111-4111-8111-111111111111";

describe("validarId", () => {
  it("acepta un UUID v4", () => {
    expect(() => validarId(UUID)).not.toThrow();
  });

  it("rechaza cualquier otra cosa", () => {
    expect(() => validarId("no-es-uuid")).toThrow(/inválido/);
    expect(() => validarId("11111111-1111-1111-8111-111111111111")).toThrow();
  });
});

describe("validarTipoCuenta", () => {
  it("acepta los cinco tipos", () => {
    for (const tipo of [
      "activo",
      "pasivo",
      "patrimonio",
      "ingreso",
      "gasto",
    ]) {
      expect(validarTipoCuenta(tipo)).toBe(tipo);
    }
  });

  it("rechaza tipos desconocidos", () => {
    expect(() => validarTipoCuenta("categoria")).toThrow(/inválido/);
  });
});

describe("validarNombre", () => {
  it("recorta espacios", () => {
    expect(validarNombre("  Efectivo  ")).toBe("Efectivo");
  });

  it("rechaza vacío", () => {
    expect(() => validarNombre("   ")).toThrow(/vacío/);
  });
});

describe("validarFecha", () => {
  it("acepta fechas reales", () => {
    expect(validarFecha("2026-02-28")).toBe("2026-02-28");
    expect(validarFecha("2024-02-29")).toBe("2024-02-29");
  });

  it("rechaza fechas inexistentes", () => {
    expect(() => validarFecha("2026-02-30")).toThrow(/no existe/);
    expect(() => validarFecha("2025-02-29")).toThrow(/no existe/);
  });

  it("rechaza formatos incorrectos", () => {
    expect(() => validarFecha("28/02/2026")).toThrow(/YYYY-MM-DD/);
  });
});

describe("validarMontoPositivo", () => {
  it("acepta enteros positivos", () => {
    expect(validarMontoPositivo(1)).toBe(1);
    expect(validarMontoPositivo(150000)).toBe(150000);
  });

  it("rechaza cero, negativos y decimales", () => {
    expect(() => validarMontoPositivo(0)).toThrow();
    expect(() => validarMontoPositivo(-1)).toThrow();
    expect(() => validarMontoPositivo(10.5)).toThrow();
  });
});
