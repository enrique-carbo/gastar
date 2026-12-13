import { useState, type FormEvent } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { cambiarClave } from "../services/boveda";
import { boton, etiquetaCampo, input, tarjeta } from "./ui";

const LARGO_MINIMO = 8;

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function SeguridadPanel() {
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [repetir, setRepetir] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>): Promise<void> {
    evento.preventDefault();
    setExito(false);
    if ([...nueva].length < LARGO_MINIMO) {
      setError(`La contraseña nueva debe tener al menos ${LARGO_MINIMO} caracteres.`);
      return;
    }
    if (nueva !== repetir) {
      setError("Las contraseñas nuevas no coinciden.");
      return;
    }
    if (actual === nueva) {
      setError("La contraseña nueva debe ser distinta de la actual.");
      return;
    }

    setOcupado(true);
    setError(null);
    try {
      await cambiarClave(actual, nueva);
      setActual("");
      setNueva("");
      setRepetir("");
      setExito(true);
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Seguridad</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Cambiá la contraseña maestra que protege la base de datos.
        </p>
      </div>

      <form className={`${tarjeta} space-y-4`} onSubmit={(e) => void enviar(e)}>
        <label className={etiquetaCampo}>
          Contraseña actual
          <input
            className={input}
            type="password"
            value={actual}
            onChange={(e) => setActual(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>

        <label className={etiquetaCampo}>
          Contraseña nueva
          <input
            className={input}
            type="password"
            value={nueva}
            onChange={(e) => setNueva(e.target.value)}
            autoComplete="new-password"
            required
            minLength={LARGO_MINIMO}
          />
        </label>

        <label className={etiquetaCampo}>
          Repetir contraseña nueva
          <input
            className={input}
            type="password"
            value={repetir}
            onChange={(e) => setRepetir(e.target.value)}
            autoComplete="new-password"
            required
            minLength={LARGO_MINIMO}
          />
        </label>

        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </p>
        )}

        {exito && (
          <p
            role="status"
            aria-live="polite"
            className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            Contraseña actualizada. El próximo desbloqueo usa la nueva.
          </p>
        )}

        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Los backups ya exportados conservan la contraseña con la que se
          cifraron. Cambiar la maestra no los modifica.
        </p>

        <button
          type="submit"
          className={boton.primario}
          disabled={ocupado}
        >
          <KeyRound className="h-4 w-4" />
          {ocupado ? "Re-cifrando base…" : "Cambiar contraseña"}
        </button>
      </form>
    </section>
  );
}
