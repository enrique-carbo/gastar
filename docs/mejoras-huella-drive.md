# Mejoras posibles: desbloqueo con huella y exportación a Drive

Documento de propuestas, no de decisiones cerradas. Recoge el estado actual,
las alternativas técnicas, los trade-offs y lo que falta confirmar antes de
implementar. Aplica a GASTAR v0.6.0.

## 1. Resumen

| Mejora | Estado actual | Propuesta recomendada | Complejidad |
|---|---|---|---|
| Exportar backup directo a Google Drive (Android) | Genera un ZIP de 0 bytes; hay aviso en la UI y workaround manual | Plugin Android propio que copie `content://` con streams nativos | Media (~200–250 líneas) |
| Desbloquear la bóveda con huella (Android) | Solo contraseña maestra | Clave de SQLCipher envuelta por Android Keystore y liberada tras `BiometricPrompt` | Media-alta (~300–400 líneas) y sensible a seguridad |

Ambas comparten una necesidad: **código nativo Android propio**. Si se
implementa una primero (por ejemplo, la infraestructura mínima de un plugin
local de Tauri), la segunda se abarata porque reutiliza el mismo mecanismo de
registro y build en CI.

---

## 2. Exportación a Google Drive

### 2.1 Problema

En Android, el diálogo de guardado devuelve una URI `content://` (SAF), no una
ruta de archivo. `src-tauri/src/backup.rs` escribe usando `tauri-plugin-fs`, y
ese plugin (2.7.1 al momento del reporte; el bug sigue en 2.8.0) hace
`ParcelFileDescriptor.detachFd()` al abrir la URI. El proveedor recibe la señal
de cierre antes de que Rust escriba y registra el documento con 0 bytes.

- Issue upstream abierto:
  <https://github.com/tauri-apps/plugins-workspace/issues/3356>
- Google Drive es el caso más grave: el archivo queda realmente vacío (en
  Downloads a veces solo se ve 0 bytes en el selector).
- La lectura desde `content://` (previsualizar/importar un backup guardado en
  Drive) usa el mismo mecanismo y conviene arreglarla en el mismo cambio.
- **Estado actual (workaround C):** exportar a una carpeta local funciona; la
  pestaña Backup muestra un aviso en Android y la guía indica subir el ZIP
  manualmente. No se tocó la lógica de escritura.

### 2.2 Opciones

1. **Plugin Android propio (recomendada).**
   Agregar un plugin local de Tauri con dos comandos nativos:
   - `copiarArchivoAUri(origen, uri)`: abre
     `contentResolver.openOutputStream(uri, "wt")`, copia desde un archivo
     temporal privado y cierra el stream recién al final (con `use`), de modo
     que el proveedor vea el cierre después de recibir los bytes.
   - `copiarUriAArchivo(uri, destino)`: abre
     `contentResolver.openInputStream(uri)`, copia a un temporal privado y
     cierra correctamente.

   En Rust, para Android y `content://`:
   - Exportar: generar el ZIP cifrado en memoria, escribirlo a un temporal en
     `app_cache_dir`, llamar al plugin, verificar que los bytes escritos
     coincidan con el tamaño esperado y borrar el temporal en todos los casos.
   - Importar/previsualizar: copiar la URI a un temporal, leerlo, borrarlo.
   - Escritorio y rutas locales siguen igual (temporal + rename atómico).

2. **Parchear/forkear `tauri-plugin-fs`** (o esperar el fix upstream).
   Arregla el problema para toda la app, pero obliga a mantener un fork con
   `[patch.crates-io]` hasta que se publique una versión corregida. Dejar el
   workaround C mientras tanto y revisar el issue al actualizar dependencias es
   una alternativa válida sin código nuevo.

3. **Dejar solo el workaround C.**
   Cero riesgo y cero mantenimiento, pero exportar directo a Drive sigue sin
   funcionar y el usuario depende de recordar el aviso.

### 2.3 Alcance del fix nativo

- Archivo nuevo del plugin (Kotlin + `build.rs` + Gradle mínimo) y registro en
  `src-tauri/src/lib.rs`; dependencia local en `src-tauri/Cargo.toml`.
- Cambios acotados en `src-tauri/src/backup.rs` para la rama Android
  `content://` (escritura y lectura). No cambia el formato del backup, el
  cifrado, ni la base.
