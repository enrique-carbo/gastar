# Contribuir a GASTAR

Gracias por querer ayudar. GASTAR es una app de finanzas personales
offline-first; la seguridad, la privacidad y la simplicidad están por encima de
agregar features.

## Antes de tocar código

1. Leé `AGENTS.md` y `docs/SKILL.md` (convenciones y patrones obligatorios).
   El modelo de dominio está en `docs/gastar.md`, el esquema en
   `docs/schema.sql` y la identidad visual en
   `docs/identidad-marca/manual_de_marca_gastar.md`.
2. Para cambios grandes, abrí un issue antes de implementar y explicá contexto,
   alternativas, decisión y alcance.
3. **Seguridad:** si encontrás una vulnerabilidad, seguí `SECURITY.md`. No abras
   un issue público.

## Entorno

Requisitos: Node >= 22.5, pnpm 12.x, Rust estable y los
[prerrequisitos de Tauri](https://v2.tauri.app/start/prerequisites/) para tu SO.

```bash
pnpm install
pnpm check
```

Loops útiles:

- `pnpm typecheck` — tipos sin empaquetar (rápido).
- `pnpm test` — utilidades puras (Vitest).
- `pnpm test:sql` / `pnpm test:migraciones` — esquema, invariantes y migraciones.
- `pnpm test:rust` — cifrado SQLCipher, bóveda y backups.
- `pnpm build` — empaqueta el frontend (no reemplaza a `pnpm check`).

Desarrollo de escritorio:

- `pnpm tauri:dev` — flavor dev (`ar.com.gastar.dev`, datos aparte).
- `pnpm tauri dev` — producción (`ar.com.gastar`).

Nota: los dos comandos usan directorios de datos distintos; no mezcles bóvedas.

## Reglas de código

- TypeScript estricto, sin `any`; la lógica de negocio va en hooks/servicios o
  en `src/utils/` con tests Vitest.
- SQL siempre parametrizado (`$1`, `$2`, …); nunca concatenar strings.
- Dinero en enteros en unidades mínimas; formatear con `formatCurrency` y
  parsear con `aUnidadesMinimas` (sigue el locale del dispositivo).
- Migraciones **aditivas**: archivo nuevo en `src-tauri/migrations/`, registro en
  `MIGRACIONES` de `src-tauri/src/db.rs`, actualizar `docs/schema.sql` y correr
  `pnpm test:migraciones`. Nunca editar una migración aplicada.
- `pnpm check` tiene que pasar antes del PR.
- No agregues dependencias sin justificar por qué no alcanza con menos de 50
  líneas propias; verificá que su licencia sea compatible con GPL-3.0-only.
- Mobile-first: probá a 375px y en tema claro y oscuro.
- Nunca commitees contraseñas, backups, `keystore.properties`, keystores ni
  secretos de CI.

## Commits y PRs

- Commits chicos y con foco; prefijos usados en el repo: `feat`, `fix`, `docs`,
  `test`, `ci`, `refactor`, `release`.
- Explicá el **por qué** del cambio y los trade-offs; no alcanza con el diff.
- En PRs de UI, adjuntá captura o descripción de cómo se ve a 375px y en ambos
  temas.
- Si el cambio toca cifrado, backups, esquema o CI, describí el riesgo y la
  verificación extra.

## Licencia

Al contribuir, aceptás que tu aporte se distribuya bajo **GPL-3.0-only**
(ver `LICENSE`). No se requiere CLA: inbound = outbound.
