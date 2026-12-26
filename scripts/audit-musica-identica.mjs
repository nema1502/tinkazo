#!/usr/bin/env node
/**
 * Que un arreglo del motor de sonido no cambie nada de lo que se oye: toca lo mismo con el código de un commit de antes y con el de esta
 * carpeta, sin parlante, y resta muestra por muestra.
 *
 *   CDP_PORT=9783 node scripts/audit-musica-identica.mjs --antes <commit> [--solo carrera,efectos]
 *
 * Corre el código de la página tal cual: `startMusic`, la tensión, los silencios, el remate y los efectos. Lo único cambiado es el
 * navegador: el contexto de audio graba en la memoria, y los relojes de la página van con la hora de ese contexto, así que cada versión
 * programa lo mismo en el mismo instante. Las dos se graban en la misma corrida y en la misma máquina.
 *
 * La vara no es cero: Chrome suma las entradas de cada nodo en un orden que cambia entre un render y otro, y el compresor y la sala
 * propagan el redondeo. Pasa con una diferencia de hasta 3e-5 (-90 dBFS) y no más del 0,1 % de las muestras sobre 1e-6. Al final corta
 * las notas a propósito un poco antes de que terminen: si la resta no lo ve, la prueba no sirve y también sale con error.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "vite";
import { enLaPagina, launch } from "./lib/browser.mjs";

const TOLERANCIA = 3e-5, PROPORCION = 0.001, CORTE = -0.3;
const raiz = resolve(import.meta.dirname, ".."), args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const antes = opt("--antes"), solo = (opt("--solo") ?? "").split(",").filter(Boolean);
if (!antes) {
  console.error("uso: node scripts/audit-musica-identica.mjs --antes <commit> [--solo pieza,pieza]");
  process.exit(2);
}

/* --------------------------------------------------------------- las piezas */
/** La tensión de un juego: de 0,2 en la largada a 0,9 en la recta, cada dos segundos. */
const sube = (hasta) => Array.from({ length: Math.floor(hasta / 2) }, (_, i) => [1 + 2 * i, "calor", Math.min(0.9, 0.2 + (0.7 * (1 + 2 * i)) / 50)]);
/** Un juego entero: una sorpresa, el silencio de antes, quien gana y el cierre. */
const entero = (mas = []) => [...sube(39), [21.1, "calor", 0.98], [39.6, "calla", true], [40, "calor", 1], [40, "fanfarria"], [44, "termina"], ...mas].sort((a, b) => a[0] - b[0]);
const cortes = [[8, 9.1], [17.4, 18.2], [27, 28.5]].flatMap(([a, b]) => [[a, "calla", true], [b, "calla", false]]);
const efectos = Array.from({ length: 450 }, (_, k) => {
  const t = k * 0.04, que = [];
  if (k % 12 === 0) que.push([t, "nota", k % 24 ? 3 : 0, 0.05, "triangle", 0.022]);
  if (k % 25 === 0) que.push([t, "nota", 5, 0.5, "sine", 0.06]);
  if (k % 125 === 60) que.push([t, "viento", 1.6, 0.048, 350, 1340, 7 + k]);
  if (k % 125 === 100) que.push([t, "zumbido", 9, 1.2, 0.01, 0.04]);
  if (k % 200 === 150) que.push([t, "fanfarria"]);
  return que;
}).flat();
const PIEZAS = [
  { id: "carrera", juego: "race", semilla: 0x0a110a, segundos: 46, guion: entero() },
  { id: "trompo", juego: "trompo", semilla: 0x1d5c3, segundos: 46, guion: entero(cortes) },
  { id: "chovena", juego: "chovena", semilla: 0xc40, segundos: 46, guion: entero(cortes) },
  { id: "noche", juego: "salar", arreglo: "noche", semilla: 0x5eed01, segundos: 46, guion: entero() },
  { id: "candidata", juego: "salar", arreglo: "a", semilla: 0x3c0ffee, segundos: 46, guion: entero([[37, "solo-bombo"]]) },
  { id: "cortada", juego: "race", semilla: 0x4b1d, segundos: 24, guion: [...sube(19), [19.2, "calor", 0.95], [20, "termina"]] },
  { id: "efectos", juego: "race", semilla: 1, segundos: 20, guion: efectos, sinMusica: true },
].filter((p) => !solo.length || solo.includes(p.id));

