# AGENTS.md

Este repositorio se usa como **instancia de aprendizaje**. Antes de implementar
y al terminar, seguí el protocolo de `docs/SKILL.md` → “Cómo explicar los
cambios (instancia de aprendizaje)”. `docs/SKILL.md` es la fuente de verdad de
las convenciones; este archivo es el recordatorio de entrada.

## Antes de implementar

1. Contexto y restricciones del proyecto.
2. Al menos dos opciones reales cuando existan.
3. Decisión propuesta y por qué (seguridad, simpleza, mobile-first, deuda).
4. Alcance: qué se toca y qué queda afuera.
5. Verificación prevista: tests y casos de error.
6. Riesgos; confirmar decisiones destructivas, irreversibles o de arquitectura.

## Después de implementar

1. Qué se hizo, en lenguaje claro.
2. Decisiones finales y desvíos respecto del plan, con el motivo.
3. Archivos clave y su rol.
4. Cómo se verificó y qué no se pudo probar.
5. Qué aprender: patrón reutilizable, trade-off o error a evitar.

Explicá el **por qué** y los trade-offs, no repitas el diff línea por línea.
No des una feature por terminada si `pnpm check` no pasa o si hay pruebas que no
se corrieron.
