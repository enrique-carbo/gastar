mod backup;
mod db;
mod saf;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(saf::init())
        .manage(std::sync::Arc::new(db::BaseDatos::default()))
        .invoke_handler(tauri::generate_handler![
            db::estado_boveda,
            db::crear_boveda,
            db::desbloquear,
            db::cambiar_clave,
            db::bloquear,
            db::db_consultar,
            db::db_ejecutar,
            backup::exportar_backup,
            backup::exportar_csv,
            backup::previsualizar_backup,
            backup::importar_backup
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar GASTAR");
}
