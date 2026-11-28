export type TipoCuenta =
  | "activo"
  | "pasivo"
  | "patrimonio"
  | "ingreso"
  | "gasto";

export const TIPOS_CUENTA: readonly TipoCuenta[] = [
  "activo",
  "pasivo",
  "patrimonio",
  "ingreso",
  "gasto",
];

export const ETIQUETAS_TIPO: Record<TipoCuenta, string> = {
  activo: "Activo",
  pasivo: "Pasivo",
  patrimonio: "Patrimonio",
  ingreso: "Ingreso",
  gasto: "Gasto",
};

export interface Moneda {
  codigo: string;
  simbolo: string;
  decimales: number;
  nombre_i18n: string;
}

export interface Libro {
  id: string;
  nombre: string;
  descripcion: string | null;
  moneda: string;
  created_at: string;
  updated_at: string;
  archived: number;
}

/** Nodo del árbol único de cuentas de un libro (ADR #2). */
export interface Cuenta {
  id: string;
  libro_id: string;
  tipo: TipoCuenta;
  parent_id: string | null;
  nombre: string;
  created_at: string;
  updated_at: string;
  archived: number;
  /** 1 solo para las 5 raíces sembradas (Activos, Pasivos, Patrimonio, Ingresos, Gastos). */
  protegida: number;
}

/** Asiento de dos patas: origen -> destino. monto siempre positivo (ADR #3/#4). */
export interface Asiento {
  id: string;
  libro_id: string;
  fecha: string;
  monto: number;
  cuenta_origen_id: string;
  cuenta_destino_id: string;
  origen_nombre: string;
  origen_tipo: TipoCuenta;
  destino_nombre: string;
  destino_tipo: TipoCuenta;
  descripcion: string;
  created_at: string;
  updated_at: string;
}

/** Saldo en su signo natural por tipo (activo/gasto directo; resto invertido). */
export interface SaldoCuenta {
  cuenta_id: string;
  libro_id: string;
  libro_nombre: string;
  moneda: string;
  cuenta_nombre: string;
  tipo: TipoCuenta;
  parent_id: string | null;
  archived: number;
  saldo: number;
  cantidad_movimientos: number;
}

export interface FlujoLibro {
  libro_id: string;
  libro_nombre: string;
  moneda: string;
  ingresos: number;
  gastos: number;
  flujo: number;
}

export interface DatosNuevoLibro {
  nombre: string;
  descripcion: string;
  moneda: string;
}

export interface DatosNuevaCuenta {
  libroId: string;
  tipo: TipoCuenta;
  parentId: string | null;
  nombre: string;
}

export interface DatosNuevoAsiento {
  libroId: string;
  fecha: string;
  /** Magnitud positiva en unidades mínimas. */
  montoUnidades: number;
  origenId: string;
  destinoId: string;
  descripcion: string;
}
