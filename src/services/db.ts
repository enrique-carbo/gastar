import { invoke } from "@tauri-apps/api/core";
import type {
  Asiento,
  Cuenta,
  DatosNuevaCuenta,
  DatosNuevoAsiento,
  DatosNuevoLibro,
  FlujoLibro,
  Libro,
  Moneda,
  SaldoCuenta,
  TipoCuenta,
} from "../types/dominio";
import {
  validarFecha,
  validarId,
  validarMontoPositivo,
  validarNombre,
  validarTipoCuenta,
} from "../utils/validaciones";

/**
 * Superficie mínima que usan los servicios. La conexión real (SQLCipher) vive
 * en Rust y solo existe mientras la bóveda está desbloqueada; acá solo se
 * reenvían las consultas parametrizadas.
 */
export interface Conexion {
  select<T>(sql: string, params?: unknown[]): Promise<T>;
  execute(sql: string, params?: unknown[]): Promise<{ rowsAffected: number }>;
}

const conexion: Conexion = {
  select<T>(sql: string, params: unknown[] = []): Promise<T> {
    return invoke<T>("db_consultar", { sql, params });
  },
  async execute(
    sql: string,
    params: unknown[] = [],
  ): Promise<{ rowsAffected: number }> {
    const rowsAffected = await invoke<number>("db_ejecutar", { sql, params });
    return { rowsAffected };
  },
};

export function db(): Promise<Conexion> {
  return Promise.resolve(conexion);
}

interface CuentaBasica {
  libro_id: string;
  tipo: TipoCuenta;
}

async function validarCuentaDelLibro(
  conn: Conexion,
  cuentaId: string,
  libroId: string,
): Promise<CuentaBasica> {
  const filas = await conn.select<CuentaBasica[]>(
    "SELECT libro_id, tipo FROM cuentas WHERE id = $1 AND archived = 0",
    [cuentaId],
  );
  if (filas.length === 0) throw new Error("La cuenta no existe o está archivada.");
  if (filas[0].libro_id !== libroId) {
    throw new Error("La cuenta no pertenece al libro del asiento.");
  }
  return filas[0];
}

// ---------------------------------------------------------------------------
// Monedas (catálogo: solo lectura en Fase 1)
// ---------------------------------------------------------------------------

export async function listarMonedas(): Promise<Moneda[]> {
  const conn = await db();
  return conn.select<Moneda[]>(
    "SELECT codigo, simbolo, decimales, nombre_i18n FROM monedas ORDER BY codigo",
  );
}

// ---------------------------------------------------------------------------
// Libros
// ---------------------------------------------------------------------------

const RAICES: { tipo: TipoCuenta; nombre: string }[] = [
  { tipo: "activo", nombre: "Activos" },
  { tipo: "pasivo", nombre: "Pasivos" },
  { tipo: "patrimonio", nombre: "Patrimonio" },
  { tipo: "ingreso", nombre: "Ingresos" },
  { tipo: "gasto", nombre: "Gastos" },
];

/**
 * Crea las cuentas raíz de un libro si todavía no tiene ninguna.
 * Se insertan todas en una sola sentencia (atómica) y con IDs generados.
 */
