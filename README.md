# GASTAR

Gestor de gastos personales offline-first, mobile-first y minimalista.
El diseño y las decisiones viven en `docs/`:

- `docs/gastar.md` — visión, modelo de dominio, ADR y roadmap.
- `docs/schema.sql` — fuente de verdad del esquema SQLite.
- `docs/SKILL.md` — convenciones de código.
- `docs/guia-usuario.md` — guía didáctica para usar la app.
- `docs/checklist-regresion.md` — checklist manual antes de publicar.
- `docs/backlog.md` — pendientes priorizados y alcance de la próxima release.
- `docs/mejoras-huella-drive.md` — propuestas de desbloqueo con huella,
  exportación a Drive y auto-updater.
- `docs/marca/` — manual de identidad de marca y SVG canónicos
  (`logo-light.svg`, `logo-dark.svg`).
- `SECURITY.md` — cómo reportar vulnerabilidades.
- `CONTRIBUTING.md` — cómo contribuir.

## Estado: v0.6.3 — Fases 1–4 + endurecimiento — modelo v2

Modelo "GnuCash lite sin partida doble real":

- **Un único árbol de cuentas por libro** (no hay categorías separadas).
  "Efectivo", "Caja de Ahorros", "Alimentos" y "Sueldo" son cuentas.
- Las 5 raíces sembradas (Activos, Pasivos, Patrimonio, Ingresos, Gastos)
  están protegidas contra borrado y archivado; las raíces creadas por el
  usuario no.
- **Asiento de dos patas**: cuenta origen → cuenta destino, monto positivo.
- Al crear un libro se siembran sus raíces: Activos, Pasivos, Patrimonio,
  Ingresos, Gastos y Patrimonio/Apertura.
- CRUD de libros, cuentas y asientos sobre SQLCipher vía comandos Rust
  (`sqlx`).
- **Un libro = una moneda**: sin conversión dentro del libro; para otra moneda
  se crea otro libro.