- Eliminar el aviso de Android de `BackupPanel.tsx` una vez verificado el fix
  en dispositivo, y actualizar README, `docs/SKILL.md` y guía de usuario.
- Revisar si `tauri-plugin-fs` sigue haciendo falta o si se mantiene solo para
  rutas de escritorio.

### 2.4 Verificación

- Tests Rust portables: temporal escrito/leído, verificación de tamaño,
  limpieza del temporal ante error.
- `pnpm check`.
- Build Android en CI (valida Kotlin + integración del plugin).
- Prueba manual en dispositivo (TCL 30 SE, Android 12):
  - exportar a Google Drive → ZIP > 0 bytes e importable;
  - exportar/importar en carpeta local (regresión);
  - importar desde Drive → preview y confirmación;
  - verificar que no queden temporales en cache;
  - cancelar el diálogo no debe crear archivos ni fallar.

### 2.5 Riesgos

- El plugin local puede requerir ajustes de integración con Gradle/Tauri; es
  probable necesitar una o dos iteraciones en CI.
- El temporal de importación puede contener un backup legacy en texto plano
  durante unos segundos en la cache privada de la app. Se borra siempre, pero
  conviene minimizar su vida y no loguear rutas ni contenido.
- Si upstream corrige el bug, el plugin propio se puede retirar.

---

## 3. Desbloqueo con huella digital

### 3.1 Problema y restricción

Hoy la clave de SQLCipher se deriva de la contraseña maestra con Argon2id y
**se descarta al bloquear** (`src-tauri/src/db.rs`). `boveda.json` guarda solo
sal y parámetros del KDF; el principio 11 de `docs/SKILL.md` prohíbe persistir
la clave derivada.

Una huella no es un secreto del que se pueda derivar una clave: el sensor solo
autentica al usuario. Para desbloquear sin escribir la contraseña hay que
recuperar la clave de SQLCipher desde algún almacenamiento seguro del
dispositivo. Eso implica **relajar el principio 11** de forma acotada: se
permite guardar la clave **envuelta (cifrada)** por una clave de Android
Keystore que no es exportable y exige biometría.

### 3.2 Opciones

1. **Desbloqueo biométrico real con Android Keystore (recomendada).**
   - Al activar la huella (con la bóveda desbloqueada), generar una clave AES
     en Android Keystore con `setUserAuthenticationRequired(true)` y, si está
     disponible, `setInvalidatedByBiometricEnrollment(true)`.
   - Cifrar la clave derivada de SQLCipher (32 bytes) con AES-GCM usando esa
     clave del Keystore y guardar **solo el blob** (versión, alias, nonce,
     ciphertext) en un archivo local de la app, por ejemplo `biometria.json`.
     Este archivo no se guarda dentro de `boveda.json` ni viaja en los backups.
   - Para desbloquear: `BiometricPrompt` con `CryptoObject` → Keystore descifra
     el blob → se obtiene la clave de SQLCipher → se abre el pool. La contraseña
     sigue siendo el fallback permanente.
   - Requiere biometría fuerte (`BIOMETRIC_STRONG`, clase 3) y pantalla
     bloqueada configurada. Los sensores débiles (algunas caras) no se ofrecen.
   - Se puede usar `BiometricPrompt` de la plataforma en Android 9+ (API 28+).
     Si se quiere cubrir Android 7–8 hace falta `androidx.biometric`, que suma
     una dependencia de Gradle.

2. **Cortina biométrica sin guardar clave.**
   Pedir huella al volver a primer plano mientras la clave sigue en memoria.
   Es mucho más simple, pero no sirve después de un bloqueo manual,
   auto-bloqueo o cierre del proceso: ahí sigue haciendo falta la contraseña.
   Además mantiene la clave viva más tiempo. No cumple el objetivo de “abrir
   con huella”.

3. **No implementarlo.**
   Solo contraseña. Cero cambios de seguridad.

### 3.3 Flujos a definir en el diseño

- **Activar:** desde **Datos → Seguridad**, estando desbloqueado. Idealmente
  pedir la contraseña actual (o confirmar identidad) antes de crear el blob.
- **Desbloquear:** botón “Desbloquear con huella” en `Bloqueo.tsx` cuando hay
  blob y el dispositivo puede autenticar; la contraseña sigue visible.
- **Bloquear:** igual que hoy; se descarta la clave de memoria y el blob queda
  para el próximo desbloqueo.
