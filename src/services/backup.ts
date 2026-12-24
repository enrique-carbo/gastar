import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { nombreBackup } from "../utils/backup";
import { suspenderAutoBloqueo } from "../utils/suspension";

export interface ResumenBackup {
  libros: number;
  cuentas: number;
  asientos: number;
  monedas: number;
}

export interface PrevisualizacionBackup extends ResumenBackup {
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
}

export interface BackupSeleccionado extends PrevisualizacionBackup {
  ruta: string;
}

const FILTRO = [{ name: "Backup GASTAR", extensions: ["zip"] }];
const CLAVE_ULTIMO_BACKUP = "gastar.ultimoBackup";

/** Fecha ISO del último backup exportado en este dispositivo. */
export function leerUltimoBackup(): string | null {
  return localStorage.getItem(CLAVE_ULTIMO_BACKUP);
}

/** Se llama solo después de que el diálogo de guardar terminó con éxito. */
export function registrarBackup(fecha: Date = new Date()): void {
  localStorage.setItem(CLAVE_ULTIMO_BACKUP, fecha.toISOString());
}

/** Abre el diálogo de guardar y escribe el ZIP cifrado. Devuelve null si se cancela. */
export async function exportarBackup(
  clave: string,
): Promise<ResumenBackup | null> {
  // El diálogo nativo y la escritura pueden tardar: no auto-bloquear en medio.
  const liberar = suspenderAutoBloqueo();
  try {
    const ruta = await save({
      title: "Exportar backup de GASTAR",
      defaultPath: nombreBackup(),
      filters: FILTRO,
    });
    if (!ruta) return null;
    return await invoke<ResumenBackup>("exportar_backup", { ruta, clave });
  } finally {
    liberar();
  }
}

/**
 * Abre el diálogo, descifra y valida el backup sin escribir, y devuelve el
 * resumen para que el usuario confirme. Devuelve null si se cancela.
 */
export async function seleccionarBackup(
  clave: string | null,
): Promise<BackupSeleccionado | null> {
  // El diálogo nativo y el descifrado pueden tardar: no auto-bloquear en medio.
  const liberar = suspenderAutoBloqueo();
  try {
    const ruta = await open({
      title: "Importar backup de GASTAR",
      multiple: false,
      directory: false,
      filters: FILTRO,
    });
    if (!ruta) return null;
    const previa = await invoke<PrevisualizacionBackup>(
      "previsualizar_backup",
      { ruta, clave },
    );
    return { ruta, ...previa };
  } finally {
    liberar();
  }
}

/** Importa el backup ya elegido y confirmado. */
export async function importarBackup(
  ruta: string,
  clave: string | null,
): Promise<ResumenBackup> {
  const liberar = suspenderAutoBloqueo();
  try {
    return await invoke<ResumenBackup>("importar_backup", { ruta, clave });
  } finally {
    liberar();
  }
}
