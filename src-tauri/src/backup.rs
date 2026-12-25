use std::collections::{HashMap, HashSet};
use std::io::{Cursor, Read, Write};
use std::str::FromStr;
use std::time::{SystemTime, UNIX_EPOCH};

use aes_gcm::aead::{Aead, Payload};
use aes_gcm::{Aes256Gcm, KeyInit, Nonce};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use serde::{Deserialize, Serialize, Serializer};
use sqlx::{Row, SqlitePool};
use tauri::{AppHandle, Manager};
use tauri_plugin_fs::{FilePath, FsExt, OpenOptions};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};
use zeroize::Zeroizing;

use crate::db::{BaseDatos, LARGO_CLAVE_MINIMO, M_COST, P_COST, T_COST, derivar_clave};

const SCHEMA_VERSION: u32 = 1;
const ARCHIVO_MANIFEST: &str = "manifest.json";
const ARCHIVO_DATOS: &str = "data.json";
const ARCHIVO_DATOS_CIFRADO: &str = "data.enc";
/// AAD fijo de backups viejos: solo autentica el contenido, no el manifiesto.
const AAD_BACKUP_V1: &[u8] = b"gastar-backup-v1";
/// AAD de backups nuevos: prefijo + manifiesto canónico. Un cambio en
/// `schemaVersion`, `monedas`, `exportedAt` o los parámetros del KDF invalida
/// el tag GCM.
const AAD_BACKUP_V2: &[u8] = b"gastar-backup-v2";
const LARGO_SAL: usize = 16;
const LARGO_NONCE: usize = 12;
/// Topes para los parámetros de KDF de un backup ajeno: evitan que un ZIP
/// manipulado pida 1 GiB de RAM por pasada antes de autenticar.
const M_COST_MAX: u32 = 65_536;
const T_COST_MAX: u32 = 4;
const P_COST_MAX: u32 = 8;
/// Límite del contenido descomprimido de una entrada del ZIP (anti zip-bomb).
const LIMITE_DESCOMPRIMIDO: u64 = 50 * 1024 * 1024;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("la base de datos está bloqueada; desbloqueá la bóveda primero")]
    DbNoCargada,
    #[error(transparent)]
    BaseDatos(#[from] crate::db::Error),
    #[error("no se pudo leer o escribir el archivo: {0}")]
    Io(#[from] std::io::Error),
    #[cfg(target_os = "android")]
    #[error("no se pudo completar la copia SAF en Android: {0}")]
    Saf(String),
    #[error("backup inválido: {0}")]
    Formato(String),
    #[error("versión de esquema incompatible: {0} (esta app soporta {1})")]
    Version(u32, u32),
    #[error("moneda faltante en el destino: {0}")]
    MonedaFaltante(String),
    #[error("backup incoherente: {0}")]
    Datos(String),
    #[error("la contraseña del backup debe tener al menos {LARGO_CLAVE_MINIMO} caracteres")]
    ClaveCorta,
    #[error("el backup está cifrado; ingresá su contraseña")]
    ClaveRequerida,
    #[error("no se pudo descifrar el backup: contraseña incorrecta o archivo dañado")]
    ClaveIncorrecta,
    #[error("backup cifrado inválido: {0}")]
    Cifrado(String),
    #[error("no se pudo copiar el archivo: {0}")]
    Tauri(#[from] tauri::Error),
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
struct Cifrado {
    algoritmo: String,
    kdf: String,
    salt: String,
    nonce: String,
    m_cost: u32,
    t_cost: u32,
    p_cost: u32,
    /// Ausente en backups viejos (AAD fijo v1). Desde v0.5 se autentica el
    /// manifiesto completo (v2).
    #[serde(default = "aad_version_por_defecto")]
    aad_version: u32,
}

fn aad_version_por_defecto() -> u32 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    schema_version: u32,
    app_version: String,
    exported_at: String,
    monedas: Vec<String>,
    /// Ausente en backups viejos (texto plano). Presente desde v0.2.1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cifrado: Option<Cifrado>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ResumenBackup {
    pub libros: usize,
    pub cuentas: usize,
    pub asientos: usize,
    pub monedas: usize,
}

fn aleatorio<const N: usize>() -> [u8; N] {
    use argon2::password_hash::rand_core::{OsRng, RngCore};
    let mut bytes = [0u8; N];
    OsRng.fill_bytes(&mut bytes);
    bytes
}

/// AAD de un manifiesto: fijo para v1 y prefijo + manifiesto para v2.
fn aad_manifiesto(manifest: &Manifest) -> Result<Vec<u8>, Error> {
    let cifrado = manifest
        .cifrado
        .as_ref()
        .ok_or_else(|| Error::Formato("falta el bloque cifrado".into()))?;
    if cifrado.aad_version >= 2 {
        let mut aad = AAD_BACKUP_V2.to_vec();
        // Serialización canónica: mismo struct y orden de campos al cifrar y
        // al descifrar, aunque el JSON del ZIP esté formateado distinto.
        aad.extend(serde_json::to_vec(manifest)?);
        Ok(aad)
    } else {
        Ok(AAD_BACKUP_V1.to_vec())
    }
}

/// Cifra `datos` usando los parámetros ya fijados en el manifiesto. Así el AAD
/// puede cubrir el manifiesto completo (incluida sal y nonce).
fn cifrar(clave: &str, datos: &[u8], manifest: &Manifest) -> Result<Vec<u8>, Error> {
    if clave.chars().count() < LARGO_CLAVE_MINIMO {
        return Err(Error::ClaveCorta);
    }
    let cifrado = manifest
        .cifrado
        .as_ref()
        .ok_or_else(|| Error::Formato("falta el bloque cifrado".into()))?;
    let sal = BASE64
        .decode(&cifrado.salt)
        .map_err(|e| Error::Cifrado(format!("sal inválida: {e}")))?;
    let nonce = BASE64
        .decode(&cifrado.nonce)
        .map_err(|e| Error::Cifrado(format!("nonce inválido: {e}")))?;
    if sal.len() != LARGO_SAL {
        return Err(Error::Cifrado("sal inválida".into()));
    }
    if nonce.len() != LARGO_NONCE {
        return Err(Error::Cifrado("nonce inválido".into()));
    }
    let clave_derivada =
        derivar_clave(clave, &sal, cifrado.m_cost, cifrado.t_cost, cifrado.p_cost)?;
    let aad = aad_manifiesto(manifest)?;
    let cifrador = Aes256Gcm::new_from_slice(clave_derivada.as_ref())
        .map_err(|e| Error::Cifrado(e.to_string()))?;
    cifrador
        .encrypt(
            Nonce::from_slice(&nonce),
            Payload {
                msg: datos,
                aad: &aad,
            },
        )
        .map_err(|e| Error::Cifrado(e.to_string()))
}

fn validar_kdf(m_cost: u32, t_cost: u32, p_cost: u32) -> Result<(), Error> {
    if !(8_192..=M_COST_MAX).contains(&m_cost)
        || !(1..=T_COST_MAX).contains(&t_cost)
        || !(1..=P_COST_MAX).contains(&p_cost)
    {
        return Err(Error::Cifrado(
            "parámetros de Argon2id fuera de rango".into(),
        ));
    }
    Ok(())
}

fn descifrar(clave: &str, manifest: &Manifest, contenido: &[u8]) -> Result<Vec<u8>, Error> {
    let cifrado = manifest
        .cifrado
        .as_ref()
        .ok_or_else(|| Error::Formato("falta el bloque cifrado".into()))?;
    if cifrado.algoritmo != "AES-256-GCM" {
        return Err(Error::Cifrado(format!(
            "algoritmo {} no soportado",
            cifrado.algoritmo
        )));
    }
    if cifrado.kdf != "argon2id" {
        return Err(Error::Cifrado(format!("KDF {} no soportado", cifrado.kdf)));
    }
    validar_kdf(cifrado.m_cost, cifrado.t_cost, cifrado.p_cost)?;
    let sal = BASE64
        .decode(&cifrado.salt)
        .map_err(|e| Error::Cifrado(format!("sal inválida: {e}")))?;
    if sal.len() != LARGO_SAL {
        return Err(Error::Cifrado("sal inválida".into()));
    }
    let nonce = BASE64
        .decode(&cifrado.nonce)
        .map_err(|e| Error::Cifrado(format!("nonce inválido: {e}")))?;
    if nonce.len() != LARGO_NONCE {
        return Err(Error::Cifrado("nonce inválido".into()));
    }
    let clave_derivada =
        derivar_clave(clave, &sal, cifrado.m_cost, cifrado.t_cost, cifrado.p_cost)?;
    let aad = aad_manifiesto(manifest)?;
    let cifrador = Aes256Gcm::new_from_slice(clave_derivada.as_ref())
        .map_err(|e| Error::Cifrado(e.to_string()))?;
    cifrador
        .decrypt(
            Nonce::from_slice(&nonce),
            Payload {
                msg: contenido,
                aad: &aad,
            },
        )
        .map_err(|_| Error::ClaveIncorrecta)
}

/// Genera el ZIP de backup en memoria, cifrado con la contraseña indicada.
pub async fn exportar(pool: &SqlitePool, clave: &str) -> Result<(Vec<u8>, ResumenBackup), Error> {
    // Las cuatro tablas se leen en una sola transacción: si una escritura se
    // intercala, el ZIP no puede quedar con cuentas/asientos huérfanos.
    let mut tx = pool.begin().await?;
    let monedas =
        sqlx::query("SELECT codigo, simbolo, decimales, nombre_i18n FROM monedas ORDER BY codigo")
            .fetch_all(&mut *tx)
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
    .fetch_all(&mut *tx)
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
    .fetch_all(&mut *tx)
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
    .fetch_all(&mut *tx)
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

    let exportado_en: String = sqlx::query_scalar("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now')")
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;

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
    let json_datos = serde_json::to_vec_pretty(&datos)?;
    let sal: [u8; LARGO_SAL] = aleatorio();
    let nonce: [u8; LARGO_NONCE] = aleatorio();
    let cifrado = Cifrado {
        algoritmo: "AES-256-GCM".into(),
        kdf: "argon2id".into(),
        salt: BASE64.encode(sal),
        nonce: BASE64.encode(nonce),
        m_cost: M_COST,
        t_cost: T_COST,
        p_cost: P_COST,
        aad_version: 2,
    };
    let manifest = Manifest {
        schema_version: SCHEMA_VERSION,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        exported_at: exportado_en,
        monedas: datos.monedas.iter().map(|m| m.codigo.clone()).collect(),
        cifrado: Some(cifrado),
    };
    let contenido = cifrar(clave, &json_datos, &manifest)?;

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut cursor);
        let opciones = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        zip.start_file(ARCHIVO_MANIFEST, opciones)?;
        zip.write_all(&serde_json::to_vec_pretty(&manifest)?)?;
        zip.start_file(ARCHIVO_DATOS_CIFRADO, opciones)?;
        zip.write_all(&contenido)?;
        zip.finish()?;
    }

    Ok((cursor.into_inner(), resumen))
}

