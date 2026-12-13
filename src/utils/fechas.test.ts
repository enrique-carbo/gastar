import { describe, expect, it } from "vitest";
import { fechaHoyLocal } from "./fechas";

describe("fechaHoyLocal", () => {
  it("usa el día del calendario local", () => {
    expect(fechaHoyLocal(new Date(2026, 0, 15, 23, 30))).toBe("2026-01-15");
    expect(fechaHoyLocal(new Date(2026, 11, 31, 0, 5))).toBe("2026-12-31");
  });

  it("rellena mes y día con ceros", () => {
    expect(fechaHoyLocal(new Date(2026, 0, 2, 12))).toBe("2026-01-02");
  });

  it("no depende de la hora UTC", () => {
    // A las 23:30 locales, un Date obtenido por toISOString podría saltar de
    // día según el offset; los componentes locales deben ganar.
    const fecha = new Date(2026, 5, 10, 23, 59);
    expect(fechaHoyLocal(fecha)).toBe("2026-06-10");
  });
});
