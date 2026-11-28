mod backup;

// Migración 1 congelada: es el baseline que ya tienen las bases existentes.
// No editar este archivo. Los cambios de esquema van en migraciones nuevas
// (002_..., 003_...) y se actualiza docs/schema.sql como documentación.
const MIGRACION_1: &str = include_str!("../migrations/001_esquema_inicial.sql");
const MIGRACION_2: &str =
    include_str!("../migrations/002_proteger_archivado_raices.sql");
const MIGRACION_3: &str =
    include_str!("../migrations/003_corregir_flujo.sql");

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migraciones = vec![
        tauri_plugin_sql::Migration {
            version: 1,
            description: "esquema_inicial_fase_1",
            sql: MIGRACION_1,
            kind: tauri_plugin_sql::MigrationKind::Up,
        },
        tauri_plugin_sql::Migration {
            version: 2,
            description: "proteger_archivado_raices",
            sql: MIGRACION_2,
            kind: tauri_plugin_sql::MigrationKind::Up,
        },
        tauri_plugin_sql::Migration {
            version: 3,
            description: "corregir_flujo",
            sql: MIGRACION_3,
            kind: tauri_plugin_sql::MigrationKind::Up,
        },
    ];

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(
            tauri_plugin_sql::Builder::new()
                .add_migrations("sqlite:gastar.db", migraciones)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            backup::exportar_backup,
            backup::importar_backup
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar GASTAR");
}
