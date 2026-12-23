#!/usr/bin/env node
/**
 * Las imágenes del micro de la espera, `public/micro/`, sacadas de su molde (`scripts/lib/micro-molde.mjs` y `micro-cosas.mjs`). No abre un
 * navegador ni usa la placa de video: con el mismo molde salen las mismas imágenes.
 *
 *   node scripts/micro-a-imagen.mjs                 pinta todo y lo guarda
 *   node scripts/micro-a-imagen.mjs --pintar <dir>  pinta y deja ahí los píxeles, para guardarlos en otra máquina
 *   node scripts/micro-a-imagen.mjs --guardar <dir> guarda lo que dejó pintado la orden de arriba
 *
 * Cada hoja sale en dos tamaños: el de siempre, a 6 píxeles por unidad, y `-g`, a 12, para la tele. Qué hay en cada hoja lo dice
 * `src/ui/espera-viva/micro/medidas.ts`. Escribe también `src/ui/espera-viva/micro/huella.ts`, que va en la dirección de las imágenes, y
 * `scripts/lib/micro-huella.json`, para la prueba que avisa si cambió el molde y no las imágenes. Usa ffmpeg con libwebp.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import { gunzipSync, gzipSync } from "node:zlib";
import "./lib/importar-ts.mjs";

const { ADENTRO, ASIENTO, CREMA, HOJA, LADO_BULTO, LADO_LLAMA, LADO_RUEDA, PINTURAS } = await import("../src/ui/espera-viva/micro/medidas.ts");
const { BULTOS, llamaAlVolante } = await import("./lib/micro-cosas.mjs"), { huecos, PIEZAS, placas, RUEDA } = await import("./lib/micro-molde.mjs");
const { aPixeles, pintarRenglones } = await import("./lib/micro-pintor.mjs"), { huellaDeLasImagenes, huellaDelMolde } = await import("./lib/micro-huella.mjs"), { pintar } = await import("./lib/pintor-de-vinilo.mjs");

const G = 12, AIRE = 5, num = (c) => parseInt(c.slice(1), 16);
const COMUNES = { junquillo: num(CREMA), techo: num(CREMA), letra: 0xfff6e9, fleco: 0xfff6e9, marco: num(CREMA), noche: 0x3a2b5c, placa: 0x1d1430, cromo: 0xffffff, pantalla: 0x0c0812, faro: 0xffe9a8, ambar: 0xff9a2e, roja: 0xff4a55, adentro: num(ADENTRO), hueco: 0x1d1430, asiento: num(ASIENTO), letra2: 0xfff0dc, zo2: 0xe93d9c, goma: 0x2a1f45, rosa: 0xe93d9c };
const paleta = (p) => ({ ...COMUNES, chapa: num(p.chapa), panza: num(p.panza), zo: num(p.zo), cortina: num(p.cortina), junquillo2: num(p.cortina) });
/** Lo que se pinta: qué piezas, en qué cuadro y con qué colores. */
const TRABAJOS = {
  micro: { piezas: PIEZAS, cuadro: [HOJA.x, HOJA.y, HOJA.ancho, HOJA.alto], paletas: PINTURAS.map(paleta), hueco: huecos },
  rueda: { piezas: RUEDA, cuadro: [-LADO_RUEDA / 2, -LADO_RUEDA / 2, LADO_RUEDA, LADO_RUEDA], paletas: [paleta(PINTURAS[0])], mirada: 0, parejo: true },
  lisaPareja: { piezas: RUEDA.filter((p) => !p.gira), cuadro: [-LADO_RUEDA / 2, -LADO_RUEDA / 2, LADO_RUEDA, LADO_RUEDA], paletas: [paleta(PINTURAS[0])], mirada: 0, parejo: true },
  lisaConLuz: { piezas: RUEDA.filter((p) => !p.gira), cuadro: [-LADO_RUEDA / 2, -LADO_RUEDA / 2, LADO_RUEDA, LADO_RUEDA], paletas: [paleta(PINTURAS[0])], mirada: 0 },
  entera: { piezas: placas("entera"), ...placas.cuadro("entera"), paletas: [paleta(PINTURAS[0])] },
  media: { piezas: placas("media"), ...placas.cuadro("media"), paletas: [paleta(PINTURAS[0])] },
};

