import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Info, Lock, X } from "lucide-react";
import type { Pestana, PestanaInfo } from "../config/navegacion";
import { useFocoDialogo } from "../hooks/useFocoDialogo";
import { AboutContenido } from "./AboutDialog";
import { BotonTema } from "./BotonTema";
import { boton } from "./ui";

interface Props {
  pestana: Pestana;
  secciones: PestanaInfo[];
  onSeleccionar: (id: Pestana) => void;
  onCerrar: () => void;
  onBloquear: () => void;
}

export function MenuMovil({
  pestana,
  secciones,
  onSeleccionar,
  onCerrar,
  onBloquear,
}: Props) {
  const [aboutAbierto, setAboutAbierto] = useState(false);
  const volverRef = useRef<HTMLButtonElement>(null);
  const aboutRef = useRef<HTMLButtonElement>(null);
  const estabaEnAbout = useRef(false);

  const menuRef = useFocoDialogo<HTMLElement>(true, () => {
    if (aboutAbierto) setAboutAbierto(false);
    else onCerrar();
  });

  useEffect(() => {
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anterior;
    };
  }, []);

  useEffect(() => {
    if (aboutAbierto) {
      volverRef.current?.focus();
    } else if (estabaEnAbout.current) {
      // Al volver de Acerca de, devolver el foco al ítem que lo abrió.
      aboutRef.current?.focus();
    }
    estabaEnAbout.current = aboutAbierto;
  }, [aboutAbierto]);

  return (
    <div className="fixed inset-0 z-40 md:hidden">
      <div
        className="absolute inset-0 bg-black/50"
        aria-hidden="true"
        onClick={onCerrar}
      />
      <aside
        ref={menuRef}
        id="menu-movil"
        role="dialog"
        aria-modal="true"
        aria-label={aboutAbierto ? "Acerca de" : "Menú"}
        className="drawer-movil absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-zinc-200 bg-white px-4 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
      >
        {aboutAbierto ? (
          <>
            <div className="mb-4 flex items-center gap-2">
              <button
                ref={volverRef}
                type="button"
                className={boton.icono}
                onClick={() => setAboutAbierto(false)}
                aria-label="Volver al menú"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <h2 className="text-base font-semibold">Acerca de</h2>
            </div>
            <AboutContenido
              mostrarCabecera={false}
              mostrarBotonCerrar={false}
            />
          </>
        ) : (
          <>
            <div className="mb-6 flex items-start justify-between gap-3">
              <div>
                <p className="text-2xl font-bold tracking-[0.18em]">GASTAR</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Claridad mental, sin fricción.
                </p>
              </div>
              <button
                type="button"
                className={boton.icono}
                onClick={onCerrar}
                aria-label="Cerrar menú"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex flex-col gap-1" aria-label="Secciones">
              {secciones.map(({ id, texto, icono: Icono }) => {
                const activa = pestana === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      onSeleccionar(id);
                      onCerrar();
                    }}
                    aria-current={activa ? "page" : undefined}
                    className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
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

            <div className="mt-6 space-y-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  onCerrar();
                  onBloquear();
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Lock className="h-4 w-4" />
                Bloquear
              </button>
              <button
                ref={aboutRef}
                type="button"
                onClick={() => setAboutAbierto(true)}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Info className="h-4 w-4" />
                Acerca de
              </button>
              <div className="flex items-center justify-between rounded-xl border border-zinc-200 p-2 dark:border-zinc-800">
                <span className="text-xs text-zinc-500">Tema</span>
                <BotonTema />
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
