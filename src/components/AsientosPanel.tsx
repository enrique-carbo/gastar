import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowRightLeft,
  ChevronDown,
  Download,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import {
  actualizarAsiento,
  crearAsiento,
  eliminarAsiento,
} from "../services/db";
import { exportarAsientosCsv } from "../services/exportar";
import type { Asiento, Cuenta, Libro, Moneda } from "../types/dominio";
import { ETIQUETAS_TIPO, TIPOS_CUENTA } from "../types/dominio";
import { filtrarAsientos } from "../utils/asientos";
import { asientosACsv } from "../utils/csv";
import { efectoEnSaldo, etiquetaCuenta } from "../utils/cuentas";
import {
  aUnidadesMinimas,
  desdeUnidadesMinimas,
  formatCurrencySeguro,
  marcadoresNumericos,
} from "../utils/formatCurrency";
import { fechaHoyLocal } from "../utils/fechas";
import { ConfirmarDialog } from "./ConfirmarDialog";
import {
  boton,
  colorTipo,
  etiqueta,
  etiquetaCampo,
  etiquetaCampoFecha,
  input,
  tarjeta,
  tituloSeccion,
} from "./ui";

type Orden = "fecha-desc" | "fecha-asc" | "monto-desc" | "monto-asc";

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface Props {
  asientos: Asiento[];
  libros: Libro[];
  cuentas: Cuenta[];
  monedas: Moneda[];
  libroId: string;
  onCambiarLibro: (id: string) => void;
  ejecutar: (accion: () => Promise<unknown>) => Promise<boolean>;
  nuevoAsientoSolicitado: boolean;
  onNuevoAsientoAbierto: () => void;
}

