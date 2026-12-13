import { useEffect, useState, type ReactNode } from "react";
import { getIdentifier, getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Database, ExternalLink, Info, MonitorSmartphone, X } from "lucide-react";
import { APP } from "../config/app";
import { boton, tarjeta } from "./ui";

interface Props {
  abierto: boolean;
  onCerrar: () => void;
}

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

export function AboutDialog({ abierto, onCerrar }: Props) {
  // `null` mientras no llega: no inventamos una versión que no es la real.
  const [version, setVersion] = useState<string | null>(null);
  const [identificador, setIdentificador] = useState<string>(APP.identificador);
  const [errorEnlace, setErrorEnlace] = useState(false);

  function abrirRepositorio(): void {
    setErrorEnlace(false);
    openUrl(APP.repositorio).catch(() => setErrorEnlace(true));
  }

  useEffect(() => {
    if (!abierto) return;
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

    const alPresionar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", alPresionar);
    return () => {
      cancelado = true;
      window.removeEventListener("keydown", alPresionar);
    };
  }, [abierto, onCerrar]);

  if (!abierto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      role="presentation"
      onClick={onCerrar}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-titulo"
        className={`${tarjeta} w-full max-w-md`}
        onClick={(evento) => evento.stopPropagation()}
      >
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
          <button
            type="button"
            className={boton.icono}
            onClick={onCerrar}
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-300">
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

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-zinc-100 pt-3 text-xs text-zinc-500 dark:border-zinc-800">
          <span>{APP.copyright}</span>
          <button type="button" className={boton.secundario} onClick={onCerrar}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