- **Cambiar contraseña:** la clave cambia; hay que re-envolver el blob con la
  clave nueva. Si falla, desactivar la biometría y avisar (un blob viejo
  apuntaría a una clave que ya no abre la base).
- **Desactivar:** borrar `biometria.json` y el alias del Keystore.
- **Clave invalidada:** nueva huella enrolada, cambio de bloqueo o
  `KeyPermanentlyInvalidatedException` → borrar blob, mostrar error y pedir
  contraseña; al entrar, ofrecer reactivar.
- **Auto-bloqueo:** no cambia (5 min de inactividad / 30 s en segundo plano).
- **Backup/restore:** el blob no se exporta. En un dispositivo nuevo se
  restaura con contraseña y se vuelve a activar la huella. Importar un backup
  sobre una bóveda existente no cambia la clave, así que la huella sigue
  funcionando.
- **Si se olvida la contraseña:** la huella permite entrar mientras el
  Keystore siga válido en ese dispositivo; si se invalida o se pierde el
  equipo, sin contraseña no se puede recuperar (los backups siguen exigiendo
  su propia clave).

### 3.4 Alcance

- Plugin Android propio (BiometricPrompt + Keystore + AES-GCM) o, como
  mínimo, un plugin que exponga “disponible / activar / descifrar / borrar”.
  `tauri-plugin-biometric` solo autentica y no envuelve claves, así que igual
  hace falta código nativo para el Keystore.
- Rust: comandos nuevos (`biometria_estado`, `activar_biometria`,
  `desactivar_biometria`, `desbloquear_con_biometria`), manejo de
  `biometria.json` con permisos `0600` y `Zeroizing` para el material
  sensible, y conservar la clave derivada en memoria mientras la bóveda esté
  abierta para poder envolverla.
- UI: `Bloqueo.tsx`, `SeguridadPanel.tsx`, `src/services/boveda.ts`.
- Documentación: nuevo ADR en `docs/gastar.md`, actualizar el principio 11 de
  `docs/SKILL.md`, `README.md`, `docs/guia-usuario.md` y `SECURITY.md`
  (modelo de amenaza y límites).
- Escritorio (Windows Hello, Touch ID, Linux fprint) queda fuera de este
  alcance.

### 3.5 Verificación

- Tests Rust de la lógica portable (estado, lectura/escritura del blob, no
  incluirlo en backups, re-envolver al cambiar contraseña, invalidación,
  borrado).
- `pnpm check`.
- Build Android en CI y prueba manual en TCL 30 SE (Android 12):
  activar huella, bloquear, desbloquear con huella, fallback con contraseña,
  reiniciar la app, cambiar contraseña y volver a desbloquear, desactivar,
  enrolar una huella nueva y verificar invalidación, y rechazo cuando la
  biometría falla o se cancela.

### 3.6 Riesgos

- **Es un cambio de modelo de seguridad:** conviene que quede como ADR y con
  revisión explícita antes de implementar.
- Quien pueda desbloquear el equipo y agregar su huella podría acceder si la
  clave no se invalida al enrolar; por eso es importante
  `setInvalidatedByBiometricEnrollment(true)`.
- Un dispositivo rooteado o comprometido debilita el aislamiento del Keystore;
  es el mismo supuesto de las apps bancarias.
- Prueba real imposible en este entorno: solo CI + dispositivo.

---

## 4. Prioridad sugerida

1. **Primero, la exportación a Drive** si se quiere valor inmediato con menor
   sensibilidad: no cambia el modelo de cifrado y el workaround actual ya
   funciona. Además deja armada la infraestructura de plugin Android local.
2. **Después, la huella**, con ADR y confirmación explícita de la relajación
   del principio 11.
3. Mientras tanto, revisar el issue upstream #3356 al actualizar
   `tauri-plugin-fs`: si se corrige aguas arriba, la mejora 2.1 se puede
   resolver actualizando la dependencia.

## 5. Decisiones abiertas

- ¿Se acepta guardar la clave derivada envuelta por Keystore para habilitar la
  huella? (sí/no y redacción del nuevo principio 11)
- ¿Solo Android o también escritorio más adelante?
- ¿Se ofrece también rostro u otra biometría fuerte, o solo huella?
- Si se implementa el fix de Drive: ¿plugin local propio o esperar/parchear
  `tauri-plugin-fs`?
- ¿Se mantiene el aviso de Android como recordatorio hasta probar el fix en al
  menos un dispositivo real?
