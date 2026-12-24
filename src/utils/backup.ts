import { fechaHoyLocal } from "./fechas";

/** Umbral para avisar que hace tiempo que no se exporta un backup. */
export const DIAS_RECORDATORIO = 30;

/** Nombre sugerido para el backup, con la fecha local del dispositivo. */
export function nombreBackup(fecha: Date = new Date()): string {
  return `gastar-backup-${fechaHoyLocal(fecha)}.zip`;
}

/**
 * Días completos entre la fecha ISO del último backup y `referencia`.
 * Devuelve null si nunca se exportó o si la fecha no es válida.
 */
export function diasDesde(
  iso: string | null,
  referencia: Date = new Date(),
): number | null {
  if (!iso) return null;
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return null;
  const inicio = Date.UTC(
    fecha.getUTCFullYear(),
    fecha.getUTCMonth(),
    fecha.getUTCDate(),
  );
  const fin = Date.UTC(
    referencia.getUTCFullYear(),
    referencia.getUTCMonth(),
    referencia.getUTCDate(),
  );
  return Math.round((fin - inicio) / 86_400_000);
}

/** Nunca se exportó, o pasaron demasiados días. */
export function necesitaRecordatorio(
  dias: number | null,
  umbral: number = DIAS_RECORDATORIO,
): boolean {
  return dias === null || dias >= umbral;
}
