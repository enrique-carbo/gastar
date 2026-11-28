#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# Tauri genera todos los tamaños desde logo2 (el que tiene la G).
# Si el proyecto Android ya existe, escribe directo en gen/android/.../res.
pnpm tauri icon public/logo2.svg

# Los tamaños chicos usan logo1: la G no se lee por debajo de ~64 px.
# Requiere ImageMagick (`convert` e `identify`).
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

for size in 16 24 30 32 44 48 64 72 96 144 192; do
  convert -background none public/logo1.svg -resize "${size}x${size}" "PNG32:$TMP/logo1-${size}.png"
done
convert -background none public/logo2.svg -resize 256x256 "PNG32:$TMP/logo2-256.png"

cp "$TMP/logo1-32.png" src-tauri/icons/32x32.png
cp "$TMP/logo1-64.png" src-tauri/icons/64x64.png
cp "$TMP/logo1-30.png" src-tauri/icons/Square30x30Logo.png
cp "$TMP/logo1-44.png" src-tauri/icons/Square44x44Logo.png

# Android: si el proyecto existe, Tauri escribe en gen/android/.../res.
# Si no, en src-tauri/icons/android. Cubrimos ambos.
RES_DIRS=()
if [ -d src-tauri/icons/android ]; then
  RES_DIRS+=("src-tauri/icons/android")
fi
if [ -d src-tauri/gen/android/app/src/main/res ]; then
  RES_DIRS+=("src-tauri/gen/android/app/src/main/res")
fi

for res in "${RES_DIRS[@]}"; do
  for dpi in mdpi hdpi xhdpi xxhdpi xxxhdpi; do
    icon="$res/mipmap-${dpi}/ic_launcher.png"
    [ -f "$icon" ] || continue
    size="$(identify -format '%w' "$icon")"
    cp "$TMP/logo1-${size}.png" "$icon"
  done
done

# ICO mezclado: capas chicas de logo1, 256 de logo2, con 32 primero.
convert "$TMP/logo1-32.png" "$TMP/logo1-16.png" "$TMP/logo1-24.png" \
  "$TMP/logo1-48.png" "$TMP/logo1-64.png" "$TMP/logo2-256.png" \
  src-tauri/icons/icon.ico

echo "Iconos generados en src-tauri/icons/ y en el proyecto Android (si existe)."
