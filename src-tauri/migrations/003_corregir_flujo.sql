-- Migración 3: flujo neto, no bruto.
-- Una devolución (origen = cuenta de gasto) reduce los gastos; una devolución
-- hacia una cuenta de ingreso reduce los ingresos. Antes solo se contaba el
-- destino de ingreso y el destino de gasto, y el total no cuadraba con los
-- saldos del árbol.

DROP VIEW IF EXISTS v_flujo_por_libro;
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

DROP VIEW IF EXISTS v_flujo_mensual;
CREATE VIEW v_flujo_mensual AS
SELECT
    a.libro_id,
    l.moneda,
    substr(a.fecha, 1, 7) AS mes,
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
