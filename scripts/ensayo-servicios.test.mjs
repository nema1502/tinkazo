// El ensayo del portero y de la sala antes de publicarlos (scripts/ensayo-servicios.mjs) y su flujo con un botón: qué se cuenta
// como falla, qué pasa si una parte se corta, si el grifo no da fondos o si el armado no sale limpio, y que el flujo no pueda
// publicar nada. Sin red: los programas son de mentira.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GUION, contarPruebas, correrPartes, correrPrograma, elegirVersiones, juzgarParte, partesDelEnsayo, porQueNoAlcanza, resumenDelEnsayo, salioBien, veredicto } from "./lib/ensayo-servicios.mjs";
import { VERSION_DE_WRANGLER } from "./lib/wrangler-local.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const COMMIT = "a".repeat(40);
const VIEJA = "b".repeat(40);
const parte = (clave) => partesDelEnsayo({ salaPublicada: VIEJA }).find((p) => p.clave === clave);
const LAS_DOS = "Se puede publicar el portero y la sala";
const SOLO_EL_PORTERO = "Se puede publicar el portero, y a la sala le falta una parte";
const TODAVIA_NO = "No se puede publicar todavía";
/** Lo último que dice el programa de cada parte cuando llegó al final con todo bien, tal como sale en una corrida. */
const FINALES = {
  herramienta: `npm warn deprecated algo\n${VERSION_DE_WRANGLER}`,
  preparar: "pidiendo fondos al grifo de testnet…\nlisto. P = GAAA  W = GBBB",
  "preparar-llave": "previo: la red de prueba está como la dejó preparar-testnet.mjs (ledger 6439985)",
  hoy: "89 de 89 pruebas en verde\nOK    probar.mjs de hoy en verde\n\nTodo en verde. Salida de wrangler en la carpeta",
  llave: "83 de 83 pruebas en verde\nOK    reinicio\n44 de 44 pruebas en verde\n\nTodo en verde. Salida de wrangler en la carpeta",
  evento: "25 de 25 pruebas en verde\n\nTodo en verde. Salida de wrangler en la carpeta",
  sala: "Todo en verde\n\n== El lugar del día, apagado\nOK    lugar\n\nEl lugar del día, todo en verde",
  "sala-vieja": "Todo en verde, 8 comprobaciones no aplican\nATENCION: algo",
  armado: "testnet: 3 archivos, 2808.3 KB de código, limpio\nmainnet: 3 archivos, 2808.3 KB de código, limpio\nEl portero que se despliega sale limpio en las dos redes.",
  "armado-sala": "sala: 3 archivos, 1500.0 KB de código, limpio\nLa sala que se despliega sale limpia.",
};
const enVerde = (clave) => ({ codigo: 0, texto: `OK    una\nOK    otra\n${FINALES[clave]}\n` });
/** Corre todas las partes con lo que contesta cada una, y las demás en verde. */
const ensayar = async (contestan = {}, { salaPublicada = VIEJA, ...opciones } = {}) => {
  const corridas = [];
  const resultados = await correrPartes(partesDelEnsayo({ salaPublicada }), {
    correr: async (p) => {
      corridas.push(p.clave);
      const r = contestan[p.clave];
      if (r instanceof Error) throw r;
      return r ?? enVerde(p.clave);
    },
    ...opciones,
  });
  return { corridas, resultados, de: (clave) => resultados.find((r) => r.parte.clave === clave) };
};

let carpeta;
beforeAll(() => {
  carpeta = mkdtempSync(join(tmpdir(), "ensayo-servicios-"));
});
afterAll(() => rmSync(carpeta, { recursive: true, force: true }));

describe("las partes", () => {
  it("todas corren un guion que existe, y ninguna pide algo que no esté antes", () => {
    const partes = partesDelEnsayo({ salaPublicada: VIEJA });
    partes.forEach((p, i) => {
      if (p.orden) expect(existsSync(join(RAIZ, p.orden[0])), p.clave).toBe(true);
      for (const pedida of p.pide) expect(partes.slice(0, i).some((x) => x.clave === pedida), `${p.clave} pide ${pedida}`).toBe(true);
    });
  });

  it("la sala nueva sobre lo que guardó la publicada está siempre, y sin el commit de la publicada no corre", async () => {
    expect(parte("sala-vieja").orden.slice(-2)).toEqual(["--desde", VIEJA]);
    expect(parte("sala-vieja").faltaDato).toBeNull();
    const { corridas, de } = await ensayar({}, { salaPublicada: "" });
    expect(corridas).not.toContain("sala-vieja");
    expect(de("sala-vieja")).toMatchObject({ estado: "sin-correr", razon: expect.stringMatching(/no se dijo el commit de la sala publicada/) });
  });
});

