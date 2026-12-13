import type { TipoCuenta } from "../types/dominio";

export const tarjetaBase = "rounded-2xl border p-4 shadow-sm";

export const tarjeta = `${tarjetaBase} border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900`;

/** Estilos de las raíces sembradas, según el tipo contable de cada una. */
export const colorRaiz: Record<
  TipoCuenta,
  { tarjeta: string; texto: string; monto: string; icono: string; hover: string }
> = {
  activo: {
    tarjeta: "border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30",
    texto: "text-emerald-900 dark:text-emerald-100",
    monto: "text-emerald-700 dark:text-emerald-300",
    icono: "text-emerald-600 dark:text-emerald-400",
    hover: "hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50",
  },
  pasivo: {
    tarjeta: "border-rose-300 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/30",
    texto: "text-rose-900 dark:text-rose-100",
    monto: "text-rose-700 dark:text-rose-300",
    icono: "text-rose-600 dark:text-rose-400",
    hover: "hover:bg-rose-100/70 dark:hover:bg-rose-950/50",
  },
  patrimonio: {
    tarjeta: "border-violet-300 bg-violet-50/70 dark:border-violet-800 dark:bg-violet-950/30",
    texto: "text-violet-900 dark:text-violet-100",
    monto: "text-violet-700 dark:text-violet-300",
    icono: "text-violet-600 dark:text-violet-400",
    hover: "hover:bg-violet-100/70 dark:hover:bg-violet-950/50",
  },
  ingreso: {
    tarjeta: "border-sky-300 bg-sky-50/70 dark:border-sky-800 dark:bg-sky-950/30",
    texto: "text-sky-900 dark:text-sky-100",
    monto: "text-sky-700 dark:text-sky-300",
    icono: "text-sky-600 dark:text-sky-400",
    hover: "hover:bg-sky-100/70 dark:hover:bg-sky-950/50",
  },
  gasto: {
    tarjeta: "border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30",
    texto: "text-amber-900 dark:text-amber-100",
    monto: "text-amber-700 dark:text-amber-300",
    icono: "text-amber-600 dark:text-amber-400",
    hover: "hover:bg-amber-100/70 dark:hover:bg-amber-950/50",
  },
};

export const input =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500";

export const etiquetaCampo =
  "flex flex-col gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400";

export const boton = {
  primario:
    "inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:cursor-not-allowed disabled:opacity-50",
  secundario:
    "inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-400/30 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800",
  peligro:
    "inline-flex items-center justify-center gap-2 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-400/30 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40",
  icono:
    "inline-flex h-11 w-11 items-center justify-center rounded-lg border border-zinc-300 text-zinc-600 transition hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-400/30 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800",
};

export const etiqueta =
  "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide";

export const etiquetaNeutra =
  "border-zinc-200 text-zinc-500 dark:border-zinc-700 dark:text-zinc-400";

export const colorTipo: Record<TipoCuenta, string> = {
  activo:
    "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300",
  pasivo:
    "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300",
  patrimonio:
    "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300",
  ingreso:
    "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300",
  gasto:
    "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300",
};

export const tituloSeccion =
  "text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400";
