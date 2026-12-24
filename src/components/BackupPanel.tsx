import { useState } from "react";
import {
  AlertTriangle,
  Clock,
  Download,
  Lock,
  ShieldCheck,
  Smartphone,
  Upload,
} from "lucide-react";
import {
  exportarBackup,
  importarBackup,
  leerUltimoBackup,
  registrarBackup,
  seleccionarBackup,
  type BackupSeleccionado,
  type ResumenBackup,
} from "../services/backup";
import { diasDesde, necesitaRecordatorio } from "../utils/backup";
import { esAndroid } from "../utils/plataforma";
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

function formatearFecha(iso: string): string {
  const fecha = new Date(iso);
  return Number.isNaN(fecha.getTime()) ? iso : fecha.toLocaleString();
}

export function BackupPanel({ recargar, tieneDatos }: Props) {
  const [resumen, setResumen] = useState<ResumenBackup | null>(null);
  const [ultimoBackup, setUltimoBackup] = useState<string | null>(() =>
    leerUltimoBackup(),
  );
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [accion, setAccion] = useState<Accion | null>(null);
  const [errorDialogo, setErrorDialogo] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState<
    (BackupSeleccionado & { clave: string | null }) | null
  >(null);
  const [errorImportacion, setErrorImportacion] = useState<string | null>(
    null,
  );
  const [ocupado, setOcupado] = useState(false);

  function abrir(nueva: Accion): void {
    setErrorDialogo(null);
    setErrorImportacion(null);
    setMensajeExito(null);
    if (nueva === "importar") setPendiente(null);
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
        setAccion(null);
      } else {
        // Primero se elige el archivo y se valida/descifra sin escribir. El
        // resumen se confirma antes de reemplazar los datos.
        const elegido = await seleccionarBackup(clave === "" ? null : clave);
        if (elegido) {
          setPendiente({ ...elegido, clave: clave === "" ? null : clave });
          setAccion(null);
        }
      }
    } catch (e) {
      setErrorDialogo(mensaje(e));
    } finally {
      setOcupado(false);
    }
  }

  async function confirmarImportacion(): Promise<void> {
    if (!pendiente || ocupado) return;
    setOcupado(true);
    setErrorImportacion(null);
    try {
      const resultado = await importarBackup(pendiente.ruta, pendiente.clave);
      setResumen(resultado);
      setMensajeExito("Backup importado correctamente.");
      setPendiente(null);
      await recargar();
    } catch (e) {
      setErrorImportacion(mensaje(e));
    } finally {
      setOcupado(false);
    }
  }

  const dias = diasDesde(ultimoBackup);
  const avisar = tieneDatos && necesitaRecordatorio(dias);
  const enAndroid = esAndroid();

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
            onClick={() => abrir("importar")}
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

        {enAndroid && (
          <p className="flex items-start gap-2 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0" />
            En Android, guardá el backup en una carpeta local y subilo a Google
            Drive (u otro servicio) manualmente. Elegir Drive directo en el
            diálogo puede crear un ZIP de 0 bytes.
          </p>
        )}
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

      {pendiente && (
        <ConfirmarDialog
          titulo="Importar backup"
          descripcion="Reemplaza TODOS los datos actuales. No se puede deshacer."
          textoConfirmar={ocupado ? "Importando…" : "Importar"}
          ocupado={ocupado}
          error={errorImportacion}
          detalle={
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500 dark:text-zinc-400">Exportado</dt>
                <dd className="text-right font-medium">
                  {formatearFecha(pendiente.exportedAt)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500 dark:text-zinc-400">Versión</dt>
                <dd className="text-right font-medium">
                  {pendiente.appVersion}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-zinc-500 dark:text-zinc-400">
                  Contenido
                </dt>
                <dd className="text-right font-medium">
                  {pendiente.libros} libros · {pendiente.cuentas} cuentas ·{" "}
                  {pendiente.asientos} asientos · {pendiente.monedas} monedas
                </dd>
              </div>
            </dl>
          }
          onConfirmar={() => void confirmarImportacion()}
          onCancelar={() => {
            if (ocupado) return;
            setPendiente(null);
            setErrorImportacion(null);
          }}
        />
      )}
    </section>
  );
}
