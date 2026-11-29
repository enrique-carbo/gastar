import { invoke } from "@tauri-apps/api/core";

export interface EstadoBoveda {
  existe: boolean;
  desbloqueada: boolean;
}

/** Consulta si ya hay una bóveda y si está abierta en esta sesión. */
export function estadoBoveda(): Promise<EstadoBoveda> {
  return invoke<EstadoBoveda>("estado_boveda");
}

/** Crea la bóveda y cifra la base con la contraseña maestra. */
export function crearBoveda(clave: string): Promise<void> {
  return invoke<void>("crear_boveda", { clave });
}

/** Deriva la clave y abre la base cifrada. */
export function desbloquear(clave: string): Promise<void> {
  return invoke<void>("desbloquear", { clave });
}

/** Cierra el pool y descarta la clave en memoria. */
export function bloquear(): Promise<void> {
  return invoke<void>("bloquear");
}

/**
 * Cambia la contraseña maestra. La app sigue desbloqueada con la clave nueva.
 * Los backups existentes conservan la contraseña con la que se exportaron.
 */
export function cambiarClave(actual: string, nueva: string): Promise<void> {
  return invoke<void>("cambiar_clave", { actual, nueva });
}