describe("qué se cuenta como falla", () => {
  it("cuenta las que dicen OK y las que dicen FALLA, también con sangría y en el control de las cuentas", () => {
    const r = contarPruebas("OK    una\r\nOK    dos (con detalle)\nFALLA tres (400)\n  FALLA index.js trae una semilla\nprevio FALLA  la patrocinadora no tiene saldo\nNO APLICA cuatro\n      OK con sangría\n");
    expect(r).toEqual({ bien: 2, mal: 3, fallas: ["FALLA tres (400)", "FALLA index.js trae una semilla", "previo FALLA  la patrocinadora no tiene saldo"] });
  });

  it("no toma por falla una palabra parecida ni una que está en el medio", () => {
    expect(contarPruebas("OK    si algo FALLA se avisa\n99 de 100 pruebas en verde; 1 FALLAN\nOKUPADO").mal).toBe(0);
    expect(contarPruebas("OKUPADO").bien).toBe(0);
  });

  it("en verde: terminó con 0, sin fallas y con su línea final", () => {
    expect(juzgarParte(parte("hoy"), enVerde("hoy"))).toMatchObject({ estado: "bien", bien: 3, mal: 0, razon: null, detalle: [] });
  });

  it("cada parte pide la línea final de su programa: sin ella, o con la de otro, los OK sueltos no alcanzan", () => {
    const partes = partesDelEnsayo({ salaPublicada: VIEJA });
    expect(partes.map((p) => p.clave).sort()).toEqual(Object.keys(FINALES).sort());
    for (const p of partes) {
      expect(juzgarParte(p, enVerde(p.clave)).razon, p.clave).toBeNull();
      expect(juzgarParte(p, { codigo: 0, texto: enVerde(p.clave).texto.replaceAll("\n", "\r\n") }).razon, `${p.clave} en Windows`).toBeNull();
      expect(juzgarParte(p, { codigo: 0, texto: "OK    una\nTodo en verde. Salida de wrangler en la carpeta\n" }), p.clave).toMatchObject({ estado: "mal", razon: expect.stringMatching(/sin decir que llegó al final/) });
    }
  });

  it("una cuenta que no cierra, una de cero o una sola de las dos de la llave no son la línea final", () => {
    for (const texto of ["88 de 89 pruebas en verde", "0 de 0 pruebas en verde", "9 de 89 pruebas en verde", "OK    89 de 89 pruebas en verde"]) expect(juzgarParte(parte("hoy"), { codigo: 0, texto }).estado, texto).toBe("mal");
    expect(juzgarParte(parte("llave"), { codigo: 0, texto: "83 de 83 pruebas en verde\nOK    reinicio" }).estado).toBe("mal");
    expect(juzgarParte(parte("sala"), { codigo: 0, texto: "OK    una\nEl lugar del día, todo en verde" }).estado).toBe("mal");
  });

  it("preparar las cuentas también está bien si ya estaban", () => {
    expect(juzgarParte(parte("preparar"), { codigo: 0, texto: ".dev.vars ya existe: no se rehace sin --rehacer (las llaves de testnet siguen valiendo)." }).estado).toBe("bien");
  });

  it("una prueba que falla es una falla aunque el programa termine con 0", () => {
    expect(juzgarParte(parte("hoy"), { codigo: 0, texto: "OK    una\nFALLA otra" })).toMatchObject({ estado: "mal", mal: 1, detalle: ["FALLA otra"] });
  });

  it("un programa que termina con error es una falla aunque todo diga OK, y muestra lo último que dijo", () => {
    const r = juzgarParte(parte("hoy"), { codigo: 2, texto: "OK    una\nError: algo se rompió\n\n" });
    expect(r).toMatchObject({ estado: "mal", bien: 1, mal: 0 });
    expect(r.detalle.at(-1)).toBe("Error: algo se rompió");
  });

  it("uno que lo cortaron (sin código) también", () => {
    expect(juzgarParte(parte("hoy"), { codigo: null, texto: "OK    una" }).estado).toBe("mal");
  });

  it("si el grifo no da fondos, lo dice y aclara que no es de esta versión", () => {
    const r = juzgarParte(parte("preparar"), { codigo: 1, texto: "pidiendo fondos\nError: el grifo de la red de prueba no fondeó GABCDE (429)" });
    expect(r.estado).toBe("mal");
    expect(r.razon).toMatch(/no dio fondos.*No es una falla de esta versión/);
  });

  it("el armado: cada red que sale limpia cuenta como una, y lo que encuentra es una falla", () => {
    expect(juzgarParte(parte("armado"), { codigo: 0, texto: FINALES.armado })).toMatchObject({ estado: "bien", bien: 2 });
    expect(juzgarParte(parte("armado-sala"), { codigo: 0, texto: FINALES["armado-sala"] })).toMatchObject({ estado: "bien", bien: 1 });
    const sucio = "testnet: 1 archivos, 900.1 KB de código, limpio\nmainnet: 1 archivos, 900.1 KB de código\n  FALLA index.js trae las rutas __prueba\nEl armado en seco no salió limpio.";
    expect(juzgarParte(parte("armado"), { codigo: 1, texto: sucio })).toMatchObject({ estado: "mal", bien: 1, mal: 1, detalle: ["FALLA index.js trae las rutas __prueba"] });
    expect(juzgarParte(parte("armado"), { codigo: 2, texto: "testnet: wrangler no armó en seco (salió con 1)." }).estado).toBe("mal");
  });
});

