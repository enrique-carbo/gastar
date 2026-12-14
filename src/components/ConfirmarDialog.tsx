import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { useFocoDialogo } from "../hooks/useFocoDialogo";
import { boton, tarjeta } from "./ui";

interface Props {
  titulo: string;
  descripcion: string;
  textoConfirmar?: string;
  /** Contenido extra (por ejemplo, el resumen de un backup). */
  detalle?: ReactNode;
  error?: string | null;
  ocupado?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}

/**
 * Reemplaza `window.confirm` con un diálogo consistente y accesible. Se monta
 * solo cuando hay que confirmar (el llamador lo renderiza condicionalmente).
 */
export function ConfirmarDialog({
  titulo,
  descripcion,
  textoConfirmar = "Eliminar",
  detalle,
  error = null,
  ocupado = false,
  onConfirmar,
  onCancelar,
}: Props) {
  const ref = useFocoDialogo<HTMLDivElement>(true, onCancelar);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      role="presentation"
      onClick={() => {
        if (!ocupado) onCancelar();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmar-titulo"
        aria-describedby="confirmar-descripcion"
        className={`${tarjeta} w-full max-w-sm`}
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-red-100 text-red-600 dark:bg-red-950/50 dark:text-red-400">
            <AlertTriangle className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 id="confirmar-titulo" className="text-base font-semibold">
              {titulo}
            </h2>
            <p
              id="confirmar-descripcion"
              className="mt-1 text-sm text-zinc-600 dark:text-zinc-300"
            >
              {descripcion}
            </p>
          </div>
        </div>

        {detalle && <div className="mt-3">{detalle}</div>}

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            className={boton.secundario}
            onClick={onCancelar}
            disabled={ocupado}
          >
            Cancelar
          </button>
          <button
            type="button"
            className={boton.peligro}
            onClick={onConfirmar}
            disabled={ocupado}
          >
            {textoConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
