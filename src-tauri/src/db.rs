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
const ARCHIVO_BOVEDA_NUEVA: &str = "boveda.json.nuevo";
const ARCHIVO_BOVEDA_VIEJA: &str = "boveda.json.viejo";
const ARCHIVO_BD: &str = "gastar.db";
/// Nombre alterno para el cambio de contraseña. Se alterna entre ambos para
/// que el rekey nunca pise la base activa.
const ARCHIVO_BD_REKEY: &str = "gastar.db.rekey";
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
    #[error("la contraseña nueva debe ser distinta de la actual")]
    ClaveIgual,
    #[error("la base re-exportada no pasó la verificación: {0}")]
    Verificacion(String),
    #[error("no se pudo restaurar la bóveda anterior: {0}")]
    Restauracion(String),
    #[error("consulta SQL no permitida: {0}")]
    SqlNoPermitido(String),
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
    /// Serializa crear/desbloquear/cambiar/bloquear: el chequeo de `pool` y su
    /// reemplazo no pueden intercalarse con otra invocación.
    operacion: tokio::sync::Mutex<()>,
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

fn bd_por_defecto() -> String {
    ARCHIVO_BD.to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ConfigBoveda {
    version: u32,
    kdf: String,
    salt: String,
    m_cost: u32,
    t_cost: u32,
    p_cost: u32,
    /// Base activa. Ausente en boveda.json de v0.2.1: se asume `gastar.db`.
    #[serde(default = "bd_por_defecto")]
    db: String,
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

fn ruta_bd_config(app: &AppHandle, config: &ConfigBoveda) -> Result<PathBuf, Error> {
    Ok(app.path().app_config_dir()?.join(&config.db))
}

fn ruta_hermana(ruta: &Path, nombre: &str) -> PathBuf {
    ruta.with_file_name(nombre)
}

/// Recupera la configuración si un cambio de clave quedó a mitad de camino.
/// En Unix el rename de `boveda.json` es atómico; en Windows usamos un respaldo.
fn recuperar_config(ruta: &Path) -> Result<(), Error> {
    let vieja = ruta_hermana(ruta, ARCHIVO_BOVEDA_VIEJA);
    let nueva = ruta_hermana(ruta, ARCHIVO_BOVEDA_NUEVA);
    if !ruta.exists() && vieja.exists() {
        std::fs::rename(&vieja, ruta)?;
    }
    if nueva.exists() {
        let _ = std::fs::remove_file(nueva);
    }
    Ok(())
}

/// Borra una base y sus archivos WAL/SHM. Se usa solo sobre bases que ya no
/// son la activa.
fn limpiar_bd(ruta: &Path) {
    for sufijo in ["", "-wal", "-shm"] {
        let mut nombre = ruta.as_os_str().to_os_string();
        nombre.push(sufijo);
        let _ = std::fs::remove_file(PathBuf::from(nombre));
    }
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
    let nombre = ruta
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(ARCHIVO_BOVEDA);
    let temporal = ruta.with_file_name(format!("{nombre}.tmp"));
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
    if config.db != ARCHIVO_BD && config.db != ARCHIVO_BD_REKEY {
        return Err(Error::BovedaInvalida(format!(
            "nombre de base inválido: {}",
            config.db
        )));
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

fn clave_hex(clave: &[u8]) -> Zeroizing<String> {
    use std::fmt::Write;
    let mut texto = Zeroizing::new(String::with_capacity(clave.len() * 2));
    for byte in clave {
        let _ = write!(&mut *texto, "{byte:02x}");
    }
    texto
}

/// Valor del `PRAGMA key`. Se construye sobre una copia `Zeroizing` para que
/// la clave en hexadecimal no quede en el heap sin limpiar.
fn clave_pragma(clave: &[u8]) -> Zeroizing<String> {
    use std::fmt::Write;
    let mut texto = Zeroizing::new(String::with_capacity(clave.len() * 2 + 5));
    let _ = write!(&mut *texto, "\"x'{}'\"", clave_hex(clave).as_str());
    texto
}

/// Abre un pool SQLCipher. El `PRAGMA key` se aplica en cada conexión nueva,
/// antes que cualquier otra operación (sqlx garantiza ese orden).
pub async fn abrir_pool(ruta: &Path, clave: &[u8]) -> Result<SqlitePool, Error> {
    // sqlx exige un valor 'static: la copia que conserva el pool se construye
    // desde la versión zeroizada, que se limpia al salir de esta función.
    let pragma = String::from(clave_pragma(clave).as_str());
    let opciones = SqliteConnectOptions::new()
        .filename(ruta)
        .create_if_missing(true)
        // SQLCipher espera la clave cruda como texto entre comillas:
        // PRAGMA key = "x'<64 hex>'";
        .pragma("key", pragma)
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

fn limpiar_temporales(app: &AppHandle, config: &ConfigBoveda) -> Result<(), Error> {
    let dir = app.path().app_config_dir()?;
    let alterno = if config.db == ARCHIVO_BD {
        ARCHIVO_BD_REKEY
    } else {
        ARCHIVO_BD
    };
    limpiar_bd(&dir.join(alterno));
    let _ = std::fs::remove_file(dir.join(ARCHIVO_BOVEDA_NUEVA));
    let _ = std::fs::remove_file(dir.join(ARCHIVO_BOVEDA_VIEJA));
    Ok(())
}

#[tauri::command]
pub async fn estado_boveda(app: AppHandle) -> Result<EstadoBoveda, Error> {
    let bd = boveda(&app);
    let ruta_config = ruta_boveda(&app)?;
    recuperar_config(&ruta_config)?;
    Ok(EstadoBoveda {
        existe: ruta_config.exists(),
        desbloqueada: bd.pool.read().await.is_some(),
    })
}

#[tauri::command]
pub async fn crear_boveda(app: AppHandle, clave: String) -> Result<(), Error> {
    let bd = boveda(&app);
    let _guard = bd.operacion.lock().await;
    let clave = Zeroizing::new(clave);
    if clave.chars().count() < LARGO_CLAVE_MINIMO {
        return Err(Error::ClaveCorta);
    }
    let ruta_config = ruta_boveda(&app)?;
    let ruta = ruta_bd(&app)?;
    recuperar_config(&ruta_config)?;
    if ruta_config.exists() {
        return Err(Error::BovedaExistente);
    }
    if let Some(dir) = ruta.parent() {
        std::fs::create_dir_all(dir)?;
    }

    // Limpieza de restos de un intento fallido de cambio de clave.
    limpiar_bd(&ruta.with_file_name(ARCHIVO_BD_REKEY));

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
        db: ARCHIVO_BD.into(),
    };
    let clave_derivada = derivar_clave(clave.as_str(), &sal, M_COST, T_COST, P_COST)?;

    // La base se crea, migra y verifica ANTES de escribir boveda.json. Si el
    // proceso muere en esa ventana no queda una configuración huérfana que
    // impida crear la bóveda en el próximo arranque.
    let pool = match abrir_y_migrar(&ruta, clave_derivada.as_ref()).await {
        Ok(pool) => pool,
        Err(error) => {
            limpiar_bd(&ruta);
            return Err(error);
        }
    };
    let version = match version_sqlcipher(&pool).await {
        Ok(version) => version,
        Err(error) => {
            pool.close().await;
            limpiar_bd(&ruta);
            return Err(error);
        }
    };
    if version.is_none() {
        pool.close().await;
        limpiar_bd(&ruta);
        return Err(Error::SinSqlcipher);
    }
    if let Err(error) = escribir_config(&ruta_config, &config) {
        pool.close().await;
        limpiar_bd(&ruta);
        return Err(error);
    }

    bd.guardar(pool).await;
    limpiar_temporales(&app, &config)?;
    Ok(())
}

#[tauri::command]
pub async fn desbloquear(app: AppHandle, clave: String) -> Result<(), Error> {
    let bd = boveda(&app);
    let _guard = bd.operacion.lock().await;
    let clave = Zeroizing::new(clave);
    let ruta_config = ruta_boveda(&app)?;
    recuperar_config(&ruta_config)?;
    let config = leer_config(&ruta_config)?;
    if bd.pool.read().await.is_some() {
        return Ok(());
    }

    let sal = BASE64
        .decode(&config.salt)
        .map_err(|e| Error::BovedaInvalida(format!("sal inválida: {e}")))?;
    let clave_derivada = derivar_clave(
        clave.as_str(),
        &sal,
        config.m_cost,
        config.t_cost,
        config.p_cost,
    )?;

    let ruta = ruta_bd_config(&app, &config)?;
    if !ruta.exists() {
        return Err(Error::BdNoExiste);
    }
    let pool = abrir_y_migrar(&ruta, clave_derivada.as_ref()).await?;
    bd.guardar(pool).await;
    limpiar_temporales(&app, &config)?;
    Ok(())
}

fn escapar_sql(texto: &str) -> String {
    texto.replace('\'', "''")
}

/// Copia la base activa a `destino` cifrada con `clave`, usando la conexión
/// abierta (así incluye el estado actual de WAL).
async fn exportar_base(pool: &SqlitePool, destino: &Path, clave: &[u8]) -> Result<(), Error> {
    let mut conexion = pool.acquire().await?;
    let hex = clave_hex(clave);
    // El string contiene la clave en hexadecimal: se limpia al salir.
    let attach = Zeroizing::new(format!(
        "ATTACH DATABASE '{}' AS rekey KEY \"x'{}'\"",
        escapar_sql(&destino.to_string_lossy()),
        hex.as_str()
    ));
    sqlx::query(&*attach).execute(&mut *conexion).await?;
    let exportacion = sqlx::query("SELECT sqlcipher_export('rekey')")
        .execute(&mut *conexion)
        .await;
    let _ = sqlx::query("DETACH DATABASE rekey")
        .execute(&mut *conexion)
        .await;
    exportacion?;
    Ok(())
}

async fn resumen_bd(pool: &SqlitePool) -> Result<Vec<i64>, Error> {
    let mut resumen = Vec::new();
    for sql in [
        "SELECT COUNT(*) FROM sqlite_master",
        "SELECT COUNT(*) FROM sqlite_master WHERE type IN ('trigger', 'view', 'index')",
        "SELECT COUNT(*) FROM monedas",
        "SELECT COUNT(*) FROM libros",
        "SELECT COUNT(*) FROM cuentas",
        "SELECT COUNT(*) FROM asientos",
    ] {
        resumen.push(sqlx::query_scalar::<_, i64>(sql).fetch_one(pool).await?);
    }
    Ok(resumen)
}

async fn verificar_copia(actual: &SqlitePool, ruta: &Path, clave: &[u8]) -> Result<(), Error> {
    let copia = abrir_pool(ruta, clave).await?;
    let resultado = async {
        let integridad: String = sqlx::query_scalar("PRAGMA integrity_check")
            .fetch_one(&copia)
            .await?;
        if integridad != "ok" {
            return Err(Error::Verificacion(format!(
                "integrity_check devolvió {integridad}"
            )));
        }
        let antes = resumen_bd(actual).await?;
        let despues = resumen_bd(&copia).await?;
        if antes != despues {
            return Err(Error::Verificacion(format!(
                "los conteos no coinciden: origen {antes:?}, copia {despues:?}"
            )));
        }
        Ok(())
    }
    .await;
    copia.close().await;
    resultado
}

#[cfg(unix)]
fn activar_config(nueva: &Path, activa: &Path) -> Result<(), Error> {
    std::fs::rename(nueva, activa)?;
    Ok(())
}

/// En Windows no se puede renombrar sobre un archivo existente. Se aparta la
/// configuración vieja y, si el proceso muere en el medio, `recuperar_config`
/// la restaura al arrancar.
#[cfg(windows)]
fn activar_config(nueva: &Path, activa: &Path) -> Result<(), Error> {
    let vieja = ruta_hermana(activa, ARCHIVO_BOVEDA_VIEJA);
    if activa.exists() {
        let _ = std::fs::remove_file(&vieja);
        std::fs::rename(activa, &vieja)?;
    }
    std::fs::rename(nueva, activa)?;
    Ok(())
}

/// Reinstala la configuración anterior. En Windows `activar_config` ya movió
/// el archivo original a `.viejo`: hay que quitar los temporales para que un
/// próximo arranque no restaure una configuración que acabamos de rechazar.
fn restaurar_config(ruta: &Path, config: &ConfigBoveda) -> Result<(), Error> {
    #[cfg(windows)]
    let _ = std::fs::remove_file(ruta);
    escribir_config(ruta, config)?;
    let _ = std::fs::remove_file(ruta_hermana(ruta, ARCHIVO_BOVEDA_NUEVA));
    let _ = std::fs::remove_file(ruta_hermana(ruta, ARCHIVO_BOVEDA_VIEJA));
    Ok(())
}

/// Rollback del punto de commit del rekey: solo se descarta la base nueva
/// después de haber restaurado la vieja con éxito.
async fn restaurar_boveda(
    dir: &Path,
    bd: &BaseDatos,
    config_vieja: &ConfigBoveda,
    clave_actual: &Zeroizing<[u8; 32]>,
    ruta_bd_vieja: &Path,
    ruta_bd_nueva: &Path,
) -> Result<(), Error> {
    restaurar_config(&dir.join(ARCHIVO_BOVEDA), config_vieja)?;
    let vieja = abrir_y_migrar(ruta_bd_vieja, clave_actual.as_ref()).await?;
    bd.guardar(vieja).await;
    limpiar_bd(ruta_bd_nueva);
    Ok(())
}

/// Cambia la contraseña maestra re-exportando la base a un archivo nuevo.
/// La base vieja y la configuración vieja se conservan hasta que la nueva
/// copia está verificada y abierta.
pub(crate) async fn cambiar_clave_en(
    dir: &Path,
    bd: &BaseDatos,
    actual: &str,
    nueva: &str,
) -> Result<(), Error> {
    let _guard = bd.operacion.lock().await;
    let actual = Zeroizing::new(actual.to_string());
    let nueva = Zeroizing::new(nueva.to_string());
    if nueva.chars().count() < LARGO_CLAVE_MINIMO {
        return Err(Error::ClaveCorta);
    }
    if actual == nueva {
        return Err(Error::ClaveIgual);
    }
    if bd.pool.read().await.is_none() {
        return Err(Error::Bloqueada);
    }

    let ruta_config = dir.join(ARCHIVO_BOVEDA);
    recuperar_config(&ruta_config)?;
    let config_vieja = leer_config(&ruta_config)?;
    let ruta_bd_vieja = dir.join(&config_vieja.db);

    // Verificar la contraseña actual contra la base activa.
    let sal_vieja = BASE64
        .decode(&config_vieja.salt)
        .map_err(|e| Error::BovedaInvalida(format!("sal inválida: {e}")))?;
    let clave_actual = derivar_clave(
        actual.as_str(),
        &sal_vieja,
        config_vieja.m_cost,
        config_vieja.t_cost,
        config_vieja.p_cost,
    )?;
    let prueba = abrir_pool(&ruta_bd_vieja, clave_actual.as_ref())
        .await
        .map_err(|_| Error::ClaveIncorrecta)?;
    if sqlx::query_scalar::<_, i64>("SELECT count(*) FROM sqlite_master")
        .fetch_one(&prueba)
        .await
        .is_err()
    {
        prueba.close().await;
        return Err(Error::ClaveIncorrecta);
    }
    prueba.close().await;

    let nombre_nueva = if config_vieja.db == ARCHIVO_BD {
        ARCHIVO_BD_REKEY
    } else {
        ARCHIVO_BD
    };
    let ruta_bd_nueva = dir.join(nombre_nueva);
    limpiar_bd(&ruta_bd_nueva);

    let mut sal_nueva = [0u8; 16];
    {
        use argon2::password_hash::rand_core::{OsRng, RngCore};
        OsRng.fill_bytes(&mut sal_nueva);
    }
    let clave_nueva = derivar_clave(nueva.as_str(), &sal_nueva, M_COST, T_COST, P_COST)?;
    let config_nueva = ConfigBoveda {
        version: VERSION_BOVEDA,
        kdf: "argon2id".into(),
        salt: BASE64.encode(sal_nueva),
        m_cost: M_COST,
        t_cost: T_COST,
        p_cost: P_COST,
        db: nombre_nueva.into(),
    };

    let pool = bd.pool().await?;
    if let Err(error) = exportar_base(&pool, &ruta_bd_nueva, clave_nueva.as_ref()).await {
        limpiar_bd(&ruta_bd_nueva);
        return Err(error);
    }
    if let Err(error) = verificar_copia(&pool, &ruta_bd_nueva, clave_nueva.as_ref()).await {
        limpiar_bd(&ruta_bd_nueva);
        return Err(error);
    }
    drop(pool);

    let ruta_config_nueva = dir.join(ARCHIVO_BOVEDA_NUEVA);
    escribir_config(&ruta_config_nueva, &config_nueva)?;

    // Punto de commit: a partir de acá manda la configuración nueva.
    bd.cerrar().await;
    if let Err(error) = activar_config(&ruta_config_nueva, &ruta_config) {
        if let Err(restauracion) = restaurar_boveda(
            dir,
            bd,
            &config_vieja,
            &clave_actual,
            &ruta_bd_vieja,
            &ruta_bd_nueva,
        )
        .await
        {
            return Err(Error::Restauracion(format!(
                "error original: {error}; restauración: {restauracion}"
            )));
        }
        return Err(error);
    }

    match abrir_y_migrar(&ruta_bd_nueva, clave_nueva.as_ref()).await {
        Ok(pool) => bd.guardar(pool).await,
        Err(error) => {
            // Rollback: restaurar la configuración y la base anteriores. Si
            // falla, conservamos la base nueva para no perder el acceso.
            if let Err(restauracion) = restaurar_boveda(
                dir,
                bd,
                &config_vieja,
                &clave_actual,
                &ruta_bd_vieja,
                &ruta_bd_nueva,
            )
            .await
            {
                return Err(Error::Restauracion(format!(
                    "error original: {error}; restauración: {restauracion}"
                )));
            }
            return Err(error);
        }
    }

    limpiar_bd(&ruta_bd_vieja);
    let _ = std::fs::remove_file(dir.join(ARCHIVO_BOVEDA_NUEVA));
    let _ = std::fs::remove_file(dir.join(ARCHIVO_BOVEDA_VIEJA));
    Ok(())
}

#[tauri::command]
pub async fn cambiar_clave(app: AppHandle, actual: String, nueva: String) -> Result<(), Error> {
    let bd = boveda(&app);
    let dir = app.path().app_config_dir()?;
    cambiar_clave_en(&dir, &bd, &actual, &nueva).await
}

#[tauri::command]
pub async fn bloquear(app: AppHandle) -> Result<(), Error> {
    let bd = boveda(&app);
    let _guard = bd.operacion.lock().await;
    bd.cerrar().await;
    Ok(())
}

/// Sentencias que la app nunca emite por `db_consultar`/`db_ejecutar` y que,
/// si un XSS llegara a invocarlas, permitirían escapar del modelo de datos
/// (ATTACH a un archivo plano, VACUUM INTO, DDL o PRAGMA).
const SQL_PROHIBIDO: &[&str] = &[
    "ATTACH", "DETACH", "PRAGMA", "VACUUM", "CREATE", "DROP", "ALTER", "REINDEX", "ANALYZE",
];

fn palabras_sql(sql: &str) -> impl Iterator<Item = &str> {
    sql.split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
}

fn contiene_alguna(sql: &str, lista: &[&str]) -> bool {
    palabras_sql(sql).any(|palabra| {
        lista
            .iter()
            .any(|prohibida| palabra.eq_ignore_ascii_case(prohibida))
    })
}

/// Primera palabra real de la sentencia, salteando comentarios iniciales.
fn primera_palabra(sql: &str) -> String {
    let mut resto = sql.trim_start();
    loop {
        if let Some(sin_linea) = resto.strip_prefix("--") {
            resto = sin_linea
                .split_once('\n')
                .map_or("", |(_, despues)| despues)
                .trim_start();
        } else if let Some(sin_bloque) = resto.strip_prefix("/*") {
            resto = sin_bloque
                .split_once("*/")
                .map_or("", |(_, despues)| despues)
                .trim_start();
        } else {
            break;
        }
    }
    resto
        .split(|c: char| !c.is_ascii_alphabetic())
        .next()
        .unwrap_or("")
        .to_ascii_uppercase()
}

fn una_sola_sentencia(sql: &str) -> Result<(), Error> {
    let cuerpo = sql.trim();
    let sin_final = cuerpo.strip_suffix(';').unwrap_or(cuerpo).trim();
    if sin_final.contains(';') {
        return Err(Error::SqlNoPermitido(
            "solo se permite una sentencia por invocación".into(),
        ));
    }
    Ok(())
}

fn validar_lectura(sql: &str) -> Result<(), Error> {
    una_sola_sentencia(sql)?;
    let primera = primera_palabra(sql);
    if primera != "SELECT" && primera != "WITH" {
        return Err(Error::SqlNoPermitido(format!(
            "se esperaba SELECT o WITH, llegó {primera}"
        )));
    }
    if contiene_alguna(sql, SQL_PROHIBIDO)
        || contiene_alguna(sql, &["INSERT", "UPDATE", "DELETE"])
    {
        return Err(Error::SqlNoPermitido(
            "db_consultar solo permite lecturas".into(),
        ));
    }
    Ok(())
}

fn validar_escritura(sql: &str) -> Result<(), Error> {
    una_sola_sentencia(sql)?;
    let primera = primera_palabra(sql);
    if !matches!(primera.as_str(), "INSERT" | "UPDATE" | "DELETE" | "WITH") {
        return Err(Error::SqlNoPermitido(format!(
            "se esperaba INSERT, UPDATE, DELETE o WITH, llegó {primera}"
        )));
    }
    if contiene_alguna(sql, SQL_PROHIBIDO) {
        return Err(Error::SqlNoPermitido(
            "db_ejecutar no permite DDL, PRAGMA ni ATTACH".into(),
        ));
    }
    if primera == "WITH" && !contiene_alguna(sql, &["INSERT", "UPDATE", "DELETE"]) {
        return Err(Error::SqlNoPermitido(
            "un WITH de escritura debe contener INSERT, UPDATE o DELETE".into(),
        ));
    }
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
    validar_lectura(&sql)?;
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
    validar_escritura(&sql)?;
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

    #[tokio::test]
    async fn exportar_a_clave_nueva_conserva_datos_y_esquema() {
        let dir = tempfile::tempdir().expect("dir temporal");
        let origen = dir.path().join(ARCHIVO_BD);
        let destino = dir.path().join(ARCHIVO_BD_REKEY);
        let clave_vieja = [1u8; 32];
        let clave_nueva = [2u8; 32];

        let pool = abrir_y_migrar(&origen, &clave_vieja).await.expect("origen");
        sqlx::query("INSERT INTO libros (id, nombre, moneda) VALUES (?, ?, ?)")
            .bind("11111111-1111-4111-8111-111111111111")
            .bind("Casa")
            .bind("ARS")
            .execute(&pool)
            .await
            .expect("libro");
        sqlx::query(
            "INSERT INTO cuentas (id, libro_id, tipo, nombre, protegida)
             VALUES (?, ?, 'activo', 'Efectivo', 0)",
        )
        .bind("22222222-2222-4222-8222-222222222222")
        .bind("11111111-1111-4111-8111-111111111111")
        .execute(&pool)
        .await
        .expect("cuenta");

        exportar_base(&pool, &destino, &clave_nueva)
            .await
            .expect("exportar");
        verificar_copia(&pool, &destino, &clave_nueva)
            .await
            .expect("verificar copia");

        let copia = abrir_pool(&destino, &clave_nueva)
            .await
            .expect("abrir copia");
        let nombre: String = sqlx::query_scalar("SELECT nombre FROM libros")
            .fetch_one(&copia)
            .await
            .expect("leer libro");
        assert_eq!(nombre, "Casa");
        let cuentas: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM cuentas")
            .fetch_one(&copia)
            .await
            .expect("contar cuentas");
        assert_eq!(cuentas, 1);
        copia.close().await;

        if let Ok(con_vieja) = abrir_pool(&destino, &clave_vieja).await {
            assert!(
                sqlx::query_scalar::<_, i64>("SELECT count(*) FROM sqlite_master")
                    .fetch_one(&con_vieja)
                    .await
                    .is_err(),
                "la clave vieja no debe abrir la copia"
            );
            con_vieja.close().await;
        }

        pool.close().await;
    }

    #[tokio::test]
    async fn cambiar_clave_reexporta_y_alterna_la_base() {
        let dir = tempfile::tempdir().expect("dir temporal");
        let ruta_config = dir.path().join(ARCHIVO_BOVEDA);
        let ruta_bd = dir.path().join(ARCHIVO_BD);
        let clave_actual = "clave-actual-123";
        let clave_nueva = "clave-nueva-456";
        let clave_tercera = "clave-tercera-789";

        let sal = [4u8; 16];
        let clave = derivar_clave(clave_actual, &sal, M_COST, T_COST, P_COST).expect("derivar");
        let config = ConfigBoveda {
            version: VERSION_BOVEDA,
            kdf: "argon2id".into(),
            salt: BASE64.encode(sal),
            m_cost: M_COST,
            t_cost: T_COST,
            p_cost: P_COST,
            db: ARCHIVO_BD.into(),
        };
        escribir_config(&ruta_config, &config).expect("config");
        let pool = abrir_y_migrar(&ruta_bd, clave.as_ref())
            .await
            .expect("base");
        sqlx::query("INSERT INTO libros (id, nombre, moneda) VALUES (?, ?, ?)")
            .bind("11111111-1111-4111-8111-111111111111")
            .bind("Casa")
            .bind("ARS")
            .execute(&pool)
            .await
            .expect("libro");

        let bd = BaseDatos::default();
        bd.guardar(pool).await;

        cambiar_clave_en(dir.path(), &bd, clave_actual, clave_nueva)
            .await
            .expect("primer cambio");
        let config_1 = leer_config(&ruta_config).expect("config 1");
        assert_eq!(config_1.db, ARCHIVO_BD_REKEY);
        assert!(!ruta_bd.exists(), "la base vieja se elimina");
        assert!(dir.path().join(ARCHIVO_BD_REKEY).exists());

        let pool_1 = bd.pool().await.expect("pool nuevo");
        let nombre: String = sqlx::query_scalar("SELECT nombre FROM libros")
            .fetch_one(&pool_1)
            .await
            .expect("leer libro");
        assert_eq!(nombre, "Casa");
        drop(pool_1);

        let error = cambiar_clave_en(dir.path(), &bd, "incorrecta", "otra-clave-000")
            .await
            .expect_err("clave actual incorrecta");
        assert!(matches!(error, Error::ClaveIncorrecta));
        assert_eq!(
            leer_config(&ruta_config).expect("config intacta").db,
            ARCHIVO_BD_REKEY
        );

        cambiar_clave_en(dir.path(), &bd, clave_nueva, clave_tercera)
            .await
            .expect("segundo cambio");
        let config_2 = leer_config(&ruta_config).expect("config 2");
        assert_eq!(config_2.db, ARCHIVO_BD);
        assert!(!dir.path().join(ARCHIVO_BD_REKEY).exists());
        assert!(ruta_bd.exists());

        let sal_2 = BASE64.decode(&config_2.salt).expect("sal");
        let clave_2 = derivar_clave(
            clave_tercera,
            &sal_2,
            config_2.m_cost,
            config_2.t_cost,
            config_2.p_cost,
        )
        .expect("derivar final");
        let comprobacion = abrir_pool(&ruta_bd, clave_2.as_ref())
            .await
            .expect("abrir con clave final");
        let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM libros")
            .fetch_one(&comprobacion)
            .await
            .expect("contar libros");
        assert_eq!(total, 1);
        comprobacion.close().await;

        bd.cerrar().await;
    }

    #[test]
    fn restaurar_config_limpia_los_temporales_del_rekey() {
        let dir = tempfile::tempdir().expect("dir temporal");
        let ruta = dir.path().join(ARCHIVO_BOVEDA);
        let vieja = ConfigBoveda {
            version: VERSION_BOVEDA,
            kdf: "argon2id".into(),
            salt: BASE64.encode([1u8; 16]),
            m_cost: M_COST,
            t_cost: T_COST,
            p_cost: P_COST,
            db: ARCHIVO_BD.into(),
        };
        let nueva = ConfigBoveda {
            db: ARCHIVO_BD_REKEY.into(),
            ..vieja.clone()
        };
        escribir_config(&ruta, &nueva).expect("config nueva");
        std::fs::write(ruta.with_file_name(ARCHIVO_BOVEDA_VIEJA), "vieja").expect("vieja");
        std::fs::write(ruta.with_file_name(ARCHIVO_BOVEDA_NUEVA), "nueva").expect("nueva");

        restaurar_config(&ruta, &vieja).expect("restaurar");

        assert_eq!(leer_config(&ruta).expect("config").db, vieja.db);
        assert!(!ruta.with_file_name(ARCHIVO_BOVEDA_VIEJA).exists());
        assert!(!ruta.with_file_name(ARCHIVO_BOVEDA_NUEVA).exists());
    }

    #[test]
    fn recuperar_config_restaura_la_vieja_y_descarta_la_nueva() {
        for (caso, con_activa, con_vieja, con_nueva) in [
            ("solo vieja", false, true, false),
            ("solo nueva", false, false, true),
            ("ambas", false, true, true),
            ("activa y temporales", true, true, true),
        ] {
            let dir = tempfile::tempdir().expect("dir temporal");
            let ruta = dir.path().join(ARCHIVO_BOVEDA);
            let vieja = ruta.with_file_name(ARCHIVO_BOVEDA_VIEJA);
            let nueva = ruta.with_file_name(ARCHIVO_BOVEDA_NUEVA);
            if con_activa {
                std::fs::write(&ruta, "activa").expect("activa");
            }
            if con_vieja {
                std::fs::write(&vieja, "vieja").expect("vieja");
            }
            if con_nueva {
                std::fs::write(&nueva, "nueva").expect("nueva");
            }

            recuperar_config(&ruta).expect(caso);

            let contenido = std::fs::read_to_string(&ruta).unwrap_or_default();
            if con_activa {
                assert_eq!(contenido, "activa", "{caso}: se conserva la activa");
            } else if con_vieja {
                assert_eq!(contenido, "vieja", "{caso}: se restaura la vieja");
            } else {
                assert!(contenido.is_empty(), "{caso}: no debe inventar config");
            }
            if !con_activa {
                assert!(!vieja.exists(), "{caso}: la vieja ya se restauró");
            }
            assert!(!nueva.exists(), "{caso}: la nueva se descarta");
        }
    }

    #[tokio::test]
    async fn rollback_no_borra_la_base_nueva_si_falla_la_restauracion() {
        let dir = tempfile::tempdir().expect("dir temporal");
        let ruta_vieja = dir.path().join(ARCHIVO_BD);
        let ruta_nueva = dir.path().join(ARCHIVO_BD_REKEY);
        let sal = [7u8; 16];
        let clave_vieja =
            derivar_clave("clave-vieja-123", &sal, M_COST, T_COST, P_COST).expect("derivar");
        let clave_erronea = Zeroizing::new([9u8; 32]);
        let config = ConfigBoveda {
            version: VERSION_BOVEDA,
            kdf: "argon2id".into(),
            salt: BASE64.encode(sal),
            m_cost: M_COST,
            t_cost: T_COST,
            p_cost: P_COST,
            db: ARCHIVO_BD.into(),
        };
        escribir_config(&dir.path().join(ARCHIVO_BOVEDA), &config).expect("config");
        let pool_vieja = abrir_y_migrar(&ruta_vieja, clave_vieja.as_ref())
            .await
            .expect("base vieja");
        let pool_nueva = abrir_y_migrar(&ruta_nueva, &[3u8; 32])
            .await
            .expect("base nueva");
        pool_nueva.close().await;
        let bd = BaseDatos::default();
        bd.guardar(pool_vieja).await;

        let error = restaurar_boveda(
            dir.path(),
            &bd,
            &config,
            &clave_erronea,
            &ruta_vieja,
            &ruta_nueva,
        )
        .await
        .expect_err("la clave incorrecta no debe restaurar");
        assert!(matches!(error, Error::ClaveIncorrecta));
        assert!(ruta_nueva.exists(), "no se descarta la copia nueva");

        restaurar_boveda(
            dir.path(),
            &bd,
            &config,
            &clave_vieja,
            &ruta_vieja,
            &ruta_nueva,
        )
        .await
        .expect("restaurar con la clave correcta");
        assert!(!ruta_nueva.exists());
        assert_eq!(
            leer_config(&dir.path().join(ARCHIVO_BOVEDA))
                .expect("config")
                .db,
            ARCHIVO_BD
        );
        bd.cerrar().await;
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
            db: ARCHIVO_BD.into(),
        };
        escribir_config(&ruta, &config).expect("escribir config");

        let texto = std::fs::read_to_string(&ruta).expect("leer config");
        let json: serde_json::Value = serde_json::from_str(&texto).expect("json");
        let objeto = json.as_object().expect("objeto");
        assert_eq!(objeto.len(), 7, "no debe haber campos extra");
        assert!(!texto.contains("clave"));
        assert!(!texto.contains("password"));

        let leida = leer_config(&ruta).expect("leer config");
        assert_eq!(leida.salt, config.salt);
        assert_eq!(leida.m_cost, M_COST);
        assert_eq!(leida.db, ARCHIVO_BD);
    }

    #[test]
    fn una_config_vieja_sin_db_usa_gastar_db() {
        let texto = format!(
            r#"{{"version":1,"kdf":"argon2id","salt":"{}","m_cost":{M_COST},"t_cost":{T_COST},"p_cost":{P_COST}}}"#,
            BASE64.encode([1u8; 16])
        );
        let config: ConfigBoveda = serde_json::from_str(&texto).expect("config vieja");
        assert_eq!(config.db, ARCHIVO_BD);
        validar_config(&config).expect("config válida");
    }

    #[test]
    fn rechaza_nombres_de_base_inseguros() {
        let config = ConfigBoveda {
            version: VERSION_BOVEDA,
            kdf: "argon2id".into(),
            salt: BASE64.encode([9u8; 16]),
            m_cost: M_COST,
            t_cost: T_COST,
            p_cost: P_COST,
            db: "../otra.db".into(),
        };
        assert!(matches!(
            validar_config(&config),
            Err(Error::BovedaInvalida(_))
        ));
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

    #[test]
    fn el_guard_sql_acepta_las_consultas_reales_de_la_app() {
        for sql in [
            "SELECT 1",
            "  select * from libros",
            "SELECT id FROM cuentas WHERE id = $1",
            "WITH RECURSIVE sub(id) AS (SELECT id FROM cuentas) SELECT COUNT(*) FROM sub",
        ] {
            validar_lectura(sql).unwrap_or_else(|e| panic!("{sql}: {e}"));
        }
        for sql in [
            "INSERT INTO libros (id, nombre) VALUES ($1, $2)",
            "UPDATE cuentas SET archived = $2 WHERE id = $1",
            "DELETE FROM libros",
            "WITH RECURSIVE descendientes(id) AS (
                 SELECT id FROM cuentas WHERE id = $1
             ) UPDATE cuentas SET archived = $2 WHERE id IN (SELECT id FROM descendientes)",
        ] {
            validar_escritura(sql).unwrap_or_else(|e| panic!("{sql}: {e}"));
        }
    }

    #[test]
    fn el_guard_sql_rechaza_escape_y_multiple_sentencia() {
        for sql in [
            "PRAGMA key",
            "ATTACH DATABASE '/tmp/x.db' AS fuga",
            "VACUUM INTO '/tmp/copia.db'",
            "DELETE FROM libros",
            "WITH a AS (SELECT 1) DELETE FROM libros",
            "SELECT 1; DROP TABLE libros",
        ] {
            assert!(validar_lectura(sql).is_err(), "lectura aceptó: {sql}");
        }
        for sql in [
            "PRAGMA key",
            "ATTACH DATABASE '/tmp/x.db' AS fuga",
            "CREATE TABLE x (a)",
            "SELECT 1",
            "WITH a AS (SELECT 1) SELECT * FROM a",
            "UPDATE libros SET nombre = 'x'; DROP TABLE libros",
        ] {
            assert!(validar_escritura(sql).is_err(), "escritura aceptó: {sql}");
        }
    }
}