describe("cuando una parte falla", () => {
  it("las demás corren igual", async () => {
    const { corridas, resultados } = await ensayar({ hoy: { codigo: 1, texto: "FALLA algo" }, sala: new Error("se rompió") });
    expect(corridas).toHaveLength(resultados.length);
    expect(resultados.filter((r) => r.estado !== "bien").map((r) => r.parte.clave)).toEqual(["hoy", "sala"]);
  });

  it("sin las cuentas de prueba no corre lo que las usa, y la sala y el armado sí", async () => {
    const { corridas, de } = await ensayar({ preparar: { codigo: 1, texto: "Error: el grifo de la red de prueba no fondeó GABCDE (503)" } });
    expect(corridas).toEqual(["herramienta", "preparar", "sala", "sala-vieja", "armado", "armado-sala"]);
    expect(de("llave")).toMatchObject({ estado: "sin-correr", razon: "No se corrió, porque falló Las cuentas para probar la llave." });
    expect(de("hoy").razon).toBe("No se corrió, porque falló Las cuentas de prueba.");
  });

  it("sin las cuentas de la llave no corre la llave, lo dice, y las demás sí", async () => {
    const { corridas, de } = await ensayar({ "preparar-llave": { codigo: 1, texto: "Error: el grifo de la red de prueba no fondeó GABCDE (503)" } });
    expect(corridas).toEqual(["herramienta", "preparar", "preparar-llave", "hoy", "evento", "sala", "sala-vieja", "armado", "armado-sala"]);
    expect(de("llave")).toMatchObject({ estado: "sin-correr", razon: "No se corrió, porque falló Las cuentas para probar la llave." });
  });

  it("sin la herramienta no se levanta ningún servicio", async () => {
    const { corridas } = await ensayar({ herramienta: { codigo: 1, texto: "" } });
    expect(corridas).toEqual(["herramienta", "preparar", "preparar-llave"]);
  });

  it("si se acaba el tiempo del ensayo, lo que falta queda sin correr y el tope de cada parte no pasa de lo que queda", async () => {
    let hora = 0;
    const topes = [];
    const resultados = await correrPartes(partesDelEnsayo(), {
      ahora: () => hora,
      hasta: 7 * 60_000,
      correr: async (p, tope) => {
        topes.push(tope / 60_000);
        hora += 3 * 60_000;
        return enVerde(p.clave);
      },
    });
    expect(topes).toEqual([5, 4, 1]);
    expect(resultados.at(-1)).toMatchObject({ estado: "sin-correr", razon: "No se corrió, porque se acabó el tiempo del ensayo." });
    expect(veredicto({ resultados })).toBe(TODAVIA_NO);
    expect(salioBien(resultados)).toBe(false);
  });

  it("después de cada parte ya hay un resumen, y mientras falte algo no dice que se puede publicar", async () => {
    const titulos = [];
    await ensayar({}, { alTerminar: (resultados) => titulos.push(resumenDelEnsayo({ commit: COMMIT, salaPublicada: VIEJA, resultados }).split("\n")[0]) });
    expect(titulos.slice(0, -1).every((t) => t === `# ${TODAVIA_NO}`)).toBe(true);
    expect(titulos.at(-1)).toBe(`# ${LAS_DOS}`);
  });
});

