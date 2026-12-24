import { describe, expect, it } from "vitest";
import {
  diasDesde,
  necesitaRecordatorio,
  nombreBackup,
} from "./backup";

describe("diasDesde", () => {
  it("devuelve null si nunca hubo backup", () => {
    expect(diasDesde(null)).toBeNull();
  });

  it("devuelve null si la fecha es inválida", () => {
    expect(diasDesde("no-es-fecha")).toBeNull();
  });

  it("cuenta días completos en calendario UTC", () => {
    const referencia = new Date("2026-12-01T12:00:00.000Z");
    expect(diasDesde("2026-11-01T20:00:00.000Z", referencia)).toBe(30);
    expect(diasDesde("2026-11-30T20:00:00.000Z", referencia)).toBe(1);
  });

  it("no cuenta un backup del futuro como viejo", () => {
    const referencia = new Date("2026-12-01T12:00:00.000Z");
    expect(diasDesde("2026-12-05T12:00:00.000Z", referencia)).toBe(-4);
  });
});

describe("necesitaRecordatorio", () => {
  it("avisar siempre si nunca se exportó", () => {
    expect(necesitaRecordatorio(null)).toBe(true);
  });

  it("avisa a los 30 días, no antes", () => {
    expect(necesitaRecordatorio(29)).toBe(false);
    expect(necesitaRecordatorio(30)).toBe(true);
  });

  it("respeta un umbral personalizado", () => {
    expect(necesitaRecordatorio(7, 7)).toBe(true);
    expect(necesitaRecordatorio(6, 7)).toBe(false);
  });
});

describe("nombreBackup", () => {
  it("incluye la fecha local en formato YYYY-MM-DD", () => {
    expect(nombreBackup(new Date(2026, 11, 24, 12))).toBe(
      "gastar-backup-2026-12-24.zip",
    );
  });
});
