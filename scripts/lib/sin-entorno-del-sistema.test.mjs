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

/**
 * Los pasos de la revisión automática, leídos por renglones y sin fijar sangrías ni nombres: cada paso trae el trabajo
 * al que pertenece, su orden en el archivo, el comando de su `run` y las variables de su `env`. Un paso empieza en un
 * renglón de lista con una de las claves de un paso y sigue mientras los renglones tengan más sangría que su guion.
 */
function pasosDeUnYaml(texto) {
  const renglones = texto.split(/\r?\n/);
  const sangria = (r) => r.length - r.trimStart().length;
  const pasos = [];
  let trabajo = "";
  let sangriaDeTrabajos = -1;
  let paso = null;
  for (const renglon of renglones) {
    const limpio = renglon.trim();
    if (limpio === "" || limpio.startsWith("#")) continue;
    if (/^jobs:\s*$/.test(limpio) && sangria(renglon) === 0) {
      sangriaDeTrabajos = -2;
      continue;
    }
    if (sangriaDeTrabajos === -2) sangriaDeTrabajos = sangria(renglon);
    if (sangriaDeTrabajos >= 0 && sangria(renglon) === sangriaDeTrabajos && /^[\w-]+:\s*$/.test(limpio)) {
      trabajo = limpio.replace(/:\s*$/, "");
      paso = null;
      continue;
    }
    if (/^- (?:name|run|uses|if|id|env|with):/.test(limpio)) {
      paso = { trabajo, orden: pasos.length, guion: sangria(renglon), renglones: [renglon.replace("- ", "  ")] };
      pasos.push(paso);
      continue;
    }
    if (paso && sangria(renglon) > paso.guion) paso.renglones.push(renglon);
    else paso = null;
  }
  return pasos.map((p) => {
    const clave = p.guion + 2;
    const enClave = p.renglones.filter((r) => sangria(r) === clave);
    const clavePropia = (nombre) => enClave.map((r) => new RegExp(`^${nombre}:\\s*(.*)$`).exec(r.trim())).find(Boolean)?.[1];
    const run = clavePropia("run") ?? "";
    const env = {};
    const desde = p.renglones.findIndex((r) => sangria(r) === clave && r.trim() === "env:");
    if (desde >= 0) {
      for (const r of p.renglones.slice(desde + 1)) {
        if (sangria(r) <= clave) break;
        const m = /^(\w+):\s*(.*)$/.exec(r.trim());
        if (m) env[m[1]] = m[2];
      }
    }
    // `condicion` y `seguirSiFalla` son `undefined` cuando el paso no trae esa clave: un paso que las tiene puede no correr o no frenar nada.
    return { trabajo: p.trabajo, orden: p.orden, run, env, condicion: clavePropia("if"), seguirSiFalla: clavePropia("continue-on-error") };
  });
}

