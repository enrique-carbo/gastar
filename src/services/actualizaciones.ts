import { getVersion } from "@tauri-apps/api/app";
import { APP } from "../config/app";
import {
  esVersionMasNueva,
  parsearReleaseGithub,
} from "../utils/version";

const API_ULTIMA_RELEASE = `${APP.repositorio.replace(
  "https://github.com/",
  "https://api.github.com/repos/",
)}/releases/latest`;

export interface ResultadoActualizacion {
  actual: string;
  version: string;
  url: string;
  disponible: boolean;
}

interface OpcionesConsulta {
  /** Permite inyectar la versión instalada en tests. */
  obtenerVersion?: () => Promise<string>;
  /** Permite inyectar `fetch` en tests sin red. */
  fetchImpl?: typeof fetch;
}

/**
 * Consulta la última release pública en GitHub. Solo se llama cuando el
 * usuario pide buscar actualizaciones; no se ejecuta al iniciar ni en segundo
 * plano. No descarga ni instala nada.
 */
export async function consultarActualizacion(
  opciones: OpcionesConsulta = {},
): Promise<ResultadoActualizacion> {
  const obtenerVersion = opciones.obtenerVersion ?? getVersion;
  const fetchImpl = opciones.fetchImpl ?? fetch;

  let actual: string;
  try {
    actual = await obtenerVersion();
  } catch {
    throw new Error("No se pudo leer la versión instalada.");
  }

  let respuesta: Response;
  try {
    respuesta = await fetchImpl(API_ULTIMA_RELEASE, { cache: "no-store" });
  } catch {
    throw new Error("No se pudo conectar con GitHub. Revisá tu conexión.");
  }

  if (respuesta.status === 403 || respuesta.status === 429) {
    throw new Error(
      "GitHub limitó las consultas por ahora. Probá de nuevo más tarde.",
    );
  }
  if (!respuesta.ok) {
    throw new Error(`GitHub respondió con error (HTTP ${respuesta.status}).`);
  }

  let datos: unknown;
  try {
    datos = await respuesta.json();
  } catch {
    throw new Error("La respuesta de GitHub no es válida.");
  }

  const release = parsearReleaseGithub(datos, APP.repositorio);
  return {
    actual,
    version: release.version,
    url: release.url,
    disponible: esVersionMasNueva(actual, release.version),
  };
}
