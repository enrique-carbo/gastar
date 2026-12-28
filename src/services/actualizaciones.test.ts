import { describe, expect, it } from "vitest";
import { APP } from "../config/app";
import { consultarActualizacion } from "./actualizaciones";

const URL_RELEASE = `${APP.repositorio}/releases/tag/v0.6.4`;

function respuestaJson(cuerpo: string, estado = 200): Response {
  return new Response(cuerpo, { status: estado });
}

function release(tag: string, url = URL_RELEASE): Response {
  return respuestaJson(
    JSON.stringify({ tag_name: tag, html_url: url }),
  );
}

const versionActual = async () => "0.6.3";

describe("consultarActualizacion", () => {
  it("avisa cuando hay una versión nueva", async () => {
    const resultado = await consultarActualizacion({
      obtenerVersion: versionActual,
      fetchImpl: async () => release("v0.6.4"),
    });
    expect(resultado).toEqual({
      actual: "0.6.3",
      version: "0.6.4",
      url: URL_RELEASE,
      disponible: true,
    });
  });

  it("informa que está al día cuando las versiones coinciden", async () => {
    const resultado = await consultarActualizacion({
      obtenerVersion: versionActual,
      fetchImpl: async () => release("v0.6.3", `${APP.repositorio}/releases/tag/v0.6.3`),
    });
    expect(resultado.disponible).toBe(false);
    expect(resultado.version).toBe("0.6.3");
  });

  it("maneja falta de conexión", async () => {
    await expect(
      consultarActualizacion({
        obtenerVersion: versionActual,
        fetchImpl: async () => {
          throw new Error("offline");
        },
      }),
    ).rejects.toThrow("No se pudo conectar con GitHub");
  });

  it("explica el límite de consultas de GitHub", async () => {
    for (const estado of [403, 429]) {
      await expect(
        consultarActualizacion({
          obtenerVersion: versionActual,
          fetchImpl: async () => respuestaJson("{}", estado),
        }),
      ).rejects.toThrow("GitHub limitó las consultas");
    }
  });

  it("rechaza respuestas inválidas o de otro sitio", async () => {
    await expect(
      consultarActualizacion({
        obtenerVersion: versionActual,
        fetchImpl: async () => respuestaJson("no-json"),
      }),
    ).rejects.toThrow("La respuesta de GitHub no es válida");

    await expect(
      consultarActualizacion({
        obtenerVersion: versionActual,
        fetchImpl: async () =>
          release("v0.6.4", "https://example.com/releases/tag/v0.6.4"),
      }),
    ).rejects.toThrow("enlace de release inesperado");
  });

  it("falla con mensaje claro si no puede leer la versión instalada", async () => {
    await expect(
      consultarActualizacion({
        obtenerVersion: async () => {
          throw new Error("sin tauri");
        },
        fetchImpl: async () => release("v0.6.4"),
      }),
    ).rejects.toThrow("No se pudo leer la versión instalada");
  });
});
