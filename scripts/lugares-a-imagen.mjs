#!/usr/bin/env node
/**
 * Las imágenes de los lugares de la espera, `public/lugares/<cual>-tele.webp`, `-celular.webp` y `-celular-g.webp`, sacadas de sus maquetas de vinilo
 * (`src/games/tres/lugares/`). No abre un navegador ni usa la placa de video: con las mismas maquetas salen las mismas imágenes.
 *
 *   node scripts/lugares-a-imagen.mjs              todos (unos diez minutos)
 *   node scripts/lugares-a-imagen.mjs uyuni sucre  esos nada más
 *
 * Cada imagen es una hoja de 320 unidades de ancho: arriba el plano de lejos, después el del medio y abajo lo que se mueve. Con eso escribe
 * también `src/ui/espera-viva/micro/hojas.ts` (dónde va cada cosa, y la silueta que se ve mientras la imagen no llegó) y
 * `src/games/tres/lugares/huellas.json` (para la prueba que avisa si una maqueta cambió y su imagen no). Usa ffmpeg con libwebp.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import "./lib/importar-ts.mjs";
import { huellaDelArchivo, huellaDelLugar, huellaDelTaller } from "./lib/lugares-huella.mjs";
import { ALTO, ANCHO, pintar } from "./lib/pintor-de-maquetas.mjs";

const RAIZ = new URL("../", import.meta.url), HUELLAS = new URL("src/games/tres/lugares/huellas.json", RAIZ), DATOS = new URL("src/ui/espera-viva/micro/hojas.ts", RAIZ), SALIDA = new URL("public/lugares/", RAIZ);
/**
 * De cada tamaño: los píxeles por unidad, lo que puede pesar y con cuántos pasos se guarda lo transparente (con pocos el borde se ve igual y
 * pesa bastante menos). Se pinta en el grande, y el chico sale de achicarlo. La grande del celular es tan fina como la de la tele y pesa la
 * mitad: en una pantalla de mano no se nota, y la bajan muchos a la vez con el mismo wifi.
 */
const TAMANOS = { tele: { k: 6, tope: 150 * 1024, bordes: 255 }, celular: { k: 4, tope: 45 * 1024, bordes: 8 }, "celular-g": { k: 6, tope: 80 * 1024, bordes: 8 } }, GRANDE = TAMANOS.tele.k, LUZ = { pasadas: 10, rayos: 16 };

const { MAQUETAS } = await import("../src/games/tres/lugares/lugares.ts"), { COSAS } = await import("../src/games/tres/lugares/cosas.ts");
const todos = Object.keys(MAQUETAS), pedidos = process.argv.slice(2), van = pedidos.length ? pedidos : todos;
for (const p of van) if (!todos.includes(p)) throw new Error(`No hay un lugar ${p}. Hay: ${todos.join(", ")}`);
mkdirSync(SALIDA, { recursive: true });

/**
 * Cuántas unidades puede apartarse la silueta de cada plano (el de lejos y el del medio) de su borde de verdad. Van con la página, que tiene un
 * tope de peso: se cuida más el detalle donde hace al lugar, como las casas escalonadas, y menos donde son lomas.
 */
const TOSCA = { santacruz: [2.2, 3], lapaz: [1.8, 1.5], uyuni: [1.8, 2.2], sucre: [1.8, 2.5], cusco: [1.8, 1.2], cartagena: [1.8, 2.2], montevideo: [1.2, 2.5], acolman: [1.8, 1.2] };

/** Lo mismo con menos píxeles por unidad: cada uno es el promedio de lo que tapa, y lo transparente no le pone color. */
function achicar({ rgba, ancho, alto }, k) {
  if (k === GRANDE) return { rgba, ancho, alto };
  const paso = GRANDE / k, W = (ancho * k) / GRANDE, H = (alto * k) / GRANDE, salida = new Uint8ClampedArray(W * H * 4);
  const tapa = (i) => { const a = i * paso, b = a + paso, lista = []; for (let p = Math.floor(a); p < b - 1e-9; p++) lista.push([p, Math.min(b, p + 1) - Math.max(a, p)]); return lista; };
  const columnas = Array.from({ length: W }, (_, x) => tapa(x));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, alfa = 0;
    for (const [j, m] of tapa(y)) for (const [i, n] of columnas[x]) { const o = 4 * (j * ancho + i), a = rgba[o + 3] * m * n; r += rgba[o] * a; g += rgba[o + 1] * a; b += rgba[o + 2] * a; alfa += a; }
    if (alfa) salida.set([r / alfa, g / alfa, b / alfa, alfa / (paso * paso)], 4 * (y * W + x));
  }
  return { rgba: salida, ancho: W, alto: H };
}