/* ------------------------------------------------- las dos versiones del código */
/** Los archivos del sonido de una carpeta, por su nombre. */
async function empaquetar(carpeta) {
  const entrada = join(carpeta, "src", "entrada-de-la-resta.ts"), hay = (f) => existsSync(join(carpeta, "src", f));
  writeFileSync(entrada, `export * as musica from "./music";
export * as sonido from "./sound";
export { registrarMusica } from "./sonidos/carrera-eleccion";
export { candidataDe } from "./sonidos/carrera";
export { MUSICA_DEL_SALAR } from "./sonidos/noche-del-salar";
${hay("sonidos/suelta.ts") ? 'export { abrirRegistro } from "./sonidos/suelta";' : ""}`);
  try {
    const r = await build({ configFile: false, root: carpeta, logLevel: "error", build: { write: false, minify: false, target: "es2022", lib: { entry: entrada, formats: ["es"], fileName: "entrada" } } });
    return new Map((Array.isArray(r) ? r[0] : r).output.map((f) => [f.type === "chunk" && f.isEntry ? "entrada.js" : f.fileName, f.type === "chunk" ? f.code : f.source]));
  } finally {
    rmSync(entrada, { force: true });
  }
}

/* --------------------------------------------------------- lo que corre en la página */
/** Graba una pieza con una de las versiones y la deja en `ranura`. */
async function grabar(version, p, ranura, margen) {
  // Cada vez con otra dirección: el código arranca con todo en cero.
  const { musica: m, sonido: s, ...resto } = await import(`/${version}/${(window.vez = (window.vez ?? 0) + 1)}/entrada.js`);
  const SR = 48000, n = p.segundos * SR, ctx = new OfflineAudioContext(2, n, SR), hora = () => ctx.currentTime * 1000 + 100_000;
  const seguir = ctx.resume.bind(ctx), nodos = [];
  // La página cree que es su parlante: anda siempre, y nadie lo despierta.
  Object.defineProperty(ctx, "state", { get: () => "running" });
  ctx.resume = () => Promise.resolve();
  ctx.addEventListener = () => undefined;
  // Los nodos quedan a la vista hasta el final: si el recolector sacara uno a una hora cualquiera, dos renders iguales no darían lo mismo.
  for (const f of ["createGain", "createOscillator", "createBufferSource", "createBiquadFilter", "createStereoPanner", "createConvolver", "createDynamicsCompressor", "createWaveShaper"]) {
    const de = ctx[f].bind(ctx);
    ctx[f] = () => {
      const x = de();
      nodos.push(x);
      return x;
    };
  }
  const guardado = { AudioContext, setTimeout, clearTimeout, setInterval, clearInterval, now: performance.now };
  let agenda = [], id = 1;
  const poner = (fn, ms = 0, cada = 0) => (agenda.push({ id: ++id, t: hora() + ms, fn, cada }), id), sacar = (x) => void (agenda = agenda.filter((a) => a.id !== x));
  Object.assign(window, { AudioContext: function () { return ctx; }, setTimeout: (fn, ms) => poner(fn, ms), setInterval: (fn, ms) => poner(fn, ms, ms), clearTimeout: sacar, clearInterval: sacar });
  performance.now = hora;
  let fallo = null, soltadas = null;
  try {
    soltadas = resto.abrirRegistro?.(ctx, margen ?? undefined) ?? null;
    if (p.arreglo) resto.registrarMusica("salar", p.arreglo === "noche" ? resto.MUSICA_DEL_SALAR : resto.candidataDe("musica", p.arreglo).perfil);
    s.sonidoDelJuego(p.juego);
    const hacer = {
      calor: (v) => m.musicCue(v), calla: (si) => m.musicHold(si), "solo-bombo": () => m.musicFinal(), fanfarria: () => s.fanfare(), termina: () => m.stopMusic(),
      nota: (grado, d, tipo, g) => s.beep(s.note(grado), d, tipo, g), viento: (...a) => s.wind(...a), zumbido: (grado, ...a) => s.hum(s.note(grado), ...a),
    };
    let i = 0;
    const cuadro = () => {
      for (; i < p.guion.length && p.guion[i][0] <= ctx.currentTime + 1e-6; i++) hacer[p.guion[i][1]](...p.guion[i].slice(2));
      for (;;) {
        const a = agenda.filter((x) => x.t <= hora() + 1e-3).sort((x, y) => x.t - y.t || x.id - y.id)[0];
        if (!a) break;
        if (a.cada) a.t += a.cada;
        else sacar(a.id);
        a.fn();
      }
    };
    if (!p.sinMusica) m.startMusic(p.semilla, p.juego === "chovena" ? "chovena" : "andino");
    cuadro();
    // Cada 0,04 s justos: quince bloques de 128 muestras. La muestra de más evita que el redondeo caiga en el bloque anterior.
    for (let f = 1920; f < n; f += 1920) void ctx.suspend((f + 1) / SR).then(() => {
      try {
        cuadro();
      } catch (e) {
        fallo ??= String(e?.stack ?? e);
      }
      void seguir();
    });
    const b = await ctx.startRendering();
    window.ranuras ??= {};
    window.ranuras[ranura] = [b.getChannelData(0), b.getChannelData(1)];
  } finally {
    const { now, ...ventana } = guardado;
    Object.assign(window, ventana);
    performance.now = now;
  }
  if (fallo) throw new Error(fallo);
  let pico = 0;
  for (const c of window.ranuras[ranura]) for (const x of c) pico = Math.max(pico, Math.abs(x));
  return { nodos: nodos.length, soltadas: soltadas ? soltadas.soltadas : null, pico };
}

