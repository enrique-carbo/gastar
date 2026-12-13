import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  ChevronDown,
  Database,
  Info,
  Layers3,
  LayoutDashboard,
  Lock,
  Moon,
  Sun,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { AboutDialog } from "./components/AboutDialog";
import { Bloqueo } from "./components/Bloqueo";
import { AsientosPanel } from "./components/AsientosPanel";
import { BackupPanel } from "./components/BackupPanel";
import { CuentasPanel } from "./components/CuentasPanel";
import { EstadisticasPanel } from "./components/EstadisticasPanel";
import { LibrosPanel } from "./components/LibrosPanel";
import { SeguridadPanel } from "./components/SeguridadPanel";
import {
  boton,
  colorRaiz,
  etiqueta,
  etiquetaCampo,
  etiquetaNeutra,
  input,
  tarjeta,
} from "./components/ui";
import { useGastar } from "./hooks/useGastar";
import { useTheme } from "./hooks/useTheme";
import { bloquear, estadoBoveda } from "./services/boveda";
import type {
  Cuenta,
  FlujoLibro,
  Libro,
  Moneda,
  SaldoCuenta,
} from "./types/dominio";
import { TIPOS_CUENTA } from "./types/dominio";
import { formatCurrencySeguro } from "./utils/formatCurrency";

type Pestana =
  | "resumen"
  | "estadisticas"
  | "libros"
  | "cuentas"
  | "asientos"
  | "datos";

interface PestanaInfo {
  id: Pestana;
  texto: string;
  icono: LucideIcon;
}

const PESTANAS: PestanaInfo[] = [
  { id: "resumen", texto: "Resumen", icono: LayoutDashboard },
  { id: "estadisticas", texto: "Estadísticas", icono: BarChart3 },
  { id: "libros", texto: "Libros", icono: BookOpen },
  { id: "cuentas", texto: "Cuentas", icono: Wallet },
  { id: "asientos", texto: "Asientos", icono: ArrowLeftRight },
  { id: "datos", texto: "Datos", icono: Database },
];

const ORDEN_TIPO = new Map(TIPOS_CUENTA.map((tipo, indice) => [tipo, indice]));

