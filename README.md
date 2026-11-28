# GASTAR

Gestor de gastos personales offline-first, mobile-first y minimalista.
El diseño y las decisiones viven en `docs/`:

- `docs/gastar.md` — visión, modelo de dominio, ADR y roadmap.
- `docs/schema.sql` — fuente de verdad del esquema SQLite.
- `docs/SKILL.md` — convenciones de código.

## Estado: Fase 1 (core) — modelo v2

Modelo "GnuCash lite sin partida doble real":

- **Un único árbol de cuentas por libro** (no hay categorías separadas).
  "Efectivo", "Caja de Ahorros", "Alimentos" y "Sueldo" son cuentas.
- Las 5 raíces sembradas (Activos, Pasivos, Patrimonio, Ingresos, Gastos)
  están protegidas contra borrado y archivado; las raíces creadas por el
  usuario no.
- **Asiento de dos patas**: cuenta origen → cuenta destino, monto positivo.
- Al crear un libro se siembran sus raíces: Activos, Pasivos, Patrimonio,
  Ingresos, Gastos y Patrimonio/Apertura.
- CRUD de libros, cuentas y asientos con SQLite vía `tauri-plugin-sql`.
- Moneda base por libro, sin conversión.
- Montos `INTEGER` en unidades mínimas (ADR #4); timestamps con milisegundos.
- Vistas de saldo por cuenta y flujo por libro.

**Fase 2 (backup):**
- Exportar/importar un ZIP con `manifest.json` versionado y `data.json`.
- La importación valida el manifiesto, las monedas y reemplaza los datos en una
  transacción: si algo falla, la base queda intacta.
- La lectura/escritura usa `tauri-plugin-fs` (`FsExt`): rutas normales en
  escritorio y URIs `content://` de Android (SAF) en mobile. Pendiente probarlo
  en un dispositivo/emulador.

**Fase 3 (UI/UX):**
- Tailwind CSS v4 (`@tailwindcss/vite`) y Lucide para iconos.
- Tema claro/oscuro con clase `dark` en `<html>`, persistido en
  `localStorage` (clave `theme`).
- Navegación responsive: barra lateral en escritorio y barra inferior en mobile.

La interfaz se mantiene simple: sin librería de componentes, solo utilidades de
Tailwind y un puñado de constantes de estilo compartidas.

## Ejecutar

```bash
pnpm install
pnpm tauri dev
```

La base se crea en el directorio de configuración de la app
(`~/.config/ar.com.gastar/gastar.db` en Linux).

Las migraciones viven en `src-tauri/migrations/` y son **inmutables**:
`001_esquema_inicial.sql` es el baseline. Para cambiar el esquema se agrega una
migración nueva (`002_...sql`), se registra en `src-tauri/src/lib.rs` y se
actualiza `docs/schema.sql`. `pnpm test:migraciones` verifica que migraciones y
`docs/schema.sql` describan el mismo esquema.

## Iconos

Fuentes en `public/`: `logo1.svg` (sin la G, para tamaños chicos) y
`logo2.svg` (con la G, para tamaños grandes). El resultado híbrido se regenera
con `pnpm icons` (requiere ImageMagick): Tauri genera todos los tamaños desde
`logo2` y el script reemplaza los tamaños ≤64 y los launchers de Android por
`logo1`. Los archivos quedan en `src-tauri/icons/`.

En Android, `pnpm icons` debe correr **después** de `pnpm tauri android init`:
Tauri escribe los iconos en `src-tauri/gen/android/.../res` solo si el proyecto
Android ya existe. La CI lo hace en ese orden; si no, Android se queda con el
icono por defecto de Tauri.

## Builds

- **Linux (local):** `pnpm tauri build`. Los instalables quedan en
  `src-tauri/target/release/bundle/` (deb, rpm, AppImage según el entorno).
- **Windows:** GitHub Actions (`build.yml`, job `windows`) genera NSIS y MSI y
  los sube como artifact.
- **Android:** GitHub Actions (`build.yml`, job `android`) genera un APK debug
  para `aarch64`. Para compilar Android en local hacen falta JDK 17, Android
  SDK/NDK, `ANDROID_HOME`/`NDK_HOME` y los targets de Rust; ver la
  [guía de prerequisites](https://v2.tauri.app/start/prerequisites/#android).

La CI se dispara a mano (`workflow_dispatch`) o al pushear un tag `v*`.

## Desarrollo y verificación

`pnpm build` empaqueta y chequea tipos, pero **no es el loop de desarrollo**:
Vite no typechequea mientras corre. Para iterar usá:

```bash
pnpm typecheck   # tsc --noEmit, rápido
pnpm test        # utilidades: dinero, fechas, signos, árbol (Vitest)
pnpm test:sql    # esquema, triggers y vistas (Node + node:sqlite)
pnpm test:migraciones # migraciones y docs/schema.sql coinciden
pnpm test:rust   # backup: round-trip, versión, monedas y rollback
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
