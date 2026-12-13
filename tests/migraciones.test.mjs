import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

const DIR_MIGRACIONES = new URL("../src-tauri/migrations/", import.meta.url);
const ESQUEMA = readFileSync(
  new URL("../docs/schema.sql", import.meta.url),
  "utf8",
);

function migraciones() {
  return readdirSync(DIR_MIGRACIONES)
    .map((archivo) => {
      const coincidencia = /^(\d+)_(.+)\.sql$/.exec(archivo);
      if (!coincidencia) return null;
      return {
        archivo,
        version: Number(coincidencia[1]),
        ruta: new URL(archivo, DIR_MIGRACIONES),
      };
    })
    .filter((m) => m !== null)
    .sort((a, b) => a.version - b.version);
}

function nuevaBd() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

function objetos(db) {
  return db
    .prepare(
      `SELECT type, name FROM sqlite_master
       WHERE name NOT LIKE 'sqlite_%' AND name != '_sqlx_migrations'
       ORDER BY type, name`,
    )
    .all()
    .map((fila) => `${fila.type}:${fila.name}`);
}

/// Compara el cuerpo SQL de vistas, triggers, índices y tablas. Se ignoran
/// comentarios y espacios: dos definiciones con distinto formato pero igual
/// semántica deben considerarse equivalentes.
function normalizarSql(sql) {
  return (sql ?? "")
    .replace(/--[^\n]*/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function cuerpos(db) {
  return db
    .prepare(
      `SELECT type, name, sql FROM sqlite_master
       WHERE name NOT LIKE 'sqlite_%' AND name != '_sqlx_migrations'
       ORDER BY type, name`,
    )
    .all()
    .map((fila) => `${fila.type}:${fila.name}:${normalizarSql(fila.sql)}`);
}

function columnas(db) {
  const tablas = db
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
       ORDER BY name`,
    )
    .all();

  return tablas
    .map(({ name }) => {
      const cols = db
        .prepare(`PRAGMA table_info(${name})`)
        .all()
        .map(
          (c) =>
            `${c.name}:${c.type}:${c.notnull}:${c.dflt_value ?? ""}:${c.pk}`,
        )
        .join(",");
      return `${name}(${cols})`;
    })
    .join("|");
}

test("las migraciones están numeradas desde 1 sin huecos", () => {
  const lista = migraciones();
  assert.ok(lista.length >= 1, "no hay migraciones");
  lista.forEach((migracion, indice) => {
    assert.equal(
      migracion.version,
      indice + 1,
      `falta la migración ${indice + 1} (archivo: ${migracion.archivo})`,
    );
  });
});

test("aplicar las migraciones produce el mismo esquema que docs/schema.sql", (t) => {
  const lista = migraciones();
  const porMigraciones = nuevaBd();
  const porEsquema = nuevaBd();
  t.after(() => {
    porMigraciones.close();
    porEsquema.close();
  });

  for (const migracion of lista) {
    porMigraciones.exec(readFileSync(migracion.ruta, "utf8"));
  }
  porEsquema.exec(ESQUEMA);

  assert.deepEqual(
    objetos(porMigraciones),
    objetos(porEsquema),
    "docs/schema.sql tiene objetos que no están en las migraciones (o al revés)",
  );
  assert.equal(
    columnas(porMigraciones),
    columnas(porEsquema),
    "docs/schema.sql no coincide con las columnas de las migraciones",
  );
  assert.deepEqual(
    cuerpos(porMigraciones),
    cuerpos(porEsquema),
    "docs/schema.sql no coincide con el SQL de tablas, vistas, triggers o índices",
  );
});
