# GASTAR

**Gestor de gastos personales offline-first, privado y minimalista.**

GASTAR te ayuda a responder cuatro preguntas sin fricción: **qué tenés, qué
debés, qué entra y qué sale**. Los datos viven cifrados en tu dispositivo, sin
cuentas, sin nube obligatoria y sin telemetría.

> Última versión: **v0.6.3** · [Descargar instaladores](https://github.com/enrique-carbo/gastar/releases/latest) (Linux, Windows y Android)

## Qué hace

- **Libros, cuentas y asientos.** Cada libro tiene su propio árbol de cuentas y
  se organiza con movimientos de dos patas: cuenta origen → cuenta destino, con
  monto siempre positivo. Nada de partida doble con débitos y créditos.
- **Un libro = una moneda.** Cada libro usa una sola moneda y los reportes nunca
  mezclan monedas distintas. Si necesitás otra moneda, creás otro libro.
- **Resumen y estadísticas.** Flujo de caja, saldos por cuenta, evolución mensual
  y desglose de ingresos/gastos por cuenta.
- **Asientos con filtros.** Buscá por cuenta, rango de fechas o texto, ordená por
  fecha o monto y exportá la lista filtrada a CSV.
- **Bóveda cifrada.** La base usa SQLCipher con una contraseña maestra derivada
  con Argon2id. Al bloquear, la clave se descarta de la memoria; la bóveda se
  auto-bloquea tras inactividad o al pasar a segundo plano.
- **Respaldos cifrados.** Exportás e importás un archivo ZIP cifrado con
  AES-256-GCM. Podés guardarlo en una carpeta local o directo en Google Drive
  desde Android. Antes de reemplazar datos, la app muestra qué contiene el
  backup y pide confirmación.
- **Tema claro/oscuro, mobile-first y escritorio.** En mobile la navegación está
  pensada para una mano y en escritorio se adapta con barra lateral.
- **Buscador manual de actualizaciones.** En **Acerca de** podés consultar si
  hay una versión nueva. Solo se conecta a GitHub cuando lo pedís.

## Privacidad y seguridad

- **Todo local:** no hay cuentas, servidores ni sincronización automática.
- **Cifrado en reposo:** base SQLCipher y backups AES-256-GCM; la contraseña
  maestra no se guarda en disco ni en `localStorage`.
- **Sin recuperación de contraseña:** si la olvidás, solo podés restaurar desde
  un backup cifrado. Guardá la contraseña y tus backups en lugares seguros.
- **Única conexión saliente:** la búsqueda manual de actualizaciones en
  **Acerca de**. No se ejecuta al iniciar ni en segundo plano.

## Plataformas y límites conocidos

- **Escritorio:** Linux (`.deb`, `.rpm`, `.AppImage`) y Windows (NSIS/MSI sin
  firma digital).
- **Android:** APK release firmado para `arm64-v8a`.
- Sin sincronización entre dispositivos por ahora.
- Sin presupuestos automáticos, reportes contables formales ni mezcla de monedas
  dentro de un mismo libro.

Los detalles de uso están en la **[guía de usuario](docs/guia-usuario.md)**.

## Documentación

- **[Guía de usuario](docs/guia-usuario.md)** — cómo usar GASTAR paso a paso.
- **[Política de seguridad](SECURITY.md)** — cómo reportar vulnerabilidades.
- **[Cómo contribuir](CONTRIBUTING.md)** — reglas para colaborar.
- **[Desarrollo](docs/desarrollo.md)** — entorno, builds, tests, iconos y CI.
- **[Modelo y decisiones](docs/gastar.md)** — visión, ADRs y roadmap.
- **[Identidad de marca](docs/marca/manual_de_marca_gastar.md)** — manual y SVG.

## Licencia

**GPL-3.0-only**. Copyright (c) 2026 Enrique Carbo. Ver [LICENSE](LICENSE).
