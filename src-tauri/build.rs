fn main() {
    // Tauri incluye las librerías Android de plugins externos leyendo variables
    // DEP_*_ANDROID_LIBRARY_PATH. Nuestro plugin SAF vive dentro del repo como
    // librería Android propia (sin crate Cargo con path dependency, que rompe
    // el updater de Cargo de Dependabot), así que la exponemos con el mismo
    // formato que usaría un plugin externo.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("android") {
        let manifest_dir = std::path::PathBuf::from(
            std::env::var("CARGO_MANIFEST_DIR").expect("falta CARGO_MANIFEST_DIR"),
        );
        let android_dir = manifest_dir.join("plugins/saf/android");
        println!("cargo:rerun-if-changed={}", android_dir.display());
        // SAFETY: el build script corre en un único hilo y no hay otros hilos
        // leyendo variables de entorno en este punto.
        unsafe {
            std::env::set_var("DEP_GASTAR_SAF_ANDROID_LIBRARY_PATH", android_dir);
        }
    }

    tauri_build::build()
}
