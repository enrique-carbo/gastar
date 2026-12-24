#!/usr/bin/env bash
# Genera SHA256SUMS.txt con un hash por cada archivo regular del directorio.
#
# Uso: scripts/generar-sha256sums.sh [directorio] [salida]
# Los nombres se escriben sin ruta (basename) para coincidir con los assets
# planos que sube la GitHub Release.
set -euo pipefail

directorio="${1:-artifacts}"
salida="${2:-SHA256SUMS.txt}"

if [ ! -d "$directorio" ]; then
  echo "generar-sha256sums: no existe el directorio $directorio" >&2
  exit 1
fi

temporal="$(mktemp "${salida}.XXXXXX")"
trap 'rm -f "$temporal"' EXIT

while IFS= read -r -d '' archivo; do
  nombre="$(basename "$archivo")"
  if [ "$nombre" = "SHA256SUMS.txt" ] || [ "$nombre" = "$(basename "$salida")" ]; then
    continue
  fi
  hash="$(sha256sum "$archivo" | cut -d' ' -f1)"
  printf '%s  %s\n' "$hash" "$nombre" >> "$temporal"
done < <(find "$directorio" -type f -print0 | LC_ALL=C sort -z)

if [ ! -s "$temporal" ]; then
  echo "generar-sha256sums: no se encontraron archivos en $directorio" >&2
  exit 1
fi

LC_ALL=C sort -k2 "$temporal" -o "$temporal"
mv "$temporal" "$salida"
trap - EXIT
cat "$salida"
