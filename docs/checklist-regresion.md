# Checklist de regresión manual

Prueba rápida antes de publicar una release, especialmente cuando cambian UI,
backup o nativo Android. No reemplaza `pnpm check`.

## Bóveda y datos

- [ ] Crear contraseña maestra nueva (≥ 8 caracteres) y desbloquear.
- [ ] Bloquear manualmente y volver a desbloquear.
- [ ] Auto-bloqueo: dejar 5 min sin actividad (o 30 s en segundo plano).
- [ ] Cambiar contraseña maestra y verificar que la base siga abierta.
- [ ] Registrar, editar y eliminar un asiento; verificar vista previa del efecto
      y que origen/destino sean distintos.
- [ ] Exportar asientos a CSV (con filtros y orden aplicados) y revisar acentos.

## Android / SAF (en dispositivo real)

- [ ] Exportar backup cifrado a **Google Drive** → ZIP > 0 bytes e importable.
- [ ] Importar/previsualizar un backup desde **Google Drive** → resumen correcto,
      confirmación y datos restaurados.
- [ ] Cancelar el diálogo SAF en export e import → sin errores ni archivos
      basura, la app sigue usable.
- [ ] Exportar/importar en carpeta local → sigue funcionando.
- [ ] Revisar la cache privada de la app: sin `gastar-export-*.tmp` ni
      `gastar-import-*.tmp` persistentes.

## Mobile / UI

- [ ] 375px sin scroll horizontal; tema claro y oscuro.
- [ ] Barra inferior con 4 secciones; drawer con hamburguesa, Acerca de embebido
      y botón **+** de Nuevo asiento.
- [ ] Botón **Atrás** de Android cierra Acerca de y luego el drawer, sin salir
      de la app.
- [ ] Safe areas (header, barra inferior, drawer) sin solapamientos.
- [ ] Filtro `Desde`/`Hasta` en color de texto principal.

## Auto-updater y release

- [ ] **Acerca de → Buscar actualizaciones** con red: “al día” o enlace a release.
- [ ] Sin red / sin conexión: error claro, sin bloqueo de la app.
- [ ] Al publicar: verificar `sha256sum -c SHA256SUMS.txt` y nombre del APK
      `gastar-<versión>-arm64.apk`.