export async function asegurarCuentasRaiz(libroId: string): Promise<void> {
  validarId(libroId);
  const conn = await db();
  const existentes = await conn.select<{ total: number }[]>(
    "SELECT COUNT(*) AS total FROM cuentas WHERE libro_id = $1",
    [libroId],
  );
  if (existentes[0]?.total > 0) return;

  const filas: unknown[][] = [];
  let patrimonioId = "";
  for (const raiz of RAICES) {
    const id = crypto.randomUUID();
    if (raiz.tipo === "patrimonio") patrimonioId = id;
    filas.push([id, libroId, raiz.tipo, null, raiz.nombre, 1]);
  }
  filas.push([
    crypto.randomUUID(),
    libroId,
    "patrimonio",
    patrimonioId,
    "Apertura",
    0,
  ]);

  const columnas = 6;
  const placeholders = filas
    .map((_, i) => {
      const base = i * columnas;
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6})`;
    })
    .join(", ");

  await conn.execute(
    `INSERT INTO cuentas (id, libro_id, tipo, parent_id, nombre, protegida)
     VALUES ${placeholders}`,
    filas.flat(),
  );
}

export async function listarLibros(
  incluirArchivados = false,
): Promise<Libro[]> {
  const conn = await db();
  return conn.select<Libro[]>(
    `SELECT id, nombre, descripcion, moneda, created_at, updated_at, archived
     FROM libros
     ${incluirArchivados ? "" : "WHERE archived = 0"}
     ORDER BY nombre`,
  );
}

export async function crearLibro(datos: DatosNuevoLibro): Promise<string> {
  const conn = await db();
  const id = crypto.randomUUID();
  validarId(id);
  await conn.execute(
    "INSERT INTO libros (id, nombre, descripcion, moneda) VALUES ($1, $2, $3, $4)",
    [id, validarNombre(datos.nombre), datos.descripcion.trim() || null, datos.moneda],
  );
  await asegurarCuentasRaiz(id);
  return id;
}

export async function actualizarLibro(
  id: string,
  datos: DatosNuevoLibro,
): Promise<void> {
  validarId(id);
  const conn = await db();
  const actual = await conn.select<Pick<Libro, "moneda">[]>(
    "SELECT moneda FROM libros WHERE id = $1",
    [id],
  );
  if (actual.length === 0) throw new Error("El libro no existe.");
  if (actual[0].moneda !== datos.moneda) {
    const usos = await conn.select<{ total: number }[]>(
      "SELECT COUNT(*) AS total FROM asientos WHERE libro_id = $1",
      [id],
    );
    if (usos[0].total > 0) {
      throw new Error(
        "No se puede cambiar la moneda de un libro que ya tiene asientos.",
      );
    }
  }
  await conn.execute(
    `UPDATE libros SET nombre = $1, descripcion = $2, moneda = $3
     WHERE id = $4`,
    [validarNombre(datos.nombre), datos.descripcion.trim() || null, datos.moneda, id],
  );
}

export async function archivarLibro(
  id: string,
  archivado: boolean,
): Promise<void> {
  validarId(id);
  const conn = await db();
  await conn.execute("UPDATE libros SET archived = $1 WHERE id = $2", [
    archivado ? 1 : 0,
    id,
  ]);
}

/** Borrado duro: acción explícita. Elimina cuentas y asientos (CASCADE). */
export async function eliminarLibro(id: string): Promise<void> {
  validarId(id);
  const conn = await db();
  await conn.execute("DELETE FROM libros WHERE id = $1", [id]);
}

// ---------------------------------------------------------------------------
// Cuentas (árbol único por libro)
// ---------------------------------------------------------------------------

export async function listarCuentas(
  libroId?: string,
  incluirArchivadas = false,
): Promise<Cuenta[]> {
  if (libroId) await asegurarCuentasRaiz(libroId);
  const conn = await db();
  const condiciones: string[] = [];
  const valores: unknown[] = [];
  if (libroId) {
    valores.push(libroId);
    condiciones.push(`libro_id = $${valores.length}`);
  }
  if (!incluirArchivadas) condiciones.push("archived = 0");
  const where = condiciones.length ? `WHERE ${condiciones.join(" AND ")}` : "";
  return conn.select<Cuenta[]>(
    `SELECT id, libro_id, tipo, parent_id, nombre, created_at,
            updated_at, archived, protegida
     FROM cuentas ${where}
     ORDER BY libro_id, parent_id, nombre`,
    valores,
  );
}

export async function crearCuenta(datos: DatosNuevaCuenta): Promise<string> {
  validarId(datos.libroId);
  const tipo = validarTipoCuenta(datos.tipo);
  if (datos.parentId) validarId(datos.parentId);
  const conn = await db();
  const id = crypto.randomUUID();
  validarId(id);

  if (datos.parentId) {
    const padre = await conn.select<CuentaBasica[]>(
      "SELECT libro_id, tipo FROM cuentas WHERE id = $1",
      [datos.parentId],
    );
    if (padre.length === 0) throw new Error("La cuenta padre no existe.");
    if (padre[0].libro_id !== datos.libroId) {
      throw new Error("La cuenta padre pertenece a otro libro.");
    }
    if (padre[0].tipo !== tipo) {
      throw new Error("La cuenta hija debe tener el mismo tipo que su padre.");
    }
  }

  await conn.execute(
    `INSERT INTO cuentas (id, libro_id, tipo, parent_id, nombre)
     VALUES ($1, $2, $3, $4, $5)`,
    [id, datos.libroId, tipo, datos.parentId, validarNombre(datos.nombre)],
  );
  return id;
}

export async function actualizarCuenta(
  id: string,
  nombre: string,
): Promise<void> {
  validarId(id);
  const conn = await db();
  await conn.execute("UPDATE cuentas SET nombre = $1 WHERE id = $2", [
    validarNombre(nombre),
    id,
  ]);
}

/** Archiva la cuenta y todas sus descendientes. */
export async function archivarCuenta(
  id: string,
  archivado: boolean,
): Promise<void> {
  validarId(id);
  const conn = await db();
  if (archivado) {
    const fila = await conn.select<Pick<Cuenta, "protegida">[]>(
      "SELECT protegida FROM cuentas WHERE id = $1",
      [id],
    );
    if (fila[0]?.protegida === 1) {
      throw new Error("La cuenta raíz sembrada no se puede archivar.");
    }
  }
  await conn.execute(
    `WITH RECURSIVE descendientes(id) AS (
       SELECT id FROM cuentas WHERE id = $1
       UNION ALL
       SELECT c.id FROM cuentas c JOIN descendientes d ON c.parent_id = d.id
     )
     UPDATE cuentas SET archived = $2
     WHERE id IN (SELECT id FROM descendientes)`,
    [id, archivado ? 1 : 0],
  );
}

/** Borrado duro: falla si la cuenta o sus descendientes tienen movimientos. */
export async function eliminarCuenta(id: string): Promise<void> {
  validarId(id);
  const conn = await db();
  const fila = await conn.select<Pick<Cuenta, "protegida">[]>(
    "SELECT protegida FROM cuentas WHERE id = $1",
    [id],
  );
  if (fila.length === 0) throw new Error("La cuenta no existe.");
  if (fila[0].protegida === 1) {
    throw new Error("La cuenta raíz sembrada no se puede eliminar.");
  }
  const usos = await conn.select<{ total: number }[]>(
    `WITH RECURSIVE sub(id) AS (
       SELECT id FROM cuentas WHERE id = $1
       UNION ALL
       SELECT c.id FROM cuentas c JOIN sub ON c.parent_id = sub.id
     )
     SELECT COUNT(*) AS total FROM asientos
     WHERE cuenta_origen_id IN (SELECT id FROM sub)
        OR cuenta_destino_id IN (SELECT id FROM sub)`,
    [id],
  );
  if (usos[0].total > 0) {
    throw new Error(
      "No se puede eliminar una cuenta con movimientos. Archivala en su lugar.",
    );
  }
  await conn.execute("DELETE FROM cuentas WHERE id = $1", [id]);
}

// ---------------------------------------------------------------------------
// Asientos (dos patas: origen -> destino)
// ---------------------------------------------------------------------------

export interface FiltroAsientos {
  libroId?: string;
  cuentaId?: string;
}

export async function listarAsientos(
  filtro: FiltroAsientos = {},
): Promise<Asiento[]> {
  const conn = await db();
  const condiciones: string[] = [];
  const valores: unknown[] = [];
  if (filtro.libroId) {
    validarId(filtro.libroId);
    valores.push(filtro.libroId);
    condiciones.push(`a.libro_id = $${valores.length}`);
  }
  if (filtro.cuentaId) {
    validarId(filtro.cuentaId);
    valores.push(filtro.cuentaId);
    const n = valores.length;
    condiciones.push(
      `(a.cuenta_origen_id = $${n} OR a.cuenta_destino_id = $${n})`,
    );
  }
  const where = condiciones.length ? `WHERE ${condiciones.join(" AND ")}` : "";
  return conn.select<Asiento[]>(
    `SELECT a.id, a.libro_id, a.fecha, a.monto,
            a.cuenta_origen_id, a.cuenta_destino_id,
            oc.nombre AS origen_nombre, oc.tipo AS origen_tipo,
            dc.nombre AS destino_nombre, dc.tipo AS destino_tipo,
            a.descripcion, a.created_at, a.updated_at
     FROM asientos a
     JOIN cuentas oc ON oc.id = a.cuenta_origen_id
     JOIN cuentas dc ON dc.id = a.cuenta_destino_id
     ${where}
     ORDER BY a.fecha DESC, a.created_at DESC`,
    valores,
  );
}

export async function crearAsiento(
  datos: DatosNuevoAsiento,
): Promise<string> {
  validarId(datos.libroId);
  validarId(datos.origenId);
  validarId(datos.destinoId);
  if (datos.origenId === datos.destinoId) {
    throw new Error("El origen y el destino deben ser cuentas distintas.");
  }
  const conn = await db();
  const id = crypto.randomUUID();
  validarId(id);
  await validarCuentaDelLibro(conn, datos.origenId, datos.libroId);
  await validarCuentaDelLibro(conn, datos.destinoId, datos.libroId);

  await conn.execute(
    `INSERT INTO asientos
       (id, libro_id, fecha, monto, cuenta_origen_id, cuenta_destino_id, descripcion)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      datos.libroId,
      validarFecha(datos.fecha),
      String(validarMontoPositivo(datos.montoUnidades)),
      datos.origenId,
      datos.destinoId,
      datos.descripcion.trim(),
    ],
  );
  return id;
}