/** Reparte los renglones entre los procesadores y junta la luz de cada uno. */
async function pintarTodo() {
  const pedazos = [], listos = {};
  for (const [cual, t] of Object.entries(TRABAJOS)) {
    const W = Math.round(t.cuadro[2] * G), H = Math.round(t.cuadro[3] * G), luz = () => t.paletas.map(() => new Float32Array(W * H * 4));
    listos[cual] = { W, H, adelante: luz(), atras: luz(), tapa: new Float32Array(W * H), fuera: new Float32Array(W * H), total: 4 };
    for (let y = 0; y < H; y += 24) pedazos.push({ cual, desde: y, hasta: Math.min(H, y + 24) });
  }
  pedazos.reverse();
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, cpus().length)) }, () => new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url)), sigue = () => { const p = pedazos.pop(); if (p) w.postMessage(p); else void w.terminate().then(ok); };
    w.on("error", no);
    w.on("message", ({ cual, desde, r }) => {
      const l = listos[cual], o = desde * l.W;
      for (const capa of ["adelante", "atras"]) r[capa].forEach((s, k) => l[capa][k].set(s, o * 4));
      l.tapa.set(r.tapa, o);
      l.fuera.set(r.fuera, o);
      sigue();
    });
    sigue();
  })));
  return listos;
}

const hoja = (ancho, alto) => ({ w: Math.round(ancho * G), h: Math.round(alto * G), px: new Uint8ClampedArray(Math.round(ancho * G) * Math.round(alto * G) * 4) });
/** Copia un cuadro en una hoja. `x` e `y` van en unidades, y `desde` es el primer renglón que se copia. */
function pegar(h, px, W, H, x, y, desde = 0, cuantos = H - desde) {
  const X = Math.round(x * G), Y = Math.round(y * G);
  for (let j = 0; j < cuantos; j++) for (let i = 0; i < W; i++) {
    if (X + i < 0 || X + i >= h.w || Y + j < 0 || Y + j >= h.h) continue;
    const o = 4 * ((j + desde) * W + i);
    if (px[o + 3]) h.px.set(px.subarray(o, o + 4), 4 * ((Y + j) * h.w + X + i));
  }
}
/** Lo de atrás sigue un poco por debajo de lo de adelante: en el borde, que es blando, no se ve lo que hay detrás del micro. */
function estirar(px, W, H, tapa) {
  let borde = px;
  for (let vez = 0; vez < AIRE; vez++) {
    const otra = borde.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const o = 4 * (y * W + x);
      if (borde[o + 3] > 250 || tapa[o + 3] < 8) continue;
      let s = [0, 0, 0], n = 0;
      for (const d of [-4, 4, -4 * W, 4 * W]) if (borde[o + d + 3] > 250) { for (let e = 0; e < 3; e++) s[e] += borde[o + d + e]; n++; }
      if (n) otra.set([...s.map((v) => v / n), 255], o);
    }
    borde = otra;
  }
  return borde;
}
/** El brillo quieto de la rueda: lo que la luz le suma o le quita a una rueda que gira. */
function brillo(conLuz, pareja) {
  const s = new Uint8ClampedArray(conLuz.length);
  for (let o = 0; o < s.length; o += 4) {
    if (conLuz[o + 3] < 128) continue;
    const de = (p) => (p[o] + p[o + 1] + p[o + 2]) / 765, a = de(conLuz), b = de(pareja);
    if (a < b) s.set([20, 10, 36, 255 * Math.min(0.75, 1 - a / Math.max(b, 0.01))], o);
    else s.set([255, 250, 244, 255 * Math.min(0.85, (a - b) / Math.max(0.05, 1 - b))], o);
  }
  return s;
}
/** Un dibujo del taller de los premios, llevado a su lugar en la hoja: solo el pedazo que se usa. */
function suelto(h, molde, lado, x, y, { giro, zoom = 1, corre = [0, 0] } = {}) {
  const N = Math.round(lado * G * zoom), px = pintar(molde, N, giro === undefined ? {} : { giro }), W = Math.round(lado * G), dx = Math.round(corre[0] * G), dy = Math.round(corre[1] * G), corte = new Uint8ClampedArray(W * W * 4);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const a = i + dx, b = j + dy;
    if (a >= 0 && b >= 0 && a < N && b < N) corte.set(px.subarray(4 * (b * N + a), 4 * (b * N + a) + 4), 4 * (j * W + i));
  }
  pegar(h, corte, W, W, x, y);
}

function armarHojas(l) {
  const px = (cual, capa = "adelante", k = 0) => aPixeles(l[cual][capa][k], l[cual].total, capa === "adelante" ? l[cual] : {}), hojas = {}, { comun: C, placas: P } = HOJA, m = l.micro;
  PINTURAS.forEach((_, k) => {
    const h = hoja(HOJA.ancho, HOJA.alto);
    pegar(h, px("micro", "adelante", k), m.W, m.H, 0, 0);
    hojas[k] = h;
  });
  const c = hoja(HOJA.ancho, C.alto), fondo = estirar(px("micro", "atras"), m.W, m.H, px("micro")), desde = Math.round((C.fondo.y - HOJA.y) * G);
  pegar(c, fondo, m.W, m.H, 0, 0, desde, Math.round(C.fondo.alto * G));
  pegar(c, px("rueda"), l.rueda.W, l.rueda.H, C.rueda, C.suelto);
  pegar(c, brillo(px("lisaConLuz"), px("lisaPareja")), l.rueda.W, l.rueda.H, C.brillo, C.suelto);
  suelto(c, llamaAlVolante(), LADO_LLAMA, C.llama, C.suelto, { giro: -14, zoom: 1.42, corre: [2.9, 0.5] });
  BULTOS.forEach((b, i) => suelto(c, b(), LADO_BULTO, C.bultos[i], C.suelto));
  hojas.comun = c;
  const p = hoja(P.ancho, P.alto);
  for (const cual of ["entera", "media"]) pegar(p, px(cual), l[cual].W, l[cual].H, 0, P[cual]);
  hojas.placas = p;
  return hojas;
}

