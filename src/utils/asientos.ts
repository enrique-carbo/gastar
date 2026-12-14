import type { Asiento } from "../types/dominio";

export interface FiltrosAsientos {
  libroId: string;
  cuentaId: string;
  /** Fecha local `YYYY-MM-DD`; vacío = sin límite. */
  desde: string;
  hasta: string;
  /** Busca en descripción, cuenta origen y cuenta destino. */
  texto: string;
}

/**
 * Filtra asientos por libro, cuenta (origen o destino), rango de fechas
 * inclusivo y texto. Las fechas se comparan como strings `YYYY-MM-DD`.
 */
export function filtrarAsientos(
  asientos: Asiento[],
  filtros: FiltrosAsientos,
): Asiento[] {
  const texto = filtros.texto.trim().toLowerCase();

  return asientos.filter((asiento) => {
    if (filtros.libroId && asiento.libro_id !== filtros.libroId) return false;

    if (
      filtros.cuentaId &&
      asiento.cuenta_origen_id !== filtros.cuentaId &&
      asiento.cuenta_destino_id !== filtros.cuentaId
    ) {
      return false;
    }

    if (filtros.desde && asiento.fecha < filtros.desde) return false;
    if (filtros.hasta && asiento.fecha > filtros.hasta) return false;

    if (texto) {
      const campos = [
        asiento.descripcion,
        asiento.origen_nombre,
        asiento.destino_nombre,
      ];
      if (!campos.some((campo) => campo.toLowerCase().includes(texto))) {
        return false;
      }
    }

    return true;
  });
}