/** El valor de una variable del env de un paso, sin las comillas que lo rodean: `""` y `''` quedan vacíos. */
const sinComillas = (valor = "") => valor.trim().replace(/^(["'])(.*)\1$/, "$2").trim();

const pasosDelCi = () => pasosDeUnYaml(readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8"));

describe("el comando y la revisión automática", () => {
  const pasos = pasosDelCi();
  const revisa = (carpeta) => pasos.filter((p) => new RegExp(`check-sin-entorno-del-sistema\\.mjs ${carpeta}(\\s|$)`).test(p.run));
  /** El armado que escribe `dist` es el del comando `pnpm build`, y el de `dist-llave` el que lo dice con `--outDir`. */
  const armaDist = (p) => /(^|\s)pnpm build(\s|$)/.test(p.run) && !p.run.includes("--outDir");
  const armaDistLlave = (p) => /vite build\b/.test(p.run) && /--outDir dist-llave(\s|$)/.test(p.run);

  it("hay un paso que revisa dist y otro que revisa dist-llave", () => {
    expect(revisa("dist")).toHaveLength(1);
    expect(revisa("dist-llave")).toHaveLength(1);
  });

  it("cada revisión corre después del armado que escribe esa carpeta, en el mismo trabajo", () => {
    for (const [carpeta, arma] of [
      ["dist", armaDist],
      ["dist-llave", armaDistLlave],
    ]) {
      const [revision] = revisa(carpeta);
      const armados = pasos.filter((p) => arma(p) && p.trabajo === revision.trabajo && p.orden < revision.orden);
      expect(armados, `ningún armado de ${carpeta} antes de su revisión`).toHaveLength(1);
    }
  });

  it("los dos armados llevan las tres variables del sistema en su env, con un valor de prueba cada una", () => {
    const armados = pasos.filter((p) => armaDist(p) || armaDistLlave(p));
    expect(armados).toHaveLength(2);
    for (const armado of armados) {
      for (const nombre of NOMBRES_DEL_SISTEMA) expect(sinComillas(armado.env[nombre]), `${nombre} en ${armado.run}`).not.toBe("");
      expect(Object.keys(armado.env).filter((n) => NOMBRES_DEL_SISTEMA.includes(n)).sort()).toEqual([...NOMBRES_DEL_SISTEMA].sort());
    }
  });

  it("las dos revisiones no se pueden saltear: ni continue-on-error ni if", () => {
    for (const carpeta of ["dist", "dist-llave"]) {
      const [revision] = revisa(carpeta);
      expect(revision.seguirSiFalla, `continue-on-error en la revisión de ${carpeta}`).toBeUndefined();
      expect(revision.condicion, `if en la revisión de ${carpeta}`).toBeUndefined();
    }
  });

  it("el lector ve el if y el continue-on-error de un paso, y las comillas vacías no cuentan como un valor", () => {
    const yaml = [
      "jobs:",
      "  uno:",
      "    steps:",
      "      - run: pnpm build",
      "        env:",
      '          A: ""',
      "          B: 'x'",
      "          C: valor",
      "      - if: always()",
      "        run: node scripts/check-sin-entorno-del-sistema.mjs dist",
      "      - run: node scripts/check-sin-entorno-del-sistema.mjs dist-llave",
      "        continue-on-error: true",
      "      - run: otra cosa",
    ].join("\n");
    const leidos = pasosDeUnYaml(yaml);
    expect(leidos.map((p) => [p.condicion, p.seguirSiFalla])).toEqual([
      [undefined, undefined],
      ["always()", undefined],
      [undefined, "true"],
      [undefined, undefined],
    ]);
    expect(["A", "B", "C", "D"].map((n) => sinComillas(leidos[0].env[n]))).toEqual(["", "x", "valor", ""]);
    expect(sinComillas("'  '")).toBe("");
  });

  it("el lector de pasos no depende de la sangría ni del nombre, y separa los trabajos", () => {
    const yaml = [
      "jobs:",
      "    uno:",
      "        steps:",
      "            # un comentario suelto",
      "            - uses: algo/accion@v1",
      "            - env:",
      "                  A: uno",
      "                  B: dos",
      "              run: pnpm build",
      "            - name: otro nombre",
      "              run: node scripts/check-sin-entorno-del-sistema.mjs dist",
      "    dos:",
      "        steps:",
      "            - run: pnpm build",
    ].join("\n");
    const leidos = pasosDeUnYaml(yaml);
    expect(leidos.map((p) => [p.trabajo, p.run])).toEqual([
      ["uno", ""],
      ["uno", "pnpm build"],
      ["uno", "node scripts/check-sin-entorno-del-sistema.mjs dist"],
      ["dos", "pnpm build"],
    ]);
    expect(leidos[1].env).toEqual({ A: "uno", B: "dos" });
    expect(leidos[3].env).toEqual({});
  });

  it("el archivo real tiene varios trabajos y pasos", () => {
    expect(pasos.length).toBeGreaterThan(10);
    expect(new Set(pasos.map((p) => p.trabajo)).size).toBeGreaterThan(3);
  });
});