struct BackupValidado {
    resumen: ResumenBackup,
    datos: DatosBackup,
    schema_version: u32,
    app_version: String,
    exported_at: String,
}

/// Valida y descifra un backup sin tocar la base. Es la base del preview y
/// del import: si algo falla, no se escribe nada.
async fn validar_backup(
    pool: &SqlitePool,
    bytes: &[u8],
    clave: Option<&str>,
) -> Result<BackupValidado, Error> {
    let mut zip = ZipArchive::new(Cursor::new(bytes))?;
    let manifest: Manifest = leer_json(&mut zip, ARCHIVO_MANIFEST)?;
    if manifest.schema_version != SCHEMA_VERSION {
        return Err(Error::Version(manifest.schema_version, SCHEMA_VERSION));
    }
    let datos: DatosBackup = match &manifest.cifrado {
        Some(_) => {
            let clave = clave.ok_or(Error::ClaveRequerida)?;
            let contenido = leer_bytes(&mut zip, ARCHIVO_DATOS_CIFRADO)?;
            let plano = descifrar(clave, &manifest, &contenido)?;
            serde_json::from_slice(&plano)?
        }
        None => leer_json(&mut zip, ARCHIVO_DATOS)?,
    };

    let locales: HashSet<String> = sqlx::query_scalar::<_, String>("SELECT codigo FROM monedas")
        .fetch_all(pool)
        .await?
        .into_iter()
        .collect();
    let en_backup: HashSet<&str> = datos.monedas.iter().map(|m| m.codigo.as_str()).collect();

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

    // Valida la jerarquía (padres antes que hijos, sin ciclos) sin guardarla:
    // el import la vuelve a ordenar al escribir.
    ordenar_cuentas(&datos.cuentas)?;
    let resumen = ResumenBackup {
        libros: datos.libros.len(),
        cuentas: datos.cuentas.len(),
        asientos: datos.asientos.len(),
        monedas: datos.monedas.len(),
    };
    Ok(BackupValidado {
        resumen,
        datos,
        schema_version: manifest.schema_version,
        app_version: manifest.app_version,
        exported_at: manifest.exported_at,
    })
}

