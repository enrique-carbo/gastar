import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

const ESQUEMA = readFileSync(
  new URL("../docs/schema.sql", import.meta.url),
  "utf8",
);

const LIBRO = "11111111-1111-4111-8111-111111111111";
const LIBRO2 = "22222222-2222-4222-8222-222222222222";

const ACT = "a0000001-0000-4000-8000-000000000001";
const PAS = "a0000002-0000-4000-8000-000000000002";
const PAT = "a0000003-0000-4000-8000-000000000003";
const ING = "a0000004-0000-4000-8000-000000000004";
const GTO = "a0000005-0000-4000-8000-000000000005";
const APERTURA = "b0000001-0000-4000-8000-000000000001";
const EFECTIVO = "c0000001-0000-4000-8000-000000000001";
const CAJA = "c0000002-0000-4000-8000-000000000002";
const TARJETA = "c0000003-0000-4000-8000-000000000003";
const SUELDO = "c0000004-0000-4000-8000-000000000004";
const ALIMENTOS = "c0000005-0000-4000-8000-000000000005";
const CAJA2 = "d0000001-0000-4000-8000-000000000001";

function nuevaBd() {
  const db = new DatabaseSync(":memory:");
  db.exec(ESQUEMA);
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

function insertarCuenta(db, id, libroId, tipo, parentId, nombre, protegida = 0) {
  db.prepare(
    `INSERT INTO cuentas (id, libro_id, tipo, parent_id, nombre, protegida)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, libroId, tipo, parentId, nombre, protegida);
}

function insertarAsiento(
  db,
  { id, libroId = LIBRO, fecha = "2026-11-01", monto, origen, destino, descripcion = "" },
) {
  db.prepare(
    `INSERT INTO asientos
       (id, libro_id, fecha, monto, cuenta_origen_id, cuenta_destino_id, descripcion)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, libroId, fecha, monto, origen, destino, descripcion);
}

function sembrarCasa(db) {
  db.prepare("INSERT INTO libros (id, nombre, moneda) VALUES (?, ?, ?)").run(
    LIBRO,
    "Casa",
    "ARS",
  );
  insertarCuenta(db, ACT, LIBRO, "activo", null, "Activos", 1);
  insertarCuenta(db, PAS, LIBRO, "pasivo", null, "Pasivos", 1);
  insertarCuenta(db, PAT, LIBRO, "patrimonio", null, "Patrimonio", 1);
  insertarCuenta(db, ING, LIBRO, "ingreso", null, "Ingresos", 1);
  insertarCuenta(db, GTO, LIBRO, "gasto", null, "Gastos", 1);
  insertarCuenta(db, APERTURA, LIBRO, "patrimonio", PAT, "Apertura");
  insertarCuenta(db, EFECTIVO, LIBRO, "activo", ACT, "Efectivo");
  insertarCuenta(db, CAJA, LIBRO, "activo", ACT, "Caja de Ahorros");
  insertarCuenta(db, TARJETA, LIBRO, "pasivo", PAS, "Tarjeta");
  insertarCuenta(db, SUELDO, LIBRO, "ingreso", ING, "Sueldo");
  insertarCuenta(db, ALIMENTOS, LIBRO, "gasto", GTO, "Alimentos");
}

function saldos(db) {
  return new Map(
    db
      .prepare("SELECT cuenta_nombre, saldo FROM v_saldos_cuenta")
      .all()
      .map((fila) => [fila.cuenta_nombre, Number(fila.saldo)]),
  );
}

test("el esquema crea tablas, vistas y triggers", (t) => {
  const db = nuevaBd();
  t.after(() => db.close());

  const tablas = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
    .map((fila) => fila.name);
  assert.deepEqual(tablas, ["asientos", "cuentas", "libros", "monedas"]);

  const vistas = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'view' ORDER BY name")
    .all()
    .map((fila) => fila.name);
  assert.deepEqual(vistas, [
    "v_flujo_mensual",
    "v_flujo_por_libro",
    "v_movimientos_cuenta",
    "v_saldos_cuenta",
  ]);

  const triggers = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'")
    .all();
  assert.equal(triggers.length, 11);
});

test("calcula saldos por cuenta y flujo por libro", (t) => {
  const db = nuevaBd();
  t.after(() => db.close());
  sembrarCasa(db);

  insertarAsiento(db, {
    id: "e0000001-0000-4000-8000-000000000001",
    monto: 10000,
    origen: APERTURA,
    destino: EFECTIVO,
    descripcion: "Saldo inicial",
  });
  insertarAsiento(db, {
    id: "e0000002-0000-4000-8000-000000000002",
    monto: 150000,
    origen: SUELDO,
    destino: CAJA,
    descripcion: "Sueldo",
  });
  insertarAsiento(db, {
    id: "e0000003-0000-4000-8000-000000000003",
    monto: 15000,
    origen: EFECTIVO,
    destino: ALIMENTOS,
    descripcion: "Alimentos",
  });
  insertarAsiento(db, {
    id: "e0000004-0000-4000-8000-000000000004",
    monto: 5000,
    origen: EFECTIVO,
    destino: CAJA,
    descripcion: "Transferencia",
  });
  insertarAsiento(db, {
    id: "e0000005-0000-4000-8000-000000000005",
    monto: 3000,
    origen: TARJETA,
    destino: ALIMENTOS,
    descripcion: "Compra con tarjeta",
  });

  const resultado = saldos(db);
  assert.equal(resultado.get("Caja de Ahorros"), 155000);
  assert.equal(resultado.get("Efectivo"), -10000);
  assert.equal(resultado.get("Alimentos"), 18000);
  assert.equal(resultado.get("Tarjeta"), 3000);
  assert.equal(resultado.get("Apertura"), 10000);
  assert.equal(resultado.get("Sueldo"), 150000);

  const flujo = db
    .prepare(
      "SELECT ingresos, gastos, flujo FROM v_flujo_por_libro WHERE libro_id = ?",
    )
    .get(LIBRO);
  assert.deepEqual(
    [flujo.ingresos, flujo.gastos, flujo.flujo].map(Number),
    [150000, 18000, 132000],
  );
});

test("una devolución descuenta el gasto del flujo", (t) => {
  const db = nuevaBd();
  t.after(() => db.close());
  sembrarCasa(db);

  insertarAsiento(db, {
    id: "e1000001-0000-4000-8000-000000000001",
    monto: 150000,
    origen: SUELDO,
    destino: CAJA,
    descripcion: "Sueldo",
  });
  insertarAsiento(db, {
    id: "e1000002-0000-4000-8000-000000000002",
    monto: 15000,
    origen: EFECTIVO,
    destino: ALIMENTOS,
    descripcion: "Alimentos",
  });
  insertarAsiento(db, {
    id: "e1000003-0000-4000-8000-000000000003",
    monto: 5000,
    origen: ALIMENTOS,
    destino: EFECTIVO,
    descripcion: "Devolución",
  });

  const flujo = db
    .prepare(
      "SELECT ingresos, gastos, flujo FROM v_flujo_por_libro WHERE libro_id = ?",
    )
    .get(LIBRO);
  assert.deepEqual(
    [flujo.ingresos, flujo.gastos, flujo.flujo].map(Number),
    [150000, 10000, 140000],
  );

  const saldoGastos = db
    .prepare(
      "SELECT COALESCE(SUM(saldo), 0) AS total FROM v_saldos_cuenta WHERE tipo = 'gasto'",
    )
    .get();
  assert.equal(Number(saldoGastos.total), 10000);
});

test("rechaza montos no positivos y no enteros", (t) => {
  const db = nuevaBd();
  t.after(() => db.close());
  sembrarCasa(db);

  for (const monto of [0, -100, 10.5]) {
    assert.throws(
      () =>
        insertarAsiento(db, {
          id: "f0000001-0000-4000-8000-000000000001",
          monto,
          origen: EFECTIVO,
          destino: ALIMENTOS,
        }),
      /CHECK constraint failed/,
    );
  }
});

test("rechaza origen y destino iguales", (t) => {
  const db = nuevaBd();
  t.after(() => db.close());
  sembrarCasa(db);

  assert.throws(
    () =>
      insertarAsiento(db, {
        id: "f0000002-0000-4000-8000-000000000002",
        monto: 100,
        origen: EFECTIVO,
        destino: EFECTIVO,
      }),
    /CHECK constraint failed/,
  );
});

test("rechaza cuentas de otro libro", (t) => {
  const db = nuevaBd();
  t.after(() => db.close());
  sembrarCasa(db);
  db.prepare("INSERT INTO libros (id, nombre, moneda) VALUES (?, ?, ?)").run(
    LIBRO2,
    "Negocio",
    "USD",
  );
  insertarCuenta(db, CAJA2, LIBRO2, "activo", null, "Caja USD");

  assert.throws(
    () =>
      insertarAsiento(db, {
        id: "f0000003-0000-4000-8000-000000000003",
        monto: 100,
        origen: EFECTIVO,
        destino: CAJA2,
      }),
    /no pertenece al libro/,
  );
});

test("rechaza cuentas hijas con otro tipo o de otro libro", (t) => {
  const db = nuevaBd();
  t.after(() => db.close());
  sembrarCasa(db);

  assert.throws(
    () =>
      insertarCuenta(
        db,
        "f0000004-0000-4000-8000-000000000004",
        LIBRO,
        "ingreso",
        ACT,
        "Mala",
      ),
    /mismo tipo/,
  );

  db.prepare("INSERT INTO libros (id, nombre, moneda) VALUES (?, ?, ?)").run(
    LIBRO2,
    "Negocio",
    "USD",
  );
  assert.throws(
    () =>
      insertarCuenta(
        db,
        "f0000005-0000-4000-8000-000000000005",
        LIBRO2,
        "activo",
        ACT,
        "Mala libro",
      ),
    /mismo libro/,
  );
});

test("el trigger de updated_at pisa el valor viejo", (t) => {
  const db = nuevaBd();
  t.after(() => db.close());
  sembrarCasa(db);

  db.prepare("UPDATE libros SET updated_at = ? WHERE id = ?").run(
    "2020-01-01T00:00:00.000Z",
    LIBRO,
  );
  db.prepare("UPDATE libros SET nombre = ? WHERE id = ?").run("Casa 2", LIBRO);

  const fila = db
    .prepare("SELECT updated_at FROM libros WHERE id = ?")
    .get(LIBRO);
  assert.notEqual(fila.updated_at, "2020-01-01T00:00:00.000Z");
  assert.match(
    fila.updated_at,
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
  );
});

test("no permite borrar cuentas raíz, pero sí borrar el libro completo", (t) => {
  const db = nuevaBd();
  t.after(() => db.close());
  sembrarCasa(db);

  assert.throws(
    () => db.prepare("DELETE FROM cuentas WHERE id = ?").run(ACT),
    /cuenta raíz sembrada no se puede eliminar/,
  );
  assert.throws(
    () => db.prepare("UPDATE cuentas SET archived = 1 WHERE id = ?").run(ACT),
    /cuenta raíz sembrada no se puede archivar/,
  );

  // Apertura está sembrada pero no es raíz: se puede borrar.
  db.prepare("DELETE FROM cuentas WHERE id = ?").run(APERTURA);

  // Una raíz creada por el usuario (protegida = 0) se puede archivar y borrar.
  const temporal = "f0000006-0000-4000-8000-000000000006";
  insertarCuenta(db, temporal, LIBRO, "activo", null, "Raíz del usuario");
  db.prepare("UPDATE cuentas SET archived = 1 WHERE id = ?").run(temporal);
  db.prepare("DELETE FROM cuentas WHERE id = ?").run(temporal);

  // Borrar el libro cascadea las 5 raíces sin que el trigger lo bloquee.
  db.prepare("DELETE FROM libros WHERE id = ?").run(LIBRO);
  const total = db.prepare("SELECT COUNT(*) AS n FROM cuentas").get();
  assert.equal(Number(total.n), 0);
});

test("una cuenta archivada sigue aportando a los saldos", (t) => {
  const db = nuevaBd();
  t.after(() => db.close());
  sembrarCasa(db);
  insertarAsiento(db, {
    id: "e0000006-0000-4000-8000-000000000006",
    monto: 100,
    origen: EFECTIVO,
    destino: ALIMENTOS,
  });

  db.prepare("UPDATE cuentas SET archived = 1 WHERE id = ?").run(EFECTIVO);
  assert.equal(saldos(db).get("Efectivo"), -100);
});