function mitad({ w, h, px }) {
  const W = w >> 1, H = h >> 1, s = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = [0, 0, 0, 0];
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const o = 4 * ((2 * y + b) * w + 2 * x + a); for (let e = 0; e < 3; e++) v[e] += px[o + e] * px[o + 3]; v[3] += px[o + 3]; }
    if (v[3]) s.set([v[0] / v[3], v[1] / v[3], v[2] / v[3], v[3] / 4], 4 * (y * W + x));
  }
  return { w: W, h: H, px: s };
}
function aWebp({ w, h, px: entera }, calidad, tonos) {
  // Lo que se transparenta va en pocos tonos: a la vista es lo mismo, y pesa la mitad.
  const px = entera.slice();
  for (let i = 3; i < px.length; i += 4) px[i] = Math.round((px[i] * tonos) / 255) * (255 / tonos);
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-i", "-", "-frames:v", "1", "-c:v", "libwebp", "-quality", String(calidad), "-compression_level", "6", "-preset", "picture", "-f", "webp", "-"], { input: px, maxBuffer: 1 << 25 });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr || r.error}`);
  return r.stdout;
}

function guardar(hojas) {
  const salida = new URL("../public/micro/", import.meta.url), pesos = {};
  mkdirSync(salida, { recursive: true });
  for (const [cual, h] of Object.entries(hojas)) for (const [nombre, x, calidad, tonos] of [[cual, mitad(h), 72, 15], [`${cual}-g`, h, 78, 17]]) {
    const b = aWebp(x, calidad, tonos);
    writeFileSync(new URL(`${nombre}.webp`, salida), b);
    pesos[nombre] = b.length;
    console.log(`${nombre}.webp: ${x.w} por ${x.h}, ${(b.length / 1024).toFixed(1)} KB`);
  }
  for (const [f, tope] of [["", 45], ["-g", 110]]) {
    const kb = (pesos[`0${f}`] + pesos[`comun${f}`]) / 1024;
    console.log(`el primer micro${f && " en la tele"}: ${kb.toFixed(1)} KB, hasta ${tope}`);
    if (kb > tope) process.exitCode = 1;
  }
  writeFileSync(new URL("../src/ui/espera-viva/micro/huella.ts", import.meta.url), `/** La huella de las imágenes del micro, que va en su dirección: si se rehacen, nadie sigue con las que tenía guardadas. La escribe \`scripts/micro-a-imagen.mjs\`. */\nexport const HUELLA = "${huellaDeLasImagenes()}";\n`);
  writeFileSync(new URL("./lib/micro-huella.json", import.meta.url), `${JSON.stringify({ molde: huellaDelMolde() })}\n`);
}

async function principal() {
  const [que, donde] = process.argv.slice(2), carpeta = donde && pathToFileURL(`${donde}/`);
  if (que === "--guardar") {
    const { molde, hojas } = JSON.parse(readFileSync(new URL("hojas.json", carpeta), "utf8"));
    if (molde !== huellaDelMolde()) throw new Error("Esos píxeles son de otro molde: hay que pintarlos de nuevo.");
    return guardar(Object.fromEntries(Object.entries(hojas).map(([k, { w, h }]) => [k, { w, h, px: gunzipSync(readFileSync(new URL(`${k}.rgba.gz`, carpeta))) }])));
  }
  const hojas = armarHojas(await pintarTodo());
  if (que !== "--pintar") return guardar(hojas);
  mkdirSync(carpeta, { recursive: true });
  for (const [k, h] of Object.entries(hojas)) writeFileSync(new URL(`${k}.rgba.gz`, carpeta), gzipSync(h.px, { level: 6 }));
  writeFileSync(new URL("hojas.json", carpeta), JSON.stringify({ molde: huellaDelMolde(), hojas: Object.fromEntries(Object.entries(hojas).map(([k, { w, h }]) => [k, { w, h }])) }));
}

if (isMainThread) await principal();
else parentPort.on("message", ({ cual, desde, hasta }) => parentPort.postMessage({ cual, desde, r: pintarRenglones({ ...TRABAJOS[cual], ppu: G, desde, hasta }) }));
