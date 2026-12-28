# Gestor de Gastos Personales — Documento de Gastar

## 1. Visión

Una aplicación de finanzas personales **offline-first**, **mobile-first** y
**minimalista**, que registra movimientos entre cuentas agrupados en libros y
responde cuatro preguntas sin fricción: **qué tienes, qué debes, qué entra y
qué sale**.

El objetivo no es competir con suites contables sino ofrecer **claridad mental**.
El modelo se inspira en GnuCash —un único árbol de cuentas— pero **sin partida
doble real**: cada asiento es un movimiento simple de dos patas, no un diario
con N líneas y debe/haber.

## 2. Principios de diseño

1. **Simplicidad ante todo.** Cada feature debe justificar su complejidad.
   Si una funcionalidad puede esperar, espera.
2. **Minimalismo.** Cero dependencias innecesarias. Cero campos que no se usen.
   Cero pantallas que no aporten.
3. **Escalabilidad sin sobre-ingeniería.** El modelo debe crecer (sync,
   reportes, otras vistas) sin requerir reescrituras, pero sin implementar
   hoy lo que no se usa. Cada moneda es un libro separado.
4. **Mobile-first real.** La UI se diseña para una mano en un teléfono; el
   escritorio es una adaptación, no al revés.
5. **Datos del usuario, del usuario.** Exportación y backup siempre disponibles.
   Sin lock-in, sin nube obligatoria.
6. **Complejidad por capas.** Cuando una feature es intrínsecamente compleja
   (por ejemplo sync), se implementa en fases: primero lo simple y correcto,
   luego lo completo. Nunca todo de golpe.
7. **Datos cifrados en reposo.** La base y los backups se cifran. No se dejan
   archivos con datos financieros legibles en disco ni en la nube.

## 3. Stack técnico

| Capa | Tecnología |
|---|---|
| Shell nativo | Tauri 2 |
| Backend | Rust (migraciones) |
| Base de datos | SQLite + SQLCipher (via `sqlx` en Rust) |
| Frontend | React + TypeScript |
| Estilos | Tailwind CSS v4 |
| Iconos | Lucide |
| Targets | Linux, Windows, Android |

## 4. Modelo de dominio

### 4.1 Conceptos

- **Libro:** agrupador lógico de cuentas y asientos (ej. "Casa", "Negocio",
  "Viaje 2026"). Cada libro tiene **una moneda base** y **su propio árbol de
  cuentas**.
- **Cuenta:** nodo del árbol único del libro. Es a la vez *clasificación* y
  *lugar donde está la plata*. "Efectivo", "Caja de Ahorros", "Alimentos" y
  "Sueldo" son todas cuentas. Responde **qué** y **dónde** al mismo tiempo.
- **Tipo de cuenta:** `activo`, `pasivo`, `patrimonio`, `ingreso`, `gasto`.
  Fijo en el sistema.
- **Asiento:** movimiento de **dos patas** desde una cuenta origen hacia una
  cuenta destino, con un monto positivo. No hay líneas adicionales.
- **Moneda:** catálogo extensible (`ARS`, `USD`, `EUR`, ...). Añadir una moneda
  es un `INSERT`, no una migración.

### 4.2 Reglas de negocio

- Cada libro tiene su propio árbol. Al crearlo se siembran las raíces
  **Activos, Pasivos, Patrimonio, Ingresos y Gastos**, más
  **Patrimonio → Apertura** para los saldos iniciales.
- Toda cuenta pertenece a un libro y tiene un tipo.
- Una cuenta hija hereda el **tipo** y el **libro** de su padre.
- `tipo` y `parent_id` son **inmutables**. Para "mover" una cuenta se archiva y
  se crea otra.
- Las **5 cuentas raíz sembradas** (Activos, Pasivos, Patrimonio, Ingresos,
  Gastos) no se pueden eliminar ni archivar; se pueden renombrar. Restaurar una
  raíz ya archivada sí se permite. Las raíces que cree el usuario no tienen esa
  restricción. Borrar un libro completo las borra por cascade.
- Todo asiento pertenece a un libro, tiene fecha, un monto positivo y dos
  cuentas **distintas y del mismo libro**.
- El monto está en unidades mínimas de la moneda del libro y **nunca lleva
  signo**: la dirección la dan origen y destino.
- No existen categorías separadas de las cuentas, ni N líneas, ni debe/haber.
- Borrado de cuentas y libros es **soft** (`archived = 1`) por defecto. El
  borrado duro es explícito y falla si la cuenta tiene movimientos.
- **Un libro = una moneda.** La moneda de toda cuenta y todo asiento es la del
  libro; no hay conversión ni asientos en otra moneda dentro del mismo libro.
  Para operar en otra moneda se crea otro libro. La moneda del libro no se
  puede cambiar si ya tiene asientos.

### 4.3 Tipos de movimiento

