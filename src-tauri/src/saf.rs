//! Puente Rust del plugin Android SAF (`content://`).
//!
//! La lógica Kotlin/Gradle vive en `plugins/saf/android` como librería Android;
//! este módulo la registra en Tauri sin necesitar un crate Cargo con path
//! dependency (Dependabot falla al resolver path dependencies con `links`).

use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

#[cfg(target_os = "android")]
use serde::{de::DeserializeOwned, Deserialize, Serialize};
#[cfg(target_os = "android")]
use tauri::{
    plugin::PluginHandle, AppHandle, Manager,
};

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "ar.com.gastar.saf";

#[cfg(target_os = "android")]
#[derive(Serialize)]
struct CopiarAUriPayload<'a> {
    origen: &'a str,
    uri: &'a str,
}

#[cfg(target_os = "android")]
#[derive(Serialize)]
struct CopiarDesdeUriPayload<'a> {
    uri: &'a str,
    destino: &'a str,
}

#[cfg(target_os = "android")]
#[derive(Deserialize)]
struct BytesCopiados {
    bytes: u64,
}

#[cfg(target_os = "android")]
struct Saf<R: Runtime>(PluginHandle<R>);

#[cfg(target_os = "android")]
fn invocar<T: DeserializeOwned, R: Runtime>(
    saf: &Saf<R>,
    comando: &str,
    payload: impl Serialize,
) -> std::result::Result<T, String> {
    saf.0
        .run_mobile_plugin::<T>(comando, payload)
        .map_err(|e| e.to_string())
}

/// Copia `origen` (ruta absoluta en cache de la app) a una URI `content://`.
/// Devuelve la cantidad de bytes escritos cuando el proveedor cerró el stream.
#[cfg(target_os = "android")]
pub fn copiar_archivo_a_uri<R: Runtime>(
    app: &AppHandle<R>,
    origen: &str,
    uri: &str,
) -> std::result::Result<u64, String> {
    let saf = app
        .try_state::<Saf<R>>()
        .ok_or_else(|| "plugin SAF no inicializado".to_string())?;
    let respuesta: BytesCopiados =
        invocar(&saf, "copiarArchivoAUri", CopiarAUriPayload { origen, uri })?;
    Ok(respuesta.bytes)
}

/// Copia una URI `content://` a `destino` (ruta absoluta en cache de la app).
#[cfg(target_os = "android")]
pub fn copiar_uri_a_archivo<R: Runtime>(
    app: &AppHandle<R>,
    uri: &str,
    destino: &str,
) -> std::result::Result<u64, String> {
    let saf = app
        .try_state::<Saf<R>>()
        .ok_or_else(|| "plugin SAF no inicializado".to_string())?;
    let respuesta: BytesCopiados = invocar(
        &saf,
        "copiarUriAArchivo",
        CopiarDesdeUriPayload { uri, destino },
    )?;
    Ok(respuesta.bytes)
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("gastar-saf")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let handle = api
                    .register_android_plugin(PLUGIN_IDENTIFIER, "SafPlugin")
                    .map_err(|e| {
                        Box::new(std::io::Error::other(e.to_string()))
                            as Box<dyn std::error::Error>
                    })?;
                app.manage(Saf(handle));
            }
            #[cfg(not(target_os = "android"))]
            {
                let _ = (app, api);
            }
            Ok(())
        })
        .build()
}
