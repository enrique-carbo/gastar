import { useEffect, useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import { boton, etiquetaCampo, input, tarjeta } from "./ui";

const LARGO_MINIMO = 8;

interface Props {
  titulo: string;
  descripcion: string;
  textoConfirmar: string;
  conConfirmacion?: boolean;
  /** Permite enviar una contraseña vacía (backups viejos sin cifrar). */
  vacioPermitido?: boolean;
  ocupado?: boolean;
  error?: string | null;
  onCancelar: () => void;
  onAceptar: (clave: string) => void;
}

export function DialogoClave({
  titulo,
  descripcion,
  textoConfirmar,
  conConfirmacion = false,
  vacioPermitido = false,
  ocupado = false,
  error = null,
  onCancelar,
  onAceptar,
}: Props) {
  const [clave, setClave] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  // Escape cierra el diálogo, igual que en Acerca de. No se cierra mientras
  // una operación está en curso para no cortar una escritura a mitad.
  useEffect(() => {
    const alPresionar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape" && !ocupado) onCancelar();
    };
    window.addEventListener("keydown", alPresionar);
    return () => window.removeEventListener("keydown", alPresionar);
  }, [ocupado, onCancelar]);

  function enviar(evento: FormEvent<HTMLFormElement>): void {
    evento.preventDefault();
    if (clave === "" && vacioPermitido) {
      onAceptar("");
      return;
    }
    if ([...clave].length < LARGO_MINIMO) {
      setErrorLocal(`La contraseña debe tener al menos ${LARGO_MINIMO} caracteres.`);
      return;
    }
    if (conConfirmacion && clave !== confirmacion) {
      setErrorLocal("Las contraseñas no coinciden.");
      return;
    }
    setErrorLocal(null);
    onAceptar(clave);
  }

  const mensaje = errorLocal ?? error;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
    >
      <form
        className={`${tarjeta} w-full max-w-sm space-y-4`}
        onSubmit={enviar}
      >
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          <h2 className="text-base font-semibold">{titulo}</h2>
        </div>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          {descripcion}
        </p>

        <label className={etiquetaCampo}>
          Contraseña{conConfirmacion ? " del backup" : ""}
          <input
            className={input}
            type="password"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            autoComplete="new-password"
            autoFocus
            required={!vacioPermitido}
          />
        </label>

        {conConfirmacion && (
          <label className={etiquetaCampo}>
            Repetir contraseña
            <input
              className={input}
              type="password"
              value={confirmacion}
              onChange={(e) => setConfirmacion(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
        )}

        {vacioPermitido && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Dejalo vacío solo si el backup es antiguo y no está cifrado.
          </p>
        )}

        {mensaje && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300"
          >
            {mensaje}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            className={boton.secundario}
            onClick={onCancelar}
            disabled={ocupado}
          >
            Cancelar
          </button>
          <button type="submit" className={boton.primario} disabled={ocupado}>
            {ocupado ? "Procesando…" : textoConfirmar}
          </button>
        </div>
      </form>
    </div>
  );
}