function restar(una, otra) {
  let max = 0, segundo = 0, sobre = 0, cuantas = 0;
  window.ranuras[una].forEach((a, c) => {
    const b = window.ranuras[otra][c];
    cuantas += a.length;
    for (let i = 0; i < a.length; i++) {
      const d = Math.abs(a[i] - b[i]);
      if (d > 1e-6) sobre++;
      if (d > max) [max, segundo] = [d, i / 48000];
    }
  });
  return { max, segundo, sobre, parte: sobre / cuantas };
}

/* ------------------------------------------------------------------ la corrida */
const carpeta = mkdtempSync(join(tmpdir(), "tinkazo-resta-"));
let mal = false;
try {
  // El tar de Windows toma "C:" como una máquina remota: se extrae desde adentro de la carpeta, sin -C.
  const tar = spawnSync("git", ["-C", raiz, "archive", "--format=tar", antes, "src", "package.json", "tsconfig.json"], { maxBuffer: 512 * 1024 * 1024 });
  if (tar.status !== 0) throw new Error(`no se pudo sacar el código de ${antes}: ${tar.stderr}`);
  const vieja = join(carpeta, "antes");
  mkdirSync(vieja);
  if (spawnSync("tar", ["-xf", "-"], { cwd: vieja, input: tar.stdout, stdio: ["pipe", "inherit", "inherit"] }).status !== 0) throw new Error("no se pudo desempacar");
  symlinkSync(join(raiz, "node_modules"), join(vieja, "node_modules"), "junction");
  const versiones = { antes: await empaquetar(vieja), ahora: await empaquetar(raiz) };

  // `/antes/3/entrada.js`: el número solo sirve para que el navegador lo traiga de nuevo.
  const servidor = createServer((q, r) => {
    const [, version, , archivo] = (q.url ?? "").split("?")[0].split("/"), codigo = Object.hasOwn(versiones, version) ? versiones[version].get(archivo) : undefined;
    if (version && codigo === undefined) return void r.writeHead(404).end();
    r.writeHead(200, { "content-type": codigo === undefined ? "text/html; charset=utf-8" : "text/javascript; charset=utf-8" });
    r.end(codigo ?? '<!doctype html><meta charset="utf-8"><title>resta</title>');
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  const navegador = await launch({ width: 800, height: 600, exige3D: false });
  try {
    const pagina = await navegador.open(`http://127.0.0.1:${servidor.address().port}/`);
    const cifra = (r) => `${r.max.toExponential(2)} a los ${r.segundo.toFixed(2)} s, ${(100 * r.parte).toFixed(4)} % de las muestras sobre 1e-6`;
    for (const p of PIEZAS) {
      const a = await enLaPagina(pagina, grabar, "antes", p, "a", null), b = await enLaPagina(pagina, grabar, "ahora", p, "b", null), r = await enLaPagina(pagina, restar, "a", "b");
      const bien = r.max <= TOLERANCIA && r.parte <= PROPORCION && a.pico > 0.01 && (b.soltadas === null || b.soltadas > 0) && a.nodos === b.nodos;
      mal ||= !bien;
      console.log(`${bien ? "bien " : "FALLA"} ${p.id}: ${cifra(r)}. Pico ${a.pico.toFixed(3)}, ${a.nodos} y ${b.nodos} nodos, ${b.soltadas ?? "sin"} notas soltadas`);
      if (p !== PIEZAS[0] || b.soltadas === null) continue;
      await enLaPagina(pagina, grabar, "ahora", p, "b", CORTE);
      const c = await enLaPagina(pagina, restar, "a", "b"), laVe = c.max > 10 * TOLERANCIA && c.parte > PROPORCION;
      mal ||= !laVe;
      console.log(`${laVe ? "bien " : "FALLA"} ${p.id} con las notas cortadas a propósito, que se tiene que notar: ${cifra(c)}`);
    }
  } finally {
    await navegador.close();
    servidor.close();
  }
} finally {
  // El enlace a node_modules se suelta primero, para que borrar la carpeta temporal nunca toque lo instalado.
  try {
    rmdirSync(join(carpeta, "antes", "node_modules"));
  } catch {
    /* no llegó a crearse */
  }
  rmSync(carpeta, { recursive: true, force: true });
}
console.log(mal ? "FALLA: ver arriba" : "bien: se oye lo mismo");
process.exit(mal ? 1 : 0);
