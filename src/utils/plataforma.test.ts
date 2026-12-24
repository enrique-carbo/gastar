import { describe, expect, it } from "vitest";
import { esAndroid } from "./plataforma";

describe("esAndroid", () => {
  it("detecta el user agent de un Android", () => {
    expect(
      esAndroid(
        "Mozilla/5.0 (Linux; Android 12; TCL 30 SE) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36",
      ),
    ).toBe(true);
  });

  it("no confunde escritorio Linux, Windows ni macOS con Android", () => {
    expect(
      esAndroid("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0"),
    ).toBe(false);
    expect(
      esAndroid("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0"),
    ).toBe(false);
    expect(
      esAndroid("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/120.0"),
    ).toBe(false);
  });
});
