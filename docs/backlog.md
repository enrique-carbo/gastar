# Backlog y próximo release

Estado al 2026-12-28: `main` en `4e2ae01` (sincronizado con `origin/main`).
Última release publicada: **v0.6.3**. Todo verde en CI y Dependabot sin PRs
abiertos tras cerrar los antiguos.

## Próxima release: v0.6.4

Release mínima para publicar lo que ya está en `main` después de v0.6.3.
**Sin cambios de esquema, bóveda ni backups.** Incluye:

- Se retiró el aviso preventivo de Android en Backup (fix SAF de Drive ya
  verificado en dispositivo exportando a Drive).
- Tests del auto-updater (`consultarActualizacion` inyectable + 6 casos sin
  red; Vitest pasó a 100 tests).
- `docs/checklist-regresion.md` y enlace en README/SKILL.
- Touch targets de 44px (`min-h-11`) en inputs y botones base.
- Decisiones documentadas: **un libro = una moneda** (ADR #18, Fase 6
  descartada), limpieza de `SECURITY.md`/`docs/gastar.md`, retiro de
  `src/assets/react.svg` y del `settings.gradle` obsoleto del plugin SAF.

Pasos: bump a `0.6.4`, notas de release, `pnpm check`, push, tag `v0.6.4`,
verificar draft con `SHA256SUMS.txt` y APK `gastar-0.6.4-arm64.apk`.

## Pendientes priorizados

### Deuda técnica / auditoría

- **Fase 2 de marca:** mapear `colorRaiz`, `colorTipo`, flujo/estadísticas y
  alertas de paneles a los tokens semánticos del manual (`income`, `expense`,
  `transfer`, `warning`), revisando contraste claro/oscuro.
- **Dependabot (cuando reaparezcan PRs):** evaluar `sqlx 0.9` primero (puede
  resolver `RUSTSEC-2026-0459` de `libsqlite3-sys`), luego actions y npm
  minor/patch; majors de `aes-gcm`/`argon2`/`base64` y TypeScript 7 con
  cuidado y prueba de backup.
- **Back de Android:** centralizar un stack único de overlays para que un solo
  `Atrás` cierre solo el modal superior si algún día se superponen.
- **Arranque:** reemplazar `.expect(...)` de `src-tauri/src/lib.rs` por un
  estado de error visible si falla el inicio.
- **CI:** revisar si `rustsec/audit-check` necesita `issues: write` o alcanza
  con menos permisos.

### Producto (evaluar más adelante)

- **Huella digital (Android):** requiere ADR y relajar el principio 11
  (clave de SQLCipher envuelta con Android Keystore + `BiometricPrompt`).
  Detalle en `docs/mejoras-huella-drive.md`.
- **Auto-updater fase 2:** `tauri-plugin-updater` firmado en escritorio y
  aviso con enlace en Android; gestión de clave privada en secrets.
- **Reporte consolidado opcional entre libros** con cotización manual y fecha
  visible. Solo presentación: **no** tocar `asientos` ni agregar `tipo_cambio`.
- **Pequeñas mejoras UX:** presets de rango (“Este mes”, “Este año”) en
  Estadísticas/Asientos, plantillas de asientos recurrentes, exportar
  estadísticas a CSV, auto-bloqueo configurable.
- **Fase 5 — i18n:** solo si aparece audiencia no hispanohablante.
- **Fase 7 — Sync:** lejano; no arrancar sin diseño de backend/claves.
- **Upstream SAF:** si `tauri-plugin-fs` corrige el issue #3356, evaluar
  retirar el puente SAF propio.

### Descartado / fuera de alcance

- **Multi-moneda dentro de un libro:** un libro = una moneda (ADR #18). Para
  otra moneda, otro libro.
- Partida doble real, presupuestos automáticos, reportes contables formales,
  inversiones/commodities y sync en tiempo real.

### Operativo

- v0.6.1 quedó descartada (sin release); v0.6.3 publicada con
  `SHA256SUMS.txt`.
- Próximo tag: validar con `workflow_dispatch`, taggear y revisar el draft
  antes de publicar (el release job agrega el checksum).
