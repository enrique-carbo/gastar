//! Capa de acceso a datos cifrada.
//!
//! La base se abre con SQLCipher y una clave derivada de la contraseña maestra
//! con Argon2id. La clave nunca se guarda en disco: solo la sal y los parámetros
//! del KDF viven en `boveda.json`. El pool de conexiones (siempre uno) se
//! mantiene en memoria mientras la app está desbloqueada.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use argon2::{Algorithm, Argon2, Params, Version};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use serde::{Deserialize, Serialize, Serializer};
use sqlx::query::Query;
use sqlx::sqlite::{
    SqliteArguments, SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteRow,
};
use sqlx::{Column, Row, Sqlite, SqlitePool, TypeInfo, ValueRef};
use tauri::{AppHandle, Manager};
use zeroize::Zeroizing;

const ARCHIVO_BOVEDA: &str = "boveda.json";
const ARCHIVO_BD: &str = "gastar.db";
const VERSION_BOVEDA: u32 = 1;
/// Parámetros recomendados por OWASP para Argon2id (19 MiB, 2 pasadas, 1 hilo).
pub(crate) const M_COST: u32 = 19_456;
pub(crate) const T_COST: u32 = 2;
pub(crate) const P_COST: u32 = 1;
pub(crate) const LARGO_CLAVE_MINIMO: usize = 8;

