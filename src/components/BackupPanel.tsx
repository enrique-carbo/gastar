import { useState } from "react";
import { AlertTriangle, Download, ShieldCheck, Upload } from "lucide-react";
import {
  exportarBackup,
  importarBackup,
  type ResumenBackup,
} from "../services/backup";
import { boton, tarjeta } from "./ui";

interface Props {
  ejecutar: (accion: () => Promise<unknown>) => Promise<boolean>;
}

export function BackupPanel({ ejecutar }: Props) {
  const [resumen, setResumen] = useState<ResumenBackup | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  async function exportar() {
    const ok = await ejecutar(async () => {
      const resultado = await exportarBackup();
      if (resultado) {
        setResumen(resultado);
        setMensaje("Backup exportado correctamente.");
      }
    });
    if (!ok) setMensaje(null);
  }

  async function importar() {
    if (
      !window.confirm(
        "Importar un backup reemplaza TODOS los datos actuales. ¿Continuar?",
      )
    ) {
      return;
    }
    const ok = await ejecutar(async () => {
      const resultado = await importarBackup();
      if (resultado) {
        setResumen(resultado);
        setMensaje("Backup importado correctamente.");
      }
    });
    if (!ok) setMensaje(null);
  }

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Backup</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Un ZIP con <code>manifest.json</code> y <code>data.json</code>:
          monedas, libros, cuentas y asientos.
        </p>
      </div>

      <div className={`${tarjeta} space-y-4`}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={boton.primario} onClick={() => void exportar()}>
            <Download className="h-4 w-4" />
            Exportar backup
          </button>
          <button
            type="button"
            className={boton.peligro}
            onClick={() => void importar()}
          >
            <Upload className="h-4 w-4" />
            Importar backup
          </button>
        </div>

        <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          Importar reemplaza todos los datos actuales. No se puede deshacer.
          Exportá primero si tenés cambios sin respaldar.
        </p>
      </div>

      {mensaje && (
        <div className={`${tarjeta} space-y-1`}>
          <p className="flex items-center gap-2 text-sm font-medium">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            {mensaje}
          </p>
          {resumen && (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {resumen.libros} libros · {resumen.cuentas} cuentas ·{" "}
              {resumen.asientos} asientos · {resumen.monedas} monedas
            </p>
          )}
        </div>
      )}
    </section>
  );
}
