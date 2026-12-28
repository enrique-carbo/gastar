# Política de seguridad

GASTAR es una app de finanzas personales que cifra todos los datos en el
dispositivo. Los reportes de seguridad son bienvenidos; gracias por ayudar a
mantenerla segura.

## Cómo reportar

**No abras un issue público para una vulnerabilidad.**

Usá el reporte privado de vulnerabilidades de GitHub (pestaña **Security** del
repositorio → **Report a vulnerability**):

<https://github.com/enrique-carbo/gastar/security/advisories/new>

Incluí, si podés:

- versión afectada (por ejemplo 0.5.0) y plataforma (Linux, Windows, Android);
- pasos para reproducirlo con datos de prueba (**nunca datos reales**);
- impacto esperado (confidencialidad, integridad, disponibilidad);
- evidencia o PoC acotado.

No adjuntes contraseñas maestras reales, backups reales ni claves.

## Versiones soportadas

| Versión | Soporte |
|---|---|
| 0.6.x (actual) | Sí |
| 0.5.x y anteriores | No; actualizá a la última versión |

## Alcance

En alcance:

- derivación de clave (Argon2id), SQLCipher, `boveda.json` y cambio de
  contraseña;
- backups cifrados (AES-256-GCM, AAD, import/export y validación del
  manifiesto);
- comandos SQL (`db_consultar` / `db_ejecutar`) y su allowlist;
- CSP, permisos de Tauri y capacidades de la webview;
- CI y manejo de secretos / keystore de Android.

Fuera de alcance (por diseño o documentado):

- recuperación de la contraseña maestra olvidada: no existe;
- acceso físico a un dispositivo desbloqueado o comprometido;
- ingeniería social y phishing;
- vulnerabilidades en dependencias de terceros: reportalas upstream y avisanos
  para actualizar;
- límites conocidos y documentados: sin sincronización, builds de escritorio
  sin firma digital y backups de 0.5 (AAD v2) no importables en 0.4.x.

Los límites conocidos no son vulnerabilidades, pero aceptamos sugerencias.

## Qué podés esperar

- Respuesta inicial en un plazo razonable (mejor esfuerzo; proyecto personal).
- Divulgación coordinada: te pedimos no publicar hasta que haya un fix o una
  mitigación disponible.
- Crédito en las notas de la release si lo querés.
- No hay bug bounty ni compensación económica.

## Prácticas del proyecto

- **Red:** la única conexión saliente es la consulta manual de actualizaciones
  desde **Acerca de** (`GET` a `api.github.com`); no se hace al iniciar ni en
  segundo plano y no envía datos de la bóveda.
- La contraseña maestra y la clave derivada nunca se escriben en disco,
  `localStorage` ni logs.
- La bóveda se auto-bloquea tras 5 minutos sin actividad o 30 segundos en
  segundo plano (las operaciones de backup suspenden el bloqueo).
- La base usa SQLCipher y los backups AES-256-GCM.
- `pnpm check` corre tests de cifrado real y de backup; la CI ejecuta `verify`
  antes de los builds y falla ante vulnerabilidades nuevas
  (`pnpm audit --prod` + `rustsec/audit-check`).

## Avisos de dependencias aceptados

Estos avisos están ignorados explícitamente en el workflow de CI. Si dejan de
aplicar, se quitan del `ignore` y de esta lista.

| Aviso | Crate | Estado | Motivo |
|---|---|---|---|
| RUSTSEC-2026-0459 | `libsqlite3-sys` 0.30.1 | Aceptado | CVE de SQLite (memoria no inicializada al abrir un par DB+WAL manipulado). La base está cifrada con SQLCipher, el SQL pasa por una allowlist y el ataque es local. `sqlx 0.9` todavía exige `libsqlite3-sys ^0.37` y el parche pide `>=0.39`; se revisa al actualizar sqlx. |
| RUSTSEC-2023-0071 | `rsa` 0.9.10 | No aplica | No está en el árbol compilado (`cargo tree -i rsa` no lo encuentra): viene de `sqlx-mysql`, que no se compila con las features SQLite-only. Solo queda en el lockfile como superset de features. |
| RUSTSEC-2024-0429 | `glib` 0.22.11 | No aplica | Actualizado con Tauri 2.13 / gtk-rs 0.19; la versión vulnerable 0.18.5 ya no está en el árbol. |

Además, `cargo audit` reporta avisos de crates **unmaintained**
(`zbus_names`, `zvariant`, `zvariant_derive`) que llegan por `zbus` /
`tauri-plugin-opener` y no se usan directamente en el código de la app. No son
vulnerabilidades explotables acá; se siguen las actualizaciones de Tauri.
`chrono` y `proc-macro-error` ya no están en el árbol compilado tras Tauri
2.13.