/** Desde qué fila de la tira hay algo pintado. */
function primeraFila({ rgba, ancho, alto }, k) {
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) if (rgba[4 * (y * ancho + x) + 3] > 6) return Math.max(0, Math.floor(y / k));
  throw new Error("un plano salió vacío");
}

/** Un plano llega siempre al borde de abajo: donde su maqueta termina antes, sigue con su último color. Más de `tope` unidades es una falla. */
function llegaAbajo({ rgba, ancho, alto }, cual, tope) {
  for (let x = 0; x < ancho; x++) {
    let y = alto - 1;
    while (y >= 0 && rgba[4 * (y * ancho + x) + 3] < 250) y--;
    if (alto - 1 - y > tope * GRANDE) throw new Error(`${cual} termina ${((alto - 1 - y) / GRANDE).toFixed(0)} unidades antes del borde de abajo en la columna ${(x / GRANDE).toFixed(0)}`);
    for (let j = y + 1; j < alto; j++) rgba.copyWithin(4 * (j * ancho + x), 4 * (y * ancho + x), 4 * (y * ancho + x) + 4);
  }
}

/** Dónde va cada cosa que se mueve, en renglones, en unidades y con una de aire. */
function acomodar(cosas) {
  const lugar = {};
  let x = 0, y = 0, fila = 0;
  for (const [nombre, c] of Object.entries(cosas).sort((a, b) => b[1].alto - a[1].alto)) {
    const w = (c.ancho + 1) * c.cuadros.length;
    if (x + w > ANCHO && x) [x, y, fila] = [0, y + fila + 1, 0];
    if (x + w > ANCHO) throw new Error(`${nombre} no entra en el ancho de la hoja`);
    lugar[nombre] = [x, y];
    x += w;
    fila = Math.max(fila, c.alto);
  }
  return { lugar, alto: y + fila };
}

/**
 * La silueta de un plano: el borde de todo lo que está apoyado en el piso, en rondas de pocos puntos, y su color en cuatro alturas. Lo que
 * flota (una nube, una estrella) no va.
 */
