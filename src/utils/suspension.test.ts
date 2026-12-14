import { afterEach, describe, expect, it } from "vitest";
import {
  estaSuspendido,
  reiniciarSuspensiones,
  suspenderAutoBloqueo,
  suscribirSuspension,
} from "./suspension";

afterEach(() => reiniciarSuspensiones());

describe("suspensión del auto-bloqueo", () => {
  it("suspende hasta liberar", () => {
    expect(estaSuspendido()).toBe(false);
    const liberar = suspenderAutoBloqueo();
    expect(estaSuspendido()).toBe(true);
    liberar();
    expect(estaSuspendido()).toBe(false);
  });

  it("anida suspensiones", () => {
    const primera = suspenderAutoBloqueo();
    const segunda = suspenderAutoBloqueo();
    expect(estaSuspendido()).toBe(true);

    primera();
    expect(estaSuspendido()).toBe(true);
    segunda();
    expect(estaSuspendido()).toBe(false);
  });

  it("liberar dos veces no baja de cero", () => {
    const liberar = suspenderAutoBloqueo();
    liberar();
    liberar();
    expect(estaSuspendido()).toBe(false);

    const otra = suspenderAutoBloqueo();
    expect(estaSuspendido()).toBe(true);
    otra();
  });

  it("notifica a los suscriptores", () => {
    const estados: boolean[] = [];
    const desuscribir = suscribirSuspension(() =>
      estados.push(estaSuspendido()),
    );

    const liberar = suspenderAutoBloqueo();
    liberar();
    desuscribir();

    expect(estados).toEqual([true, false]);
  });
});
