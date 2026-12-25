import { describe, expect, it } from "vitest";
import {
  esVersionMasNueva,
  parsearReleaseGithub,
  parsearVersion,
} from "./version";

describe("parsearVersion", () => {
  it("acepta versiones con y sin prefijo v", () => {
    expect(parsearVersion("v0.6.2")).toEqual({
      mayor: 0,
      menor: 6,
      parche: 2,
    });
    expect(parsearVersion("1.10.0")).toEqual({
      mayor: 1,
      menor: 10,
      parche: 0,
    });
  });

  it("rechaza formatos inválidos", () => {
    expect(parsearVersion("0.6")).toBeNull();
    expect(parsearVersion("0.6.2-beta")).toBeNull();
    expect(parsearVersion("abc")).toBeNull();
  });
});

describe("esVersionMasNueva", () => {
  it("compara componentes numéricos, no strings", () => {
    expect(esVersionMasNueva("0.6.2", "0.6.10")).toBe(true);
    expect(esVersionMasNueva("0.6.2", "0.7.0")).toBe(true);
    expect(esVersionMasNueva("1.0.0", "0.99.99")).toBe(false);
  });

  it("trata iguales o inválidas como que no hay actualización", () => {
    expect(esVersionMasNueva("0.6.2", "0.6.2")).toBe(false);
    expect(esVersionMasNueva("0.6.2", "v0.6.2")).toBe(false);
    expect(esVersionMasNueva("0.6.2", "no-es-version")).toBe(false);
  });
});

describe("parsearReleaseGithub", () => {
  const REPO = "https://github.com/enrique-carbo/gastar";

  it("extrae versión y URL de una release válida", () => {
    expect(
      parsearReleaseGithub(
        {
          tag_name: "v0.7.0",
          html_url:
            "https://github.com/enrique-carbo/gastar/releases/tag/v0.7.0",
        },
        REPO,
      ),
    ).toEqual({
      version: "0.7.0",
      url: "https://github.com/enrique-carbo/gastar/releases/tag/v0.7.0",
    });
  });

  it("rechaza respuestas incompletas o URLs de otro sitio", () => {
    expect(() => parsearReleaseGithub(null, REPO)).toThrow();
    expect(() =>
      parsearReleaseGithub({ tag_name: "v0.7.0" }, REPO),
    ).toThrow();
    expect(() =>
      parsearReleaseGithub(
        {
          tag_name: "v0.7.0",
          html_url: "https://example.com/releases/tag/v0.7.0",
        },
        REPO,
      ),
    ).toThrow();
  });

  it("rechaza tags que no son semver", () => {
    expect(() =>
      parsearReleaseGithub(
        { tag_name: "latest", html_url: `${REPO}/releases/tag/latest` },
        REPO,
      ),
    ).toThrow();
  });
});
