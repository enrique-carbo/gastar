import { useState } from "react";
import {
  AlertTriangle,
  Clock,
  Download,
  Lock,
  ShieldCheck,
  Upload,
} from "lucide-react";
import {
  exportarBackup,
  importarBackup,
  leerUltimoBackup,
  registrarBackup,
  type ResumenBackup,
} from "../services/backup";
import { diasDesde, necesitaRecordatorio } from "../utils/backup";
import { ConfirmarDialog } from "./ConfirmarDialog";
import { DialogoClave } from "./DialogoClave";
import { boton, tarjeta } from "./ui";

interface Props {
  recargar: () => Promise<void>;
  tieneDatos: boolean;
}

type Accion = "exportar" | "importar";

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function BackupPanel({ recargar, tieneDatos }: Props) {
  const [resumen, setResumen] = useState<ResumenBackup | null>(null);
  const [ultimoBackup, setUltimoBackup] = useState<string | null>(() =>
    leerUltimoBackup(),
  );
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [accion, setAccion] = useState<Accion | null>(null);
  const [errorDialogo, setErrorDialogo] = useState<string | null>(null);
  const [confirmarImport, setConfirmarImport] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  function abrir(nueva: Accion): void {
    setErrorDialogo(null);
    setMensajeExito(null);
    setAccion(nueva);
  }

  function cerrarDialogo(): void {
    if (ocupado) return;
    setAccion(null);
    setErrorDialogo(null);
  }

  async function confirmarClave(clave: string): Promise<void> {
    if (!accion) return;
    setOcupado(true);
    setErrorDialogo(null);
    try {
      if (accion === "exportar") {
        const resultado = await exportarBackup(clave);
        if (resultado) {
          registrarBackup();
          setUltimoBackup(leerUltimoBackup());
          setResumen(resultado);
          setMensajeExito("Backup cifrado exportado correctamente.");
        }
      } else {
        const resultado = await importarBackup(clave === "" ? null : clave);
        if (resultado) {
          setResumen(resultado);
          setMensajeExito("Backup importado correctamente.");
          await recargar();
        }
      }
      setAccion(null);
    } catch (e) {
      setErrorDialogo(mensaje(e));
    } finally {
      setOcupado(false);
    }
  }

  function importar(): void {
    setConfirmarImport(true);
  }

  const dias = diasDesde(ultimoBackup);
  const avisar = tieneDatos && necesitaRecordatorio(dias);

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Backup</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Un ZIP con <code>manifest.json</code> y <code>data.enc</code>:
          monedas, libros, cuentas y asientos cifrados con una contraseña.
        </p>
      </div>

      <div className={`${tarjeta} space-y-4`}>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={boton.primario}
            onClick={() => abrir("exportar")}
          >
            <Download className="h-4 w-4" />
            Exportar backup
          </button>
          <button
            type="button"
            className={boton.peligro}
            onClick={importar}
          >
            <Upload className="h-4 w-4" />
            Importar backup
          </button>
        </div>

        <p className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          El backup se cifra con la contraseña que elijas. Sin ella no se puede
          restaurar: guardala en un lugar seguro.
        </p>

        <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          Importar reemplaza todos los datos actuales. No se puede deshacer.
          Exportá primero si tenés cambios sin respaldar.
        </p>
      </div>

      <div className={`${tarjeta} space-y-2`}>
        <p className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300">
          <Clock className="h-4 w-4 shrink-0 text-zinc-400" />
          {ultimoBackup ? (
            <span>
              Último backup: {new Date(ultimoBackup).toLocaleDateString()} ·{" "}
              {dias === 0
                ? "hoy"
                : dias === 1
                  ? "ayer"
                  : dias !== null && dias > 0
                    ? `hace ${dias} días`
                    : "en el futuro"}
            </span>
          ) : (
            <span>Todavía no exportaste un backup.</span>
          )}
        </p>
        {avisar && (
          <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {dias === null
              ? "Exportá un backup cifrado: sin él no podés recuperar los datos si se pierde el dispositivo."
              : `Pasaron ${dias} días desde el último backup. Exportá uno nuevo y guardalo fuera del dispositivo.`}
          </p>
        )}
      </div>

      {mensajeExito && (
        <div
          role="status"
          aria-live="polite"
          className={`${tarjeta} space-y-1`}
        >
          <p className="flex items-center gap-2 text-sm font-medium">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            {mensajeExito}
          </p>
          {resumen && (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {resumen.libros} libros · {resumen.cuentas} cuentas ·{" "}
              {resumen.asientos} asientos · {resumen.monedas} monedas
            </p>
          )}
        </div>
      )}

      {accion && (
        <DialogoClave
          titulo={
            accion === "exportar" ? "Cifrar backup" : "Abrir backup cifrado"
          }
          descripcion={
            accion === "exportar"
              ? "Elegí una contraseña para cifrar el archivo. Podés usar la misma contraseña maestra."
              : "Ingresá la contraseña con la que se cifró el backup."
          }
          textoConfirmar={accion === "exportar" ? "Exportar" : "Importar"}
          conConfirmacion={accion === "exportar"}
          vacioPermitido={accion === "importar"}
          ocupado={ocupado}
          error={errorDialogo}
          onCancelar={cerrarDialogo}
          onAceptar={(clave) => void confirmarClave(clave)}
        />
      )}

      {confirmarImport && (
        <ConfirmarDialog
          titulo="¿Importar este backup?"
          descripcion="Reemplaza TODOS los datos actuales. No se puede deshacer."
          textoConfirmar="Importar"
          onConfirmar={() => {
            setConfirmarImport(false);
            abrir("importar");
          }}
          onCancelar={() => setConfirmarImport(false)}
        />
      )}
    </section>
  );
}