/// Copia congelada de las migraciones. El baseline y los cambios de esquema
/// viven en `src-tauri/migrations/`; acá solo se ordenan para aplicarlas.
const MIGRACIONES: &[(i64, &str)] = &[
    (1, include_str!("../migrations/001_esquema_inicial.sql")),
    (
        2,
        include_str!("../migrations/002_proteger_archivado_raices.sql"),
    ),
    (3, include_str!("../migrations/003_corregir_flujo.sql")),
];

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("la base de datos está bloqueada; ingresá la contraseña maestra")]
    Bloqueada,
    #[error("ya existe una bóveda; desbloqueala en lugar de crearla")]
    BovedaExistente,
    #[error("no existe la bóveda; creá una contraseña maestra primero")]
    BovedaNoExiste,
    #[error("la contraseña debe tener al menos {LARGO_CLAVE_MINIMO} caracteres")]
    ClaveCorta,
    #[error("contraseña incorrecta o base de datos dañada")]
    ClaveIncorrecta,
    #[error("no se encontró gastar.db; restaurá un backup o creá una bóveda nueva")]
    BdNoExiste,
    #[error(
        "hay una base cifrada sin configuración de bóveda; movela o borrala antes de crear una nueva"
    )]
    BdHuerfana,
    #[error("configuración de bóveda inválida: {0}")]
    BovedaInvalida(String),
    #[error("SQLCipher no está disponible en este build")]
    SinSqlcipher,
    #[error("parámetro SQL no soportado: {0}")]
    Parametro(String),
    #[error("tipo de columna no soportado: {0}")]
    TipoColumna(String),
    #[error("no se pudo leer o escribir la bóveda: {0}")]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Tauri(#[from] tauri::Error),
    #[error("no se pudo derivar la clave: {0}")]
    Kdf(String),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
    #[error(transparent)]
    Migracion(#[from] sqlx::migrate::MigrateError),
    #[error(transparent)]
    Sqlx(#[from] sqlx::Error),
}

impl Serialize for Error {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

/// Estado compartido de la app: `None` mientras la bóveda está bloqueada.
#[derive(Default)]
pub struct BaseDatos {
    pool: tokio::sync::RwLock<Option<SqlitePool>>,
}

impl BaseDatos {
    pub async fn pool(&self) -> Result<SqlitePool, Error> {
        self.pool.read().await.clone().ok_or(Error::Bloqueada)
    }

    async fn guardar(&self, pool: SqlitePool) {
        *self.pool.write().await = Some(pool);
    }

    async fn cerrar(&self) {
        let mut guard = self.pool.write().await;
        if let Some(pool) = guard.take() {
            pool.close().await;
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ConfigBoveda {
    version: u32,
    kdf: String,
    salt: String,
    m_cost: u32,
    t_cost: u32,
    p_cost: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct EstadoBoveda {
    pub existe: bool,
    pub desbloqueada: bool,
}

fn ruta_boveda(app: &AppHandle) -> Result<PathBuf, Error> {
    Ok(app.path().app_config_dir()?.join(ARCHIVO_BOVEDA))
}

fn ruta_bd(app: &AppHandle) -> Result<PathBuf, Error> {
    Ok(app.path().app_config_dir()?.join(ARCHIVO_BD))
}

fn es_base_plana(ruta: &Path) -> bool {
    use std::io::Read;
    let Ok(mut archivo) = std::fs::File::open(ruta) else {
        return false;
    };
    let mut cabecera = [0u8; 16];
    archivo
        .read_exact(&mut cabecera)
        .map(|_| &cabecera == b"SQLite format 3\0")
        .unwrap_or(false)
}

/// Aparta una base SQLite sin cifrar para no pisarla al crear la bóveda.
/// Devuelve la ruta del respaldo o `None` si no había base.
fn apartar_base_plana(ruta: &Path) -> Result<Option<PathBuf>, Error> {
    if !es_base_plana(ruta) {
        return Ok(None);
    }
    let marca = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let destino = ruta.with_file_name(format!("{ARCHIVO_BD}.sin-cifrar-{marca}"));
    std::fs::rename(ruta, &destino)?;
    for sufijo in ["-wal", "-shm"] {
        let origen = PathBuf::from(format!("{}{sufijo}", ruta.display()));
        if origen.exists() {
            let destino_lado = PathBuf::from(format!("{}{sufijo}", destino.display()));
            let _ = std::fs::rename(origen, destino_lado);
        }
    }
    Ok(Some(destino))
}

fn escribir_config(ruta: &Path, config: &ConfigBoveda) -> Result<(), Error> {
    let temporal = ruta.with_extension("json.tmp");
    std::fs::write(&temporal, serde_json::to_vec_pretty(config)?)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&temporal, std::fs::Permissions::from_mode(0o600))?;
    }
    std::fs::rename(&temporal, ruta)?;
    Ok(())
}

fn leer_config(ruta: &Path) -> Result<ConfigBoveda, Error> {
    let texto = std::fs::read_to_string(ruta).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            Error::BovedaNoExiste
        } else {
            Error::Io(e)
        }
    })?;
    let config: ConfigBoveda =
        serde_json::from_str(&texto).map_err(|e| Error::BovedaInvalida(e.to_string()))?;
    validar_config(&config)?;
    Ok(config)
}

fn validar_config(config: &ConfigBoveda) -> Result<(), Error> {
    if config.version != VERSION_BOVEDA {
        return Err(Error::BovedaInvalida(format!(
            "versión {} no soportada",
            config.version
        )));
    }
    if config.kdf != "argon2id" {
        return Err(Error::BovedaInvalida(format!(
            "KDF {} no soportado",
            config.kdf
        )));
    }
    let sal = BASE64
        .decode(&config.salt)
        .map_err(|e| Error::BovedaInvalida(format!("sal inválida: {e}")))?;
    if sal.len() < 16 {
        return Err(Error::BovedaInvalida("sal demasiado corta".into()));
    }
    if !(8_192..=1_048_576).contains(&config.m_cost)
        || !(1..=10).contains(&config.t_cost)
        || !(1..=8).contains(&config.p_cost)
    {
        return Err(Error::BovedaInvalida(
            "parámetros de Argon2id fuera de rango".into(),
        ));
    }
    Ok(())
}

pub(crate) fn derivar_clave(
    clave: &str,
    sal: &[u8],
    m_cost: u32,
    t_cost: u32,
    p_cost: u32,
) -> Result<Zeroizing<[u8; 32]>, Error> {
    let params =
        Params::new(m_cost, t_cost, p_cost, Some(32)).map_err(|e| Error::Kdf(e.to_string()))?;
    let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut destino = Zeroizing::new([0u8; 32]);
    argon
        .hash_password_into(clave.as_bytes(), sal, destino.as_mut())
        .map_err(|e| Error::Kdf(e.to_string()))?;
    Ok(destino)
}

fn clave_hex(clave: &[u8]) -> String {
    use std::fmt::Write;
    let mut texto = String::with_capacity(clave.len() * 2);
    for byte in clave {
        let _ = write!(texto, "{byte:02x}");
    }
    texto
}

/// Abre un pool SQLCipher. El `PRAGMA key` se aplica en cada conexión nueva,
/// antes que cualquier otra operación (sqlx garantiza ese orden).
pub async fn abrir_pool(ruta: &Path, clave: &[u8]) -> Result<SqlitePool, Error> {
    let opciones = SqliteConnectOptions::new()
        .filename(ruta)
        .create_if_missing(true)
        // SQLCipher espera la clave cruda como texto entre comillas:
        // PRAGMA key = "x'<64 hex>'";
        .pragma("key", format!("\"x'{}'\"", clave_hex(clave)))
        .journal_mode(SqliteJournalMode::Wal)
        .foreign_keys(true)
        .busy_timeout(Duration::from_secs(5));

    SqlitePoolOptions::new()
        .max_connections(1)
        .min_connections(1)
        .connect_with(opciones)
        .await
        .map_err(Error::from)
}

/// Confirma que el build enlazó SQLCipher y no SQLite plano.
pub async fn version_sqlcipher(pool: &SqlitePool) -> Result<Option<String>, Error> {
    Ok(sqlx::query_scalar::<_, String>("PRAGMA cipher_version")
        .fetch_optional(pool)
        .await?)
}

fn migrador() -> sqlx::migrate::Migrator {
    use std::borrow::Cow;
    let migraciones = MIGRACIONES
        .iter()
        .map(|(version, sql)| {
            sqlx::migrate::Migration::new(
                *version,
                Cow::Borrowed("esquema_gastar"),
                sqlx::migrate::MigrationType::Simple,
                Cow::Borrowed(*sql),
                false,
            )
        })
        .collect();
    sqlx::migrate::Migrator {
        migrations: Cow::Owned(migraciones),
        ignore_missing: false,
        locking: false,
        no_tx: false,
    }
}

/// Aplica las migraciones pendientes en orden. SQLx ejecuta cada archivo en
/// su propia transacción y lleva el registro en `_sqlx_migrations`.
pub async fn migrar(pool: &SqlitePool) -> Result<(), Error> {
    migrador().run(pool).await?;
    Ok(())
}

async fn abrir_y_migrar(ruta: &Path, clave: &[u8]) -> Result<SqlitePool, Error> {
    let pool = abrir_pool(ruta, clave).await.map_err(|e| match e {
        Error::Sqlx(_) | Error::Tauri(_) => Error::ClaveIncorrecta,
        otro => otro,
    })?;

    // Verifica la clave antes de migrar para no confundir un esquema viejo o
    // dañado con una contraseña incorrecta.
    if sqlx::query_scalar::<_, i64>("SELECT count(*) FROM sqlite_master")
        .fetch_one(&pool)
        .await
        .is_err()
    {
        pool.close().await;
        return Err(Error::ClaveIncorrecta);
    }

    if let Err(error) = migrar(&pool).await {
        pool.close().await;
        return Err(error);
    }
    Ok(pool)
}

/// Clona el `Arc` del estado sin retener el `State<'_>` a través de un await
/// (el compilador no puede probar que ese préstamo es `Send`).
fn boveda(app: &AppHandle) -> std::sync::Arc<BaseDatos> {
    std::sync::Arc::clone(app.state::<std::sync::Arc<BaseDatos>>().inner())
}

#[tauri::command]
pub async fn estado_boveda(app: AppHandle) -> Result<EstadoBoveda, Error> {
    let bd = boveda(&app);
    Ok(EstadoBoveda {
        existe: ruta_boveda(&app)?.exists(),
        desbloqueada: bd.pool.read().await.is_some(),
    })
}

#[tauri::command]
pub async fn crear_boveda(app: AppHandle, clave: String) -> Result<(), Error> {
    let bd = boveda(&app);
    if clave.chars().count() < LARGO_CLAVE_MINIMO {
        return Err(Error::ClaveCorta);
    }
    let ruta_config = ruta_boveda(&app)?;
    let ruta = ruta_bd(&app)?;
    if ruta_config.exists() {
        return Err(Error::BovedaExistente);
    }
    if let Some(dir) = ruta.parent() {
        std::fs::create_dir_all(dir)?;
    }

    match apartar_base_plana(&ruta)? {
        Some(respaldo) => eprintln!("GASTAR: base sin cifrar apartada en {}", respaldo.display()),
        None if ruta.exists() => return Err(Error::BdHuerfana),
        None => {}
    }

    let mut sal = [0u8; 16];
    {
        use argon2::password_hash::rand_core::{OsRng, RngCore};
        OsRng.fill_bytes(&mut sal);
    }
    let config = ConfigBoveda {
        version: VERSION_BOVEDA,
        kdf: "argon2id".into(),
        salt: BASE64.encode(sal),
        m_cost: M_COST,
        t_cost: T_COST,
        p_cost: P_COST,
    };
    let clave_derivada = derivar_clave(&clave, &sal, M_COST, T_COST, P_COST)?;

    escribir_config(&ruta_config, &config)?;

    let pool = match abrir_y_migrar(&ruta, clave_derivada.as_ref()).await {
        Ok(pool) => pool,
        Err(error) => {
            // La bóveda no llegó a quedar usable: no dejamos una configuración
            // huérfana que impida reintentar la creación.
            let _ = std::fs::remove_file(&ruta);
            let _ = std::fs::remove_file(&ruta_config);
            return Err(error);
        }
    };

    if version_sqlcipher(&pool).await?.is_none() {
        pool.close().await;
        let _ = std::fs::remove_file(&ruta);
        let _ = std::fs::remove_file(&ruta_config);
        return Err(Error::SinSqlcipher);
    }

    bd.guardar(pool).await;
    Ok(())
}

#[tauri::command]
pub async fn desbloquear(app: AppHandle, clave: String) -> Result<(), Error> {
    let bd = boveda(&app);
    let ruta_config = ruta_boveda(&app)?;
    let config = leer_config(&ruta_config)?;
    if bd.pool.read().await.is_some() {
        return Ok(());
    }

    let sal = BASE64
        .decode(&config.salt)
        .map_err(|e| Error::BovedaInvalida(format!("sal inválida: {e}")))?;
    let clave_derivada = derivar_clave(&clave, &sal, config.m_cost, config.t_cost, config.p_cost)?;

    let ruta = ruta_bd(&app)?;
    if !ruta.exists() {
        return Err(Error::BdNoExiste);
    }
    let pool = abrir_y_migrar(&ruta, clave_derivada.as_ref()).await?;
    bd.guardar(pool).await;
    Ok(())
}

#[tauri::command]
pub async fn bloquear(app: AppHandle) -> Result<(), Error> {
    boveda(&app).cerrar().await;
    Ok(())
}

fn enlazar<'a>(
    parametros: &[serde_json::Value],
    sql: &'a str,
) -> Result<Query<'a, Sqlite, SqliteArguments<'a>>, Error> {
    let mut consulta: Query<'a, Sqlite, SqliteArguments<'a>> = sqlx::query(sql);
    for valor in parametros {
        consulta = match valor {
            serde_json::Value::Null => consulta.bind(Option::<String>::None),
            serde_json::Value::Bool(bandera) => consulta.bind(i64::from(*bandera)),
            serde_json::Value::Number(numero) => {
                if let Some(entero) = numero.as_i64() {
                    consulta.bind(entero)
                } else if let Some(real) = numero.as_f64() {
                    consulta.bind(real)
                } else {
                    return Err(Error::Parametro("número fuera del rango soportado".into()));
                }
            }
            serde_json::Value::String(texto) => consulta.bind(texto.clone()),
            otro => {
                return Err(Error::Parametro(format!(
                    "se esperaba null, booleano, número o texto, llegó {otro}"
                )));
            }
        };
    }
    Ok(consulta)
}