- Montos `INTEGER` en unidades mínimas (ADR #4); timestamps con milisegundos.
- Vistas de saldo por cuenta y flujo por libro.

**Cifrado en reposo (v0.2.1):**
- La base es SQLCipher. Al abrir la app se pide una **contraseña maestra**; con
  Argon2id se deriva la clave y se aplica `PRAGMA key` a la conexión.
- `boveda.json` guarda solo la sal y los parámetros del KDF. La clave vive en
  memoria mientras la app está desbloqueada y nunca se escribe en disco.
- El botón **Bloquear** cierra el pool y descarta la clave. La bóveda también
  se **auto-bloquea** tras 5 minutos sin actividad o 30 segundos en segundo
  plano (los backups suspenden el bloqueo mientras corren). Si se olvida la
  contraseña no hay recuperación: por eso el backup también se cifra.
- **Cambio de contraseña maestra** desde **Datos → Seguridad**. La base se
  re-exporta a un archivo nuevo con `sqlcipher_export`, se verifica y recién
  entonces se activa. Los backups ya exportados conservan su propia contraseña.

**Fase 2 (backup cifrado):**
- Exportar/importar un ZIP con `manifest.json` versionado y `data.enc`.
- `data.enc` es `data.json` cifrado con AES-256-GCM y una clave derivada con
  Argon2id de la contraseña que se elige al exportar. El manifiesto guarda sal,
  nonce y parámetros del KDF.
- La importación valida el manifiesto, descifra, valida las monedas y reemplaza
  los datos en una transacción: si algo falla, la base queda intacta. Antes
  muestra un resumen (fecha, versión y conteos) y pide confirmación. Sigue
  aceptando los backups viejos con `data.json` en texto plano.
- La lectura/escritura usa `tauri-plugin-fs` (`FsExt`) para rutas normales y, en
  Android, un puente SAF propio (`src-tauri/src/saf.rs` + librería Android en
  `src-tauri/plugins/saf/android`) que copia `content://` con
  `ContentResolver.openOutputStream/openInputStream` y mantiene el stream abierto
  hasta el cierre (evita el `detachFd()` de `tauri-plugin-fs`, issue #3356)
  usando un temporal privado en cache. La app ya se probó instalada en Android
  (v0.5.0 sobre v0.4.1); el fix SAF de Drive se verificó en dispositivo con
  v0.6.3 (exportar e importar directo a Google Drive funciona).

**Fase 3 (UI/UX):**
- Tailwind CSS v4 (`@tailwindcss/vite`) y Lucide para iconos.
- Tema claro/oscuro con clase `dark` en `<html>`, persistido en
  `localStorage` (clave `theme`).
- Navegación responsive: barra lateral en escritorio; en mobile, barra
  inferior con Resumen/Libros/Cuentas/Asientos y drawer lateral (hamburguesa)
  con el resto de secciones, Bloquear, Acerca de y tema.
- Estadísticas mensuales y desglose de ingresos/gastos por cuenta (top 5).
- Filtros de Asientos por rango de fechas y texto, y exportación de la lista
  filtrada a CSV.

**Endurecimiento (v0.5.0–v0.6.0):**
- La bóveda se crea y verifica antes de escribir `boveda.json`; el rekey
  restaura la configuración anterior antes de descartar la copia nueva.
- Backup: export transaccional y escritura atómica en escritorio (en Windows
  con `.bak` + `sync_all`); import con topes de KDF/tamaño, **preview** antes
  de reemplazar y AAD v2 (los backups v1 se siguen importando).
- Auto-bloqueo tras 5 min de inactividad o 30 s en segundo plano (los backups
  lo suspenden).
- SQL: `db_consultar` solo `SELECT`/`WITH` y `db_ejecutar` solo DML; se rechazan
  `ATTACH`, `PRAGMA`, `VACUUM`, DDL y múltiples sentencias.
- CSP estricta en producción y `devCsp` para el HMR.
- Verificador manual de actualizaciones en **Acerca de**: consulta GitHub solo
  al tocar **Buscar actualizaciones** y abre la release; no descarga ni instala.
- Flavor dev de escritorio (`pnpm tauri:dev`, identifier `ar.com.gastar.dev`).
- CI con `verify` (`pnpm check`), Dependabot, audits y actions por SHA;
  licencia GPL-3.0-only, `SECURITY.md` y `CONTRIBUTING.md`.

La interfaz se mantiene simple: sin librería de componentes, solo utilidades de
Tailwind y un puñado de constantes de estilo compartidas.

## Ejecutar

```bash
pnpm install
pnpm tauri dev
```

La base cifrada se crea en el directorio de configuración de la app
(`~/.config/ar.com.gastar/gastar.db` en Linux) junto a `boveda.json`.

Para tener instalados a la vez producción y desarrollo en escritorio, se usa un
config overlay en vez de editar `src-tauri/tauri.conf.json`:

```bash
pnpm tauri:dev        # ventana de desarrollo con identifier ar.com.gastar.dev
pnpm tauri:build:dev  # instaladores "GASTAR Dev"
```

> **Ojo con los dos puntos:** `pnpm tauri dev` (sin `:`) sigue siendo el
> comando de **producción** y abre la bóveda de `~/.config/ar.com.gastar/`.
> El flavor `.dev` es `pnpm tauri:dev`. Como arranca sin `boveda.json`, el
> primer arranque pide crear una contraseña maestra nueva.

El identifier distinto cambia el directorio de datos
(`~/.config/ar.com.gastar.dev/` en Linux) y el nombre del paquete, así que los
dos flavors no se pisan. Las bóvedas tampoco se comparten: para llevar datos al
flavor dev, exportá un backup cifrado desde producción e importalo ahí. El
release de CI sigue leyendo solo `tauri.conf.json`.

Si al crear la bóveda existe una `gastar.db` sin cifrar (de versiones previas),
se aparta como `gastar.db.sin-cifrar-<timestamp>` en vez de borrarla. Esos datos
no se importan automáticamente: exportalos con la versión anterior si los
necesitás.

Las migraciones viven en `src-tauri/migrations/` y son **inmutables**:
`001_esquema_inicial.sql` es el baseline. Para cambiar el esquema se agrega una
migración nueva (`002_...sql`), se registra en `src-tauri/src/db.rs` (constante
`MIGRACIONES`) y se actualiza `docs/schema.sql`. `pnpm test:migraciones`
verifica que migraciones y `docs/schema.sql` describan el mismo esquema.

## Iconos

Fuentes canónicas en `docs/marca/`: `logo-light.svg` (tile claro, se usa con
tema oscuro) y `logo-dark.svg` (tile oscuro, se usa con tema claro); las
copias servidas por la app viven en `public/` con el mismo nombre. Ninguno
lleva la G. El favicon del browser sigue al tema; los iconos del SO son
estáticos y se generan siempre desde `logo-dark` con `pnpm icons`. Ya no se
necesita ImageMagick. Los archivos quedan en `src-tauri/icons/`. Los antiguos
logos con G (`logo1`/`logo2`) se retiraron de `public/`.

En Android, `pnpm icons` debe correr **después** de `pnpm tauri android init`:
Tauri escribe los iconos en `src-tauri/gen/android/.../res` solo si el proyecto
Android ya existe. La CI lo hace en ese orden; si no, Android se queda con el
icono por defecto de Tauri.

## Builds

- **Linux (local):** `pnpm tauri build`. Los instalables quedan en
  `src-tauri/target/release/bundle/` (deb, rpm, AppImage según el entorno).
- **Windows:** GitHub Actions (`build.yml`, job `windows`) genera NSIS y MSI y
  los sube como artifact.
- **Android:** GitHub Actions (`build.yml`, job `android`) genera un APK
  **release firmado** para `arm64-v8a` (target `aarch64`), renombrado y
  publicado como `gastar-<versión>-arm64.apk` (un solo APK universal para esa
  ABI). El nombre final se arma en el job antes de subir el artifact, así
  `SHA256SUMS.txt` incluye el archivo renombrado. La firma usa un
  keystore PKCS#12 cuyo base64 y contraseña viven en los secrets
  `ANDROID_KEY_BASE64`, `ANDROID_KEY_PASSWORD` y `ANDROID_KEY_ALIAS`. Como
  Tauri genera `gen/android` en la CI, el script
  `scripts/configurar-firma-android.py` inyecta la configuración de firma
  después de `tauri android init`. **Si se pierde el keystore no se pueden
  publicar actualizaciones con el mismo `applicationId`**: guardalo en un
  gestor de contraseñas y con una copia offline. Los secretos nunca se
  commitean. Para compilar en local hacen falta JDK 17, Android SDK/NDK,
  `ANDROID_HOME`/`NDK_HOME` y los targets de Rust; ver la
  [guía de prerequisites](https://v2.tauri.app/start/prerequisites/#android).

SQLCipher se compila con OpenSSL vendorizado
(`libsqlite3-sys` con `bundled-sqlcipher-vendored-openssl`), así que no depende
de la libssl del sistema. La primera compilación es más lenta y en Windows y
Android requiere `perl` y un compilador C; los runners de CI ya los tienen.

La CI corre un job `verify` (`pnpm check`) antes de Linux/Windows/Android, y se
dispara a mano (`workflow_dispatch`) o al pushear un tag `v*`.

En cada tag, el job de release crea una release **draft** con los assets ya
adjuntos, incluido `SHA256SUMS.txt` con el SHA-256 de cada instalador (lo genera
`scripts/generar-sha256sums.sh`). Mientras es draft, GitHub le da una URL
`untagged-...`; hay que publicar ese draft, no crear otra release para el mismo
tag (quedaría sin archivos).

## Desarrollo y verificación

`pnpm build` empaqueta y chequea tipos, pero **no es el loop de desarrollo**:
Vite no typechequea mientras corre. Para iterar usá:

```bash
pnpm typecheck   # tsc --noEmit, rápido
pnpm test        # dinero (locale), fechas, saldos, estadísticas, validaciones (Vitest)
pnpm test:sql    # esquema, triggers, vistas e invariantes sobre las migraciones
pnpm test:migraciones # migraciones y docs/schema.sql, incluido el SQL de vistas/triggers
pnpm test:rust   # SQLCipher, bóveda/rekey, backup AAD v1/v2, rollback y guard SQL
pnpm check       # typecheck + test + test:sql + test:migraciones + test:rust
```

`pnpm build` queda para antes de empaquetar o cuando querés validar el bundle
completo. Para el esquema también sirve sqlite3 directamente:

```bash
sqlite3 :memory: < docs/schema.sql
cd src-tauri && cargo check
```

Los tests de SQL viven en `tests/esquema.test.mjs` y usan el runner nativo de
Node (`pnpm test:sql`). Cualquier cambio al esquema debe sumar o ajustar un test
ahí: son los que cubren las invariantes que la UI no puede garantizar.

## Comunidad y licencia

- **Contribuir:** ver [`CONTRIBUTING.md`](CONTRIBUTING.md).
- **Seguridad:** reportá vulnerabilidades en privado siguiendo
  [`SECURITY.md`](SECURITY.md). No abras issues públicos para eso.
- **Licencia:** **GPL-3.0-only**. Copyright (c) 2026 Enrique Carbo. Ver
  [`LICENSE`](LICENSE).
