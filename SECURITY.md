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
| 0.5.x (actual) | Sí |
| 0.4.x y anteriores | No; actualizá a la última versión |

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

- La contraseña maestra y la clave derivada nunca se escriben en disco,
  `localStorage` ni logs.
- La bóveda se auto-bloquea tras 5 minutos sin actividad o 30 segundos en
  segundo plano (las operaciones de backup suspenden el bloqueo).
- La base usa SQLCipher y los backups AES-256-GCM.
- `pnpm check` corre tests de cifrado real y de backup; la CI ejecuta `verify`
  antes de los builds.