fn fila_a_json(fila: &SqliteRow) -> Result<serde_json::Value, Error> {
    let mut objeto = serde_json::Map::new();
    for (indice, columna) in fila.columns().iter().enumerate() {
        let crudo = fila.try_get_raw(indice)?;
        let nulo = crudo.is_null();
        let tipo = crudo.type_info().name().to_string();
        let valor = if nulo {
            serde_json::Value::Null
        } else {
            match tipo.as_str() {
                "INTEGER" | "INTEGER64" => serde_json::Value::from(fila.try_get::<i64, _>(indice)?),
                "REAL" => serde_json::Value::from(fila.try_get::<f64, _>(indice)?),
                "TEXT" => serde_json::Value::from(fila.try_get::<String, _>(indice)?),
                // La app no usa BLOB; se expone como null en vez de romper.
                "BLOB" => serde_json::Value::Null,
                otro => return Err(Error::TipoColumna(otro.to_string())),
            }
        };
        objeto.insert(columna.name().to_string(), valor);
    }
    Ok(serde_json::Value::Object(objeto))
}

#[tauri::command]
pub async fn db_consultar(
    app: AppHandle,
    sql: String,
    params: Option<Vec<serde_json::Value>>,
) -> Result<Vec<serde_json::Value>, Error> {
    let bd = boveda(&app);
    let pool = bd.pool().await?;
    let parametros = params.unwrap_or_default();
    let consulta = enlazar(&parametros, &sql)?;
    let filas = consulta.fetch_all(&pool).await?;
    filas.iter().map(fila_a_json).collect()
}

