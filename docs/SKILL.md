# Skill: Desarrollo del Gestor de Gastos

## Cuándo usar esta skill

Al escribir, revisar o modificar código de este proyecto: componentes React,
migraciones SQL, configuración de Tauri o tests.

La fuente de verdad del modelo es `docs/gastar.md` (decisiones) y
`docs/schema.sql` (DDL). Si discrepan, se corrige el código, no la doc.

## Principios no negociables

1. **Mobile-first.** Todo componente se diseña primero para ~375px de ancho.
   El escritorio se adapta; nunca al revés.
2. **Sin dependencias nuevas sin justificación.** Antes de añadir un paquete,
   preguntar: ¿puedo hacerlo en <50 líneas propias? Si sí, hacerlo propio. Si se
   agrega, su licencia debe ser compatible con GPL-3.0-only.
3. **TypeScript estricto.** `strict: true`. Prohibido `any`. Preferir `unknown`
   y estrechar tipos.
4. **SQL parametrizado siempre.** Nunca concatenar strings en queries.
   `src/services/db.ts` reenvía a los comandos Rust `db_consultar` y
   `db_ejecutar`; se usan placeholders `$1`, `$2`, … (no `?`). La app ya no
   usa `tauri-plugin-sql` ni las capabilities `sql:*`.
   `db_consultar` solo acepta `SELECT`/`WITH` y `db_ejecutar` solo
   `INSERT`/`UPDATE`/`DELETE`; ambos rechazan `ATTACH`, `PRAGMA`, `VACUUM`,
   DDL y múltiples sentencias (defensa ante un XSS).
5. **UUID en cliente.** `crypto.randomUUID()` en el frontend al crear entidades.
6. **Migraciones aditivas.** `src-tauri/migrations/001_esquema_inicial.sql`
   está congelada y es el baseline de las bases existentes. Nunca editar una
   migración aplicada: un cambio de esquema = archivo nuevo (`002_...`,
   `003_...`) + registro en `src-tauri/src/lib.rs` + actualizar
   `docs/schema.sql`. `pnpm test:migraciones` verifica que ambos coincidan.
7. **Complejidad por capas.** Si una feature es intrínsecamente compleja (por
   ejemplo sync), se implementa en fases. Hoy solo Fase 1.
8. **Una fuente de verdad por decisión.** Monedas viven en la tabla `monedas`.
   Los tipos de cuenta viven en el CHECK de SQLite y en un union type de TS.
   **Un libro = una moneda:** la moneda vive en `libros` y aplica a todas sus
   cuentas y asientos; no hay `moneda`/`tipo_cambio` por asiento. Para otra
   moneda se crea otro libro.
