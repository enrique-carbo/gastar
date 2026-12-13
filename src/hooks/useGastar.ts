import { useCallback, useEffect, useRef, useState } from "react";
import {
  listarAsientos,
  listarCuentas,
  listarLibros,
  listarMonedas,
  obtenerFlujo,
  obtenerSaldos,
} from "../services/db";
import type {
  Asiento,
  Cuenta,
  FlujoLibro,
  Libro,
  Moneda,
  SaldoCuenta,
} from "../types/dominio";

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useGastar() {
  const [monedas, setMonedas] = useState<Moneda[]>([]);
  const [libros, setLibros] = useState<Libro[]>([]);
  const [cuentas, setCuentas] = useState<Cuenta[]>([]);
  const [asientos, setAsientos] = useState<Asiento[]>([]);
  const [saldos, setSaldos] = useState<SaldoCuenta[]>([]);
  const [flujo, setFlujo] = useState<FlujoLibro[]>([]);
  const [cargando, setCargando] = useState(true);
  const [actualizando, setActualizando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Solo la primera carga desmonta la UI. Las recargas tras una mutación
  // refrescan en segundo plano para no perder filtros, orden ni acordeones.
  const cargado = useRef(false);

  const recargar = useCallback(async () => {
    if (!cargado.current) setCargando(true);
    setActualizando(true);
    try {
      const [m, l, c, a, s, f] = await Promise.all([
        listarMonedas(),
        listarLibros(true),
        listarCuentas(undefined, true),
        listarAsientos(),
        obtenerSaldos(),
        obtenerFlujo(),
      ]);
      setMonedas(m);
      setLibros(l);
      setCuentas(c);
      setAsientos(a);
      setSaldos(s);
      setFlujo(f);
      setError(null);
    } catch (e) {
      setError(mensaje(e));
    } finally {
      cargado.current = true;
      setCargando(false);
      setActualizando(false);
    }
  }, []);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  /** Ejecuta una acción y recarga; devuelve false si falló. */
  const ejecutar = useCallback(
    async (accion: () => Promise<unknown>): Promise<boolean> => {
      try {
        await accion();
        await recargar();
        return true;
      } catch (e) {
        setError(mensaje(e));
        return false;
      }
    },
    [recargar],
  );

  return {
    monedas,
    libros,
    cuentas,
    asientos,
    saldos,
    flujo,
    cargando,
    actualizando,
    error,
    recargar,
    ejecutar,
    limpiarError: () => setError(null),
  };
}