#[tauri::command]
pub async fn db_ejecutar(
    app: AppHandle,
    sql: String,
    params: Option<Vec<serde_json::Value>>,
) -> Result<u64, Error> {
    let bd = boveda(&app);
    let pool = bd.pool().await?;
    let parametros = params.unwrap_or_default();
    let consulta = enlazar(&parametros, &sql)?;
    Ok(consulta.execute(&pool).await?.rows_affected())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn sqlcipher_exige_la_clave_correcta() {
        let dir = tempfile::tempdir().expect("dir temporal");
        let ruta = dir.path().join(ARCHIVO_BD);
        let clave = [7u8; 32];

        let pool = abrir_pool(&ruta, &clave).await.expect("abrir cifrada");
        assert!(
            version_sqlcipher(&pool).await.expect("versión").is_some(),
            "el build debe enlazar SQLCipher"
        );
        sqlx::query("CREATE TABLE prueba (n INTEGER NOT NULL)")
            .execute(&pool)
            .await
            .expect("crear tabla");
        sqlx::query("INSERT INTO prueba (n) VALUES (42)")
            .execute(&pool)
            .await
            .expect("insertar");
        pool.close().await;

        let bytes = std::fs::read(&ruta).expect("leer archivo");
        assert_ne!(
            &bytes[..16],
            b"SQLite format 3\0",
            "el archivo no debe tener la cabecera plana de SQLite"
        );

        if let Ok(mal) = abrir_pool(&ruta, &[8u8; 32]).await {
            assert!(
                sqlx::query("SELECT n FROM prueba")
                    .fetch_optional(&mal)
                    .await
                    .is_err(),
                "con clave incorrecta no se puede leer"
            );
            mal.close().await;
        }

        let bien = abrir_pool(&ruta, &clave).await.expect("reabrir");
        let n: i64 = sqlx::query_scalar("SELECT n FROM prueba")
            .fetch_one(&bien)
            .await
            .expect("leer con clave correcta");
        assert_eq!(n, 42);
        bien.close().await;
    }

    #[tokio::test]
    async fn migrar_crea_el_esquema_en_una_base_cifrada() {
        let dir = tempfile::tempdir().expect("dir temporal");
        let ruta = dir.path().join(ARCHIVO_BD);
        let clave = [3u8; 32];

        let pool = abrir_y_migrar(&ruta, &clave).await.expect("crear y migrar");
        let tablas: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM sqlite_master
             WHERE type = 'table'
               AND name IN ('libros', 'cuentas', 'asientos', 'monedas')",
        )
        .fetch_one(&pool)
        .await
        .expect("contar tablas");
        assert_eq!(tablas, 4);
        let monedas: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM monedas")
            .fetch_one(&pool)
            .await
            .expect("contar monedas");
        assert_eq!(monedas, 3);
        pool.close().await;

        // Reabrir vuelve a correr el migrador sin duplicar migraciones.
        let pool = abrir_y_migrar(&ruta, &clave).await.expect("reabrir");
        let versiones: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations")
            .fetch_one(&pool)
            .await
            .expect("contar migraciones");
        assert_eq!(versiones, 3);
        pool.close().await;

        assert!(matches!(
            abrir_y_migrar(&ruta, &[4u8; 32]).await,
            Err(Error::ClaveIncorrecta)
        ));
    }

    #[tokio::test]
    async fn los_placeholders_posicionales_funcionan() {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("sqlite en memoria");
        sqlx::query("CREATE TABLE prueba (n INTEGER NOT NULL, s TEXT NOT NULL)")
            .execute(&pool)
            .await
            .expect("crear tabla");

        let params = vec![serde_json::json!(7), serde_json::json!("hola")];
        enlazar(&params, "INSERT INTO prueba (n, s) VALUES ($1, $2)")
            .expect("consulta")
            .execute(&pool)
            .await
            .expect("insertar");

        let filas = enlazar(
            &[serde_json::json!(7)],
            "SELECT n, s FROM prueba WHERE n = $1",
        )
        .expect("consulta")
        .fetch_all(&pool)
        .await
        .expect("seleccionar");
        assert_eq!(filas.len(), 1);
        let fila = fila_a_json(&filas[0]).expect("json");
        assert_eq!(fila["n"], 7);
        assert_eq!(fila["s"], "hola");
    }

    #[tokio::test]
    async fn un_monto_como_texto_respeta_la_afinidad_entera() {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("sqlite en memoria");
        sqlx::query(
            "CREATE TABLE dinero (
                monto INTEGER NOT NULL
                    CHECK (typeof(monto) = 'integer' AND monto > 0)
            )",
        )
        .execute(&pool)
        .await
        .expect("crear tabla");

        // El frontend manda los montos como string para evitar f64; SQLite los
        // convierte por afinidad y el CHECK de enteros debe pasar.
        enlazar(
            &[serde_json::json!("1500")],
            "INSERT INTO dinero (monto) VALUES ($1)",
        )
        .expect("consulta")
        .execute(&pool)
        .await
        .expect("insertar monto");

        let monto: i64 = sqlx::query_scalar("SELECT monto FROM dinero")
            .fetch_one(&pool)
            .await
            .expect("leer");
        assert_eq!(monto, 1500);
    }

    #[test]
    fn la_configuracion_solo_guarda_sal_y_parametros() {
        let dir = tempfile::tempdir().expect("dir temporal");
        let ruta = dir.path().join(ARCHIVO_BOVEDA);
        let config = ConfigBoveda {
            version: VERSION_BOVEDA,
            kdf: "argon2id".into(),
            salt: BASE64.encode([9u8; 16]),
            m_cost: M_COST,
            t_cost: T_COST,
            p_cost: P_COST,
        };
        escribir_config(&ruta, &config).expect("escribir config");

        let texto = std::fs::read_to_string(&ruta).expect("leer config");
        let json: serde_json::Value = serde_json::from_str(&texto).expect("json");
        let objeto = json.as_object().expect("objeto");
        assert_eq!(objeto.len(), 6, "no debe haber campos extra");
        assert!(!texto.contains("clave"));
        assert!(!texto.contains("password"));

        let leida = leer_config(&ruta).expect("leer config");
        assert_eq!(leida.salt, config.salt);
        assert_eq!(leida.m_cost, M_COST);
    }

    #[test]
    fn aparta_una_base_plana_sin_borrarla() {
        let dir = tempfile::tempdir().expect("dir temporal");
        let ruta = dir.path().join(ARCHIVO_BD);
        std::fs::write(&ruta, b"SQLite format 3\0resto").expect("escribir base");

        let respaldo = apartar_base_plana(&ruta)
            .expect("apartar")
            .expect("debe moverla");
        assert!(!ruta.exists());
        assert!(respaldo.exists());
        assert_eq!(
            &std::fs::read(&respaldo).expect("leer respaldo")[..16],
            b"SQLite format 3\0"
        );
    }

    #[test]
    fn derivar_clave_es_determinista_y_depende_de_la_sal() {
        let a = derivar_clave("correcta", b"0123456789abcdef", M_COST, T_COST, P_COST)
            .expect("derivar");
        let b = derivar_clave("correcta", b"0123456789abcdef", M_COST, T_COST, P_COST)
            .expect("derivar");
        let c = derivar_clave("correcta", b"fedcba9876543210", M_COST, T_COST, P_COST)
            .expect("derivar");
        assert_eq!(a.as_ref(), b.as_ref());
        assert_ne!(a.as_ref(), c.as_ref());
    }
}
