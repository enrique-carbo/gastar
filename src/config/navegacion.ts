import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Database,
  LayoutDashboard,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type Pestana =
  | "resumen"
  | "estadisticas"
  | "libros"
  | "cuentas"
  | "asientos"
  | "datos";

export interface PestanaInfo {
  id: Pestana;
  texto: string;
  icono: LucideIcon;
}

export const PESTANAS: PestanaInfo[] = [
  { id: "resumen", texto: "Resumen", icono: LayoutDashboard },
  { id: "estadisticas", texto: "Estadísticas", icono: BarChart3 },
  { id: "libros", texto: "Libros", icono: BookOpen },
  { id: "cuentas", texto: "Cuentas", icono: Wallet },
  { id: "asientos", texto: "Asientos", icono: ArrowLeftRight },
  { id: "datos", texto: "Datos", icono: Database },
];

/** Secciones fijas de la barra inferior mobile. */
export const PESTANAS_INFERIORES = PESTANAS.filter(({ id }) =>
  ["resumen", "libros", "cuentas", "asientos"].includes(id),
);