describe("el resumen", () => {
  it("todo en verde: arriba dice que se pueden publicar los dos, con el commit entero, la versión de wrangler y las cuentas", async () => {
    const { resultados } = await ensayar();
    const texto = resumenDelEnsayo({ commit: COMMIT, salaPublicada: VIEJA, wrangler: "4.170.1", resultados });
    expect(texto.split("\n")[0]).toBe(`# ${LAS_DOS}`);
    expect(texto).toContain(COMMIT);
    expect(texto).toContain(VIEJA);
    expect(texto).toContain("La versión de wrangler que se usó: `4.170.1`");
    expect(texto).toMatch(/\| Sellar y sortear \| Bien \| 3 \| 0 \| 0 s \|/);
  });

  it("con una sola falla dice que no, y muestra cuál fue", async () => {
    const { resultados } = await ensayar({ evento: { codigo: 1, texto: "OK    una\nFALLA graba la tanda 1 (`409`)" } });
    const texto = resumenDelEnsayo({ commit: COMMIT, salaPublicada: VIEJA, resultados });
    expect(texto.split("\n")[0]).toBe(`# ${TODAVIA_NO}`);
    expect(texto).toMatch(/\| Los eventos \| Mal \| 1 \| 1 \|/);
    expect(texto).toContain("FALLA graba la tanda 1 ('409')");
  });

  it("sin el commit de la sala publicada alcanza para el portero, y la parte que falta está en la tabla", async () => {
    const { resultados } = await ensayar({}, { salaPublicada: "" });
    const texto = resumenDelEnsayo({ commit: COMMIT, resultados });
    expect(texto.split("\n")[0]).toBe(`# ${SOLO_EL_PORTERO}`);
    expect(texto).toMatch(/\| La sala nueva sobre lo que guardó la publicada \| No se corrió \| {2}\| {2}\| {2}\|/);
    expect(texto).toContain("Si vas a publicar la sala, corré el ensayo otra vez con ese commit.");
    expect(salioBien(resultados)).toBe(true);
  });

  it("si además falla algo, aunque sea de la sala, no alcanza para ninguno", async () => {
    for (const clave of ["hoy", "sala", "armado-sala"]) {
      const { resultados } = await ensayar({ [clave]: { codigo: 1, texto: "FALLA algo" } }, { salaPublicada: "" });
      expect(veredicto({ resultados }), clave).toBe(TODAVIA_NO);
      expect(salioBien(resultados), clave).toBe(false);
    }
  });

  it("con un motivo de más arriba no alcanza para publicar, y lo dice", async () => {
    const { resultados } = await ensayar();
    const texto = resumenDelEnsayo({ commit: COMMIT, salaPublicada: VIEJA, resultados, incompleto: "Se corrió solo una parte." });
    expect(texto.split("\n")[0]).toBe(`# ${TODAVIA_NO}`);
    expect(texto).toContain("Se corrió solo una parte.");
  });

  it("no alcanza con solo unas partes, con la copia cambiada o con otra versión de wrangler", () => {
    const bien = { soloUnas: false, commit: COMMIT, ahora: { commit: COMMIT, cambios: false }, wrangler: VERSION_DE_WRANGLER };
    expect(porQueNoAlcanza(bien)).toBeNull();
    expect(porQueNoAlcanza({ ...bien, wrangler: null })).toBeNull();
    expect(porQueNoAlcanza({ ...bien, soloUnas: true })).toMatch(/solo una parte/);
    expect(porQueNoAlcanza({ ...bien, ahora: { commit: VIEJA, cambios: false } })).toMatch(/pasó a otro commit/);
    expect(porQueNoAlcanza({ ...bien, ahora: { commit: COMMIT, cambios: true } })).toMatch(/cambios sin commit/);
    expect(porQueNoAlcanza({ ...bien, wrangler: "4.999.0" })).toMatch(/Se ensayó con wrangler 4\.999\.0, y se publica con/);
  });

  it("sin ninguna parte no hay nada que publicar", () => {
    expect(veredicto({ resultados: [] })).toBe(TODAVIA_NO);
  });
});

