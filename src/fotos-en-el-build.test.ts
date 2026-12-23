import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { conLaMarcaDeLasFotos, marcaDeLasFotos } from "./fotos-en-el-build";

describe("quien ya había entrado ve las fotos nuevas de los juegos", () => {
  it("la marca cambia si cambia una foto de cualquier carpeta, y si no, es la misma", () => {
    const dir = mkdtempSync(join(tmpdir(), "fotos-"));
    try {
      mkdirSync(join(dir, "carta"));
      writeFileSync(join(dir, "race.webp"), "uno");
      writeFileSync(join(dir, "carta", "race.webp"), "dos");
      const antes = marcaDeLasFotos(dir);
      expect(antes).toMatch(/^\?v=[0-9a-f]{8}$/);
      expect(marcaDeLasFotos(dir)).toBe(antes);
      writeFileSync(join(dir, "carta", "race.webp"), "tres");
      expect(marcaDeLasFotos(dir)).not.toBe(antes);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("en la página la lleva cada foto, una sola vez, y lo demás no se toca", () => {
    const html = '<source srcset="/juegos/portada/race-360.webp 360w, /juegos/portada/race.webp 640w"><img src="/juegos/race.webp"><img src="/mundos/race.webp?v=1"><a href="/juegos.html">';
    const con = conLaMarcaDeLasFotos(html, "?v=ab");
    expect(con).toBe('<source srcset="/juegos/portada/race-360.webp?v=ab 360w, /juegos/portada/race.webp?v=ab 640w"><img src="/juegos/race.webp?v=ab"><img src="/mundos/race.webp?v=1"><a href="/juegos.html">');
    expect(conLaMarcaDeLasFotos(con, "?v=ab")).toBe(con);
  });

  it("todo el código que pide una foto de los juegos le pone la marca", () => {
    const raiz = resolve("src"), sin: string[] = [];
    let con = 0;
    for (const f of readdirSync(raiz, { recursive: true }) as string[]) {
      if (!f.endsWith(".ts") || f.endsWith(".test.ts") || f.includes("en-el-build")) continue;
      for (const [i, l] of readFileSync(join(raiz, f), "utf8").split("\n").entries()) {
        const pedidos = l.replace(/^\s*(?:\*|\/\/|\/\*\*).*/, "").match(/[`"(]\/juegos\//g)?.length ?? 0;
        if (!pedidos) continue;
        con += pedidos;
        if ((l.match(/VITE_FOTOS/g)?.length ?? 0) < 1) sin.push(`${f}:${i + 1}`);
      }
    }
    expect(sin).toEqual([]);
    expect(con).toBeGreaterThan(12);
  });
});