function BotonTema() {
  const { tema, alternar } = useTheme();
  const Icono = tema === "dark" ? Sun : Moon;
  return (
    <button
      type="button"
      className={boton.icono}
      onClick={alternar}
      aria-label={tema === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
      title={tema === "dark" ? "Tema claro" : "Tema oscuro"}
    >
      <Icono className="h-4 w-4" />
    </button>
  );
}

function Resumen({
  flujo,
  saldos,
  cuentas,
  libros,
  monedas,
  libroId,
  onCambiarLibro,
}: {
  flujo: FlujoLibro[];
  saldos: SaldoCuenta[];
  cuentas: Cuenta[];
  libros: Libro[];
  monedas: Moneda[];
  libroId: string;
  onCambiarLibro: (id: string) => void;
}) {
  const porCodigo = new Map(monedas.map((m) => [m.codigo, m]));
  const saldosPorId = new Map(saldos.map((s) => [s.cuenta_id, s]));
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

  const hijos = new Map<string, SaldoCuenta[]>();
  for (const saldo of saldos) {
    if (!saldo.parent_id) continue;
    const grupo = hijos.get(saldo.parent_id) ?? [];
    grupo.push(saldo);
    hijos.set(saldo.parent_id, grupo);
  }

  const memo = new Map<string, number>();
  function saldoTotal(cuentaId: string): number {
    const guardado = memo.get(cuentaId);
    if (guardado !== undefined) return guardado;
    const propio = saldosPorId.get(cuentaId)?.saldo ?? 0;
    const total =
      propio +
      (hijos.get(cuentaId) ?? []).reduce(
        (suma, hijo) => suma + saldoTotal(hijo.cuenta_id),
        0,
      );
    memo.set(cuentaId, total);
    return total;
  }

  function ruta(saldo: SaldoCuenta): string[] {
    const partes: string[] = [saldo.cuenta_nombre];
    let actual = saldo;
    let guarda = 0;
    while (actual.parent_id && guarda < 30) {
      const padre = saldosPorId.get(actual.parent_id);
      if (!padre) break;
      partes.unshift(padre.cuenta_nombre);
      actual = padre;
      guarda += 1;
    }
    return partes;
  }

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
          const cuentasLibro = (porLibro.get(fila.libro_id) ?? [])
            .filter((s) => !s.archived)
            .slice()
            .sort((a, b) => {
              const tipoA = ORDEN_TIPO.get(a.tipo) ?? 0;
              const tipoB = ORDEN_TIPO.get(b.tipo) ?? 0;
              if (tipoA !== tipoB) return tipoA - tipoB;
              return ruta(a).join(" / ").localeCompare(ruta(b).join(" / "));
            });

          function raizDe(saldo: SaldoCuenta): SaldoCuenta {
            let actual = saldo;
            let guarda = 0;
            while (actual.parent_id && guarda < 30) {
              const padre = saldosPorId.get(actual.parent_id);
              if (!padre) break;
              actual = padre;
              guarda += 1;
            }
            return actual;
          }

          const grupos = new Map<
            string,
            { raiz: SaldoCuenta; hijos: SaldoCuenta[] }
          >();
          for (const saldo of cuentasLibro) {
            const raiz = raizDe(saldo);
            const grupo = grupos.get(raiz.cuenta_id) ?? { raiz, hijos: [] };
            if (saldo.cuenta_id === raiz.cuenta_id) grupo.raiz = saldo;
            else grupo.hijos.push(saldo);
            grupos.set(raiz.cuenta_id, grupo);
          }
          const raices = [...grupos.values()].sort((a, b) => {
            const tipoA = ORDEN_TIPO.get(a.raiz.tipo) ?? 0;
            const tipoB = ORDEN_TIPO.get(b.raiz.tipo) ?? 0;
            if (tipoA !== tipoB) return tipoA - tipoB;
            return a.raiz.cuenta_nombre.localeCompare(b.raiz.cuenta_nombre);
          });

          return (
            <article key={fila.libro_id} className={tarjeta}>
              <header className="mb-4 flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold">{fila.libro_nombre}</h3>
                <span className={`${etiqueta} ${etiquetaNeutra}`}>
                  {fila.moneda}
                </span>
              </header>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-zinc-50 p-2 dark:bg-zinc-950">
                  <p className="text-[11px] uppercase tracking-wide text-zinc-500">
                    Ingresos
                  </p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">
                    {formato(fila.ingresos)}
                  </p>
                </div>
                <div className="rounded-xl bg-zinc-50 p-2 dark:bg-zinc-950">
                  <p className="text-[11px] uppercase tracking-wide text-zinc-500">
                    Gastos
                  </p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">
                    {formato(fila.gastos)}
                  </p>
                </div>
                <div className="rounded-xl bg-emerald-50 p-2 dark:bg-emerald-950/40">
                  <p className="text-[11px] uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                    Flujo
                  </p>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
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
                            const nivel = ruta(saldo).length - 2;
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

function Aplicacion({ onBloquear }: { onBloquear: () => void }) {
  const {
    monedas,
    libros,
    cuentas,
    asientos,
    saldos,
    flujo,
    cargando,
    error,
    ejecutar,
    recargar,
    limpiarError,
  } = useGastar();
  const [pestana, setPestana] = useState<Pestana>("resumen");
  const [aboutAbierto, setAboutAbierto] = useState(false);
  const [libroSeleccionado, setLibroSeleccionado] = useState("");
  const inicializadoLibro = useRef(false);

  useEffect(() => {
    if (cargando) return;
    const activos = libros.filter((l) => !l.archived);
    if (activos.length === 0) return;
    if (!inicializadoLibro.current) {
      setLibroSeleccionado(activos[0].id);
      inicializadoLibro.current = true;
      return;
    }
    if (
      libroSeleccionado !== "" &&
      !activos.some((l) => l.id === libroSeleccionado)
    ) {
      setLibroSeleccionado(activos[0].id);
    }
  }, [libros, cargando, libroSeleccionado]);

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto flex min-h-screen max-w-6xl">
        <aside className="hidden w-60 shrink-0 flex-col border-r border-zinc-200 px-4 py-6 dark:border-zinc-800 md:sticky md:top-0 md:flex md:h-screen">
          <div className="mb-8">
            <h1 className="text-2xl font-bold tracking-[0.18em]">GASTAR</h1>
            <p className="mt-1 text-xs text-zinc-500">
              Claridad mental, sin fricción.
            </p>
          </div>

          <nav className="flex flex-col gap-1" aria-label="Secciones">
            {PESTANAS.map(({ id, texto, icono: Icono }) => {
              const activa = pestana === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPestana(id)}
                  aria-current={activa ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    activa
                      ? "bg-emerald-600 text-white"
                      : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  <Icono className="h-4 w-4" />
                  {texto}
                </button>
              );
            })}
          </nav>

          <div className="mt-auto space-y-2">
            <button
              type="button"
              onClick={onBloquear}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Lock className="h-4 w-4" />
              Bloquear
            </button>
            <button
              type="button"
              onClick={() => setAboutAbierto(true)}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Info className="h-4 w-4" />
              Acerca de
            </button>
            <div className="flex items-center justify-between rounded-xl border border-zinc-200 p-2 dark:border-zinc-800">
              <span className="text-xs text-zinc-500">Tema</span>
              <BotonTema />
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="cabecera-movil flex items-center justify-between border-b border-zinc-200 px-4 pb-3 dark:border-zinc-800 md:hidden">
            <div>
              <h1 className="text-xl font-bold tracking-[0.18em]">GASTAR</h1>
              <p className="text-[11px] text-zinc-500">
                Claridad mental, sin fricción.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={boton.icono}
                onClick={onBloquear}
                aria-label="Bloquear"
                title="Bloquear"
              >
                <Lock className="h-4 w-4" />
              </button>
              <button
                type="button"
                className={boton.icono}
                onClick={() => setAboutAbierto(true)}
                aria-label="Acerca de"
              >
                <Info className="h-4 w-4" />
              </button>
              <BotonTema />
            </div>
          </header>

          {error && (
            <div
              role="alert"
              className="mx-4 mt-4 flex items-start justify-between gap-3 rounded-xl bg-red-600 px-4 py-3 text-sm text-white md:mx-8 md:mt-6"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={limpiarError}
                aria-label="Cerrar error"
                className="rounded p-0.5 text-lg leading-none transition hover:bg-white/20"
              >
                ×
              </button>
            </div>
          )}

          <main className="contenido-movil flex-1 px-4 pt-4 md:px-8 md:pt-8">
            {cargando ? (
              <p className="text-sm text-zinc-500">Cargando datos…</p>
            ) : (
              <div className="mx-auto w-full max-w-3xl">
                {pestana === "resumen" && (
                  <Resumen
              flujo={flujo}
              saldos={saldos}
              cuentas={cuentas}
              libros={libros}
              monedas={monedas}
              libroId={libroSeleccionado}
              onCambiarLibro={setLibroSeleccionado}
            />
                )}
                {pestana === "estadisticas" && (
                  <EstadisticasPanel
                    asientos={asientos}
                    libros={libros}
                    monedas={monedas}
                    libroId={libroSeleccionado}
                    onCambiarLibro={setLibroSeleccionado}
                  />
                )}
                {pestana === "libros" && (
                  <LibrosPanel
                    libros={libros}
                    monedas={monedas}
                    ejecutar={ejecutar}
                  />
                )}
                {pestana === "cuentas" && (
                  <CuentasPanel
                    cuentas={cuentas}
                    libros={libros}
                    libroId={libroSeleccionado}
                    onCambiarLibro={setLibroSeleccionado}
                    ejecutar={ejecutar}
                  />
                )}
                {pestana === "asientos" && (
                  <AsientosPanel
                    asientos={asientos}
                    libros={libros}
                    cuentas={cuentas}
                    monedas={monedas}
                    libroId={libroSeleccionado}
                    onCambiarLibro={setLibroSeleccionado}
                    ejecutar={ejecutar}
                  />
                )}
                {pestana === "datos" && (
                  <div className="space-y-10">
                    <SeguridadPanel />
                    <BackupPanel
                      recargar={recargar}
                      tieneDatos={libros.length > 0 || asientos.length > 0}
                    />
                  </div>
                )}
              </div>
            )}
          </main>
        </div>
      </div>

      <nav
        className="barra-inferior fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95 md:hidden"
        aria-label="Secciones"
      >
        {PESTANAS.map(({ id, texto, icono: Icono }) => {
          const activa = pestana === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setPestana(id)}
              aria-current={activa ? "page" : undefined}
              className={`flex flex-col items-center gap-1 py-2 text-[10px] font-medium transition ${
                activa
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              <Icono className="h-5 w-5" />
              {texto}
            </button>
          );
        })}
      </nav>

      <AboutDialog
        abierto={aboutAbierto}
        onCerrar={() => setAboutAbierto(false)}
      />
    </div>
  );
}

type EstadoAplicacion = "cargando" | "crear" | "bloquear" | "abierta";

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function PantallaEstado({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 text-sm text-zinc-500 dark:bg-zinc-950 dark:text-zinc-400">
      {children}
    </div>
  );
}

export default function App() {
  const [estado, setEstado] = useState<EstadoAplicacion>("cargando");
  const [errorInicial, setErrorInicial] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;
    estadoBoveda()
      .then((boveda) => {
        if (!activo) return;
        setEstado(
          boveda.existe
            ? boveda.desbloqueada
              ? "abierta"
              : "bloquear"
            : "crear",
        );
      })
      .catch((error) => {
        if (!activo) return;
        setErrorInicial(mensaje(error));
      });
    return () => {
      activo = false;
    };
  }, []);

  async function cerrarBoveda(): Promise<void> {
    try {
      await bloquear();
      setEstado("bloquear");
    } catch (error) {
      setErrorInicial(mensaje(error));
    }
  }

  if (errorInicial) {
    return (
      <PantallaEstado>
        <div className="max-w-md space-y-4 text-center">
          <p className="font-medium text-red-600 dark:text-red-400">
            No se pudo abrir la bóveda
          </p>
          <p>{errorInicial}</p>
          <button
            type="button"
            className={boton.secundario}
            onClick={() => window.location.reload()}
          >
            Reintentar
          </button>
        </div>
      </PantallaEstado>
    );
  }

  if (estado === "cargando") {
    return <PantallaEstado>Preparando la bóveda…</PantallaEstado>;
  }

  if (estado === "crear" || estado === "bloquear") {
    return (
      <Bloqueo
        modo={estado === "crear" ? "crear" : "desbloquear"}
        onDesbloqueado={() => setEstado("abierta")}
      />
    );
  }

  return <Aplicacion onBloquear={() => void cerrarBoveda()} />;
}
