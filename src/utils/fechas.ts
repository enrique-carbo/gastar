/**
 * Fecha local en formato `YYYY-MM-DD`.
 *
 * `toISOString()` usa UTC: al oeste de Greenwich, un usuario de noche obtiene
 * el día siguiente. Para el valor por defecto de un asiento queremos el día
 * del calendario local.
 */
export function fechaHoyLocal(fecha: Date = new Date()): string {
  const anio = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}
