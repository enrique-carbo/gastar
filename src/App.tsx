import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Database,
  Info,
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
import { Resumen } from "./components/Resumen";
import { SeguridadPanel } from "./components/SeguridadPanel";
import { boton } from "./components/ui";
import { useAutoBloqueo } from "./hooks/useAutoBloqueo";
import { useGastar } from "./hooks/useGastar";
import { useTheme } from "./hooks/useTheme";
import { bloquear, estadoBoveda } from "./services/boveda";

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
  useAutoBloqueo(onBloquear);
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
                className="grid h-11 w-11 shrink-0 place-items-center rounded text-lg leading-none transition hover:bg-white/20"
              >
                ×
              </button>
            </div>
          )}

          <main className="contenido-movil flex-1 px-4 pt-4 md:px-8 md:pt-8">
            {cargando ? (
              <p
                role="status"
                aria-live="polite"
                className="text-sm text-zinc-500"
              >
                Cargando datos…
              </p>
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
                    cuentas={cuentas}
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
