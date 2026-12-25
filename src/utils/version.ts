export interface VersionSemver {
  mayor: number;
  menor: number;
  parche: number;
}

/** Parsea una versión `vMAYOR.MENOR.PARCHE` o sin `v`; null si no es válida. */
export function parsearVersion(texto: string): VersionSemver | null {
  const coincidencia = /^v?(\d+)\.(\d+)\.(\d+)$/i.exec(texto.trim());
  if (!coincidencia) return null;
  const [mayor, menor, parche] = coincidencia
    .slice(1, 4)
    .map((parte) => Number(parte));
  if (
    !Number.isSafeInteger(mayor) ||
    !Number.isSafeInteger(menor) ||
    !Number.isSafeInteger(parche)
  ) {
    return null;
  }
  return { mayor, menor, parche };
}

/** Compara versiones semver simples por componentes numéricos. */
export function esVersionMasNueva(actual: string, remota: string): boolean {
  const a = parsearVersion(actual);
  const r = parsearVersion(remota);
  if (!a || !r) return false;
  if (r.mayor !== a.mayor) return r.mayor > a.mayor;
  if (r.menor !== a.menor) return r.menor > a.menor;
  return r.parche > a.parche;
}

export interface ReleaseGithub {
  version: string;
  url: string;
}

/**
 * Valida la respuesta de `GET /releases/latest` de GitHub. Devuelve una
 * versión limpia y solo acepta URLs de release del repositorio esperado.
 */
export function parsearReleaseGithub(
  datos: unknown,
  repositorio: string,
): ReleaseGithub {
  if (typeof datos !== "object" || datos === null) {
    throw new Error("Respuesta inesperada de GitHub.");
  }
  const registro = datos as Record<string, unknown>;
  const tag = registro.tag_name;
  const url = registro.html_url;
  if (typeof tag !== "string" || typeof url !== "string") {
    throw new Error("Respuesta inesperada de GitHub.");
  }
  const version = tag.trim().replace(/^v/i, "");
  if (!parsearVersion(version)) {
    throw new Error("GitHub devolvió una versión inválida.");
  }
  const base = `${repositorio.replace(/\/$/, "")}/releases/`;
  if (!url.startsWith(base)) {
    throw new Error("GitHub devolvió un enlace de release inesperado.");
  }
  return { version, url };
}