/// Importa un backup de forma transaccional. Si algo falla, no toca la base.
/// Acepta el formato cifrado actual y, por compatibilidad, el ZIP viejo con
/// `data.json` en texto plano.
pub async fn importar(
    pool: &SqlitePool,
    bytes: &[u8],
    clave: Option<&str>,
) -> Result<ResumenBackup, Error> {
    let BackupValidado {
        resumen, datos, ..
    } = validar_backup(pool, bytes, clave).await?;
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
    Ok(resumen)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrevisualizacionBackup {
    pub schema_version: u32,
    pub app_version: String,
    pub exported_at: String,
    pub libros: usize,
    pub cuentas: usize,
    pub asientos: usize,
    pub monedas: usize,
}

/// Descifra y valida el backup sin tocar la base. Devuelve el resumen para que
/// el usuario confirme antes de reemplazar sus datos.
pub async fn previsualizar(
    pool: &SqlitePool,
    bytes: &[u8],
    clave: Option<&str>,
) -> Result<PrevisualizacionBackup, Error> {
    let validado = validar_backup(pool, bytes, clave).await?;
    Ok(PrevisualizacionBackup {
        schema_version: validado.schema_version,
        app_version: validado.app_version,
        exported_at: validado.exported_at,
        libros: validado.resumen.libros,
        cuentas: validado.resumen.cuentas,
        asientos: validado.resumen.asientos,
        monedas: validado.resumen.monedas,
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

fn validar_tamano(tamano: u64) -> Result<(), Error> {
    if tamano > LIMITE_DESCOMPRIMIDO {
        return Err(Error::Formato(format!(
            "el backup supera el límite de {} MB",
            LIMITE_DESCOMPRIMIDO / (1024 * 1024)
        )));
    }
    Ok(())
}

fn leer_bytes<R: Read + std::io::Seek>(
    zip: &mut ZipArchive<R>,
    nombre: &str,
) -> Result<Vec<u8>, Error> {
    let archivo = zip
        .by_name(nombre)
        .map_err(|_| Error::Formato(format!("falta {nombre}")))?;
    // Se valida el tamaño declarado y además se corta la lectura: un header
    // mentiroso no puede forzar más de LIMITE_DESCOMPRIMIDO en memoria.
    validar_tamano(archivo.size())?;
    let mut contenido = Vec::new();
    archivo
        .take(LIMITE_DESCOMPRIMIDO + 1)
        .read_to_end(&mut contenido)?;
    if contenido.len() as u64 > LIMITE_DESCOMPRIMIDO {
        return Err(Error::Formato(format!(
            "{nombre} supera el límite de {} MB",
            LIMITE_DESCOMPRIMIDO / (1024 * 1024)
        )));
    }
    Ok(contenido)
}

fn leer_json<T, R>(zip: &mut ZipArchive<R>, nombre: &str) -> Result<T, Error>
where
    T: serde::de::DeserializeOwned,
    R: Read + std::io::Seek,
{
    let contenido = leer_bytes(zip, nombre)?;
    Ok(serde_json::from_slice(&contenido)?)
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
    ordenadas.sort_by_key(|cuenta| *profundidades.get(cuenta.id.as_str()).unwrap_or(&0));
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

fn ruta_archivo(ruta: &str) -> Result<FilePath, Error> {
    FilePath::from_str(ruta).map_err(|e| Error::Formato(format!("ruta inválida: {e}")))
}

/// Publica el temporal sobre el destino apartando el anterior a `.bak`.
///
/// En Windows renombrar sobre un archivo existente puede fallar (antivirus,
/// archivo abierto). En vez de borrar el destino y quedarnos sin nada, se rota:
/// destino → .bak, temporal → destino, y se borra el .bak. Si el segundo
/// rename falla, se restaura el .bak para no perder el backup anterior.
#[cfg(any(windows, test))]
fn publicar_con_respaldo(
    temporal: &std::path::Path,
    destino: &std::path::Path,
) -> Result<(), Error> {
    let respaldo = destino.with_file_name(format!(
        "{}.bak",
        destino
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("backup")
    ));
    let tenia_destino = destino.exists();
    if tenia_destino {
        // Un .bak viejo de un intento anterior no debe impedir la rotación.
        let _ = std::fs::remove_file(&respaldo);
        std::fs::rename(destino, &respaldo)?;
    }
    if let Err(error) = std::fs::rename(temporal, destino) {
        if tenia_destino {
            let _ = std::fs::rename(&respaldo, destino);
        }
        let _ = std::fs::remove_file(temporal);
        return Err(Error::Io(error));
    }
    if tenia_destino {
        let _ = std::fs::remove_file(&respaldo);
    }
    Ok(())
}

/// Temporal único en la cache privada de la app para intermediar con SAF.
#[cfg(target_os = "android")]
fn temporal_en_cache<R: tauri::Runtime>(
    app: &AppHandle<R>,
    prefijo: &str,
) -> Result<std::path::PathBuf, Error> {
    let dir = app.path().app_cache_dir()?;
    std::fs::create_dir_all(&dir)?;
    let marca = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    Ok(dir.join(format!("{prefijo}-{}-{marca}.tmp", std::process::id())))
}

/// Escribe bytes usando el plugin fs. En una ruta de filesystem escribe un
/// archivo vecino y lo renombra: así un fallo a mitad no destruye el backup
/// anterior. En Android (`content://`) se copia con el plugin SAF propio para
/// que el `ParcelFileDescriptor` del proveedor se cierre recién al terminar.
fn escribir_archivo<R: tauri::Runtime>(
    app: &AppHandle<R>,
    ruta: &str,
    bytes: &[u8],
) -> Result<(), Error> {
    let path = ruta_archivo(ruta)?;
    if let Some(destino) = path.as_path() {
        let nombre = destino
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or_else(|| Error::Formato("la ruta de destino no tiene nombre".into()))?;
        let marca = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let temporal = destino.with_file_name(format!(
            "{nombre}.{}.{marca}.tmp",
            std::process::id()
        ));
        // create_new evita pisar un archivo ajeno que casualmente tenga ese
        // nombre: si ya existe, fallamos en vez de borrarlo.
        let mut opciones = OpenOptions::default();
        opciones.read(false).write(true).create_new(true);
        let resultado = (|| -> Result<(), Error> {
            let mut archivo = app.fs().open(temporal.clone(), opciones)?;
            archivo.write_all(bytes)?;
            // `flush()` no hace fsync: `sync_all()` asegura que el temporal
            // llegue al disco antes de publicarlo.
            archivo.sync_all()?;
            Ok(())
        })();
        if let Err(error) = resultado {
            let _ = std::fs::remove_file(&temporal);
            return Err(error);
        }
        #[cfg(windows)]
        {
            if let Err(error) = publicar_con_respaldo(&temporal, destino) {
                let _ = std::fs::remove_file(&temporal);
                return Err(error);
            }
            return Ok(());
        }
        #[cfg(not(windows))]
        {
            if let Err(error) = std::fs::rename(&temporal, destino) {
                let _ = std::fs::remove_file(&temporal);
                return Err(Error::Io(error));
            }
            return Ok(());
        }
    }

    #[cfg(target_os = "android")]
    {
        if path.as_path().is_none() {
            let temporal = temporal_en_cache(app, "gastar-export")?;
            let resultado = (|| -> Result<(), Error> {
                std::fs::write(&temporal, bytes)?;
                let copiados = gastar_saf::copiar_archivo_a_uri(
                    app,
                    &temporal.to_string_lossy(),
                    ruta,
                )
                .map_err(Error::Saf)?;
                if copiados != bytes.len() as u64 {
                    return Err(Error::Formato(format!(
                        "la copia al destino quedó incompleta ({copiados} de {} bytes)",
                        bytes.len()
                    )));
                }
                Ok(())
            })();
            let _ = std::fs::remove_file(&temporal);
            return resultado;
        }
    }

    let mut opciones = OpenOptions::default();
    opciones.read(false).write(true).create(true).truncate(true);
    let mut archivo = app.fs().open(path, opciones)?;
    archivo.write_all(bytes)?;
    Ok(())
}

/// Lee bytes con soporte de `content://` en Android.
fn leer_archivo<R: tauri::Runtime>(app: &AppHandle<R>, ruta: &str) -> Result<Vec<u8>, Error> {
    let path = ruta_archivo(ruta)?;

    #[cfg(target_os = "android")]
    {
        if path.as_path().is_none() {
            let temporal = temporal_en_cache(app, "gastar-import")?;
            let resultado = (|| -> Result<Vec<u8>, Error> {
                gastar_saf::copiar_uri_a_archivo(
                    app,
                    ruta,
                    &temporal.to_string_lossy(),
                )
                .map_err(Error::Saf)?;
                Ok(std::fs::read(&temporal)?)
            })();
            let _ = std::fs::remove_file(&temporal);
            return resultado;
        }
    }

    Ok(app.fs().read(path)?)
}

async fn obtener_pool(app: &AppHandle) -> Result<SqlitePool, Error> {
    app.state::<std::sync::Arc<BaseDatos>>()
        .inner()
        .clone()
        .pool()
        .await
        .map_err(|_| Error::DbNoCargada)
}

/// Prepara el CSV con BOM UTF-8 para que las planillas reconozcan los acentos.
fn bytes_csv(contenido: &str) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(3 + contenido.len());
    bytes.extend_from_slice(b"\xEF\xBB\xBF");
    bytes.extend_from_slice(contenido.as_bytes());
    bytes
}

/// Escribe un CSV de asientos en la ruta elegida (mismas reglas que el backup).
#[tauri::command]
pub async fn exportar_csv(app: AppHandle, ruta: String, contenido: String) -> Result<(), Error> {
    escribir_archivo(&app, &ruta, &bytes_csv(&contenido))
}

#[tauri::command]
pub async fn exportar_backup(
    app: AppHandle,
    ruta: String,
    clave: String,
) -> Result<ResumenBackup, Error> {
    let clave = Zeroizing::new(clave);
    let pool = obtener_pool(&app).await?;
    let (bytes, resumen) = exportar(&pool, &clave).await?;
    escribir_archivo(&app, &ruta, &bytes)?;
    Ok(resumen)
}

#[tauri::command]
pub async fn previsualizar_backup(
    app: AppHandle,
    ruta: String,
    clave: Option<String>,
) -> Result<PrevisualizacionBackup, Error> {
    let clave = clave.map(Zeroizing::new);
    let bytes = leer_archivo(&app, &ruta)?;
    let pool = obtener_pool(&app).await?;
    previsualizar(&pool, &bytes, clave.as_deref().map(|c| c.as_str())).await
}

#[tauri::command]
pub async fn importar_backup(
    app: AppHandle,
    ruta: String,
    clave: Option<String>,
) -> Result<ResumenBackup, Error> {
    let clave = clave.map(Zeroizing::new);
    let bytes = leer_archivo(&app, &ruta)?;
    let pool = obtener_pool(&app).await?;
    importar(&pool, &bytes, clave.as_deref().map(|c| c.as_str())).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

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

    /// Base cifrada de prueba con las mismas PRAGMAs que producción (WAL y
    /// foreign_keys). El TempDir debe vivir mientras se usa el pool.
    async fn pool_nueva() -> (tempfile::TempDir, SqlitePool) {
        let dir = tempfile::tempdir().expect("dir temporal");
        let ruta = dir.path().join("backup.db");
        let pool = crate::db::abrir_pool(&ruta, &[1u8; 32])
            .await
            .expect("pool SQLCipher");
        sqlx::raw_sql(ESQUEMA)
            .execute(&pool)
            .await
            .expect("aplicar esquema");
        (dir, pool)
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
            (
                "e0000001-0000-4000-8000-000000000001",
                10000,
                APERTURA,
                EFECTIVO,
            ),
            ("e0000002-0000-4000-8000-000000000002", 150000, SUELDO, CAJA),
            (
                "e0000003-0000-4000-8000-000000000003",
                15000,
                EFECTIVO,
                ALIMENTOS,
            ),
            ("e0000004-0000-4000-8000-000000000004", 5000, EFECTIVO, CAJA),
            (
                "e0000005-0000-4000-8000-000000000005",
                3000,
                TARJETA,
                ALIMENTOS,
            ),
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

    fn zip_cifrado(manifest: &[u8], contenido: &[u8]) -> Vec<u8> {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut cursor);
            let opciones =
                SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            zip.start_file(ARCHIVO_MANIFEST, opciones).unwrap();
            zip.write_all(manifest).unwrap();
            zip.start_file(ARCHIVO_DATOS_CIFRADO, opciones).unwrap();
            zip.write_all(contenido).unwrap();
            zip.finish().unwrap();
        }
        cursor.into_inner()
    }

    fn zip_con(manifest: &str, datos: &str) -> Vec<u8> {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut cursor);
            let opciones =
                SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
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
        let (_dir_origen, origen) = pool_nueva().await;
        sembrar(&origen).await;

        let (bytes, resumen) = exportar(&origen, "clave-segura").await.expect("exportar");
        assert_eq!(resumen.libros, 1);
        assert_eq!(resumen.cuentas, 11);
        assert_eq!(resumen.asientos, 5);

        let (_dir_destino, destino) = pool_nueva().await;
        let importado = importar(&destino, &bytes, Some("clave-segura"))
            .await
            .expect("importar");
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
    async fn importar_sobre_base_poblada_la_reemplaza_con_fk_reales() {
        let (_dir_origen, origen) = pool_nueva().await;
        sembrar(&origen).await;
        let (bytes, _) = exportar(&origen, "clave-segura").await.expect("exportar");

        let (_dir_destino, destino) = pool_nueva().await;
        sqlx::query("INSERT INTO libros (id, nombre, moneda) VALUES (?1, ?2, ?3)")
            .bind("99999999-9999-4999-8999-999999999999")
            .bind("Libro previo")
            .bind("USD")
            .execute(&destino)
            .await
            .expect("libro previo");

        let resumen = importar(&destino, &bytes, Some("clave-segura"))
            .await
            .expect("importar sobre datos existentes");
        assert_eq!(resumen.libros, 1);

        let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM libros")
            .fetch_one(&destino)
            .await
            .expect("contar libros");
        assert_eq!(total, 1, "el libro previo debe desaparecer");
        let nombre: String = sqlx::query_scalar("SELECT nombre FROM libros")
            .fetch_one(&destino)
            .await
            .expect("leer libro");
        assert_eq!(nombre, "Casa");
        assert_eq!(saldos(&origen).await, saldos(&destino).await);
    }

    #[tokio::test]
    async fn previsualizar_no_modifica_la_base() {
        let (_dir_origen, origen) = pool_nueva().await;
        sembrar(&origen).await;
        let (bytes, _) = exportar(&origen, "clave-segura")
            .await
            .expect("exportar");

        let (_dir_destino, destino) = pool_nueva().await;
        let previa = previsualizar(&destino, &bytes, Some("clave-segura"))
            .await
            .expect("previsualizar");

        assert_eq!(previa.libros, 1);
        assert_eq!(previa.cuentas, 11);
        assert_eq!(previa.asientos, 5);
        assert!(previa.monedas > 0);
        assert_eq!(previa.schema_version, SCHEMA_VERSION);
        assert!(!previa.app_version.is_empty());
        assert!(!previa.exported_at.is_empty());

        let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM asientos")
            .fetch_one(&destino)
            .await
            .expect("contar");
        assert_eq!(total, 0, "previsualizar no debe escribir");
    }

    #[tokio::test]
    async fn previsualizar_rechaza_clave_incorrecta_o_faltante() {
        let (_dir_origen, origen) = pool_nueva().await;
        sembrar(&origen).await;
        let (bytes, _) = exportar(&origen, "clave-segura")
            .await
            .expect("exportar");

        let (_dir_destino, destino) = pool_nueva().await;
        assert!(matches!(
            previsualizar(&destino, &bytes, Some("otra")).await,
            Err(Error::ClaveIncorrecta)
        ));
        assert!(matches!(
            previsualizar(&destino, &bytes, None).await,
            Err(Error::ClaveRequerida)
        ));
        let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM asientos")
            .fetch_one(&destino)
            .await
            .expect("contar");
        assert_eq!(total, 0);
    }

    #[tokio::test]
    async fn rechaza_version_incompatible_sin_tocar_datos() {
        let (_dir, pool) = pool_nueva().await;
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

        let error = importar(&pool, &zip_con(&manifest, &datos), None)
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
        let (_dir, pool) = pool_nueva().await;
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

        let error = importar(&pool, &zip_con(&manifest, &datos), None)
            .await
            .expect_err("debe rechazar");
        assert!(matches!(error, Error::MonedaFaltante(codigo) if codigo == "XXX"));
    }

    #[tokio::test]
    async fn un_asiento_invalido_hace_rollback() {
        let (_dir, pool) = pool_nueva().await;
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

        assert!(
            importar(&pool, &zip_con(&manifest, &datos), None)
                .await
                .is_err()
        );

        let asientos: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM asientos")
            .fetch_one(&pool)
            .await
            .expect("contar");
        assert_eq!(asientos, 5);
    }

    #[tokio::test]
    async fn el_backup_exportado_esta_cifrado_y_exige_la_clave() {
        let (_dir_origen, origen) = pool_nueva().await;
        sembrar(&origen).await;
        let (bytes, _) = exportar(&origen, "clave-segura")
            .await
            .expect("exportar cifrado");

        let mut zip = ZipArchive::new(Cursor::new(&bytes)).expect("zip");
        assert!(
            zip.by_name(ARCHIVO_DATOS).is_err(),
            "no debe quedar data.json en texto plano"
        );
        assert!(zip.by_name(ARCHIVO_DATOS_CIFRADO).is_ok());
        let manifest: Manifest = leer_json(&mut zip, ARCHIVO_MANIFEST).expect("manifest");
        assert!(manifest.cifrado.is_some());

        let (_dir_destino, destino) = pool_nueva().await;
        assert!(matches!(
            importar(&destino, &bytes, None).await,
            Err(Error::ClaveRequerida)
        ));
        assert!(matches!(
            importar(&destino, &bytes, Some("otra-clave")).await,
            Err(Error::ClaveIncorrecta)
        ));

        let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM asientos")
            .fetch_one(&destino)
            .await
            .expect("contar");
        assert_eq!(total, 0, "un fallo no debe tocar la base");
    }

    #[test]
    fn el_csv_lleva_bom_utf8() {
        let bytes = bytes_csv("fecha,monto\r\n2026-12-24,15.00\r\n");
        assert_eq!(&bytes[..3], b"\xEF\xBB\xBF");
        assert_eq!(&bytes[3..], b"fecha,monto\r\n2026-12-24,15.00\r\n");
    }

    #[test]
    fn escribir_y_leer_archivo_usa_el_plugin_fs() {
        let app = tauri::test::mock_builder()
            .plugin(tauri_plugin_fs::init())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .expect("mock app");

        let dir = std::env::temp_dir().join(format!("gastar-fs-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("crear dir");
        let ruta = dir.join("backup.zip");
        let ruta = ruta.to_str().expect("ruta utf-8");

        escribir_archivo(app.handle(), ruta, b"contenido").expect("escribir");
        assert_eq!(
            leer_archivo(app.handle(), ruta).expect("leer"),
            b"contenido"
        );

        escribir_archivo(app.handle(), ruta, b"contenido nuevo").expect("reescribir");
        assert_eq!(
            leer_archivo(app.handle(), ruta).expect("leer"),
            b"contenido nuevo"
        );
        assert!(
            !std::fs::read_dir(&dir)
                .expect("leer dir")
                .filter_map(Result::ok)
                .any(|entrada| entrada.path().extension().is_some_and(|e| e == "tmp")),
            "no debe quedar ningún archivo temporal"
        );

        std::fs::remove_file(ruta).ok();
        std::fs::remove_dir(dir).ok();
    }

    #[test]
    fn publicar_con_respaldo_reemplaza_y_limpia_el_bak() {
        let dir = tempfile::tempdir().expect("dir temporal");
        let destino = dir.path().join("backup.zip");
        let temporal = dir.path().join("backup.zip.tmp");
        std::fs::write(&destino, b"viejo").expect("viejo");
        std::fs::write(&temporal, b"nuevo").expect("temporal");

        publicar_con_respaldo(&temporal, &destino).expect("publicar");

        assert_eq!(std::fs::read(&destino).expect("leer"), b"nuevo");
        assert!(!temporal.exists());
        assert!(!dir.path().join("backup.zip.bak").exists());
    }

    #[test]
    fn publicar_con_respaldo_conserva_el_anterior_si_falla() {
        let dir = tempfile::tempdir().expect("dir temporal");
        let destino = dir.path().join("backup.zip");
        std::fs::write(&destino, b"viejo").expect("viejo");
        let temporal = dir.path().join("no-existe.tmp");

        let error = publicar_con_respaldo(&temporal, &destino)
            .expect_err("el rename sin temporal debe fallar");

        assert!(matches!(error, Error::Io(_)));
        assert_eq!(std::fs::read(&destino).expect("leer"), b"viejo");
        assert!(!dir.path().join("backup.zip.bak").exists());
        assert!(!temporal.exists());
    }

    #[test]
    fn publicar_con_respaldo_sin_destino_previo() {
        let dir = tempfile::tempdir().expect("dir temporal");
        let destino = dir.path().join("backup.zip");
        let temporal = dir.path().join("backup.zip.tmp");
        std::fs::write(&temporal, b"nuevo").expect("temporal");

        publicar_con_respaldo(&temporal, &destino).expect("publicar");

        assert_eq!(std::fs::read(&destino).expect("leer"), b"nuevo");
        assert!(!dir.path().join("backup.zip.bak").exists());
        assert!(!temporal.exists());
    }

    #[test]
    fn publicar_con_respaldo_ignora_un_bak_viejo() {
        let dir = tempfile::tempdir().expect("dir temporal");
        let destino = dir.path().join("backup.zip");
        let respaldo = dir.path().join("backup.zip.bak");
        let temporal = dir.path().join("backup.zip.tmp");
        std::fs::write(&destino, b"viejo").expect("viejo");
        std::fs::write(&respaldo, b"bak-viejo").expect("bak");
        std::fs::write(&temporal, b"nuevo").expect("temporal");

        publicar_con_respaldo(&temporal, &destino).expect("publicar");

        assert_eq!(std::fs::read(&destino).expect("leer"), b"nuevo");
        assert!(!respaldo.exists());
    }

    #[tokio::test]
    async fn el_backup_nuevo_autentica_el_manifiesto() {
        let (_dir, pool) = pool_nueva().await;
        sembrar(&pool).await;
        let (bytes, _) = exportar(&pool, "clave-segura").await.expect("exportar");

        let mut zip = ZipArchive::new(Cursor::new(&bytes)).expect("zip");
        let manifest: Manifest = leer_json(&mut zip, ARCHIVO_MANIFEST).expect("manifest");
        assert_eq!(manifest.cifrado.expect("cifrado").aad_version, 2);
    }

    #[tokio::test]
    async fn manipular_el_manifiesto_invalida_el_backup() {
        let (_dir_origen, origen) = pool_nueva().await;
        sembrar(&origen).await;
        let (bytes, _) = exportar(&origen, "clave-segura")
            .await
            .expect("exportar");

        let mut zip = ZipArchive::new(Cursor::new(&bytes)).expect("zip");
        let mut manifest_texto = String::new();
        zip.by_name(ARCHIVO_MANIFEST)
            .expect("manifest")
            .read_to_string(&mut manifest_texto)
            .expect("leer manifest");
        let mut contenido = Vec::new();
        zip.by_name(ARCHIVO_DATOS_CIFRADO)
            .expect("datos")
            .read_to_end(&mut contenido)
            .expect("leer datos");

        // `exportedAt` viajaba sin autenticar en v1: con v2 el tag GCM falla.
        let mut manifest: serde_json::Value =
            serde_json::from_str(&manifest_texto).expect("json");
        manifest["exportedAt"] =
            serde_json::Value::String("1999-01-01T00:00:00.000Z".into());
        let manipulado = serde_json::to_vec(&manifest).expect("serializar");

        let (_dir_destino, destino) = pool_nueva().await;
        let resultado = importar(
            &destino,
            &zip_cifrado(&manipulado, &contenido),
            Some("clave-segura"),
        )
        .await;
        assert!(
            matches!(resultado, Err(Error::ClaveIncorrecta)),
            "un manifiesto alterado debe rechazarse: {resultado:?}"
        );
    }

    #[tokio::test]
    async fn importa_un_backup_legacy_con_aad_v1() {
        let manifest = Manifest {
            schema_version: SCHEMA_VERSION,
            app_version: "0.4.0".into(),
            exported_at: "2026-01-01T00:00:00.000Z".into(),
            monedas: vec![],
            cifrado: Some(Cifrado {
                algoritmo: "AES-256-GCM".into(),
                kdf: "argon2id".into(),
                salt: BASE64.encode([7u8; LARGO_SAL]),
                nonce: BASE64.encode([8u8; LARGO_NONCE]),
                m_cost: M_COST,
                t_cost: T_COST,
                p_cost: P_COST,
                aad_version: 1,
            }),
        };
        let datos = DatosBackup {
            monedas: vec![],
            libros: vec![],
            cuentas: vec![],
            asientos: vec![],
        };
        let json = serde_json::to_vec(&datos).expect("datos");
        let contenido = cifrar("clave-segura", &json, &manifest).expect("cifrar legacy");
        let manifest_json = serde_json::to_vec(&manifest).expect("manifest");
        let bytes = zip_cifrado(&manifest_json, &contenido);

        let (_dir, pool) = pool_nueva().await;
        sembrar(&pool).await;
        let resumen = importar(&pool, &bytes, Some("clave-segura"))
            .await
            .expect("importar legacy");
        assert_eq!(resumen.libros, 0);
        let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM libros")
            .fetch_one(&pool)
            .await
            .expect("contar");
        assert_eq!(total, 0, "el backup v1 reemplaza los datos");
    }

    #[test]
    fn rechaza_kdf_y_tamano_fuera_de_rango() {
        assert!(validar_kdf(M_COST, T_COST, P_COST).is_ok());
        assert!(validar_kdf(M_COST_MAX, T_COST_MAX, P_COST_MAX).is_ok());
        assert!(validar_kdf(M_COST_MAX + 1, T_COST, P_COST).is_err());
        assert!(validar_kdf(M_COST, T_COST_MAX + 1, P_COST).is_err());
        assert!(validar_kdf(M_COST, T_COST, P_COST_MAX + 1).is_err());

        assert!(validar_tamano(LIMITE_DESCOMPRIMIDO).is_ok());
        assert!(validar_tamano(LIMITE_DESCOMPRIMIDO + 1).is_err());
    }

    #[test]
    fn rechaza_sal_de_backup_con_largo_incorrecto() {
        let manifest = Manifest {
            schema_version: SCHEMA_VERSION,
            app_version: "test".into(),
            exported_at: "2026-01-01T00:00:00.000Z".into(),
            monedas: vec![],
            cifrado: Some(Cifrado {
                algoritmo: "AES-256-GCM".into(),
                kdf: "argon2id".into(),
                salt: BASE64.encode([0u8; 8]),
                nonce: BASE64.encode([0u8; LARGO_NONCE]),
                m_cost: M_COST,
                t_cost: T_COST,
                p_cost: P_COST,
                aad_version: 2,
            }),
        };
        // La validación de la sal ocurre antes de derivar: no cuesta Argon2.
        assert!(matches!(
            descifrar("clave-suficiente", &manifest, b"no-importa"),
            Err(Error::Cifrado(_))
        ));
    }
}
