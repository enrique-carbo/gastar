import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { fechaHoyLocal } from "../utils/fechas";
import { suspenderAutoBloqueo } from "../utils/suspension";

/** Abre el diálogo de guardar y escribe el CSV. Devuelve false si se cancela. */
export async function exportarAsientosCsv(
  contenido: string,
): Promise<boolean> {
  const liberar = suspenderAutoBloqueo();
  try {
    const ruta = await save({
      title: "Exportar asientos a CSV",
      defaultPath: `gastar-asientos-${fechaHoyLocal()}.csv`,
      filters: [{ name: "CSV", extensions: ["csv"] }],
    });
    if (!ruta) return false;
    await invoke<void>("exportar_csv", { ruta, contenido });
    return true;
  } finally {
    liberar();
  }
}