function silueta({ rgba, ancho, alto }, k, tosca, paso = 1) {
  const W = ANCHO / paso, H = ALTO / paso, lado = k * paso, llena = new Uint8Array(W * H), color = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let cubre = 0;
    for (let j = 0; j < lado; j++) for (let i = 0; i < lado; i++) cubre += rgba[4 * ((y * lado + j) * ancho + x * lado + i) + 3];
    llena[y * W + x] = cubre > 200 * lado * lado ? 1 : 0;
  }
  // Se queda con lo que toca el borde de abajo.
  const vale = new Uint8Array(W * H), cola = [];
  const suma = (x, y) => { if (y < 0 || y >= H) return; const i = y * W + ((x + W) % W); if (llena[i] && !vale[i]) { vale[i] = 1; cola.push(i); } };
  for (let x = 0; x < W; x++) suma(x, H - 1);
  while (cola.length) { const i = cola.pop(), x = i % W, y = (i - x) / W; suma(x + 1, y); suma(x - 1, y); suma(x, y + 1); suma(x, y - 1); }
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) { const o = 4 * (y * ancho + x); if (!vale[Math.floor(y / lado) * W + Math.floor(x / lado)] || rgba[o + 3] < 250) continue; const suyo = color[Math.floor((y * 4) / alto)]; for (let e = 0; e < 3; e++) suyo[e] += rgba[o + e]; suyo[3]++; }
  const en = (x, y) => x >= 0 && x < W && y < H && y >= 0 && vale[y * W + x];
  // Los lados de los cuadros de borde, en ronda y con lo lleno a la derecha.
  const sigue = new Map(), anota = (a, b) => { const q = a.join(); sigue.set(q, [...(sigue.get(q) ?? []), b]); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!en(x, y)) continue;
    if (!en(x, y - 1)) anota([x, y], [x + 1, y]);
    if (!en(x + 1, y)) anota([x + 1, y], [x + 1, y + 1]);
    if (!en(x, y + 1)) anota([x + 1, y + 1], [x, y + 1]);
    if (!en(x - 1, y)) anota([x, y + 1], [x, y]);
  }
  const rondas = [];
  while (sigue.size) {
    const [q] = sigue.keys(), ronda = [];
    for (let p = q.split(",").map(Number); ; ) { const salen = sigue.get(p.join()); if (!salen) break; ronda.push(p); const r = salen.pop(); if (!salen.length) sigue.delete(p.join()); p = r; }
    rondas.push(ronda);
  }
  const lejos = (p, a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return l ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / l : Math.hypot(p[0] - a[0], p[1] - a[1]); };
  const menos = (r, tosca) => { if (r.length < 3) return r; const a = r[0], b = r[r.length - 1], [peor, d] = r.reduce(([i, m], p, j) => { const q = lejos(p, a, b); return q > m ? [j, q] : [i, m]; }, [0, 0]); return d < tosca ? [a, b] : [...menos(r.slice(0, peor + 1), tosca).slice(0, -1), ...menos(r.slice(peor), tosca)]; };
  // La tira se repite: lo que llega al borde del costado termina derecho en el borde. Sus esquinas ahí se quedan todas, o quedaría una rendija.
  const enElBorde = ([x]) => x === 0 || x === W, esquina = (r, i) => enElBorde(r[i]) && !(r.at(i - 1)[0] === r[i][0] && r[(i + 1) % r.length][0] === r[i][0]);
  const area = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * y; }, 0)) / 2;
  const trazo = rondas.filter((r) => area(r) > 30).map((r) => {
    const fijas = r.flatMap((_, i) => (esquina(r, i) ? [i] : [])), [desde] = fijas.length ? fijas : [0], vuelta = [...r.slice(desde), ...r.slice(0, desde + 1)];
    const cortes = fijas.length ? [...fijas.map((i) => i - desde), r.length] : [0, r.length >> 1, r.length];
    const borde = cortes.slice(1).flatMap((hasta, i) => menos(vuelta.slice(cortes[i], hasta + 1), tosca).slice(0, -1));
    // Un punto en el medio de una recta no dice nada, y lo que quedó más fino que la tolerancia tampoco.
    const puntos = borde.filter(([x, y], i) => { const [a, b] = borde.at(i - 1), [c, d] = borde[(i + 1) % borde.length]; return (x - a) * (d - y) !== (c - x) * (y - b); });
    if (puntos.length < 3) return "";
    let [x, y] = puntos[0];
    return `M${x * paso} ${y * paso}l${puntos.slice(1).map(([a, b]) => { const v = `${(a - x) * paso} ${(b - y) * paso}`; [x, y] = [a, b]; return v; }).join(" ")}z`.replaceAll(" -", "-");
  }).join("");
  // Donde no hay nada va el color de la altura que sigue.
  for (let i = 2; i >= 0; i--) if (!color[i][3]) color[i] = color[i + 1];
  return `${color.map((c) => `#${c.slice(0, 3).map((v) => Math.round(v / c[3]).toString(16).padStart(2, "0")).join("")}`).join(" ")}|${trazo}`;
}

function aWebp(rgba, ancho, alto, tope, archivo) {
  for (let calidad = 88; ; calidad -= 3) {
    const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${ancho}x${alto}`, "-i", "-", "-frames:v", "1", "-c:v", "libwebp", "-quality", String(calidad), "-compression_level", "6", "-preset", "picture", "-f", "webp", "-"], { input: rgba, maxBuffer: 1 << 26 });
    if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr || r.error}`);
    if (r.stdout.length > tope) { if (calidad < 20) throw new Error(`${archivo} pesa ${r.stdout.length} y no baja de ${tope}`); continue; }
    writeFileSync(archivo, r.stdout);
    return [r.stdout.length, calidad];
  }
}

