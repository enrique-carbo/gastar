#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# Los iconos del SO son estáticos: no cambian con el tema de la app.
# Se generan todos desde logo-dark (tile oscuro, sin la G).
# Si el proyecto Android ya existe, Tauri escribe también en
# gen/android/.../res.
pnpm tauri icon public/logo-dark.svg

echo "Iconos generados en src-tauri/icons/ y en el proyecto Android (si existe)."