9. **Dinero entero, tiempo con milisegundos.** Montos en unidades mínimas
   (ADR #4); timestamps ISO 8601 con `strftime` (ADR #9). Sin excepciones.
10. **GnuCash lite, no GnuCash.** Un árbol de cuentas y movimientos de dos
    patas. No hay N líneas, ni debe/haber, ni diario contable.
11. **Cifrado por defecto.** La base es SQLCipher y los backups AES-256-GCM.
    La clave derivada nunca se persiste: `boveda.json` solo guarda sal y
    parámetros del KDF. Prohibido exportar JSON plano o loguear contraseñas.

## Convenciones de código

### Frontend (React + TS)

- Componentes en `src/components/`, uno por archivo, PascalCase.
- Estilos con **Tailwind CSS v4** (`@tailwindcss/vite`). Reutilizar las
  constantes de `src/components/ui.ts` (`tarjeta`, `input`, `boton`, `etiqueta`,
  `colorTipo`) en vez de repetir clases largas.
- Iconos con **Lucide** (`lucide-react`); no usar emojis como iconos.
- Iconos de la app: fuentes canónicas en `docs/marca/logo-light.svg` y
  `docs/marca/logo-dark.svg` (copiadas a `public/` con el mismo nombre), sin la
  G. `logo-light` es el tile claro para tema oscuro; `logo-dark` es el tile
  oscuro para tema claro y la matriz de los iconos del SO. El favicon sigue al
  tema; los iconos del SO se generan desde `logo-dark` con `pnpm icons`.
  En Android debe correr **después** de `pnpm tauri android init`, porque
  Tauri escribe en `gen/android/.../res` solo si el proyecto ya existe.
- Firma Android: el job compila en release (es el default de
  `tauri android build`; solo existe el flag `--debug`) y usa un keystore
  PKCS#12 de los secrets `ANDROID_KEY_*`.
  `scripts/configurar-firma-android.py` parchea
  el `build.gradle.kts` generado por Tauri (no está versionado). Nunca
  commitear el keystore ni `keystore.properties`.
- Hooks custom en `src/hooks/`, prefijo `use`.
- Servicios (acceso a DB, backup) en `src/services/`.
- Tipos de dominio en `src/types/`.
- Nombres de dominio en **español** (`Asiento`, `Libro`, `Cuenta`, `Moneda`);
  nombres técnicos en **inglés** (`useTheme`, `backupService`, `formatCurrency`).
- Un monto en estado, props o DB es **siempre** `number` INTEGER en unidades
  mínimas (`1500` = `$15,00`). El usuario ve decimales solo en el input y en el
  texto formateado.
- Formateo **siempre** vía `formatCurrency`; entrada con `aUnidadesMinimas`.
- Los formularios **Nueva cuenta** y **Nuevo asiento** son acordeones: arrancan
  plegados y se abren automáticamente al editar. Al guardar, se cierran pero el
  libro seleccionado se mantiene.
- El historial de asientos se puede **filtrar por cuenta** (origen o destino),
  **rango de fechas** y **texto** (descripción/origen/destino), y **ordenar por
  fecha o monto**, en ambos sentidos. También se puede **exportar a CSV** la
  lista filtrada (mismo orden visible) con fecha, libro, moneda, monto decimal,
  origen, destino y descripción.
- El formulario de asiento **nunca** pide signo ni tipo: solo libro, fecha,
  monto positivo, cuenta origen y cuenta destino.
- El formulario muestra una **vista previa del efecto sobre el saldo** de ambas
  cuentas (signo natural por tipo) antes de guardar. Es la forma de hacer visible
  la convención sin pedirle al usuario que la memorice.
- El **libro seleccionado** vive en `App` y se comparte entre Resumen, Cuentas y
  Asientos. Cambiar de pestaña o guardar un asiento no lo resetea: filtra el
  resumen y la lista de asientos, y define dónde se crean las cuentas.
- **Safe areas:** en mobile, la barra inferior, el header y el drawer usan
  `env(safe-area-inset-*)` (clases `barra-inferior`, `cabecera-movil`,
  `drawer-movil`, `contenido-movil`) y `viewport-fit=cover`. Sin eso Android
  tapa la nav o el menú.
- **Navegación mobile:** la barra inferior muestra solo **Resumen, Libros,
  Cuentas y Asientos**. El resto (**Estadísticas, Datos, Acerca de**), más
  Bloquear y el tema, vive en el drawer lateral que abre el botón hamburguesa
  del header. El botón **+** a la derecha del header es un atajo a **Nuevo
  asiento**: cambia a Asientos y abre el acordeón limpio. El drawer atrapa el
  foco, cierra con Escape o tocando el fondo y devuelve el foco al botón que lo
  abrió (`useFocoDialogo`). Ese hook también registra `onBackButtonPress` en
  Android para que el botón Atrás cierre el drawer o el diálogo activo.
- El modal **Acerca de** (`AboutDialog`) muestra nombre, versión, identificador,
  stack y repositorio; en mobile el mismo contenido (`AboutContenido`) se
  muestra embebido en el drawer. La versión se lee con `getVersion()` de
  `@tauri-apps/api/app`; no hardcodearla.
- **Actualizaciones (fase 1):** `Acerca de` tiene un botón manual **Buscar
  actualizaciones** que consulta `https://api.github.com/repos/.../releases/latest`
  solo al tocarlo, compara con `esVersionMasNueva` (`src/utils/version.ts`) y
  abre la release si hay una versión nueva. No descarga ni instala nada y no
  consulta al iniciar; el único host extra en `connect-src` de la CSP es
  `https://api.github.com`.
- El dashboard muestra **flujo de caja** y **saldos por cuenta**. No se presenta
  un "balance contable" ni patrimonio neto como cifra exacta.
- Las raíces sembradas (`protegida = 1`) se resaltan en Cuentas y en el Resumen
  con el color de su tipo (`colorRaiz`): emerald/activo, rose/pasivo,
  violet/patrimonio, sky/ingreso, amber/gasto.

### Backend (Rust)

- `src-tauri/src/db.rs` abre SQLCipher con la clave derivada, aplica las
  migraciones con `sqlx::migrate` y expone `db_consultar` / `db_ejecutar`.
  El estado (`Arc<BaseDatos>`) guarda el pool de **una** conexión; `None`
  significa que la bóveda está bloqueada.
- Las migraciones se registran en la constante `MIGRACIONES` de `db.rs` (no en
  `lib.rs`) y se aplican al crear o desbloquear la bóveda.
- `src-tauri/src/backup.rs` exporta/importa el ZIP cifrado usando ese pool.
- No hay comandos de dominio todavía. Si una operación necesita transacción
  (por ejemplo, migrar a N líneas), se implementa como comando Rust usando el
  pool; no se simula con varios `execute` sueltos.
- Errores con `thiserror`, nunca `unwrap()` en código de producción.

### SQL

- Tablas y columnas en **snake_case español**.
- Toda tabla tiene `id TEXT PRIMARY KEY CHECK (length(id) = 36)`.
- Toda tabla tiene `created_at`; las mutables también `updated_at`.
- Borrado lógico: `archived INTEGER NOT NULL DEFAULT 0`.
- **Timestamps:** `strftime('%Y-%m-%dT%H:%M:%fZ','now')`. Prohibido `datetime('now')`.
- **Fechas de asiento:** `fecha TEXT` con `CHECK (fecha GLOB '...' AND date(fecha) = fecha)`.
- **Dinero:** `monto INTEGER CHECK (typeof(monto) = 'integer' AND monto > 0)`.
  Prohibido `REAL`, prohibido el signo en el monto.
- **Cuentas:** un único árbol por libro (`libro_id` + `parent_id`). `tipo` y
  `parent_id` son inmutables; un hijo hereda tipo y libro del padre.
- **Cuentas raíz sembradas:** solo las 5 con `protegida = 1` (Activos,
  Pasivos, Patrimonio, Ingresos, Gastos) no se pueden eliminar **ni archivar**
  (triggers + guards en el servicio + botones ocultos en la UI). Restaurar una
  raíz archivada sí se permite. Las raíces creadas por el usuario tienen
  `protegida = 0` y no tienen esa restricción. Borrar el libro completo
  cascadea todas, protegidas incluidas.
- **Asientos:** siempre dos cuentas distintas del mismo libro. Prohibido añadir
  `tipo`, `categoria_id`, `cuenta_id` o `moneda` al asiento.
- **Unidades:** no hay tablas separadas de categorías ni de cuentas. Prohibido
  recrear esa duplicación.
- **Reportes:** toda vista que sume montos agrupa por libro (y moneda). Los saldos
  se muestran en su signo natural por tipo (ADR #3).
- **Estadísticas mensuales:** se calculan en `src/utils/estadisticas.ts` con
  funciones puras y se testean en Vitest. La fórmula debe coincidir con la
  vista SQL `v_flujo_mensual` (migración 003). Los gráficos son SVG/CSS propios,
  sin librerías de charts. El desglose de ingresos/gastos por cuenta (top 5)
  vive en `desglosePorCuenta` y sigue la misma convención de devoluciones.

## Patrones obligatorios

### Crear una entidad

```typescript
const id = crypto.randomUUID();
await db.execute(
  'INSERT INTO cuentas (id, libro_id, tipo, parent_id, nombre) VALUES ($1, $2, $3, $4, $5)',
  [id, libroId, tipo, parentId, nombre]
);
```

### Registrar un asiento (dos patas)

```typescript
const id = crypto.randomUUID();
await db.execute(
  `INSERT INTO asientos
     (id, libro_id, fecha, monto, cuenta_origen_id, cuenta_destino_id, descripcion)
   VALUES ($1, $2, $3, $4, $5, $6, $7)`,
  [id, libroId, fecha, String(montoUnidades), origenId, destinoId, descripcion]
);
```

> El monto se envía como **string** para que el plugin no lo convierta a `f64`.

### Crear un libro (con moneda y cuentas raíz)

```typescript
const id = crypto.randomUUID();
await db.execute(
  'INSERT INTO libros (id, nombre, moneda) VALUES ($1, $2, $3)',
  [id, nombre, monedaSeleccionada]
);
await asegurarCuentasRaiz(id); // inserta Activos/Pasivos/Patrimonio/Ingresos/Gastos + Apertura
```

### Convertir la entrada del usuario a unidades mínimas

```typescript
// src/utils/formatCurrency.ts
// Los separadores dependen del locale con el que se formatea (Intl).
// `1.234` es 1234 en es-AR y 1,23 en en-US.
export function aUnidadesMinimas(
  texto: string,
  decimales: number,
  locale?: string,
): number {
  // Si hay `.` y `,`, el último es decimal; si uno se repite, separa miles.
  // Con un solo separador manda el locale, salvo que el grupo final tenga
  // exactamente los mismos dígitos que la moneda (0.01 -> 0,01 en es-AR).
  // Trunca los decimales sobrantes.
}
```

> El input muestra un “Se interpreta como …” en vivo: el usuario ve el monto
> parseado antes de guardar, sin tener que adivinar la convención.

### Mostrar un monto (siempre vía helper)

```typescript
export function formatCurrency(
  unidades: number,
  moneda: { codigo: string; decimales: number },
): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: moneda.codigo,
    minimumFractionDigits: moneda.decimales,
    maximumFractionDigits: moneda.decimales,
  }).format(unidades / 10 ** moneda.decimales);
}
```

> Regla: prohibido escribir `$${monto}` o `€${monto}` en JSX.

### Tema claro/oscuro

- Estado compartido con `useTheme` (`useSyncExternalStore`), no un `useState`
  por componente: hay un toggle en el sidebar de escritorio y otro en el drawer
  mobile.
- La clase `dark` va en `<html>`; persistir en `localStorage` con clave `theme`.
- Aplicar el tema en `main.tsx` antes del primer render (`inicializarTema`) para
  evitar el flash.
- Tailwind v4 usa la variante custom `dark` definida en `src/index.css`.
- **Colores de marca:** los tokens viven en `src/index.css` (paleta y tokens de
  `docs/marca/manual_de_marca_gastar.md`). Usar las utilidades de tokens
  (`bg-canvas`, `bg-surface`, `bg-hover`, `border-edge`, `text-content`,
  `text-muted`, `bg-brand`, `text-on-brand`, `text-income`, `text-expense`,
  etc.) en código nuevo; no hardcodear hex ni sumar clases `zinc`/`emerald`
  sueltas. `theme-color` y `useTheme.ts` siguen la paleta de marca.

### Agregar una migración

1. Crear `src-tauri/migrations/NNN_descripcion.sql` con SQL aditivo. No editar
   migraciones anteriores.
2. Registrar la migración en `src-tauri/src/db.rs` (constante `MIGRACIONES`)
   con `include_str!("../migrations/NNN_descripcion.sql")`, versión `NNN`.
3. Actualizar `docs/schema.sql` para que refleje el estado final.
4. Correr `pnpm test:migraciones`: falla si las migraciones y `docs/schema.sql`
   divergen.
5. Probar contra una base existente (la tuya) y contra una base nueva.

### Bóveda y cifrado

- `boveda.json` guarda `{version, kdf, salt, m_cost, t_cost, p_cost, db}`.
  **Nunca** la contraseña ni la clave derivada. La clave solo vive en memoria.
- La base se crea, migra y verifica **antes** de persistir `boveda.json`; si
  falla, se limpian la base y sus `-wal`/`-shm`. En el rekey, el rollback
  restaura la configuración anterior antes de descartar la base nueva.
- La bóveda se auto-bloquea tras 5 minutos sin actividad o 30 segundos en
  segundo plano. Las operaciones de backup suspenden el auto-bloqueo con
  `suspenderAutoBloqueo` para no cortarse a mitad.
- Derivación: Argon2id (19 MiB, 2 pasadas, 1 hilo) → 32 bytes. SQLCipher recibe
  la clave cruda con `PRAGMA key = "x'<64 hex>'"`, aplicada en cada conexión.
- La bóveda se crea una vez (`crear_boveda`); luego se abre con `desbloquear` y
  se cierra con `bloquear` (cierra el pool y descarta la clave).
- Si aparece una `gastar.db` plana al crear la bóveda, se aparta con sufijo
  `.sin-cifrar-<timestamp>`; no se borra ni se importa sola.
- **Cambio de contraseña:** nunca `PRAGMA rekey` in-place. La base activa se
  exporta con `sqlcipher_export` a `gastar.db.rekey` (o de vuelta a
  `gastar.db`, alternando), se verifica con `PRAGMA integrity_check` y los
  conteos de tablas, triggers, vistas e índices, y recién entonces se activa
  `boveda.json.nuevo`. La base vieja se borra al final. `boveda.json.db`
  indica cuál está activa; los archivos viejos sin `db` se leen como
  `gastar.db`. Los backups ya exportados conservan su propia contraseña.
- Prohibido guardar la clave en `localStorage`, en logs o en variables globales
  del frontend.
- El backup se cifra con AES-256-GCM, sal de 16 bytes y nonce de 12 bytes. La
  contraseña se elige al exportar (mínimo 8) y se deriva con Argon2id.
  Los exports nuevos usan **AAD v2** (`gastar-backup-v2` + manifiesto canónico),
  así que alterar `schemaVersion`, `monedas`, `exportedAt` o los parámetros del
  KDF invalida el tag. El import sigue aceptando **AAD v1** para backups viejos;
  un app vieja no puede leer un backup v2.
- Exportar siempre cifra: `manifest.json` + `data.enc`. Importar acepta el
  formato viejo (`data.json` plano) por compatibilidad, pero nunca se vuelve a
  exportar en texto plano.
- La webview corre con CSP estricta en producción (`script-src 'self'`, sin
  `unsafe-eval`) y `devCsp` separada para el HMR de Vite. No volver a
  `csp: null`: la app no carga contenido remoto ni scripts inline en el build.

### Backup (Fase 2)

- Lógica en `src-tauri/src/backup.rs`; comandos `exportar_backup` (ruta y clave)
  e `importar_backup` (ruta y clave opcional). El frontend pide la contraseña
  con `DialogoClave` y abre el diálogo con `@tauri-apps/plugin-dialog`.
- ZIP con `manifest.json` (camelCase: `schemaVersion`, `appVersion`, `exportedAt`,
  `monedas`, `cifrado`) y `data.enc`. El JSON interno sigue en snake_case:
  `monedas`, `libros`, `cuentas`, `asientos`.
- Exportar: leer las cuatro tablas en **una transacción** (snapshot), serializar,
  cifrar y escribir el ZIP. En escritorio se escribe un temporal y se renombra,
  para no truncar el backup anterior si falla a mitad.
- Importar: validar versión, descifrar, validar monedas, ordenar cuentas
  padres-antes-que-hijos y reemplazar todo en **una transacción**. Si falla,
  rollback y la base queda intacta.
- Antes de reemplazar, el frontend llama `previsualizar_backup` (la misma
  validación y descifrado, **sin escribir**) y muestra fecha, versión y
  conteos; recién con la confirmación se ejecuta `importar_backup`.
- Las monedas del backup se insertan/actualizan (`ON CONFLICT`), así un backup
  con una moneda personalizada es portable.
- Un backup ajeno no es confiable: el import exige sal de 16 bytes, acota los
  parámetros de Argon2id (`m_cost` ≤ 64 MiB, `t_cost` ≤ 4, `p_cost` ≤ 8) y
  rechaza entradas descomprimidas de más de 50 MB antes de derivar.
- El archivo se lee/escribe con `tauri-plugin-fs` (`FsExt`) para rutas
  normales. **No usar `std::fs`** para leer o escribir archivos elegidos por el
  usuario. Excepción acotada: en escritorio, después de escribir el temporal
  con el plugin, se publica con `std::fs::rename` (el plugin no expone
  `rename`).
- **Android `content://` (SAF):** no se usa `tauri-plugin-fs` porque hace
  `detachFd()` y los proveedores como Google Drive registran 0 bytes (issue
  upstream #3356). El puente SAF vive en `src-tauri/src/saf.rs` (registro y
  llamadas Rust) y en la librería Android `src-tauri/plugins/saf/android`
  (Kotlin/Gradle), con copias nativas usando
  `ContentResolver.openOutputStream(uri, "wt")` / `openInputStream(uri)`
  manteniendo el stream vivo hasta el `close`. `src-tauri/build.rs` expone la
  ruta de la librería Android con `DEP_GASTAR_SAF_ANDROID_LIBRARY_PATH` para
  que Tauri la incluya en Gradle **sin** declarar un crate Cargo con path
  dependency (Dependabot falla al resolver path deps con `links`).
  `backup.rs` escribe/lee un temporal en `app_cache_dir()`, verifica la
  cantidad de bytes al exportar y borra el temporal siempre. El plugin no
  expone comandos a la webview: solo lo llama Rust. El fix SAF se verificó en
  dispositivo con v0.6.3 (exportar e importar directo a Google Drive).
- Tests: `cargo test` (`pnpm test:rust`) cubre el cifrado real de SQLCipher,
  el cambio de contraseña (re-exportación, verificación y alternancia de base),
  la recuperación de `boveda.json` ante un crash, el round-trip del backup,
  AAD v1/v2, manifiesto manipulado, import sobre una base poblada, versión
  incompatible, moneda faltante, preview sin escritura, rollback y el guard de
  SQL.

## Cómo explicar los cambios (instancia de aprendizaje)

Este repositorio se usa también como espacio de aprendizaje. Cada desarrollo se
explica **antes** y **después**; no alcanza con entregar el diff.

### Antes de implementar (plan)

1. **Contexto:** qué problema hay y qué restricciones impone el proyecto.
2. **Opciones:** al menos dos alternativas reales cuando existan, no una sola.
3. **Decisión propuesta y por qué:** criterio de seguridad, simpleza,
   mobile-first o deuda técnica.
4. **Alcance:** áreas y archivos que se tocan, y qué queda explícitamente afuera.
5. **Verificación:** tests, casos de error y prueba manual prevista.
6. **Riesgos y preguntas:** decisiones irreversibles, destructivas o de
   arquitectura se confirman antes de escribir código.

El nivel de detalle escala con el cambio: un fix pequeño puede ser un párrafo;
una migración, cifrado o cambio de arquitectura requiere el plan completo.

### Después de implementar (cierre)

1. **Qué se hizo**, en lenguaje claro y sin repetir el diff línea por línea.
2. **Decisiones finales y desvíos** respecto del plan, con el motivo.
3. **Archivos clave** y el rol de cada uno.
4. **Cómo se verificó**: comandos ejecutados y resultados.
5. **Qué no se pudo probar** o queda pendiente, sin ocultarlo.
6. **Qué aprender**: patrón reutilizable, trade-off o error a evitar.

### Reglas de estilo

- Explicar el **por qué**, no solo el **qué**.
- Nombrar las alternativas descartadas y el criterio de descarte.
- Ser explícito con los trade-offs y las limitaciones.
- En el código, comentar el “por qué” en los puntos no obvios.
- No presentar como terminado algo cuyos tests no pasan o no se corrieron.

## Tests

- `pnpm typecheck` — tipos sin empaquetar. Es el loop rápido.
- `pnpm test` — utilidades puras en `src/**/*.test.ts` con Vitest:
  dinero (locale), fechas, validaciones, árbol de cuentas, saldos y
  estadísticas.
- `pnpm test:sql` — `tests/esquema.test.mjs` con el runner nativo de Node y
  `node:sqlite`. Cubre tablas, triggers, vistas e invariantes de saldo, y
  repite los invariantes sobre las migraciones que aplica la app.
- `pnpm test:migraciones` — verifica que aplicar todas las migraciones produzca
  el mismo esquema que `docs/schema.sql`, comparando también el SQL de tablas,
  vistas, triggers e índices.
- `pnpm test:rust` — `cargo test`; cubre SQLCipher, bóveda/rekey, backup cifrado
  (AAD v1/v2, round-trip, manipulación, import sobre base poblada) y el guard
  de `db_consultar`/`db_ejecutar`.
- `pnpm check` — corre los cinco. Usarlo antes de dar una feature por terminada.
- `pnpm build` es para empaquetar, no para el loop de desarrollo (Vite no
  typechequea mientras corre).

Regla: si cambia el esquema, se agrega o ajusta un test en `tests/esquema.test.mjs`.
Si cambia una regla de negocio pura, se testea en `src/utils/`.

## Checklist antes de dar una feature por terminada

- [ ] Funciona en viewport de 375px sin scroll horizontal.
- [ ] Funciona en tema claro y oscuro.
- [ ] Sin `any` en TypeScript.
- [ ] Queries parametrizadas.
- [ ] Migración nueva si cambió el esquema (no editada).
- [ ] Errores manejados (no `unwrap()` en Rust, no `console.error` silencioso).
- [ ] Textos visibles preparados para i18n.
- [ ] Montos guardados como INTEGER positivos y mostrados vía `formatCurrency`.
- [ ] Timestamps generados con `strftime(...,'%fZ')`.
- [ ] Ni la base ni los backups quedan con datos legibles; la clave maestra
      nunca se escribe en disco, `localStorage` ni logs.
- [ ] Asiento con origen y destino distintos, ambos del libro.
- [ ] La vista previa del efecto usa el signo natural por tipo.
- [ ] Cuenta hija con el mismo tipo y libro que su padre.
- [ ] Ninguna suma mezcla libros de moneda distinta.
- [ ] `pnpm check` pasa.
- [ ] Probado al menos en un target de escritorio.
- [ ] Checklist manual de `docs/checklist-regresion.md` cuando haya cambios de
      UI, backup o Android.
- [ ] Se explicó el plan antes y el cierre después, con opciones, decisiones y
      trade-offs.

## Anti-patrones prohibidos

- ❌ Instalar una librería para algo trivial.
- ❌ Concatenar SQL.
- ❌ Modificar migraciones aplicadas (salvo reset explícito en dev).
- ❌ `ID INTEGER AUTOINCREMENT` (rompe sync).
- ❌ Lógica de negocio en componentes; va en hooks o servicios.
- ❌ **Guardar dinero en `REAL`, con decimales o con signo.**
- ❌ **Formatear moneda a mano** (`$${monto}`, `.toFixed(2) + ' €'`).
- ❌ **Usar `datetime('now')`**.
- ❌ **Hardcodear la lista de monedas.**
- ❌ **Crear una tabla de categorías separada de las cuentas.**
- ❌ **Añadir `tipo`, `categoria_id`, `cuenta_id`, `moneda` o `tipo_cambio` a `asientos`.**
- ❌ **Mezclar monedas dentro de un mismo libro** (conversión, cuentas en otra moneda o sumar libros de monedas distintas).
- ❌ **Registrar un asiento con la misma cuenta en origen y destino.**
- ❌ **Mover fondos como gasto + ingreso**: una transferencia es activo → activo.
- ❌ **Guardar una compra con tarjeta como gasto sin pasivo**: es pasivo → gasto.
- ❌ **Presentar el saldo de un pasivo sin invertir el signo.**
- ❌ **Simular transacciones con varios `execute` sueltos** (el pool no garantiza
  la misma conexión). Si hace falta, comando Rust.
- ❌ **Exportar backups sin cifrar** (`data.json` plano) o volver al formato
  viejo en exportaciones nuevas.
- ❌ **Guardar la contraseña maestra o la clave derivada** en disco,
  `localStorage`, logs o variables globales del frontend.
- ❌ **Volver a SQLite plano o `tauri-plugin-sql`** para datos de usuario.
- ❌ **Cambiar la contraseña con `PRAGMA rekey` in-place**: una interrupción
  puede dejar la base inutilizable. Exportar, verificar y cambiar el puntero.
