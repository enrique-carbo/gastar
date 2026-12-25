package ar.com.gastar.saf

import android.app.Activity
import android.net.Uri
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException

@InvokeArg
class CopiarAUriArgs {
    lateinit var origen: String
    lateinit var uri: String
}

@InvokeArg
class CopiarDesdeUriArgs {
    lateinit var uri: String
    lateinit var destino: String
}

@TauriPlugin
class SafPlugin(private val activity: Activity) : Plugin(activity) {
    @Command
    fun copiarArchivoAUri(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(CopiarAUriArgs::class.java)
            val archivo = File(args.origen)
            if (!archivo.isFile) {
                throw IOException("no existe el archivo temporal")
            }
            val salida = activity.contentResolver.openOutputStream(Uri.parse(args.uri), "wt")
                ?: throw IOException("el proveedor no abrió la URI de destino")
            var copiados = 0L
            salida.use { out ->
                FileInputStream(archivo).use { input ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val leidos = input.read(buffer)
                        if (leidos <= 0) break
                        out.write(buffer, 0, leidos)
                        copiados += leidos.toLong()
                    }
                }
                out.flush()
            }
            val respuesta = JSObject()
            respuesta.put("bytes", copiados)
            invoke.resolve(respuesta)
        } catch (t: Throwable) {
            invoke.reject(t.message ?: "no se pudo copiar el archivo al destino")
        }
    }

    @Command
    fun copiarUriAArchivo(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(CopiarDesdeUriArgs::class.java)
            val entrada = activity.contentResolver.openInputStream(Uri.parse(args.uri))
                ?: throw IOException("el proveedor no abrió la URI de origen")
            val destino = File(args.destino)
            var copiados = 0L
            entrada.use { input ->
                FileOutputStream(destino, false).use { out ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val leidos = input.read(buffer)
                        if (leidos <= 0) break
                        out.write(buffer, 0, leidos)
                        copiados += leidos.toLong()
                    }
                    out.flush()
                }
            }
            val respuesta = JSObject()
            respuesta.put("bytes", copiados)
            invoke.resolve(respuesta)
        } catch (t: Throwable) {
            invoke.reject(t.message ?: "no se pudo leer el archivo de origen")
        }
    }
}