| Movimiento | Origen | Destino |
|---|---|---|
| Sueldo cobrado | `Ingresos / Sueldo` | `Activos / Caja de Ahorros` |
| Gasto en efectivo | `Activos / Efectivo` | `Gastos / Alimentos` |
| Transferencia entre cuentas | `Activos / Efectivo` | `Activos / Caja de Ahorros` |
| Saldo inicial | `Patrimonio / Apertura` | `Activos / Efectivo` |
| Compra con tarjeta | `Pasivos / Tarjeta` | `Gastos / Alimentos` |
| Pago de la tarjeta | `Activos / Caja de Ahorros` | `Pasivos / Tarjeta` |
| Devolución de un gasto | `Gastos / Alimentos` | `Activos / Efectivo` |

**Signo de los saldos (ADR #3).** Cada asiento resta `monto` a su origen y suma
`monto` a su destino. El saldo se muestra en su signo natural según el tipo:

- `activo` y `gasto`: suma directa.
- `pasivo`, `ingreso` y `patrimonio`: se invierte (un pasivo positivo es deuda,
  un ingreso positivo es plata que entró).

**Flujo de caja** = ingresos netos − gastos netos. Los ingresos son `SUM(monto)`
de asientos con origen `ingreso` menos los que tienen destino `ingreso` (devoluciones);
los gastos son `SUM(monto)` con destino `gasto` menos los de origen `gasto`
(devoluciones). El flujo acumulado mide la **variación neta de ingresos y
gastos**; no es el saldo total del libro, porque las transferencias, los
movimientos de pasivo y los saldos iniciales **no** afectan el flujo.

### 4.4 Esquema (resumen)

- `monedas(codigo PK, simbolo, decimales, nombre_i18n)`
- `libros(id UUID, nombre, descripcion, moneda FK→monedas, created_at, updated_at, archived)`
- `cuentas(id UUID, libro_id FK→libros, tipo, parent_id FK→cuentas, nombre,
   created_at, updated_at, archived, protegida)`
- `asientos(id UUID, libro_id FK→libros, fecha, monto INTEGER positivo,
   cuenta_origen_id FK→cuentas, cuenta_destino_id FK→cuentas, descripcion,
   created_at, updated_at)`

> **Dinero (ADR #4):** `monto` es un `INTEGER` en unidades mínimas
> (`1500` = `$15,00` si la moneda tiene 2 decimales). Nunca `REAL`.
> La escala se lee de `monedas.decimales`.

> **Un libro = una moneda (ADR #18):** el asiento no tiene columna `moneda`,
> `tipo_cambio` ni `monto_moneda_libro`; toda la escala sale de
> `libros.moneda` → `monedas.decimales`. Para otra moneda, otro libro. Nunca se
> suman libros de monedas distintas en una misma cifra.

> **Cifrado:** no hay tabla de usuarios ni de sesiones. La base es un archivo
> SQLCipher y `boveda.json` solo contiene la sal y los parámetros de Argon2id.
> La contraseña maestra se pide en cada apertura y la clave derivada vive en
> memoria hasta que se bloquea la app.

> Ver `docs/schema.sql` para el DDL completo con constraints, triggers, vistas e
> índices.

## 5. Decisiones arquitectónicas registradas (ADR)

| # | Decisión | Motivo |
|---|---|---|
| 1 | UUID desde el inicio | Habilita sync offline sin migrar PK. IDs generables en cliente. |
| 2 | **Árbol único de cuentas por libro** | Elimina la duplicación "categoría Efectivo vs cuenta Efectivo". Clasificar y guardar plata son lo mismo. |
| 3 | **Asiento de dos patas (origen → destino)** | Resuelve sueldo, gasto, transferencia y saldo inicial con una sola fila. Sin N líneas ni debe/haber. |
| 4 | **Monto positivo en unidades mínimas** | La dirección la dan las cuentas; no hay signo que el usuario pueda equivocar. |
| 5 | **El tipo vive en la cuenta, no en el asiento** | Se deriva de las puntas; no hay redundancia ni tipo ambiguo en movimientos mixtos (ej. tarjeta). |
| 6 | Moneda en el **libro**, no en la cuenta | Reportes por libro sin conversión. El árbol entero comparte moneda. |
| 7 | Tabla `monedas` en lugar de CHECK hardcodeado | Añadir moneda = INSERT, no migración. Encaja con i18n. |
| 8 | Conversión congelada al momento del asiento (descartada) | **Descartada** al fijar un libro = una moneda: no hay tipo de cambio por asiento. Un reporte consolidado opcional, si existiera, usaría una cotización del propio reporte. |
| 9 | Timestamps ISO 8601 con **milisegundos** | `datetime('now')` da segundos: last-write-wins empataría ediciones. |
| 10 | `updated_at` en tablas mutables (libros, cuentas, asientos) | Requisito para sync future. |
| 11 | Backup como archivo único (ZIP) | Portable. En Android se usa save dialog. |
| 12 | Toggle de tema manual (sin librería) | Cero dependencias. ~20 líneas. |
| 13 | **Saldo inicial vía `Patrimonio / Apertura`** | Convención de GnuCash (`Equity:Opening Balance`); evita una cuenta mágica. |
| 14 | Soft delete por defecto; hard delete **restringido** a cuentas sin movimientos, y las 5 raíces sembradas no se eliminan ni se archivan | No se puede borrar historia contable ni la estructura base del árbol por accidente; las raíces creadas por el usuario quedan libres. |
| 15 | **Base cifrada con SQLCipher y contraseña maestra** | Offline-first no debe significar datos legibles: cualquiera con el archivo podría leer las finanzas. Argon2id + `PRAGMA key`; sin usuarios ni recuperación. |
| 16 | **Backups cifrados con AES-256-GCM** | Un backup en texto plano anula el cifrado de la base. Cada backup lleva su propia sal y nonce; la contraseña se elige al exportar. |
| 17 | **Cambio de clave por re-exportación, no `PRAGMA rekey` in-place** | Una interrupción durante el rekey in-place puede dejar la base inutilizable. Se exporta a una base nueva, se verifica con `integrity_check` y conteos, y recién entonces `boveda.json` apunta a la nueva. La vieja se borra al final. |
| 18 | **Un libro = una moneda** | Todas las cuentas y asientos de un libro comparten la moneda base; no hay conversión, `tipo_cambio` ni moneda por asiento. Para otra moneda se crea otro libro. Evita tasas históricas ambiguas y reportes que mezclen escalas. |

## 6. Roadmap

- **Fase 1 — Core:** CRUD de libros, cuentas y asientos. SQLCipher (SQLite
  cifrado) + migraciones. Árbol único por libro, asientos de dos patas, saldos
  por cuenta y flujo.
- **Fase 2 — Backup cifrado (implementada):** Exportar/importar ZIP con
  `manifest.json` versionado y `data.enc` (AES-256-GCM). El export es
  transaccional y atómico; el import autentica el manifiesto (AAD v2) y sigue
  aceptando backups viejos (AAD v1). Se adelanta: es el seguro de datos antes
  de invertir tiempo en UI.
- **Fase 2.5 — Cifrado en reposo (implementada en v0.2.1):** SQLCipher con
  contraseña maestra, pantalla de desbloqueo, bloqueo manual y cambio de
  contraseña por re-exportación.
- **Fase 3 — UI/UX (implementada):** Tailwind v4, Lucide, tema oscuro/claro
  persistido, navegación responsive (sidebar en escritorio; en mobile, barra
  inferior de 4 secciones + drawer lateral), estadísticas mensuales y desglose
  de ingresos/gastos por cuenta.
- **Fase 4 — Builds (implementada):** instaladores Linux/Windows y APK Android
  firmado; CI con `verify` antes de los builds y release draft.
- **Fase 4.5 — Endurecimiento (implementada en v0.5.0):** CSP estricta,
  allowlist de SQL, topes en el import, orden de creación de la bóveda,
  rollback del rekey y flavor dev de escritorio.
- **Fase 5 — i18n:** `react-i18next`. Traducción de tipos y monedas.
- **Fase 6 — Multi-moneda avanzada (descartada):** un libro = una moneda. No se
  añaden `moneda`, `tipo_cambio` ni `monto_moneda_libro` a los asientos. Para
  operar en otra moneda se crea otro libro; si alguna vez se necesita una vista
  consolidada, será un reporte opcional con cotización manual, sin cambiar el
  modelo de asientos.
- **Fase 7 — Sync:** Evaluar PowerSync o solución manual con `updated_at`.

## 7. Fuera de alcance (por ahora)

- **Partida doble real**: N líneas por asiento, debe/haber, diario contable.
- **Mezclar monedas dentro de un libro**: conversión automática, cuentas en otra
  moneda o `tipo_cambio` por asiento. Cada moneda es un libro separado.
- Presupuestos automáticos.
- Reportes contables formales (balance general, estado de resultados).
- Inversiones, acciones y commodities (GnuCash sí lo hace; GASTAR no).
- Sync en tiempo real.
- Recuperación de la contraseña maestra: sin usuarios ni servidor no hay
  escrow; la única vía es recordarla o restaurar un backup cifrado.

Estas features están **previstas** en el modelo, pero no se implementan hasta
que el core esté sólido.

## 8. Glosario de monedas (seed inicial)

| Código | Símbolo | Decimales | `nombre_i18n` |
|---|---|---|---|
| ARS | $ | 2 | `currency.ars` |
| USD | US$ | 2 | `currency.usd` |
| EUR | € | 2 | `currency.eur` |

El usuario puede añadir más monedas vía `INSERT` en `monedas`.
No se hardcodea la lista en el esquema (ver ADR #7).

Los montos **no** se guardan con decimales: se guardan en unidades mínimas y se
multiplican/dividen por `10 ** decimales` (ADR #4). Por eso `decimales` es parte
de la definición de la moneda y no un detalle de presentación.