describe("correr un programa", () => {
  const guion = (nombre, texto) => {
    const ruta = join(carpeta, nombre);
    writeFileSync(ruta, texto);
    return [ruta];
  };

  it("junta lo que dijo por los dos lados y su código", async () => {
    const r = await correrPrograma(process.execPath, guion("bien.mjs", 'console.log("OK    años"); console.error("FALLA algo"); process.exitCode = 3;'), { tope: 30_000 });
    expect(r).toMatchObject({ codigo: 3, porTiempo: false });
    expect(contarPruebas(r.texto)).toMatchObject({ bien: 1, mal: 1 });
    expect(r.texto).toContain("años");
  });

  it("al que no termina lo corta, aunque no haga caso cuando se lo piden, y cuenta como falla", async () => {
    const r = await correrPrograma(process.execPath, guion("eterno.mjs", 'process.on("SIGTERM", () => {}); console.log("OK    una"); setInterval(() => {}, 1000);'), { tope: 1_000, gracia: 200 });
    expect(r.porTiempo).toBe(true);
    expect(juzgarParte(parte("hoy"), r)).toMatchObject({ estado: "mal", razon: "Se cortó porque tardó demasiado." });
  });

  it("uno que no existe es una falla, no un corte del ensayo", async () => {
    const r = await correrPrograma(join(carpeta, "no-existe"), [], { tope: 5_000 });
    expect(juzgarParte(parte("hoy"), r)).toMatchObject({ estado: "mal", razon: "No se pudo arrancar (ENOENT)." });
  });
});

describe("la versión que se pide", () => {
  let repo;
  const git = (args) => {
    const r = spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.org", "-c", "commit.gpgsign=false", ...args], { cwd: repo, encoding: "utf8" });
    return r.status === 0 ? r.stdout : null;
  };
  let vieja;
  let nueva;
  beforeAll(() => {
    repo = join(carpeta, "repo");
    mkdirSync(join(repo, "scripts"), { recursive: true });
    git(["init", "-q"]);
    git(["commit", "-q", "--allow-empty", "-m", "antes del ensayo"]);
    vieja = git(["rev-parse", "HEAD"]).trim();
    git(["update-ref", "refs/tags/v1", vieja]);
    writeFileSync(join(repo, GUION), "");
    git(["add", "."]);
    git(["commit", "-q", "-m", "con el ensayo"]);
    nueva = git(["rev-parse", "HEAD"]).trim();
    git(["update-ref", "refs/remotes/origin/main", nueva]);
    git(["update-ref", "refs/remotes/origin/feature/issue-1-algo", nueva]);
  });

  it("vale una rama, un commit entero o uno corto, y sin nada es main", () => {
    for (const version of ["main", "", undefined, " main ", "refs/heads/main", "origin/main", "feature/issue-1-algo", nueva, nueva.slice(0, 10)]) {
      expect(elegirVersiones({ version, git }), String(version)).toEqual({ commit: nueva, sala: "" });
    }
  });

  it("la sala publicada puede ser de antes del ensayo", () => {
    expect(elegirVersiones({ version: "main", sala: "v1", git })).toEqual({ commit: nueva, sala: vieja });
  });

  it("una versión de antes del ensayo no se puede ensayar, y lo dice", () => {
    expect(() => elegirVersiones({ version: "v1", git })).toThrow(/anterior a este ensayo/);
  });

  it("lo que no está o no es un nombre no llega a nada", () => {
    for (const version of ["no-existe", "--all", "main; ls", "main..otra", "HEAD^", "$(ls)", "f".repeat(40)]) expect(() => elegirVersiones({ version, git }), version).toThrow(/No se encontró la versión/);
    expect(() => elegirVersiones({ version: "main", sala: "no-existe", git })).toThrow(/la sala publicada/);
  });
});

