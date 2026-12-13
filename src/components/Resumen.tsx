import { useState } from "react";
import { ChevronDown, Layers3 } from "lucide-react";
import type {
  Cuenta,
  FlujoLibro,
  Libro,
  Moneda,
  SaldoCuenta,
} from "../types/dominio";
import { formatCurrencySeguro } from "../utils/formatCurrency";
import {
  agruparPorRaiz,
  crearSaldoTotal,
  indexarSaldos,
  ordenarSaldos,
  rutaSaldo,
} from "../utils/saldos";
import {
  colorRaiz,
  etiqueta,
  etiquetaCampo,
  etiquetaNeutra,
  input,
  tarjeta,
} from "./ui";

interface Props {
  flujo: FlujoLibro[];
  saldos: SaldoCuenta[];
  cuentas: Cuenta[];
  libros: Libro[];
  monedas: Moneda[];
  libroId: string;
  onCambiarLibro: (id: string) => void;
}

export function Resumen({
  flujo,
  saldos,
  cuentas,
  libros,
  monedas,
  libroId,
  onCambiarLibro,
}: Props) {
  const porCodigo = new Map(monedas.map((m) => [m.codigo, m]));
  const saldosPorId = indexarSaldos(saldos);
  const protegidas = new Set(
    cuentas.filter((c) => c.protegida === 1).map((c) => c.id),
  );
  // Guardamos solo las raíces colapsadas: las nuevas aparecen expandidas.
  const [colapsadas, setColapsadas] = useState<Set<string>>(() => new Set());

  function alternarRaiz(id: string): void {
    setColapsadas((anterior) => {
      const siguiente = new Set(anterior);
      if (siguiente.has(id)) siguiente.delete(id);
      else siguiente.add(id);
      return siguiente;
    });
  }

  const saldoTotal = crearSaldoTotal(saldos);

  const porLibro = new Map<string, SaldoCuenta[]>();
  for (const saldo of saldos) {
    const grupo = porLibro.get(saldo.libro_id) ?? [];
    grupo.push(saldo);
    porLibro.set(saldo.libro_id, grupo);
  }

  const flujoVisible = libroId
    ? flujo.filter((fila) => fila.libro_id === libroId)
    : flujo;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Resumen</h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Flujo = ingresos − gastos. Los saldos incluyen sus subcuentas.
            Tocá una raíz para desplegarla o plegarla.
          </p>
        </div>
        <label className={`${etiquetaCampo} w-full sm:w-56`}>
          Libro seleccionado
          <select
            className={input}
            value={libroId}
            onChange={(e) => onCambiarLibro(e.currentTarget.value)}
          >
            <option value="">Todos</option>
            {libros
              .filter((l) => !l.archived)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nombre} ({l.moneda})
                </option>
              ))}
          </select>
        </label>
      </div>

      {flujoVisible.length === 0 && (
        <p className={`${tarjeta} text-sm text-zinc-500 dark:text-zinc-400`}>
          {libros.length === 0
            ? "Creá un libro en la pestaña Libros para empezar."
            : "Este libro todavía no tiene asientos."}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {flujoVisible.map((fila) => {
          const moneda = porCodigo.get(fila.moneda);
          const formato = (n: number) =>
            formatCurrencySeguro(n, moneda, fila.moneda);
          const cuentasLibro = ordenarSaldos(
            (porLibro.get(fila.libro_id) ?? []).filter((s) => !s.archived),
            saldosPorId,
          );
          const raices = agruparPorRaiz(cuentasLibro, saldosPorId);

          return (
            <article key={fila.libro_id} className={tarjeta}>
              <header className="mb-4 flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold">{fila.libro_nombre}</h3>
                <span className={`${etiqueta} ${etiquetaNeutra}`}>
                  {fila.moneda}
                </span>
              </header>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="min-w-0 rounded-xl bg-zinc-50 p-2 dark:bg-zinc-950">
                  <p className="text-[11px] uppercase tracking-wide text-zinc-500">
                    Ingresos
                  </p>
                  <p className="mt-1 truncate text-sm font-semibold tabular-nums">
                    {formato(fila.ingresos)}
                  </p>
                </div>
                <div className="min-w-0 rounded-xl bg-zinc-50 p-2 dark:bg-zinc-950">
                  <p className="text-[11px] uppercase tracking-wide text-zinc-500">
                    Gastos
                  </p>
                  <p className="mt-1 truncate text-sm font-semibold tabular-nums">
                    {formato(fila.gastos)}
                  </p>
                </div>
                <div className="min-w-0 rounded-xl bg-emerald-50 p-2 dark:bg-emerald-950/40">
                  <p className="text-[11px] uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                    Flujo
                  </p>
                  <p className="mt-1 truncate text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {formato(fila.flujo)}
                  </p>
                </div>
              </div>

              <div className="mt-4 space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                {raices.map(({ raiz, hijos: hijosRaiz }) => {
                  const protegida = protegidas.has(raiz.cuenta_id);
                  const color = colorRaiz[raiz.tipo];
                  const abierta = !colapsadas.has(raiz.cuenta_id);
                  return (
                    <div
                      key={raiz.cuenta_id}
                      className={`overflow-hidden rounded-xl border ${
                        protegida
                          ? color.tarjeta
                          : "border-zinc-200 dark:border-zinc-800"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => alternarRaiz(raiz.cuenta_id)}
                        aria-expanded={abierta}
                        className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition ${
                          protegida
                            ? color.hover
                            : "bg-zinc-50 hover:bg-zinc-100 dark:bg-zinc-900 dark:hover:bg-zinc-800"
                        }`}
                      >
                        <span
                          className={`flex min-w-0 items-center gap-2 text-sm ${
                            protegida
                              ? `font-semibold ${color.texto}`
                              : "font-medium text-zinc-800 dark:text-zinc-200"
                          }`}
                        >
                          {protegida && (
                            <Layers3 className={`h-4 w-4 shrink-0 ${color.icono}`} />
                          )}
                          <span className="truncate">{raiz.cuenta_nombre}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span
                            className={`text-sm tabular-nums ${
                              protegida
                                ? `font-semibold ${color.monto}`
                                : "font-medium"
                            }`}
                          >
                            {formato(saldoTotal(raiz.cuenta_id))}
                          </span>
                          <ChevronDown
                            className={`h-4 w-4 text-zinc-400 transition-transform ${
                              abierta ? "" : "-rotate-90"
                            }`}
                          />
                        </span>
                      </button>
                      {abierta && (
                        <div className="space-y-1 border-t border-zinc-100 bg-white/60 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/40">
                          {hijosRaiz.map((saldo) => {
                            const nivel = rutaSaldo(saldo, saldosPorId).length - 2;
                            return (
                              <div
                                key={saldo.cuenta_id}
                                className="flex items-center justify-between gap-3 text-sm"
                                style={{ paddingLeft: `${nivel * 12}px` }}
                              >
                                <span className="truncate text-zinc-600 dark:text-zinc-300">
                                  {saldo.cuenta_nombre}
                                </span>
                                <span className="shrink-0 font-medium tabular-nums">
                                  {formato(saldoTotal(saldo.cuenta_id))}
                                </span>
                              </div>
                            );
                          })}
                          {hijosRaiz.length === 0 && (
                            <p className="text-xs text-zinc-400">
                              Sin cuentas hijas.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
