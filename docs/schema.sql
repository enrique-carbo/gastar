-- =============================================================================
-- Gestor de Gastos Personales — Esquema SQLite (Fase 1, modelo v2)
-- =============================================================================
-- Este archivo es la FUENTE DE VERDAD del esquema.
-- Las migraciones en Rust (src-tauri/src/db.rs) deben reflejar exactamente este DDL.
-- Cualquier cambio DESPUÉS de aplicada la Fase 1 = migración nueva.
--
-- Modelo: "GnuCash lite sin partida doble real".
--   - Un único árbol de CUENTAS por libro (no hay categorías separadas).
--   - Un asiento es un movimiento de DOS PATAS: origen -> destino.
--   - Sin N líneas, sin debe/haber, sin signo en el monto.
--
-- Convenciones (ver SKILL.md):
--   - IDs: TEXT UUID v4 (36 chars), generados en cliente.
--   - Timestamps: TEXT ISO 8601 UTC con milisegundos (ADR #9).
--   - Dinero: INTEGER en unidades mínimas de la moneda del libro (ADR #4).
--     2 decimales => centavos. NUNCA REAL.
--   - Fechas de asiento: YYYY-MM-DD validadas por CHECK.
--   - Soft delete: archived INTEGER DEFAULT 0.
--   - Foreign keys: ON.
-- =============================================================================

PRAGMA foreign_keys = ON;

-- =============================================================================
-- 1. MONEDAS
-- =============================================================================
-- Catálogo extensible. Añadir moneda = INSERT, no migración (ADR #7).
-- decimales es la escala de unidades mínimas (ADR #4).
-- =============================================================================

CREATE TABLE monedas (
    codigo      TEXT PRIMARY KEY,              -- 'ARS', 'USD', 'EUR', 'BTC'
    simbolo     TEXT NOT NULL,                 -- '$', 'US$', '€', '₿'
    decimales   INTEGER NOT NULL DEFAULT 2 CHECK (decimales BETWEEN 0 AND 8),
    nombre_i18n TEXT NOT NULL                  -- 'currency.ars'
);

INSERT INTO monedas (codigo, simbolo, decimales, nombre_i18n) VALUES
    ('ARS', '$',   2, 'currency.ars'),
    ('USD', 'US$', 2, 'currency.usd'),
    ('EUR', '€',   2, 'currency.eur');

-- =============================================================================
-- 2. LIBROS
-- =============================================================================
-- Agrupador lógico. Cada libro tiene UNA moneda base (ADR #6) y SU PROPIO
-- árbol de cuentas, que se siembra al crearlo.
-- =============================================================================

CREATE TABLE libros (
    id          TEXT PRIMARY KEY
                CHECK (length(id) = 36 AND id LIKE '%-%-%-%-%'),
    nombre      TEXT NOT NULL,
    descripcion TEXT,
    moneda      TEXT NOT NULL DEFAULT 'ARS'
                REFERENCES monedas(codigo) ON UPDATE CASCADE ON DELETE RESTRICT,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    archived    INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1))
);

CREATE INDEX idx_libros_archived ON libros(archived);

-- =============================================================================
-- 3. CUENTAS (árbol único por libro — ADR #2)
-- =============================================================================
-- "Efectivo", "Caja de Ahorros", "Alimentos" y "Sueldo" son todos cuentas.
-- No existe una tabla de categorías separada: clasificar y guardar plata son
-- la misma cosa, como en GnuCash.
-- tipo es inmutable; parent_id es inmutable; un hijo hereda tipo y libro.
-- =============================================================================

CREATE TABLE cuentas (
    id          TEXT PRIMARY KEY
                CHECK (length(id) = 36 AND id LIKE '%-%-%-%-%'),
    libro_id    TEXT NOT NULL REFERENCES libros(id)
                ON UPDATE CASCADE ON DELETE CASCADE,
    tipo        TEXT NOT NULL
                CHECK (tipo IN ('activo', 'pasivo', 'patrimonio', 'ingreso', 'gasto')),
    parent_id   TEXT REFERENCES cuentas(id)
                ON UPDATE CASCADE ON DELETE CASCADE,
    nombre      TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    archived    INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
    protegida   INTEGER NOT NULL DEFAULT 0 CHECK (protegida IN (0, 1)),
    CHECK (parent_id IS NULL OR parent_id != id)
);

CREATE INDEX idx_cuentas_libro ON cuentas(libro_id);
CREATE INDEX idx_cuentas_tipo_parent ON cuentas(libro_id, tipo, parent_id);
CREATE INDEX idx_cuentas_archived ON cuentas(archived);

-- Un nombre único entre cuentas activas, por libro y por padre.
CREATE UNIQUE INDEX idx_cuentas_raiz_nombre
ON cuentas(libro_id, nombre) WHERE parent_id IS NULL AND archived = 0;

CREATE UNIQUE INDEX idx_cuentas_hijo_nombre
ON cuentas(libro_id, parent_id, nombre) WHERE parent_id IS NOT NULL AND archived = 0;

-- =============================================================================
-- 4. ASIENTOS (movimiento de dos patas — ADR #3)
-- =============================================================================
-- monto siempre POSITIVO (ADR #4). La dirección la dan origen -> destino.
-- Ejemplos:
--   Sueldo:      Ingresos/Sueldo        -> Activos/Caja de Ahorros
--   Alimentos:   Activos/Efectivo       -> Gastos/Alimentos
--   Transferencia: Activos/Efectivo     -> Activos/Caja de Ahorros
--   Saldo inicial: Patrimonio/Apertura  -> Activos/Efectivo
--   Compra con crédito: Pasivos/Tarjeta -> Gastos/Alimentos
-- SIN columna moneda: se hereda del libro (ADR #6).
-- =============================================================================

CREATE TABLE asientos (
    id                 TEXT PRIMARY KEY
                       CHECK (length(id) = 36 AND id LIKE '%-%-%-%-%'),
    libro_id           TEXT NOT NULL REFERENCES libros(id)
                       ON UPDATE CASCADE ON DELETE CASCADE,
    fecha              TEXT NOT NULL
                       CHECK (
                           fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
                           AND date(fecha) = fecha
                       ),
    monto              INTEGER NOT NULL
                       CHECK (typeof(monto) = 'integer' AND monto > 0),
    cuenta_origen_id   TEXT NOT NULL REFERENCES cuentas(id)
                       ON UPDATE CASCADE ON DELETE RESTRICT,
    cuenta_destino_id  TEXT NOT NULL REFERENCES cuentas(id)
                       ON UPDATE CASCADE ON DELETE RESTRICT,
    descripcion        TEXT NOT NULL DEFAULT '',
    created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    CHECK (cuenta_origen_id != cuenta_destino_id)
);

CREATE INDEX idx_asientos_libro_fecha ON asientos(libro_id, fecha);
CREATE INDEX idx_asientos_origen      ON asientos(cuenta_origen_id);
CREATE INDEX idx_asientos_destino     ON asientos(cuenta_destino_id);
CREATE INDEX idx_asientos_updated_at  ON asientos(updated_at);  -- sync futuro

-- =============================================================================
-- 5. TRIGGERS: updated_at automático (ADR #9)
-- =============================================================================

CREATE TRIGGER trg_libros_updated_at
AFTER UPDATE ON libros
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
    UPDATE libros SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = NEW.id;
END;

CREATE TRIGGER trg_cuentas_updated_at
AFTER UPDATE ON cuentas
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
    UPDATE cuentas SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = NEW.id;
END;

CREATE TRIGGER trg_asientos_updated_at
AFTER UPDATE ON asientos
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
    UPDATE asientos SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = NEW.id;
END;

-- =============================================================================
-- 6. TRIGGERS: integridad del árbol de cuentas
-- =============================================================================
-- tipo y parent_id son inmutables: para mover una cuenta se archiva y se crea.
-- Con parent_id inmutable y sin auto-referencia, no pueden formarse ciclos.
-- =============================================================================

CREATE TRIGGER trg_cuentas_tipo_inmutable
BEFORE UPDATE OF tipo ON cuentas
FOR EACH ROW
WHEN NEW.tipo != OLD.tipo
BEGIN
    SELECT RAISE(ABORT, 'tipo de cuenta es inmutable; archivala y crea otra');
END;

CREATE TRIGGER trg_cuentas_parent_inmutable
BEFORE UPDATE OF parent_id ON cuentas
FOR EACH ROW
WHEN NEW.parent_id IS NOT OLD.parent_id
BEGIN
    SELECT RAISE(ABORT, 'la cuenta padre es inmutable; archivala y crea otra');
END;

CREATE TRIGGER trg_cuentas_padre_tipo_insert
BEFORE INSERT ON cuentas
FOR EACH ROW
WHEN NEW.parent_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'la cuenta hija debe tener el mismo tipo que su padre')
    WHERE (SELECT tipo FROM cuentas WHERE id = NEW.parent_id) IS NULL
       OR (SELECT tipo FROM cuentas WHERE id = NEW.parent_id) != NEW.tipo;
END;

CREATE TRIGGER trg_cuentas_padre_libro_insert
BEFORE INSERT ON cuentas
FOR EACH ROW
WHEN NEW.parent_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'la cuenta hija debe pertenecer al mismo libro que su padre')
    WHERE (SELECT libro_id FROM cuentas WHERE id = NEW.parent_id) IS NULL
       OR (SELECT libro_id FROM cuentas WHERE id = NEW.parent_id) != NEW.libro_id;
END;

-- Solo las cuentas sembradas con protegida = 1 (las 5 raíces de cada libro)
-- no se pueden eliminar. Las raíces creadas por el usuario quedan libres.
-- El chequeo de EXISTS permite el borrado en cascada cuando se elimina el
-- libro: en ese momento la fila de libros ya no existe.
CREATE TRIGGER trg_cuentas_protegida_no_delete
BEFORE DELETE ON cuentas
FOR EACH ROW
WHEN OLD.protegida = 1
BEGIN
    SELECT RAISE(ABORT, 'la cuenta raíz sembrada no se puede eliminar')
    WHERE EXISTS (SELECT 1 FROM libros WHERE id = OLD.libro_id);
END;

-- Las 5 raíces sembradas tampoco se archivan. Restaurarlas sí se permite.
CREATE TRIGGER trg_cuentas_protegida_no_archivar
BEFORE UPDATE OF archived ON cuentas
FOR EACH ROW
WHEN OLD.protegida = 1 AND OLD.archived = 0 AND NEW.archived = 1
BEGIN
    SELECT RAISE(ABORT, 'la cuenta raíz sembrada no se puede archivar');
END;

-- =============================================================================
-- 7. TRIGGERS: integridad de asientos
-- =============================================================================
-- Ambas cuentas deben pertenecer al libro del asiento. Si no, se podrían
-- mezclar saldos de libros (y monedas) distintas.
-- =============================================================================

CREATE TRIGGER trg_asientos_cuentas_libro_insert
BEFORE INSERT ON asientos
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'la cuenta origen no pertenece al libro del asiento')
    WHERE (SELECT libro_id FROM cuentas WHERE id = NEW.cuenta_origen_id) != NEW.libro_id;
    SELECT RAISE(ABORT, 'la cuenta destino no pertenece al libro del asiento')
    WHERE (SELECT libro_id FROM cuentas WHERE id = NEW.cuenta_destino_id) != NEW.libro_id;
END;

CREATE TRIGGER trg_asientos_cuentas_libro_update
BEFORE UPDATE OF libro_id, cuenta_origen_id, cuenta_destino_id ON asientos
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'la cuenta origen no pertenece al libro del asiento')
    WHERE (SELECT libro_id FROM cuentas WHERE id = NEW.cuenta_origen_id) != NEW.libro_id;
    SELECT RAISE(ABORT, 'la cuenta destino no pertenece al libro del asiento')
    WHERE (SELECT libro_id FROM cuentas WHERE id = NEW.cuenta_destino_id) != NEW.libro_id;
END;

-- =============================================================================
-- 8. VISTAS DE CONSULTA
-- =============================================================================
-- Todos los totales están en unidades mínimas de la moneda del libro (ADR #4).
-- Ninguna vista suma asientos de libros con moneda distinta.
--
-- Signo: cada asiento aporta -monto a su origen y +monto a su destino.
-- El saldo se muestra en su signo natural por tipo (ADR #3):
--   activo/gasto  -> suma directa
--   pasivo/ingreso/patrimonio -> se invierte (un pasivo positivo es deuda)
-- =============================================================================

CREATE VIEW v_movimientos_cuenta AS
SELECT
    a.libro_id,
    a.id            AS asiento_id,
    a.fecha,
    a.cuenta_origen_id  AS cuenta_id,
    -a.monto        AS delta
FROM asientos a
UNION ALL
SELECT
    a.libro_id,
    a.id,
    a.fecha,
    a.cuenta_destino_id AS cuenta_id,
    a.monto         AS delta
FROM asientos a;

CREATE VIEW v_saldos_cuenta AS
SELECT
    c.id            AS cuenta_id,
    c.libro_id,
    l.nombre        AS libro_nombre,
    l.moneda        AS moneda,
    c.nombre        AS cuenta_nombre,
    c.tipo,
    c.parent_id,
    c.archived,
    CASE c.tipo
        WHEN 'activo' THEN COALESCE(SUM(m.delta), 0)
        WHEN 'gasto'  THEN COALESCE(SUM(m.delta), 0)
        ELSE              -COALESCE(SUM(m.delta), 0)
    END             AS saldo,                    -- unidades mínimas de l.moneda
    COUNT(m.asiento_id) AS cantidad_movimientos
FROM cuentas c
JOIN libros l ON l.id = c.libro_id AND l.archived = 0
LEFT JOIN v_movimientos_cuenta m ON m.cuenta_id = c.id
GROUP BY c.id, c.libro_id, l.nombre, l.moneda, c.nombre, c.tipo, c.parent_id, c.archived;

-- Flujo de caja por libro: ingresos - gastos.
-- Transferencias y movimientos de pasivo no cuentan como ingreso/gasto.
CREATE VIEW v_flujo_por_libro AS
SELECT
    l.id            AS libro_id,
    l.nombre        AS libro_nombre,
    l.moneda        AS moneda,
    COALESCE(
        SUM(CASE WHEN oc.tipo = 'ingreso' THEN a.monto ELSE 0 END)
      - SUM(CASE WHEN dc.tipo = 'ingreso' THEN a.monto ELSE 0 END), 0
    )               AS ingresos,
    COALESCE(
        SUM(CASE WHEN dc.tipo = 'gasto' THEN a.monto ELSE 0 END)
      - SUM(CASE WHEN oc.tipo = 'gasto' THEN a.monto ELSE 0 END), 0
    )               AS gastos,
    COALESCE(
        SUM(CASE WHEN oc.tipo = 'ingreso' THEN a.monto ELSE 0 END)
      - SUM(CASE WHEN dc.tipo = 'ingreso' THEN a.monto ELSE 0 END), 0
    ) - COALESCE(
        SUM(CASE WHEN dc.tipo = 'gasto' THEN a.monto ELSE 0 END)
      - SUM(CASE WHEN oc.tipo = 'gasto' THEN a.monto ELSE 0 END), 0
    )               AS flujo
FROM libros l
LEFT JOIN asientos a ON a.libro_id = l.id
LEFT JOIN cuentas oc ON oc.id = a.cuenta_origen_id
LEFT JOIN cuentas dc ON dc.id = a.cuenta_destino_id
WHERE l.archived = 0
GROUP BY l.id, l.nombre, l.moneda;

-- Flujo mensual por libro.
CREATE VIEW v_flujo_mensual AS
SELECT
    a.libro_id,
    l.moneda,
    substr(a.fecha, 1, 7) AS mes,                -- 'YYYY-MM'
    SUM(CASE WHEN oc.tipo = 'ingreso' THEN a.monto ELSE 0 END)
      - SUM(CASE WHEN dc.tipo = 'ingreso' THEN a.monto ELSE 0 END) AS ingresos,
    SUM(CASE WHEN dc.tipo = 'gasto' THEN a.monto ELSE 0 END)
      - SUM(CASE WHEN oc.tipo = 'gasto' THEN a.monto ELSE 0 END) AS gastos,
    SUM(CASE WHEN oc.tipo = 'ingreso' THEN a.monto ELSE 0 END)
      - SUM(CASE WHEN dc.tipo = 'ingreso' THEN a.monto ELSE 0 END)
      - SUM(CASE WHEN dc.tipo = 'gasto' THEN a.monto ELSE 0 END)
      + SUM(CASE WHEN oc.tipo = 'gasto' THEN a.monto ELSE 0 END) AS flujo
FROM asientos a
JOIN libros l ON l.id = a.libro_id
JOIN cuentas oc ON oc.id = a.cuenta_origen_id
JOIN cuentas dc ON dc.id = a.cuenta_destino_id
WHERE l.archived = 0
GROUP BY a.libro_id, l.moneda, mes;
