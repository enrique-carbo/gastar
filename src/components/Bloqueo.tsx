import { useState, type FormEvent } from "react";
import { AlertTriangle, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { crearBoveda, desbloquear } from "../services/boveda";
import { boton, etiquetaCampo, input, tarjeta } from "./ui";

const LARGO_MINIMO = 8;

interface Props {
  modo: "crear" | "desbloquear";
  onDesbloqueado: () => void;
}

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function Bloqueo({ modo, onDesbloqueado }: Props) {
  const esCreacion = modo === "crear";
  const [clave, setClave] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>): Promise<void> {
    evento.preventDefault();
    if ([...clave].length < LARGO_MINIMO) {
      setError(`La contraseña debe tener al menos ${LARGO_MINIMO} caracteres.`);
      return;
    }
    if (esCreacion && clave !== confirmacion) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setOcupado(true);
    setError(null);
    try {
      if (esCreacion) await crearBoveda(clave);
      else await desbloquear(clave);
      onDesbloqueado();
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="w-full max-w-sm space-y-6">
        <header className="text-center">
          <p className="text-3xl font-bold tracking-[0.18em]">GASTAR</p>
          <p className="mt-1 text-xs text-zinc-500">
            Claridad mental, sin fricción.
          </p>
        </header>

        <form className={`${tarjeta} space-y-4`} onSubmit={(e) => void enviar(e)}>
          <div className="flex items-center gap-2">
            {esCreacion ? (
              <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Lock className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            )}
            <h1 className="text-base font-semibold">
              {esCreacion ? "Crear contraseña maestra" : "Desbloquear bóveda"}
            </h1>
          </div>

          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {esCreacion
              ? "La base de datos se cifra con esta contraseña. No se guarda en disco."
              : "Ingresá tu contraseña maestra para abrir los datos cifrados."}
          </p>

          <label className={etiquetaCampo}>
            Contraseña
            <input
              className={input}
              type="password"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              autoComplete={esCreacion ? "new-password" : "current-password"}
              autoFocus
              required
              minLength={LARGO_MINIMO}
            />
          </label>

          {esCreacion && (
            <label className={etiquetaCampo}>
              Repetir contraseña
              <input
                className={input}
                type="password"
                value={confirmacion}
                onChange={(e) => setConfirmacion(e.target.value)}
                autoComplete="new-password"
                required
                minLength={LARGO_MINIMO}
              />
            </label>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </p>
          )}

          {esCreacion && (
            <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              Si olvidás la contraseña no hay recuperación posible. Guardá un
              backup cifrado y recordá su contraseña.
            </p>
          )}

          <button
            type="submit"
            className={`${boton.primario} w-full`}
            disabled={ocupado}
          >
            <KeyRound className="h-4 w-4" />
            {ocupado
              ? "Derivando clave…"
              : esCreacion
                ? "Crear bóveda"
                : "Desbloquear"}
          </button>
        </form>
      </div>
    </div>
  );
}
