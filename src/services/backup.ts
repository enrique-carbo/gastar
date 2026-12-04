import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";

export interface ResumenBackup {
  libros: number;
  cuentas: number;
  asientos: number;
  monedas: number;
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
  const ruta = await save({
    title: "Exportar backup de GASTAR",
    defaultPath: "gastar-backup.zip",
    filters: FILTRO,
  });
  if (!ruta) return null;
  return invoke<ResumenBackup>("exportar_backup", { ruta, clave });
}

/** Abre el diálogo de abrir e importa el ZIP. Devuelve null si se cancela. */
export async function importarBackup(
  clave: string | null,
): Promise<ResumenBackup | null> {
  const ruta = await open({
    title: "Importar backup de GASTAR",
    multiple: false,
    directory: false,
    filters: FILTRO,
  });
  if (!ruta) return null;
  return invoke<ResumenBackup>("importar_backup", { ruta, clave });
}
