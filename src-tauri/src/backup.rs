use std::collections::{HashMap, HashSet};
use std::io::{Cursor, Read, Write};
use std::str::FromStr;

use serde::{Deserialize, Serialize, Serializer};
use sqlx::{Row, SqlitePool};
use tauri::{AppHandle, Manager};
use tauri_plugin_fs::{FilePath, FsExt, OpenOptions};
use tauri_plugin_sql::{DbInstances, DbPool};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

const DB_URL: &str = "sqlite:gastar.db";
const SCHEMA_VERSION: u32 = 1;
const ARCHIVO_MANIFEST: &str = "manifest.json";
const ARCHIVO_DATOS: &str = "data.json";

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("la base de datos no está cargada; abrí la app y volvé a intentar")]
    DbNoCargada,
    #[error("no se pudo leer o escribir el archivo: {0}")]
    Io(#[from] std::io::Error),
    #[error("backup inválido: {0}")]
    Formato(String),
    #[error("versión de esquema incompatible: {0} (esta app soporta {1})")]
    Version(u32, u32),
    #[error("moneda faltante en el destino: {0}")]
    MonedaFaltante(String),
    #[error("backup incoherente: {0}")]
    Datos(String),
    #[error(transparent)]
    Sqlx(#[from] sqlx::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
    #[error(transparent)]
    Zip(#[from] zip::result::ZipError),
}

impl Serialize for Error {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Moneda {
    codigo: String,
    simbolo: String,
    decimales: i64,
    nombre_i18n: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Libro {
    id: String,
    nombre: String,
    descripcion: Option<String>,
    moneda: String,
    created_at: String,
    updated_at: String,
    archived: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Cuenta {
    id: String,
    libro_id: String,
    tipo: String,
    parent_id: Option<String>,
    nombre: String,
    created_at: String,
    updated_at: String,
    archived: i64,
    /// Backups viejos no traen este campo: se normaliza al importar.
    #[serde(default)]
    protegida: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Asiento {
    id: String,
    libro_id: String,
    fecha: String,
    monto: i64,
    cuenta_origen_id: String,
    cuenta_destino_id: String,
    descripcion: String,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct DatosBackup {
    monedas: Vec<Moneda>,
    libros: Vec<Libro>,
    cuentas: Vec<Cuenta>,
    asientos: Vec<Asiento>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    schema_version: u32,
    app_version: String,
    exported_at: String,
    monedas: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ResumenBackup {
    pub libros: usize,
    pub cuentas: usize,
    pub asientos: usize,
    pub monedas: usize,
}

/// Genera el ZIP de backup en memoria. Devuelve los bytes y un resumen.
pub async fn exportar(pool: &SqlitePool) -> Result<(Vec<u8>, ResumenBackup), Error> {
    let monedas = sqlx::query(
        "SELECT codigo, simbolo, decimales, nombre_i18n FROM monedas ORDER BY codigo",
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|fila| -> Result<Moneda, Error> {
        Ok(Moneda {
            codigo: fila.try_get("codigo")?,
            simbolo: fila.try_get("simbolo")?,
            decimales: fila.try_get("decimales")?,
            nombre_i18n: fila.try_get("nombre_i18n")?,
        })
    })
    .collect::<Result<Vec<_>, _>>()?;

    let libros = sqlx::query(
        "SELECT id, nombre, descripcion, moneda, created_at, updated_at, archived
         FROM libros ORDER BY id",
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|fila| -> Result<Libro, Error> {
        Ok(Libro {
            id: fila.try_get("id")?,
            nombre: fila.try_get("nombre")?,
            descripcion: fila.try_get("descripcion")?,
            moneda: fila.try_get("moneda")?,
            created_at: fila.try_get("created_at")?,
            updated_at: fila.try_get("updated_at")?,
            archived: fila.try_get("archived")?,
        })
    })
    .collect::<Result<Vec<_>, _>>()?;

    let cuentas = sqlx::query(
        "SELECT id, libro_id, tipo, parent_id, nombre, created_at, updated_at,
                archived, protegida
         FROM cuentas ORDER BY id",
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|fila| -> Result<Cuenta, Error> {
        Ok(Cuenta {
            id: fila.try_get("id")?,
            libro_id: fila.try_get("libro_id")?,
            tipo: fila.try_get("tipo")?,
            parent_id: fila.try_get("parent_id")?,
            nombre: fila.try_get("nombre")?,
            created_at: fila.try_get("created_at")?,
            updated_at: fila.try_get("updated_at")?,
            archived: fila.try_get("archived")?,
            protegida: fila.try_get("protegida")?,
        })
    })
    .collect::<Result<Vec<_>, _>>()?;

    let asientos = sqlx::query(
        "SELECT id, libro_id, fecha, monto, cuenta_origen_id, cuenta_destino_id,
                descripcion, created_at, updated_at
         FROM asientos ORDER BY id",
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|fila| -> Result<Asiento, Error> {
        Ok(Asiento {
            id: fila.try_get("id")?,
            libro_id: fila.try_get("libro_id")?,
            fecha: fila.try_get("fecha")?,
            monto: fila.try_get("monto")?,
            cuenta_origen_id: fila.try_get("cuenta_origen_id")?,
            cuenta_destino_id: fila.try_get("cuenta_destino_id")?,
            descripcion: fila.try_get("descripcion")?,
            created_at: fila.try_get("created_at")?,
            updated_at: fila.try_get("updated_at")?,
        })
    })
    .collect::<Result<Vec<_>, _>>()?;

    let exportado_en: String =
        sqlx::query_scalar("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now')")
            .fetch_one(pool)
            .await?;

    let manifest = Manifest {
        schema_version: SCHEMA_VERSION,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        exported_at: exportado_en,
        monedas: monedas.iter().map(|m| m.codigo.clone()).collect(),
    };
    let resumen = ResumenBackup {
        libros: libros.len(),
        cuentas: cuentas.len(),
        asientos: asientos.len(),
        monedas: monedas.len(),
    };
    let datos = DatosBackup {
        monedas,
        libros,
        cuentas,
        asientos,
    };

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut cursor);
        let opciones =
            SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        zip.start_file(ARCHIVO_MANIFEST, opciones)?;
        zip.write_all(&serde_json::to_vec_pretty(&manifest)?)?;
        zip.start_file(ARCHIVO_DATOS, opciones)?;
        zip.write_all(&serde_json::to_vec_pretty(&datos)?)?;
        zip.finish()?;
    }

    Ok((cursor.into_inner(), resumen))
}

/// Importa un backup de forma transaccional. Si algo falla, no toca la base.
pub async fn importar(pool: &SqlitePool, bytes: &[u8]) -> Result<ResumenBackup, Error> {
    let mut zip = ZipArchive::new(Cursor::new(bytes))?;
    let manifest: Manifest = leer_json(&mut zip, ARCHIVO_MANIFEST)?;
    if manifest.schema_version != SCHEMA_VERSION {
        return Err(Error::Version(
            manifest.schema_version,
            SCHEMA_VERSION,
        ));
    }
    let datos: DatosBackup = leer_json(&mut zip, ARCHIVO_DATOS)?;

    let locales: HashSet<String> =
        sqlx::query_scalar::<_, String>("SELECT codigo FROM monedas")
            .fetch_all(pool)
            .await?
            .into_iter()
            .collect();
    let en_backup: HashSet<&str> = datos
        .monedas
        .iter()
        .map(|m| m.codigo.as_str())
        .collect();

    for codigo in &manifest.monedas {
        if !locales.contains(codigo) && !en_backup.contains(codigo.as_str()) {
            return Err(Error::MonedaFaltante(codigo.clone()));
        }
    }
    for libro in &datos.libros {
        if !locales.contains(&libro.moneda) && !en_backup.contains(libro.moneda.as_str()) {
            return Err(Error::MonedaFaltante(libro.moneda.clone()));
        }
    }

    let cuentas_ordenadas = ordenar_cuentas(&datos.cuentas)?;

    let mut tx = pool.begin().await?;
    // Borrar los libros cascadea a cuentas y asientos. Evitamos un DELETE
    // directo sobre cuentas raíz, que el trigger de protección rechaza.
    sqlx::query("DELETE FROM libros").execute(&mut *tx).await?;

    for moneda in &datos.monedas {
        sqlx::query(
            "INSERT INTO monedas (codigo, simbolo, decimales, nombre_i18n)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(codigo) DO UPDATE SET
                simbolo = excluded.simbolo,
                decimales = excluded.decimales,
                nombre_i18n = excluded.nombre_i18n",
        )
        .bind(&moneda.codigo)
        .bind(&moneda.simbolo)
        .bind(moneda.decimales)
        .bind(&moneda.nombre_i18n)
        .execute(&mut *tx)
        .await?;
    }

    for libro in &datos.libros {
        sqlx::query(
            "INSERT INTO libros
                (id, nombre, descripcion, moneda, created_at, updated_at, archived)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        )
        .bind(&libro.id)
        .bind(&libro.nombre)
        .bind(libro.descripcion.as_deref())
        .bind(&libro.moneda)
        .bind(&libro.created_at)
        .bind(&libro.updated_at)
        .bind(libro.archived)
        .execute(&mut *tx)
        .await?;
    }

    for cuenta in &cuentas_ordenadas {
        // Backups viejos no traen `protegida`; las 5 raíces sembradas se
        // reconocen por tipo + nombre para que sigan protegidas al importar.
        let protegida = if cuenta.protegida == 1 || es_raiz_sembrada(cuenta) {
            1
        } else {
            0
        };
        sqlx::query(
            "INSERT INTO cuentas
                (id, libro_id, tipo, parent_id, nombre, created_at, updated_at,
                 archived, protegida)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        )
        .bind(&cuenta.id)
        .bind(&cuenta.libro_id)
        .bind(&cuenta.tipo)
        .bind(cuenta.parent_id.as_deref())
        .bind(&cuenta.nombre)
        .bind(&cuenta.created_at)
        .bind(&cuenta.updated_at)
        .bind(cuenta.archived)
        .bind(protegida)
        .execute(&mut *tx)
        .await?;
    }

    for asiento in &datos.asientos {
        sqlx::query(
            "INSERT INTO asientos
                (id, libro_id, fecha, monto, cuenta_origen_id, cuenta_destino_id,
                 descripcion, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        )
        .bind(&asiento.id)
        .bind(&asiento.libro_id)
        .bind(&asiento.fecha)
        .bind(asiento.monto)
        .bind(&asiento.cuenta_origen_id)
        .bind(&asiento.cuenta_destino_id)
        .bind(&asiento.descripcion)
        .bind(&asiento.created_at)
        .bind(&asiento.updated_at)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;

    Ok(ResumenBackup {
        libros: datos.libros.len(),
        cuentas: datos.cuentas.len(),
        asientos: datos.asientos.len(),
        monedas: datos.monedas.len(),
    })
}

fn es_raiz_sembrada(cuenta: &Cuenta) -> bool {
    if cuenta.parent_id.is_some() {
        return false;
    }
    matches!(
        (cuenta.tipo.as_str(), cuenta.nombre.as_str()),
        ("activo", "Activos")
            | ("pasivo", "Pasivos")
            | ("patrimonio", "Patrimonio")
            | ("ingreso", "Ingresos")
            | ("gasto", "Gastos")
    )
}

fn leer_json<T, R>(zip: &mut ZipArchive<R>, nombre: &str) -> Result<T, Error>
where
    T: serde::de::DeserializeOwned,
    R: Read + std::io::Seek,
{
    let mut archivo = zip
        .by_name(nombre)
        .map_err(|_| Error::Formato(format!("falta {nombre}")))?;
    let mut contenido = String::new();
    archivo.read_to_string(&mut contenido)?;
    Ok(serde_json::from_str(&contenido)?)
}

/// Ordena las cuentas para insertar siempre padres antes que hijos.
fn ordenar_cuentas(cuentas: &[Cuenta]) -> Result<Vec<&Cuenta>, Error> {
    let mut por_id: HashMap<&str, &Cuenta> = HashMap::new();
    for cuenta in cuentas {
        if por_id.insert(cuenta.id.as_str(), cuenta).is_some() {
            return Err(Error::Datos(format!(
                "cuenta duplicada en el backup: {}",
                cuenta.id
            )));
        }
    }

    let mut profundidades: HashMap<&str, usize> = HashMap::new();
    for cuenta in cuentas {
        profundidades.insert(cuenta.id.as_str(), profundidad(cuenta, &por_id)?);
    }

    let mut ordenadas: Vec<&Cuenta> = cuentas.iter().collect();
    ordenadas.sort_by_key(|cuenta| {
        *profundidades.get(cuenta.id.as_str()).unwrap_or(&0)
    });
    Ok(ordenadas)
}

fn profundidad<'a>(
    cuenta: &'a Cuenta,
    por_id: &HashMap<&'a str, &'a Cuenta>,
) -> Result<usize, Error> {
    let mut nivel = 0;
    let mut actual = cuenta;
    let mut vistos: HashSet<&str> = HashSet::new();

    while let Some(padre_id) = &actual.parent_id {
        if !vistos.insert(actual.id.as_str()) {
            return Err(Error::Datos(format!(
                "ciclo de cuentas en el backup: {}",
                cuenta.id
            )));
        }
        let padre = *por_id.get(padre_id.as_str()).ok_or_else(|| {
            Error::Datos(format!(
                "la cuenta {} apunta a un padre inexistente ({padre_id})",
                actual.id
            ))
        })?;
        if padre.libro_id != cuenta.libro_id {
            return Err(Error::Datos(format!(
                "la cuenta {} y su padre pertenecen a libros distintos",
                cuenta.id
            )));
        }
        if padre.tipo != cuenta.tipo {
            return Err(Error::Datos(format!(
                "la cuenta {} y su padre tienen tipos distintos",
                cuenta.id
            )));
        }
        nivel += 1;
        actual = padre;
        if nivel > 100 {
            return Err(Error::Datos(
                "jerarquía de cuentas demasiado profunda en el backup".to_string(),
            ));
        }
    }

    Ok(nivel)
}

/// Escribe bytes usando el plugin fs. En Android resuelve `content://` (SAF);
/// en escritorio usa el filesystem normal.
fn escribir_archivo<R: tauri::Runtime>(
    app: &AppHandle<R>,
    ruta: &str,
    bytes: &[u8],
) -> Result<(), Error> {
    let path = FilePath::from_str(ruta).expect("FilePath::from_str es infalible");
    let mut opciones = OpenOptions::default();
    opciones.read(false).write(true).create(true).truncate(true);
    let mut archivo = app.fs().open(path, opciones)?;
    archivo.write_all(bytes)?;
    Ok(())
}

/// Lee bytes usando el plugin fs, con soporte de `content://` en Android.
fn leer_archivo<R: tauri::Runtime>(
    app: &AppHandle<R>,
    ruta: &str,
) -> Result<Vec<u8>, Error> {
    let path = FilePath::from_str(ruta).expect("FilePath::from_str es infalible");
    Ok(app.fs().read(path)?)
}

async fn obtener_pool(app: &AppHandle) -> Result<SqlitePool, Error> {
    let instancias = app.state::<DbInstances>();
    let guard = instancias.0.read().await;
    match guard.get(DB_URL) {
        Some(DbPool::Sqlite(pool)) => Ok(pool.clone()),
        _ => Err(Error::DbNoCargada),
    }
}

#[tauri::command]
pub async fn exportar_backup(
    app: AppHandle,
    ruta: String,
) -> Result<ResumenBackup, Error> {
    let pool = obtener_pool(&app).await?;
    let (bytes, resumen) = exportar(&pool).await?;
    escribir_archivo(&app, &ruta, &bytes)?;
    Ok(resumen)
}

#[tauri::command]
pub async fn importar_backup(
    app: AppHandle,
    ruta: String,
) -> Result<ResumenBackup, Error> {
    let bytes = leer_archivo(&app, &ruta)?;
    let pool = obtener_pool(&app).await?;
    importar(&pool, &bytes).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use sqlx::sqlite::SqlitePoolOptions;

    const ESQUEMA: &str = include_str!("../../docs/schema.sql");
    const LIBRO: &str = "11111111-1111-4111-8111-111111111111";
    const ACT: &str = "a0000001-0000-4000-8000-000000000001";
    const PAS: &str = "a0000002-0000-4000-8000-000000000002";
    const PAT: &str = "a0000003-0000-4000-8000-000000000003";
    const ING: &str = "a0000004-0000-4000-8000-000000000004";
    const GTO: &str = "a0000005-0000-4000-8000-000000000005";
    const APERTURA: &str = "b0000001-0000-4000-8000-000000000001";
    const EFECTIVO: &str = "c0000001-0000-4000-8000-000000000001";
    const CAJA: &str = "c0000002-0000-4000-8000-000000000002";
    const TARJETA: &str = "c0000003-0000-4000-8000-000000000003";
    const SUELDO: &str = "c0000004-0000-4000-8000-000000000004";
    const ALIMENTOS: &str = "c0000005-0000-4000-8000-000000000005";

    async fn pool_nueva() -> SqlitePool {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("conectar sqlite en memoria");
        sqlx::raw_sql(ESQUEMA)
            .execute(&pool)
            .await
            .expect("aplicar esquema");
        pool
    }

    async fn insertar_cuenta(
        pool: &SqlitePool,
        id: &str,
        tipo: &str,
        parent_id: Option<&str>,
        nombre: &str,
        protegida: i64,
    ) {
        sqlx::query(
            "INSERT INTO cuentas
                (id, libro_id, tipo, parent_id, nombre, protegida)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        )
        .bind(id)
        .bind(LIBRO)
        .bind(tipo)
        .bind(parent_id)
        .bind(nombre)
        .bind(protegida)
        .execute(pool)
        .await
        .expect("insertar cuenta");
    }

    async fn sembrar(pool: &SqlitePool) {
        sqlx::query("INSERT INTO libros (id, nombre, moneda) VALUES (?1, ?2, ?3)")
            .bind(LIBRO)
            .bind("Casa")
            .bind("ARS")
            .execute(pool)
            .await
            .expect("insertar libro");
        insertar_cuenta(pool, ACT, "activo", None, "Activos", 1).await;
        insertar_cuenta(pool, PAS, "pasivo", None, "Pasivos", 1).await;
        insertar_cuenta(pool, PAT, "patrimonio", None, "Patrimonio", 1).await;
        insertar_cuenta(pool, ING, "ingreso", None, "Ingresos", 1).await;
        insertar_cuenta(pool, GTO, "gasto", None, "Gastos", 1).await;
        insertar_cuenta(pool, APERTURA, "patrimonio", Some(PAT), "Apertura", 0).await;
        insertar_cuenta(pool, EFECTIVO, "activo", Some(ACT), "Efectivo", 0).await;
        insertar_cuenta(pool, CAJA, "activo", Some(ACT), "Caja de Ahorros", 0).await;
        insertar_cuenta(pool, TARJETA, "pasivo", Some(PAS), "Tarjeta", 0).await;
        insertar_cuenta(pool, SUELDO, "ingreso", Some(ING), "Sueldo", 0).await;
        insertar_cuenta(pool, ALIMENTOS, "gasto", Some(GTO), "Alimentos", 0).await;

        let movimientos = [
            ("e0000001-0000-4000-8000-000000000001", 10000, APERTURA, EFECTIVO),
            ("e0000002-0000-4000-8000-000000000002", 150000, SUELDO, CAJA),
            ("e0000003-0000-4000-8000-000000000003", 15000, EFECTIVO, ALIMENTOS),
            ("e0000004-0000-4000-8000-000000000004", 5000, EFECTIVO, CAJA),
            ("e0000005-0000-4000-8000-000000000005", 3000, TARJETA, ALIMENTOS),
        ];
        for (id, monto, origen, destino) in movimientos {
            sqlx::query(
                "INSERT INTO asientos
                    (id, libro_id, fecha, monto, cuenta_origen_id, cuenta_destino_id, descripcion)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            )
            .bind(id)
            .bind(LIBRO)
            .bind("2026-11-01")
            .bind(monto)
            .bind(origen)
            .bind(destino)
            .bind("movimiento")
            .execute(pool)
            .await
            .expect("insertar asiento");
        }
    }

    async fn saldos(pool: &SqlitePool) -> Vec<(String, i64)> {
        sqlx::query_as::<_, (String, i64)>(
            "SELECT cuenta_nombre, saldo FROM v_saldos_cuenta ORDER BY cuenta_nombre",
        )
        .fetch_all(pool)
        .await
        .expect("leer saldos")
    }

    fn zip_con(manifest: &str, datos: &str) -> Vec<u8> {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut cursor);
            let opciones = SimpleFileOptions::default()
                .compression_method(CompressionMethod::Deflated);
            zip.start_file(ARCHIVO_MANIFEST, opciones).unwrap();
            zip.write_all(manifest.as_bytes()).unwrap();
            zip.start_file(ARCHIVO_DATOS, opciones).unwrap();
            zip.write_all(datos.as_bytes()).unwrap();
            zip.finish().unwrap();
        }
        cursor.into_inner()
    }

    #[tokio::test]
    async fn exportar_e_importar_conserva_los_saldos() {
        let origen = pool_nueva().await;
        sembrar(&origen).await;

        let (bytes, resumen) = exportar(&origen).await.expect("exportar");
        assert_eq!(resumen.libros, 1);
        assert_eq!(resumen.cuentas, 11);
        assert_eq!(resumen.asientos, 5);

        let destino = pool_nueva().await;
        let importado = importar(&destino, &bytes).await.expect("importar");
        assert_eq!(importado.asientos, 5);

        let protegidas: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM cuentas WHERE protegida = 1")
                .fetch_one(&destino)
                .await
                .expect("contar protegidas");
        assert_eq!(protegidas, 5);

        assert_eq!(saldos(&origen).await, saldos(&destino).await);
    }

    #[tokio::test]
    async fn rechaza_version_incompatible_sin_tocar_datos() {
        let pool = pool_nueva().await;
        sembrar(&pool).await;

        let manifest = json!({
            "schemaVersion": 99,
            "appVersion": "0.1.0",
            "exportedAt": "2026-01-01T00:00:00.000Z",
            "monedas": ["ARS"]
        })
        .to_string();
        let datos = json!({
            "monedas": [], "libros": [], "cuentas": [], "asientos": []
        })
        .to_string();

        let error = importar(&pool, &zip_con(&manifest, &datos))
            .await
            .expect_err("debe rechazar");
        assert!(matches!(error, Error::Version(99, 1)));

        let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM asientos")
            .fetch_one(&pool)
            .await
            .expect("contar");
        assert_eq!(total, 5);
    }

    #[tokio::test]
    async fn rechaza_moneda_faltante() {
        let pool = pool_nueva().await;
        sembrar(&pool).await;

        let manifest = json!({
            "schemaVersion": 1,
            "appVersion": "0.1.0",
            "exportedAt": "2026-01-01T00:00:00.000Z",
            "monedas": ["XXX"]
        })
        .to_string();
        let datos = json!({
            "monedas": [], "libros": [], "cuentas": [], "asientos": []
        })
        .to_string();

        let error = importar(&pool, &zip_con(&manifest, &datos))
            .await
            .expect_err("debe rechazar");
        assert!(matches!(error, Error::MonedaFaltante(codigo) if codigo == "XXX"));
    }

    #[tokio::test]
    async fn un_asiento_invalido_hace_rollback() {
        let pool = pool_nueva().await;
        sembrar(&pool).await;

        let manifest = json!({
            "schemaVersion": 1,
            "appVersion": "0.1.0",
            "exportedAt": "2026-01-01T00:00:00.000Z",
            "monedas": ["ARS"]
        })
        .to_string();
        let datos = json!({
            "monedas": [],
            "libros": [{
                "id": "99999999-9999-4999-8999-999999999999",
                "nombre": "Roto",
                "descripcion": null,
                "moneda": "ARS",
                "created_at": "2026-01-01T00:00:00.000Z",
                "updated_at": "2026-01-01T00:00:00.000Z",
                "archived": 0
            }],
            "cuentas": [],
            "asientos": [{
                "id": "88888888-8888-4888-8888-888888888888",
                "libro_id": "99999999-9999-4999-8999-999999999999",
                "fecha": "2026-01-01",
                "monto": 100,
                "cuenta_origen_id": "77777777-7777-4777-8777-777777777777",
                "cuenta_destino_id": "66666666-6666-4666-8666-666666666666",
                "descripcion": "sin cuentas",
                "created_at": "2026-01-01T00:00:00.000Z",
                "updated_at": "2026-01-01T00:00:00.000Z"
            }]
        })
        .to_string();

        assert!(importar(&pool, &zip_con(&manifest, &datos)).await.is_err());

        let asientos: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM asientos")
            .fetch_one(&pool)
            .await
            .expect("contar");
        assert_eq!(asientos, 5);
    }

    #[test]
    fn escribir_y_leer_archivo_usa_el_plugin_fs() {
        let app = tauri::test::mock_builder()
            .plugin(tauri_plugin_fs::init())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .expect("mock app");

        let dir = std::env::temp_dir().join(format!(
            "gastar-fs-test-{}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).expect("crear dir");
        let ruta = dir.join("backup.zip");
        let ruta = ruta.to_str().expect("ruta utf-8");

        escribir_archivo(app.handle(), ruta, b"contenido").expect("escribir");
        assert_eq!(
            leer_archivo(app.handle(), ruta).expect("leer"),
            b"contenido"
        );

        std::fs::remove_file(ruta).ok();
        std::fs::remove_dir(dir).ok();
    }
}
