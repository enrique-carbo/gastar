import { useEffect, useState, type ReactNode } from "react";
import { getIdentifier, getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Database,
  ExternalLink,
  Info,
  MonitorSmartphone,
  RefreshCw,
  X,
} from "lucide-react";
import { APP } from "../config/app";
import { useFocoDialogo } from "../hooks/useFocoDialogo";
import { consultarActualizacion } from "../services/actualizaciones";
import { boton, tarjeta } from "./ui";

interface Props {
  abierto: boolean;
  onCerrar: () => void;
}

interface ContenidoProps {
  /** Obligatorio solo si se muestra la cabecera o el botón de cierre. */
  onCerrar?: () => void;
  /** En el drawer la cabecera la aporta el propio menú. */
  mostrarCabecera?: boolean;
  mostrarBotonCerrar?: boolean;
}

type EstadoActualizacion =
  | { tipo: "inicial" }
  | { tipo: "buscando" }
  | { tipo: "alDia"; actual: string }
  | { tipo: "disponible"; actual: string; version: string; url: string }
  | { tipo: "error"; mensaje: string };

function Fila({
  etiqueta,
  valor,
  icono,
}: {
  etiqueta: string;
  valor: string;
  icono?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-zinc-500 dark:text-zinc-400">{etiqueta}</dt>
      <dd className="flex items-center gap-1.5 text-right font-medium text-zinc-800 dark:text-zinc-100">
        {icono}
        <span>{valor}</span>
      </dd>
    </div>
  );
}

/** Contenido de Acerca de, reutilizable en el modal de escritorio y en el drawer mobile. */
export function AboutContenido({
  onCerrar,
  mostrarCabecera = true,
  mostrarBotonCerrar = true,
}: ContenidoProps) {
  // `null` mientras no llega: no inventamos una versión que no es la real.
  const [version, setVersion] = useState<string | null>(null);
  const [identificador, setIdentificador] = useState<string>(APP.identificador);
  const [errorEnlace, setErrorEnlace] = useState(false);
  const [actualizacion, setActualizacion] = useState<EstadoActualizacion>({
    tipo: "inicial",
  });

  function abrirUrlSegura(url: string): void {
    setErrorEnlace(false);
    openUrl(url).catch(() => setErrorEnlace(true));
  }

  function abrirRepositorio(): void {
    abrirUrlSegura(APP.repositorio);
  }

  async function buscarActualizaciones(): Promise<void> {
    if (actualizacion.tipo === "buscando") return;
    setActualizacion({ tipo: "buscando" });
    try {
      const resultado = await consultarActualizacion();
      setActualizacion(
        resultado.disponible
          ? {
              tipo: "disponible",
              actual: resultado.actual,
              version: resultado.version,
              url: resultado.url,
            }
          : { tipo: "alDia", actual: resultado.actual },
      );
    } catch (e) {
      setActualizacion({
        tipo: "error",
        mensaje: e instanceof Error ? e.message : String(e),
      });
    }
  }

  useEffect(() => {
    let cancelado = false;

    getVersion()
      .then((v) => {
        if (!cancelado) setVersion(v);
      })
      .catch(() => {
        // En un navegador sin Tauri queda el fallback.
      });

    // El identifier real distingue el flavor dev del de producción; el valor
    // hardcodeado de APP queda solo como fallback del navegador.
    getIdentifier()
      .then((id) => {
        if (!cancelado) setIdentificador(id);
      })
      .catch(() => {
        // En un navegador sin Tauri queda el fallback.
      });

    return () => {
      cancelado = true;
    };
  }, []);

  return (
    <>
      {mostrarCabecera && (
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-600 text-white">
              <Info className="h-4 w-4" />
            </span>
            <div>
              <h2 id="about-titulo" className="text-lg font-semibold">
                {APP.nombre}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Acerca de la aplicación
              </p>
            </div>
          </div>
          {onCerrar && (
            <button
              type="button"
              className={boton.icono}
              onClick={onCerrar}
              aria-label="Cerrar"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      <p
        className={`text-sm text-zinc-600 dark:text-zinc-300 ${
          mostrarCabecera ? "mt-4" : ""
        }`}
      >
        {APP.descripcion}
      </p>

      <dl className="mt-4 space-y-2 text-sm">
        <Fila etiqueta="Versión" valor={version ? `v${version}` : "—"} />
        <Fila etiqueta="Identificador" valor={identificador} />
        <Fila
          etiqueta="Datos"
          valor="SQLite local (sin nube)"
          icono={<Database className="h-3.5 w-3.5 text-zinc-400" />}
        />
        <Fila
          etiqueta="Stack"
          valor="Tauri 2 · React · TypeScript"
          icono={<MonitorSmartphone className="h-3.5 w-3.5 text-zinc-400" />}
        />
      </dl>

      <button
        type="button"
        onClick={abrirRepositorio}
        className="mt-4 inline-flex max-w-full items-center gap-2 text-sm text-emerald-700 hover:underline dark:text-emerald-300"
      >
        <ExternalLink className="h-4 w-4 shrink-0" />
        <span className="truncate">
          {APP.repositorio.replace("https://", "")}
        </span>
      </button>

      {errorEnlace && (
        <p
          role="alert"
          className="mt-2 text-xs text-red-600 dark:text-red-400"
        >
          No se pudo abrir el enlace en el navegador.
        </p>
      )}

      <div className="mt-5 space-y-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-medium">Actualizaciones</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Consulta GitHub solo cuando tocás el botón.
            </p>
          </div>
          <button
            type="button"
            className={boton.secundario}
            onClick={() => void buscarActualizaciones()}
            disabled={actualizacion.tipo === "buscando"}
          >
            <RefreshCw
              className={`h-4 w-4 ${
                actualizacion.tipo === "buscando" ? "animate-spin" : ""
              }`}
            />
            {actualizacion.tipo === "buscando"
              ? "Buscando…"
              : "Buscar actualizaciones"}
          </button>
        </div>

        {actualizacion.tipo === "alDia" && (
          <p
            role="status"
            aria-live="polite"
            className="text-xs text-emerald-700 dark:text-emerald-300"
          >
            Estás en la última versión (v{actualizacion.actual}).
          </p>
        )}
        {actualizacion.tipo === "disponible" && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            <p>
              Hay una versión nueva:{" "}
              <strong>v{actualizacion.version}</strong> (tenés v
              {actualizacion.actual}).
            </p>
            <button
              type="button"
              onClick={() => abrirUrlSegura(actualizacion.url)}
              className="mt-1 inline-flex items-center gap-1 font-medium underline"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Abrir release
            </button>
          </div>
        )}
        {actualizacion.tipo === "error" && (
          <p
            role="alert"
            className="text-xs text-red-600 dark:text-red-400"
          >
            {actualizacion.mensaje}
          </p>
        )}
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-zinc-100 pt-3 text-xs text-zinc-500 dark:border-zinc-800">
        <span>{APP.copyright}</span>
        {mostrarBotonCerrar && onCerrar && (
          <button type="button" className={boton.secundario} onClick={onCerrar}>
            Cerrar
          </button>
        )}
      </div>
    </>
  );
}

export function AboutDialog({ abierto, onCerrar }: Props) {
  const ref = useFocoDialogo<HTMLDivElement>(abierto, onCerrar);

  if (!abierto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onClick={onCerrar}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-titulo"
        className={`${tarjeta} w-full max-w-md`}
        onClick={(evento) => evento.stopPropagation()}
      >
        <AboutContenido onCerrar={onCerrar} />
      </div>
    </div>
  );
}
