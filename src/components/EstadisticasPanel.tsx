import { useState } from "react";
import { BarChart3 } from "lucide-react";
import type { Asiento, Cuenta, Libro, Moneda } from "../types/dominio";
import {
  desglosePorCuenta,
  etiquetaMes,
  flujoMensual,
  mesFin,
  type CuentaMonto,
} from "../utils/estadisticas";
import { formatCurrencySeguro } from "../utils/formatCurrency";
import { etiquetaCampo, input, tarjeta } from "./ui";

interface Props {
  asientos: Asiento[];
  libros: Libro[];
  monedas: Moneda[];
  cuentas: Cuenta[];
  libroId: string;
  onCambiarLibro: (id: string) => void;
}

function Barra({
  valor,
  max,
  color,
}: {
  valor: number;
  max: number;
  color: string;
}) {
  const ancho = max > 0 ? (Math.abs(valor) / max) * 100 : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
      <div
        className={`h-full rounded-full ${color}`}
        style={{ width: `${ancho}%` }}
      />
    </div>
  );
}

function ListaCuentas({
  titulo,
  items,
  moneda,
  codigo,
}: {
  titulo: string;
  items: CuentaMonto[];
  moneda: Pick<Moneda, "codigo" | "decimales"> | undefined;
  codigo: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {titulo}
      </p>
      {items.length === 0 ? (
        <p className="mt-1 text-xs text-zinc-400">Sin movimientos.</p>
      ) : (
        <ul className="mt-1 space-y-1">
          {items.map((item) => (
            <li
              key={item.cuentaId}
              className="flex items-baseline justify-between gap-2 text-xs"
            >
              <span
                className="min-w-0 truncate text-zinc-600 dark:text-zinc-300"
                title={item.nombre}
              >
                {item.nombre}
              </span>
              <span className="shrink-0 tabular-nums text-zinc-700 dark:text-zinc-200">
                {formatCurrencySeguro(item.monto, moneda, codigo)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function EstadisticasPanel({
  asientos,
  libros,
  monedas,
  cuentas,
  libroId,
  onCambiarLibro,
}: Props) {
  const [rango, setRango] = useState<6 | 12>(6);
  const fin = mesFin(asientos);
  const seleccionados = libroId
    ? libros.filter((libro) => libro.id === libroId)
    : libros.filter((libro) => !libro.archived);

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Estadísticas</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Flujo mensual por libro. Ingresos menos gastos; las devoluciones se
          descuentan y las transferencias no cuentan.
        </p>
      </div>

      <div className={`${tarjeta} grid gap-3 sm:grid-cols-2`}>
        <label className={etiquetaCampo}>
          Libro seleccionado
          <select
            className={input}
            value={libroId}
            onChange={(e) => onCambiarLibro(e.currentTarget.value)}
          >
            <option value="">Todos</option>
            {libros
              .filter((libro) => !libro.archived)
              .map((libro) => (
                <option key={libro.id} value={libro.id}>
                  {libro.nombre} ({libro.moneda})
                </option>
              ))}
          </select>
        </label>
        <label className={etiquetaCampo}>
          Rango
          <select
            className={input}
            value={rango}
            onChange={(e) => setRango(Number(e.currentTarget.value) as 6 | 12)}
          >
            <option value={6}>Últimos 6 meses</option>
            <option value={12}>Últimos 12 meses</option>
          </select>
        </label>
      </div>

      {seleccionados.length === 0 && (
        <p className={`${tarjeta} text-sm text-zinc-500 dark:text-zinc-400`}>
          Creá un libro para ver estadísticas.
        </p>
      )}

      {seleccionados.map((libro) => {
        const filas = flujoMensual(asientos, libro.id, rango, fin);
        const desgloses = desglosePorCuenta(
          asientos,
          libro.id,
          filas.map((fila) => fila.mes),
          cuentas,
        );
        const max = Math.max(
          1,
          ...filas.flatMap((fila) => [
            Math.abs(fila.ingresos),
            Math.abs(fila.gastos),
          ]),
        );
        const moneda = monedas.find((m) => m.codigo === libro.moneda);
        const hayDatos = filas.some(
          (fila) => fila.ingresos !== 0 || fila.gastos !== 0,
        );

        return (
          <article key={libro.id} className={`${tarjeta} space-y-4`}>
            <header className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-base font-semibold">
                <BarChart3 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                {libro.nombre}
              </h3>
              <span className="rounded-full border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                {libro.moneda}
              </span>
            </header>

            {!hayDatos && (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Todavía no hay movimientos de ingreso o gasto en este rango.
              </p>
            )}

            <ul className="space-y-3">
              {filas.map((fila) => {
                const desglose = desgloses.get(fila.mes);
                const tieneDesglose =
                  desglose !== undefined &&
                  (desglose.ingresos.length > 0 ||
                    desglose.gastos.length > 0);
                return (
                  <li key={fila.mes}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="text-zinc-500 dark:text-zinc-400">
                        {etiquetaMes(fila.mes)}
                      </span>
                      <span
                        className={`shrink-0 font-semibold tabular-nums ${
                          fila.flujo >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {formatCurrencySeguro(fila.flujo, moneda, libro.moneda)}
                      </span>
                    </div>
                    <div className="mt-1 space-y-1">
                      <Barra
                        valor={fila.ingresos}
                        max={max}
                        color="bg-emerald-500"
                      />
                      <Barra valor={fila.gastos} max={max} color="bg-rose-500" />
                    </div>
                    <div className="mt-1 flex justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>
                        Ingresos {formatCurrencySeguro(fila.ingresos, moneda, libro.moneda)}
                      </span>
                      <span>
                        Gastos {formatCurrencySeguro(fila.gastos, moneda, libro.moneda)}
                      </span>
                    </div>
                    {tieneDesglose && desglose && (
                      <details className="mt-2 border-t border-zinc-100 pt-2 dark:border-zinc-800">
                        <summary className="cursor-pointer text-xs font-medium text-zinc-500 transition hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200">
                          Ingresos y gastos por cuenta
                        </summary>
                        <div className="mt-2 grid gap-3 sm:grid-cols-2">
                          <ListaCuentas
                            titulo="Ingresos por cuenta (top 5)"
                            items={desglose.ingresos}
                            moneda={moneda}
                            codigo={libro.moneda}
                          />
                          <ListaCuentas
                            titulo="Gastos por cuenta (top 5)"
                            items={desglose.gastos}
                            moneda={moneda}
                            codigo={libro.moneda}
                          />
                        </div>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          </article>
        );
      })}
    </section>
  );
}