export async function actualizarAsiento(
  id: string,
  datos: DatosNuevoAsiento,
): Promise<void> {
  validarId(id);
  validarId(datos.libroId);
  validarId(datos.origenId);
  validarId(datos.destinoId);
  if (datos.origenId === datos.destinoId) {
    throw new Error("El origen y el destino deben ser cuentas distintas.");
  }
  const conn = await db();
  await validarCuentaDelLibro(conn, datos.origenId, datos.libroId);
  await validarCuentaDelLibro(conn, datos.destinoId, datos.libroId);
  await conn.execute(
    `UPDATE asientos
     SET libro_id = $1, fecha = $2, monto = $3, cuenta_origen_id = $4,
         cuenta_destino_id = $5, descripcion = $6
     WHERE id = $7`,
    [
      datos.libroId,
      validarFecha(datos.fecha),
      String(validarMontoPositivo(datos.montoUnidades)),
      datos.origenId,
      datos.destinoId,
      datos.descripcion.trim(),
      id,
    ],
  );
}

export async function eliminarAsiento(id: string): Promise<void> {
  validarId(id);
  const conn = await db();
  await conn.execute("DELETE FROM asientos WHERE id = $1", [id]);
}

// ---------------------------------------------------------------------------
// Reportes (vistas del esquema; totales en unidades mínimas)
// ---------------------------------------------------------------------------

export async function obtenerSaldos(
  libroId?: string,
): Promise<SaldoCuenta[]> {
  const conn = await db();
  const valores: unknown[] = [];
  let where = "";
  if (libroId) {
    validarId(libroId);
    valores.push(libroId);
    where = `WHERE libro_id = $${valores.length}`;
  }
  return conn.select<SaldoCuenta[]>(
    `SELECT cuenta_id, libro_id, libro_nombre, moneda, cuenta_nombre, tipo,
            parent_id, archived, saldo, cantidad_movimientos
     FROM v_saldos_cuenta ${where}
     ORDER BY libro_nombre, tipo, cuenta_nombre`,
    valores,
  );
}

export async function obtenerFlujo(): Promise<FlujoLibro[]> {
  const conn = await db();
  return conn.select<FlujoLibro[]>(
    `SELECT libro_id, libro_nombre, moneda, ingresos, gastos, flujo
     FROM v_flujo_por_libro
     ORDER BY libro_nombre`,
  );
}