export function AsientosPanel({
  asientos,
  libros,
  cuentas,
  monedas,
  libroId,
  onCambiarLibro,
  ejecutar,
  nuevoAsientoSolicitado,
  onNuevoAsientoAbierto,
}: Props) {
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [fecha, setFecha] = useState(fechaHoyLocal);
  const [monto, setMonto] = useState("");
  const [origenId, setOrigenId] = useState("");
  const [destinoId, setDestinoId] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [confirmar, setConfirmar] = useState<{
    titulo: string;
    descripcion: string;
    accion: () => void;
  } | null>(null);
  const [filtroCuenta, setFiltroCuenta] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [orden, setOrden] = useState<Orden>("fecha-desc");
  const [exportando, setExportando] = useState(false);
  const [avisoCsv, setAvisoCsv] = useState<{
    tipo: "ok" | "error";
    texto: string;
  } | null>(null);

  const porId = new Map(cuentas.map((c) => [c.id, c]));
  const librosPorId = new Map(libros.map((l) => [l.id, l]));
  const monedasPorCodigo = new Map(monedas.map((m) => [m.codigo, m]));

  const etiquetaCuentaPorId = (cuenta: Cuenta) => etiquetaCuenta(cuenta, porId);

  const libroActual = librosPorId.get(libroId);
  const monedaActual = libroActual
    ? monedasPorCodigo.get(libroActual.moneda)
    : undefined;
  const decimales = monedaActual?.decimales ?? 2;
  const marcadorDecimal = marcadoresNumericos().decimal;

  const cuentaOrigen = porId.get(origenId);
  const cuentaDestino = porId.get(destinoId);

  const montoVista = (() => {
    if (!monto.trim()) return 0;
    try {
      return aUnidadesMinimas(monto, decimales);
    } catch {
      return 0;
    }
  })();

  function formatoEfecto(unidades: number): string {
    const signo = unidades < 0 ? "−" : "+";
    const texto = libroActual
      ? formatCurrencySeguro(Math.abs(unidades), monedaActual, libroActual.moneda)
      : String(Math.abs(unidades));
    return `${signo}${texto}`;
  }

  const cuentasDelLibro = cuentas
    .filter((c) => c.libro_id === libroId && !c.archived)
    .slice()
    .sort((a, b) =>
      etiquetaCuentaPorId(a).localeCompare(etiquetaCuentaPorId(b)),
    );

  function opcionesCuenta() {
    return TIPOS_CUENTA.map((tipo) => {
      const grupo = cuentasDelLibro.filter((c) => c.tipo === tipo);
      if (grupo.length === 0) return null;
      return (
        <optgroup key={tipo} label={ETIQUETAS_TIPO[tipo]}>
          {grupo.map((c) => (
            <option key={c.id} value={c.id}>
              {etiquetaCuentaPorId(c)}
            </option>
          ))}
        </optgroup>
      );
    });
  }

  const limpiar = useCallback(() => {
    setFormularioAbierto(false);
    setEditando(null);
    setFecha(fechaHoyLocal());
    setMonto("");
    setOrigenId("");
    setDestinoId("");
    setDescripcion("");
  }, []);

  useEffect(() => {
    if (!nuevoAsientoSolicitado) return;
    limpiar();
    setFormularioAbierto(true);
    const reducido = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({ top: 0, behavior: reducido ? "auto" : "smooth" });
    onNuevoAsientoAbierto();
  }, [nuevoAsientoSolicitado, limpiar, onNuevoAsientoAbierto]);

  function empezarEditar(asiento: Asiento) {
    const libro = librosPorId.get(asiento.libro_id);
    const dec = monedasPorCodigo.get(libro?.moneda ?? "")?.decimales ?? 2;
    setFormularioAbierto(true);
    setEditando(asiento.id);
    setFiltroCuenta("");
    onCambiarLibro(asiento.libro_id);
    setFecha(asiento.fecha);
    setMonto(desdeUnidadesMinimas(asiento.monto, dec));
    setOrigenId(asiento.cuenta_origen_id);
    setDestinoId(asiento.cuenta_destino_id);
    setDescripcion(asiento.descripcion);
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (guardando || !libroId || !origenId || !destinoId) return;
    setGuardando(true);
    try {
      const ok = await ejecutar(async () => {
        const datos = {
          libroId,
          fecha,
          montoUnidades: aUnidadesMinimas(monto, decimales),
          origenId,
          destinoId,
          descripcion,
        };
        if (editando) await actualizarAsiento(editando, datos);
        else await crearAsiento(datos);
      });
      if (ok) limpiar();
    } finally {
      setGuardando(false);
    }
  }

  function limpiarFiltros(): void {
    setFiltroCuenta("");
    setDesde("");
    setHasta("");
    setBusqueda("");
  }

  const cuentasFiltro = cuentas
    .filter((c) => c.libro_id === libroId)
    .slice()
    .sort((a, b) => etiquetaCuentaPorId(a).localeCompare(etiquetaCuentaPorId(b)));

  const visibles = filtrarAsientos(asientos, {
    libroId,
    cuentaId: filtroCuenta,
    desde,
    hasta,
    texto: busqueda,
  })
    .slice()
    .sort((a, b) => {
      switch (orden) {
        case "fecha-asc":
          return (
            a.fecha.localeCompare(b.fecha) ||
            a.created_at.localeCompare(b.created_at)
          );
        case "monto-desc":
          return b.monto - a.monto;
        case "monto-asc":
          return a.monto - b.monto;
        default:
          return (
            b.fecha.localeCompare(a.fecha) ||
            b.created_at.localeCompare(a.created_at)
          );
      }
    });

  async function exportarCsv(): Promise<void> {
    if (exportando || visibles.length === 0) return;
    setExportando(true);
    setAvisoCsv(null);
    try {
      const csv = asientosACsv(visibles, libros, monedas);
      const guardado = await exportarAsientosCsv(csv);
      if (guardado) {
        setAvisoCsv({
          tipo: "ok",
          texto: `Se exportaron ${visibles.length} asientos a CSV.`,
        });
      }
    } catch (e) {
      setAvisoCsv({ tipo: "error", texto: mensaje(e) });
    } finally {
      setExportando(false);
    }
  }

  return (
    <section className="space-y-6">
      <div className={tarjeta}>
        <button
          type="button"
          onClick={() => setFormularioAbierto((abierto) => !abierto)}
          aria-expanded={formularioAbierto}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <span className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span className="text-lg font-semibold">
              {editando ? "Editar asiento" : "Nuevo asiento"}
            </span>
          </span>
          <ChevronDown
            className={`h-4 w-4 text-zinc-400 transition-transform ${
              formularioAbierto ? "" : "-rotate-90"
            }`}
          />
        </button>
        {formularioAbierto && (
          <form
            onSubmit={guardar}
            className="space-y-4 border-t border-zinc-100 px-4 py-4 dark:border-zinc-800"
          >
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Un movimiento va desde una cuenta hacia otra. El monto siempre es
              positivo.
            </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className={etiquetaCampo}>
            Libro
            <select
              className={input}
              value={libroId}
              onChange={(e) => {
                const nuevo = e.currentTarget.value;
                if (nuevo !== libroId) {
                  setOrigenId("");
                  setDestinoId("");
                  setFiltroCuenta("");
                }
                onCambiarLibro(nuevo);
              }}
              required
            >
              <option value="">— Elegí un libro —</option>
              {libros
                .filter((l) => !l.archived)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nombre} ({l.moneda})
                  </option>
                ))}
            </select>
          </label>

          <label className={etiquetaCampo}>
            Fecha
            <input
              className={input}
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.currentTarget.value)}
              required
            />
          </label>

          <label className={etiquetaCampo}>
            Monto ({monedaActual?.codigo ?? "sin libro"})
            <input
              className={input}
              inputMode="decimal"
              value={monto}
              onChange={(e) => setMonto(e.currentTarget.value)}
              placeholder={
                decimales > 0
                  ? `0${marcadorDecimal}${"0".repeat(decimales)}`
                  : "0"
              }
              required
            />
            {montoVista > 0 && libroActual && (
              <span className="text-xs font-normal text-zinc-400">
                Se interpreta como{" "}
                {formatCurrencySeguro(
                  montoVista,
                  monedaActual,
                  libroActual.moneda,
                )}
              </span>
            )}
          </label>

          <label className={etiquetaCampo}>
            Descripción
            <input
              className={input}
              value={descripcion}
              onChange={(e) => setDescripcion(e.currentTarget.value)}
              placeholder="Opcional"
            />
          </label>

          <label className={etiquetaCampo}>
            Desde
            <select
              className={input}
              value={origenId}
              onChange={(e) => setOrigenId(e.currentTarget.value)}
              required
            >
              <option value="">— Cuenta de origen —</option>
              {opcionesCuenta()}
            </select>
          </label>

          <label className={etiquetaCampo}>
            Hacia
            <select
              className={input}
              value={destinoId}
              onChange={(e) => setDestinoId(e.currentTarget.value)}
              required
            >
              <option value="">— Cuenta de destino —</option>
              {opcionesCuenta()}
            </select>
          </label>
        </div>

        {cuentaOrigen && cuentaDestino && origenId === destinoId && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
            Origen y destino deben ser cuentas distintas.
          </p>
        )}

        {cuentaOrigen &&
          cuentaDestino &&
          origenId !== destinoId &&
          montoVista > 0 && (
            <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-3 dark:border-zinc-700 dark:bg-zinc-950">
              <p className="mb-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Efecto sobre el saldo
              </p>
              <div className="space-y-1 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate">
                    {etiquetaCuentaPorId(cuentaOrigen)}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">
                    {formatoEfecto(
                      efectoEnSaldo(cuentaOrigen.tipo, true, montoVista),
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate">
                    {etiquetaCuentaPorId(cuentaDestino)}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">
                    {formatoEfecto(
                      efectoEnSaldo(cuentaDestino.tipo, false, montoVista),
                    )}
                  </span>
                </div>
              </div>
            </div>
          )}

        <div className="flex flex-wrap gap-2">
          <button type="submit" className={boton.primario} disabled={guardando}>
            <Plus className="h-4 w-4" />
            {editando ? "Guardar" : "Registrar asiento"}
          </button>
          {editando && (
            <button type="button" className={boton.secundario} onClick={limpiar}>
              Cancelar
            </button>
          )}
        </div>

        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Ejemplo: <span className="font-medium">Ingresos / Sueldo</span> →{" "}
          <span className="font-medium">Activos / Caja de Ahorros</span>. Un
          gasto va desde un activo hacia Gastos.
        </p>
          </form>
        )}
      </div>

      <div className={`${tarjeta} grid gap-3 sm:grid-cols-2`}>
        <label className={etiquetaCampo}>
          Filtrar por cuenta
          <select
            className={input}
            value={filtroCuenta}
            onChange={(e) => setFiltroCuenta(e.currentTarget.value)}
          >
            <option value="">Todas las cuentas</option>
            {cuentasFiltro.map((c) => (
              <option key={c.id} value={c.id}>
                {etiquetaCuentaPorId(c)}
                {c.archived ? " (archivada)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className={etiquetaCampo}>
          Ordenar por
          <select
            className={input}
            value={orden}
            onChange={(e) => setOrden(e.currentTarget.value as Orden)}
          >
            <option value="fecha-desc">Fecha (más reciente)</option>
            <option value="fecha-asc">Fecha (más antigua)</option>
            <option value="monto-desc">Monto (mayor)</option>
            <option value="monto-asc">Monto (menor)</option>
          </select>
        </label>
        <label className={etiquetaCampoFecha}>
          Desde
          <input
            type="date"
            className={input}
            value={desde}
            onChange={(e) => setDesde(e.currentTarget.value)}
          />
        </label>
        <label className={etiquetaCampoFecha}>
          Hasta
          <input
            type="date"
            className={input}
            value={hasta}
            onChange={(e) => setHasta(e.currentTarget.value)}
          />
        </label>
        <label className={`${etiquetaCampo} sm:col-span-2`}>
          Buscar
          <input
            type="search"
            className={input}
            value={busqueda}
            onChange={(e) => setBusqueda(e.currentTarget.value)}
            placeholder="Descripción, origen o destino"
          />
        </label>
        {desde && hasta && desde > hasta && (
          <p className="text-xs text-red-600 sm:col-span-2 dark:text-red-400">
            La fecha “Desde” es posterior a “Hasta”.
          </p>
        )}
        {(filtroCuenta || desde || hasta || busqueda.trim()) && (
          <div className="sm:col-span-2">
            <button
              type="button"
              className={boton.secundario}
              onClick={limpiarFiltros}
            >
              Limpiar filtros
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={tituloSeccion}>
          Asientos ({visibles.length}) · {libroActual?.nombre ?? "Todos"}
        </h2>
        <button
          type="button"
          className={boton.secundario}
          onClick={() => void exportarCsv()}
          disabled={exportando || visibles.length === 0}
          title={
            visibles.length === 0
              ? "No hay asientos para exportar"
              : "Exportar la lista filtrada a CSV"
          }
        >
          <Download className="h-4 w-4" />
          {exportando ? "Exportando…" : "Exportar CSV"}
        </button>
      </div>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        El libro elegido en el formulario filtra esta lista y se mantiene al
        cambiar de pestaña.
      </p>
      {avisoCsv && (
        <p
          role={avisoCsv.tipo === "error" ? "alert" : "status"}
          className={
            avisoCsv.tipo === "error"
              ? "rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300"
              : "rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
          }
        >
          {avisoCsv.texto}
        </p>
      )}

      <ul className="space-y-2">
        {visibles.map((asiento) => {
          const libro = librosPorId.get(asiento.libro_id);
          const moneda = monedasPorCodigo.get(libro?.moneda ?? "");
          return (
            <li key={asiento.id} className={tarjeta}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {asiento.fecha}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm">
                    <span className={`${etiqueta} ${colorTipo[asiento.origen_tipo]}`}>
                      {asiento.origen_tipo}
                    </span>
                    <span className="truncate">{asiento.origen_nombre}</span>
                    <ArrowRightLeft className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                    <span className={`${etiqueta} ${colorTipo[asiento.destino_tipo]}`}>
                      {asiento.destino_tipo}
                    </span>
                    <span className="truncate">{asiento.destino_nombre}</span>
                  </div>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums">
                  {libro
                    ? formatCurrencySeguro(asiento.monto, moneda, libro.moneda)
                    : String(asiento.monto)}
                </span>
              </div>

              {asiento.descripcion && (
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">
                  {asiento.descripcion}
                </p>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={boton.secundario}
                  onClick={() => empezarEditar(asiento)}
                >
                  <Pencil className="h-4 w-4" />
                  Editar
                </button>
                <button
                  type="button"
                  className={boton.peligro}
                  onClick={() =>
                    setConfirmar({
                      titulo: "¿Eliminar este asiento?",
                      descripcion: "No se puede deshacer.",
                      accion: () =>
                        void ejecutar(() => eliminarAsiento(asiento.id)),
                    })
                  }
                >
                  <Trash2 className="h-4 w-4" />
                  Eliminar
                </button>
              </div>
            </li>
          );
        })}
        {visibles.length === 0 && (
          <li className={`${tarjeta} text-sm text-zinc-500 dark:text-zinc-400`}>
            {asientos.length === 0
              ? "Todavía no hay asientos. Registrá el primero con el formulario de arriba."
              : "No hay asientos que coincidan con los filtros."}
          </li>
        )}
      </ul>

      {confirmar && (
        <ConfirmarDialog
          titulo={confirmar.titulo}
          descripcion={confirmar.descripcion}
          onConfirmar={() => {
            const accion = confirmar.accion;
            setConfirmar(null);
            accion();
          }}
          onCancelar={() => setConfirmar(null)}
        />
      )}
    </section>
  );
}
