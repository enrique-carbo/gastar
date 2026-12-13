#!/usr/bin/env python3
"""Agrega la configuración de firma release al proyecto Android que genera Tauri.

Se ejecuta en CI, después de `tauri android init`, porque `gen/android` no
está versionado. Es idempotente: se puede correr dos veces sin duplicar bloques.
"""
from pathlib import Path
import sys

RUTA = Path(
    sys.argv[1]
    if len(sys.argv) > 1
    else "src-tauri/gen/android/app/build.gradle.kts"
)
ALTERNATIVA = RUTA.with_name("build.gradle")

# Sin keystore.properties (build local) la configuración de release queda
# vacía: así no falla la configuración de Gradle con un ClassCastException.
CREAR_RELEASE = '''        create("release") {
            val keystorePropertiesFile = rootProject.file("keystore.properties")
            if (keystorePropertiesFile.exists()) {
                val keystoreProperties = Properties()
                keystoreProperties.load(FileInputStream(keystorePropertiesFile))
                keyAlias = keystoreProperties["keyAlias"] as String
                keyPassword = keystoreProperties["password"] as String
                storeFile = file(keystoreProperties["storeFile"] as String)
                storePassword = keystoreProperties["password"] as String
                storeType = "PKCS12"
            }
        }
'''

BLOQUE_FIRMA = "    signingConfigs {\n" + CREAR_RELEASE + "    }\n"

LINEA_FIRMA = '''            if (rootProject.file("keystore.properties").exists()) {
                signingConfig = signingConfigs.getByName("release")
            }'''


def fallar(mensaje: str) -> None:
    print(f"configurar-firma-android: {mensaje}", file=sys.stderr)
    raise SystemExit(1)


def main() -> None:
    archivo = RUTA if RUTA.exists() else ALTERNATIVA
    if not archivo.exists():
        fallar(f"no se encontró {RUTA} ni {ALTERNATIVA}")
    texto = archivo.read_text(encoding="utf-8")

    for importacion in ("java.io.FileInputStream", "java.util.Properties"):
        if f"import {importacion}" not in texto:
            texto = f"import {importacion}\n" + texto

    if 'create("release")' not in texto:
        pos = texto.find("signingConfigs {")
        if pos != -1:
            destino = texto.find("{", pos) + 1
            texto = texto[:destino] + "\n" + CREAR_RELEASE + texto[destino:]
        else:
            inicio = texto.find("buildTypes {")
            if inicio == -1:
                fallar("no se encontró el bloque buildTypes")
            texto = texto[:inicio] + BLOQUE_FIRMA + texto[inicio:]

    if LINEA_FIRMA not in texto:
        marca = 'getByName("release") {'
        pos = texto.find(marca)
        if pos != -1:
            destino = pos + len(marca)
            texto = texto[:destino] + f"\n{LINEA_FIRMA}\n" + texto[destino:]
        else:
            inicio = texto.find("buildTypes {")
            if inicio == -1:
                fallar("no se encontró el bloque buildTypes")
            apertura = texto.find("{", inicio)
            nivel = 0
            cierre = -1
            for i in range(apertura, len(texto)):
                if texto[i] == "{":
                    nivel += 1
                elif texto[i] == "}":
                    nivel -= 1
                    if nivel == 0:
                        cierre = i
                        break
            if cierre == -1:
                fallar("no se encontró el cierre de buildTypes")
            bloque = f'    getByName("release") {{\n{LINEA_FIRMA}\n    }}\n'
            texto = texto[:cierre] + bloque + texto[cierre:]

    archivo.write_text(texto, encoding="utf-8")

    necesario = (
        "import java.io.FileInputStream",
        "import java.util.Properties",
        'create("release")',
        LINEA_FIRMA,
        'storeType = "PKCS12"',
    )
    for marca in necesario:
        if marca not in archivo.read_text(encoding="utf-8"):
            fallar(f"la configuración quedó incompleta: falta {marca}")

    print(f"Firma release configurada en {archivo}")


if __name__ == "__main__":
    main()
