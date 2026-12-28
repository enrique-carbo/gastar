# Desarrollo de GASTAR

Guía técnica para ejecutar, compilar y publicar GASTAR. Para el modelo de
dominio y las convenciones de código, ver:

- [`docs/gastar.md`](gastar.md) — visión, modelo, ADR y roadmap.
- [`docs/schema.sql`](schema.sql) — fuente de verdad del esquema SQLite.
- [`docs/SKILL.md`](SKILL.md) — convenciones y patrones obligatorios.
- [`docs/backlog.md`](backlog.md) — pendientes priorizados y próxima release.
- [`docs/checklist-regresion.md`](checklist-regresion.md) — prueba manual antes
  de publicar.
- [`CONTRIBUTING.md`](../CONTRIBUTING.md) — cómo contribuir.

## Ejecutar

Requisitos: Node >= 22.5, pnpm 12.x, Rust estable y los
[prerrequisitos de Tauri](https://v2.tauri.app/start/prerequisites/) para tu SO.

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

## Migraciones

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
- **Nativo Android (SAF):** el puente para `content://` está en
  `src-tauri/src/saf.rs` y la librería Kotlin/Gradle en
  `src-tauri/plugins/saf/android`. `src-tauri/build.rs` expone esa ruta como
  `DEP_GASTAR_SAF_ANDROID_LIBRARY_PATH` para que Tauri la incluya en Gradle sin
  un crate Cargo con path dependency. El detalle está en `docs/SKILL.md`.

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
pnpm test        # utilidades: dinero (locale), fechas, saldos, estadísticas, versiones, backup (Vitest)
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

Antes de publicar una release, repasá
[`docs/checklist-regresion.md`](checklist-regresion.md) en escritorio y, si hay
cambios Android, en dispositivo real.