const leer = (f, no) => { try { return readFileSync(f, "utf8"); } catch { return no; } };
const huellas = JSON.parse(leer(HUELLAS, "{}")), hojas = Object.fromEntries([...leer(DATOS, "").matchAll(/^ {2}(\w+): (\{.+\}),$/gm)].map((m) => [m[1], m[2]]));
if (pedidos.length && huellas.taller && huellas.taller !== huellaDelTaller()) console.warn("Cambió cómo se pintan: después hay que sacarlas todas, sin nombrar ninguna.");
for (const id of van) {
  const lugar = MAQUETAS[id], cosas = COSAS[id], empieza = Date.now(), donde = acomodar(cosas), k0 = GRANDE;
  const lejos = pintar(lugar.lejos(), lugar.luz.lejos, k0, LUZ), medio = pintar(lugar.medio(), lugar.luz.medio, k0, LUZ);
  llegaAbajo(lejos, `${id}, el plano de lejos,`, 60);
  llegaAbajo(medio, `${id}, el plano del medio,`, 2);
  const sueltas = Object.entries(cosas).flatMap(([nombre, c]) => c.cuadros.map((hace, i) => ({ x: donde.lugar[nombre][0] + i * (c.ancho + 1), y: donde.lugar[nombre][1], pintada: pintar(hace(), lugar.luz.medio, k0, { ...LUZ, ancho: c.ancho, alto: c.alto, suelta: true }) })));
  const filas = [primeraFila(lejos, k0), primeraFila(medio, k0)], altoLejos = ALTO - filas[0], yMedio = altoLejos + 2, altoMedio = ALTO - filas[1], yCosas = yMedio + altoMedio + 2, alto = yCosas + donde.alto + 1;
  for (const [tamano, { k, tope, bordes }] of Object.entries(TAMANOS)) {
    const W = ANCHO * k, H = alto * k, todo = Buffer.alloc(W * H * 4);
    const pegar = (pintada, x, y, deFila = 0) => { const p = achicar(pintada, k); for (let j = deFila * k; j < p.alto; j++) todo.set(p.rgba.subarray(4 * j * p.ancho, 4 * (j + 1) * p.ancho), 4 * ((y * k + j - deFila * k) * W + x * k)); };
    pegar(lejos, 0, 0, filas[0]);
    pegar(medio, 0, yMedio, filas[1]);
    // El borde de abajo de cada plano sigue un poco más: al achicarla o agrandarla no se le mete lo de al lado.
    for (const y of [altoLejos, yMedio + altoMedio]) for (let j = 0; j < k; j++) todo.copyWithin(4 * (y * k + j) * W, 4 * (y * k - 1) * W, 4 * y * k * W);
    for (const { x, y, pintada } of sueltas) pegar(pintada, x, yCosas + y);
    for (let i = 3; i < todo.length; i += 4) todo[i] = Math.round((Math.round((todo[i] / 255) * bordes) / bordes) * 255);
    const [peso, calidad] = aWebp(todo, W, H, tope, new URL(`${id}-${tamano}.webp`, SALIDA));
    console.log(`${id} ${tamano}: ${W} por ${H}, ${(peso / 1024).toFixed(1)} KB, calidad ${calidad}, ${((Date.now() - empieza) / 1000).toFixed(0)} s`);
  }
  const hoja = { alto, lejos: [0, filas[0], silueta(lejos, k0, TOSCA[id][0])], medio: [yMedio, filas[1], silueta(medio, k0, TOSCA[id][1])], cosas: Object.fromEntries(Object.entries(cosas).map(([n, c]) => [n, [donde.lugar[n][0], yCosas + donde.lugar[n][1], c.ancho, c.alto, c.cuadros.length]])) };
  hojas[id] = JSON.stringify({ huella: huellaDelArchivo(id), ...hoja }).replace(/"(\w+)":/g, "$1: ").replaceAll(",", ", ").replaceAll("{", "{ ").replaceAll("}", " }");
  huellas[id] = huellaDelLugar(lugar, cosas);
}
if (!pedidos.length || !huellas.taller) huellas.taller = huellaDelTaller();
writeFileSync(HUELLAS, `${JSON.stringify(Object.fromEntries(["taller", ...todos].filter((c) => huellas[c]).map((c) => [c, huellas[c]])), null, 2)}\n`);
writeFileSync(DATOS, `/**
 * Dónde está cada cosa en la imagen de cada lugar. Lo escribe \`scripts/lugares-a-imagen.mjs\` a partir de las maquetas de
 * \`src/games/tres/lugares/\`: no se edita a mano.
 *
 * Todo va en unidades de la tira, que mide 320 de ancho. De cada plano: desde qué fila de la hoja está, desde qué fila de la tira se ve
 * algo y, antes y después de la barra, sus colores de arriba abajo y la silueta que se ve hasta que la imagen llega. De cada cosa que se mueve: su columna,
 * su fila, su ancho, su alto y cuántos cuadros tiene. La huella va en la dirección: si se rehace una, nadie sigue con la que tenía guardada.
 */
export type Plano = readonly [fila: number, desde: number, silueta: string];
export type EnLaHoja = readonly [columna: number, fila: number, ancho: number, alto: number, cuadros: number];
export interface Hoja {
  readonly huella: string;
  readonly alto: number;
  readonly lejos: Plano;
  readonly medio: Plano;
  readonly cosas: Readonly<Record<string, EnLaHoja>>;
}

export const HOJAS = {
${todos.filter((c) => hojas[c]).map((c) => `  ${c}: ${hojas[c]},\n`).join("")}} as const satisfies Readonly<Record<string, Hoja>>;
`);
