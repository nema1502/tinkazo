import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { NOMBRES_DEL_SISTEMA, revisarCarpeta } from "./sin-entorno-del-sistema.mjs";

const carpetas = [];
function carpeta() {
  const d = mkdtempSync(join(tmpdir(), "sin-entorno-sistema-"));
  carpetas.push(d);
  return d;
}
afterEach(() => {
  for (const d of carpetas.splice(0)) rmSync(d, { recursive: true, force: true });
});

function escribir(dir, relativa, contenido) {
  const ruta = join(dir, relativa);
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, contenido);
}

const mapa = (...contenidos) =>
  JSON.stringify({
    version: 3,
    sources: contenidos.map((_, i) => `../../src/${i}.ts`),
    sourcesContent: contenidos,
    mappings: "",
  });

function distLimpio() {
  const d = carpeta();
  escribir(d, "index.html", "<!doctype html><title>x</title>");
  escribir(d, "assets/index-abc.js", "console.log(1)");
  escribir(d, "assets/index-abc.js.map", mapa("console.log(1)"));
  return d;
}

describe("la revisión de una carpeta construida", () => {
  it("la lista tiene exactamente los tres nombres del autor y del mensaje", () => {
    expect(NOMBRES_DEL_SISTEMA).toEqual([
      "VITE_VERCEL_GIT_COMMIT_MESSAGE",
      "VITE_VERCEL_GIT_COMMIT_AUTHOR_NAME",
      "VITE_VERCEL_GIT_COMMIT_AUTHOR_LOGIN",
    ]);
  });

  it("una carpeta limpia pasa", () => {
    const r = revisarCarpeta(distLimpio());
    expect(r.ok).toBe(true);
    expect(r.problemas).toEqual([]);
  });

  it.each(NOMBRES_DEL_SISTEMA)("%s en JavaScript no pasa y no revela su valor", (nombre) => {
    const d = distLimpio();
    escribir(d, "assets/x.js", `const e={${nombre}:"mensaje secreto del commit"};const otra={${nombre}:"otro"};`);
    const r = revisarCarpeta(d);
    expect(r.ok).toBe(false);
    expect(r.problemas).toEqual([`assets/x.js trae ${nombre}`]);
    expect(r.problemas.join("\n")).not.toContain("mensaje secreto del commit");
  });

  it("un nombre dentro de sourcesContent en un mapa no pasa", () => {
    const d = distLimpio();
    escribir(d, "assets/x.js.map", mapa('const e={VITE_VERCEL_GIT_COMMIT_MESSAGE:"mensaje secreto del commit"};'));
    const r = revisarCarpeta(d);
    expect(r.ok).toBe(false);
    expect(r.problemas).toEqual(["assets/x.js.map trae VITE_VERCEL_GIT_COMMIT_MESSAGE"]);
  });

  it("un nombre dentro de HTML no pasa", () => {
    const d = distLimpio();
    escribir(d, "otra.html", "<script>const e={VITE_VERCEL_GIT_COMMIT_AUTHOR_NAME:\"autor\"}</script>");
    const r = revisarCarpeta(d);
    expect(r.ok).toBe(false);
    expect(r.problemas).toEqual(["otra.html trae VITE_VERCEL_GIT_COMMIT_AUTHOR_NAME"]);
  });

  it("una extensión que no es de texto se ignora", () => {
    const d = distLimpio();
    escribir(d, "assets/x.png", "VITE_VERCEL_GIT_COMMIT_AUTHOR_LOGIN");
    const r = revisarCarpeta(d);
    expect(r.ok).toBe(true);
    expect(r.problemas).toEqual([]);
  });

  it("una carpeta que no existe no pasa y el problema la nombra", () => {
    const ausente = join(carpeta(), "ausente");
    const r = revisarCarpeta(ausente);
    expect(r.ok).toBe(false);
    expect(r.problemas).toEqual([`no existe la carpeta ${ausente}`]);
  });

  it("devuelve como mucho diez problemas", () => {
    const d = distLimpio();
    for (let i = 0; i < 12; i++) escribir(d, `assets/x${i}.js`, "VITE_VERCEL_GIT_COMMIT_MESSAGE");
    const r = revisarCarpeta(d);
    expect(r.ok).toBe(false);
    expect(r.problemas.length).toBeLessThanOrEqual(10);
  });
});

describe("el comando y la revisión automática", () => {
  it("ci.yml revisa los dos armados con los nombres y comandos exactos", () => {
    const ci = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8").replace(/\r/g, "");
    expect(ci).toContain(
      "      - name: El armado del sitio no trae el autor ni el mensaje del último commit\n" +
        "        run: node scripts/check-sin-entorno-del-sistema.mjs dist",
    );
    expect(ci).toContain(
      "      - name: El armado con las variables del sistema puestas no las trae\n" +
        "        run: node scripts/check-sin-entorno-del-sistema.mjs dist-llave",
    );
  });

  it("el armado con la prueba recibe las tres variables en su bloque env", () => {
    const ci = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8").replace(/\r/g, "");
    expect(ci).toContain(
      "      - name: Armado con la prueba de la llave\n" +
        "        env:\n" +
        "          VITE_VERCEL_GIT_COMMIT_MESSAGE: mensaje-de-prueba\n" +
        "          VITE_VERCEL_GIT_COMMIT_AUTHOR_NAME: autor-de-prueba\n" +
        "          VITE_VERCEL_GIT_COMMIT_AUTHOR_LOGIN: usuario-de-prueba\n" +
        "        run: VITE_PRUEBA_LLAVE=1 pnpm exec vite build --outDir dist-llave",
    );
  });
});