describe("el guion", () => {
  it("con una parte que no existe no corre nada y dice cuáles hay", () => {
    const r = spawnSync(process.execPath, [join(RAIZ, GUION), "otra"], { encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/No hay una parte otra.*armado/);
  });

  it("sala-vieja sola, sin el commit de la publicada, tampoco corre", () => {
    const r = spawnSync(process.execPath, [join(RAIZ, GUION), "sala-vieja"], { encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/sala-vieja pide --sala/);
  });

  // Una copia de mentira con el guion de verdad: la herramienta es un npx que hace un commit, y las demás partes no están y fallan al arrancar.
  it.skipIf(process.platform === "win32")("mira la copia otra vez al terminar cada parte: si cambió de commit, el resumen lo dice", () => {
    const copia = join(carpeta, "copia");
    const archivos = [GUION, "scripts/lib/ensayo-servicios.mjs", "scripts/lib/wrangler-local.mjs", "workers/patrocinio/prueba-local/redactar.mjs"];
    for (const f of archivos) {
      mkdirSync(dirname(join(copia, f)), { recursive: true });
      copyFileSync(join(RAIZ, f), join(copia, f));
    }
    writeFileSync(join(copia, ".gitignore"), ".wrangler\n");
    const git = (...args) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.org", "-c", "commit.gpgsign=false", ...args], { cwd: copia, encoding: "utf8" });
    git("init", "-q");
    git("add", ".");
    expect(git("commit", "-q", "-m", "la copia").status).toBe(0);
    const programas = join(carpeta, "programas");
    mkdirSync(programas);
    writeFileSync(join(programas, "npx"), `#!/bin/sh\ngit -c user.name=Ana -c user.email=ana@example.org -c commit.gpgsign=false commit -q --allow-empty -m otro\necho ${VERSION_DE_WRANGLER}\n`, { mode: 0o755 });
    const entorno = { ...process.env, PATH: `${programas}:${process.env.PATH}` };
    delete entorno.GITHUB_STEP_SUMMARY;
    const r = spawnSync(process.execPath, [join(copia, GUION)], { cwd: copia, encoding: "utf8", env: entorno });
    expect(r.stdout + r.stderr).toMatch(/La copia pasó a otro commit mientras corría/);
    expect(r.stdout).toContain(`# ${TODAVIA_NO}`);
  });
});

describe("la versión de wrangler", () => {
  // Los archivos que dicen con qué se revisa, se ensaya y se publica. Todos nombran la de VERSION_DE_WRANGLER.
  it.each([".github/workflows/ci.yml", "docs/operacion.md", "workers/sala/README.md", "workers/patrocinio/README.md", "workers/sala/wrangler.toml", "workers/patrocinio/wrangler.toml"])("en %s es una sola, la que se ensaya", (archivo) => {
    const versiones = [...readFileSync(join(RAIZ, archivo), "utf8").matchAll(/wrangler@([\w.-]*\w)/g)].map((m) => m[1]);
    expect(versiones.length).toBeGreaterThan(0);
    expect([...new Set(versiones)]).toEqual([VERSION_DE_WRANGLER]);
  });

  it("la herramienta baja esa", () => {
    expect(parte("herramienta").npx).toContain(`wrangler@${VERSION_DE_WRANGLER}`);
  });
});

describe("el flujo con un botón", () => {
  const texto = readFileSync(join(RAIZ, ".github/workflows/ensayo-servicios.yml"), "utf8")
    .split(/\r?\n/)
    .filter((l) => !/^\s*#/.test(l))
    .join("\n");

  it("corre solo a mano, uno a la vez y con tope de tiempo", () => {
    expect(/^on:\n((?: .*\n|\n)+)/m.exec(texto)[1].match(/^ {2}\w+:/gm)).toEqual(["  workflow_dispatch:"]);
    expect(texto).toMatch(/^concurrency:\n {2}group: ensayo-servicios\n {2}cancel-in-progress: false$/m);
    const tope = Number(/^ {4}timeout-minutes: (\d+)$/m.exec(texto)[1]);
    // El guion corta antes que GitHub: así siempre queda el resumen.
    expect(Number(/--minutos (\d+)/.exec(texto)[1])).toBeLessThanOrEqual(tope - 10);
  });

  it("solo puede leer el repositorio, sin ningún secreto y sin publicar nada", () => {
    expect(/^permissions:\n((?: .*\n)+)/m.exec(texto)[1]).toBe("  contents: read\n");
    expect(texto.match(/permissions:/g)).toHaveLength(1);
    expect(texto).not.toMatch(/secrets|github\.token|GITHUB_TOKEN|deploy|mainnet/i);
    expect(texto).toMatch(/persist-credentials: false/);
  });

  it("no guarda ni toma nada de la memoria que comparten las corridas de main", () => {
    expect(texto).not.toMatch(/cache/i);
  });

  it("cada acción va fijada por su commit, y lo que se escribe en GitHub no llega a la consola como código", () => {
    const usos = [...texto.matchAll(/uses: (.+)$/gm)].map((m) => m[1]);
    expect(usos).toHaveLength(4);
    for (const uso of usos) expect(uso).toMatch(/^[\w-]+\/[\w-]+@[0-9a-f]{40} # v\d/);
    for (const [, orden] of texto.matchAll(/run: (.+)$/gm)) expect(orden).not.toContain("${{");
  });

  it("los registros quedan 14 días, también si falla", () => {
    expect(texto).toMatch(/upload-artifact@\S+ # v4\n {8}if: always\(\)/);
    expect(texto).toMatch(/retention-days: 14$/m);
  });
});
