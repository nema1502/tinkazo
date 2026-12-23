#!/usr/bin/env node
/**
 * Las imágenes de los premios, `public/premios/<cual>.webp`, sacadas de sus moldes en 3D (`src/games/tres/premios/`): de tres cuartos, un
 * poco desde arriba, con la luz de los retratos de los muñecos, sin fondo y con su sombra. No abre un navegador ni usa la placa: con los
 * mismos moldes salen las mismas imágenes.
 *
 *   node scripts/premios-a-imagen.mjs            todas
 *   node scripts/premios-a-imagen.mjs taza bici  esas nada más
 *
 * Cada imagen lleva el premio en un cuadro de 256 y, debajo, solo el pedacito que cambia al cerrar los ojos: así parpadea sin bajar otra.
 * De cada uno sale otra igual del doble de lado, en `public/premios-grandes/`: la usan el video y el show en una pantalla grande, donde el
 * premio se ve más grande que su imagen. Ninguna página la baja.
 *
 * Con eso escribe también `src/premios-vivos/dibujos.ts` (dónde va ese pedacito, y la silueta que se ve mientras la imagen no llegó) y
 * `src/games/tres/premios/huellas.json` (para la prueba que avisa si un molde cambió y su imagen no). Usa ffmpeg con libwebp.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import "./lib/importar-ts.mjs";
import { pintar } from "./lib/pintor-de-vinilo.mjs";
import { huellaDeLasImagenes, huellaDelPintor, huellasDe } from "./lib/premios-huella.mjs";

const RAIZ = new URL("../", import.meta.url), HUELLAS = new URL("src/games/tres/premios/huellas.json", RAIZ), DATOS = new URL("src/premios-vivos/dibujos.ts", RAIZ), SALIDA = new URL("public/premios/", RAIZ), GRANDES = new URL("public/premios-grandes/", RAIZ);
const LADO = 256, AIRE = 4, TOPE = 11.6 * 1024, DOBLE = 2, TOPE_GRANDE = 30 * 1024;
/** La silueta se dibuja en un cuadro de 64. */
const GRUESO = 64;

const { MOLDES, moldear } = await import("../src/games/tres/premios/premios.ts");
const todos = Object.keys(MOLDES), pedidos = process.argv.slice(2), van = pedidos.length ? pedidos : todos;
for (const p of van) if (!todos.includes(p)) throw new Error(`No hay un premio ${p}. Hay: ${todos.join(", ")}`);
for (const donde of [SALIDA, GRANDES]) mkdirSync(donde, { recursive: true });

/** Dónde difieren dos imágenes, con un par de píxeles de aire. */
function loQueCambia(a, b) {
  let x0 = LADO, y0 = LADO, x1 = -1, y1 = -1;
  for (let y = 0; y < LADO; y++) for (let x = 0; x < LADO; x++) {
    const o = 4 * (y * LADO + x);
    // Lo que se ve de cada uno: el color de un punto transparente no cuenta.
    if (Math.max(...[0, 1, 2].map((e) => Math.abs(a[o + e] * a[o + 3] - b[o + e] * b[o + 3]) / 255), Math.abs(a[o + 3] - b[o + 3])) < 6) continue;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (x1 < 0) throw new Error("con los ojos cerrados se ve igual");
  return [x0 - 2, y0 - 2, x1 - x0 + 5, y1 - y0 + 5];
}

/**
 * El borde de lo que se ve, un poco hacia adentro, en rondas de los menos puntos que alcancen. La silueta queda siempre debajo de la
 * imagen, así que nunca puede asomar: si con pocos puntos se sale, va con más, o más adentro. De las que sirven queda la que menos
 * ocupa: estas líneas bajan con cada celular de quien participa.
 */
function silueta(rgba) {
  const paso = LADO / GRUESO, lleno = (x, y) => {
    if (x < 0 || y < 0 || x >= GRUESO || y >= GRUESO) return false;
    for (let j = 0; j < paso; j++) for (let i = 0; i < paso; i++) if (rgba[4 * ((y * paso + j) * LADO + x * paso + i) + 3] < 200) return false;
    return true;
  };
  const llena = Array.from({ length: GRUESO * GRUESO }, (_, i) => lleno(i % GRUESO, Math.floor(i / GRUESO))), en = (x, y) => x >= 0 && y >= 0 && x < GRUESO && y < GRUESO && llena[y * GRUESO + x];
  const rondasA = (hondo) => {
    const adentro = (x, y) => { for (let j = -hondo; j <= hondo; j++) for (let i = -hondo; i <= hondo; i++) if (!en(x + i, y + j)) return false; return true; };
    // Los lados de los cuadritos de borde, en ronda y con lo lleno a la derecha.
    const sigue = new Map(), suma = (a, b) => { const k = a.join(); sigue.set(k, [...(sigue.get(k) ?? []), b]); };
    for (let y = 0; y < GRUESO; y++) for (let x = 0; x < GRUESO; x++) {
      if (!adentro(x, y)) continue;
      if (!adentro(x, y - 1)) suma([x, y], [x + 1, y]);
      if (!adentro(x + 1, y)) suma([x + 1, y], [x + 1, y + 1]);
      if (!adentro(x, y + 1)) suma([x + 1, y + 1], [x, y + 1]);
      if (!adentro(x - 1, y)) suma([x, y + 1], [x, y]);
    }
    const rondas = [];
    while (sigue.size) {
      const [k] = sigue.keys(), ronda = [];
      let p = k.split(",").map(Number);
      for (;;) {
        const salen = sigue.get(p.join());
        if (!salen) break;
        ronda.push(p);
        const q = salen.pop();
        if (!salen.length) sigue.delete(p.join());
        p = q;
      }
      rondas.push(ronda);
    }
    return rondas;
  };
  const lejos = (p, a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return l ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / l : Math.hypot(p[0] - a[0], p[1] - a[1]); };
  const menos = (r, tosca) => {
    if (r.length < 3) return r;
    const a = r[0], b = r[r.length - 1], [peor, d] = r.reduce(([i, m], p, j) => { const q = lejos(p, a, b); return q > m ? [j, q] : [i, m]; }, [0, 0]);
    return d < tosca ? [a, b] : [...menos(r.slice(0, peor + 1), tosca).slice(0, -1), ...menos(r.slice(peor), tosca)];
  };
  const area = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * y; }, 0)) / 2;
  /** Si asoma: algún punto suyo, con su borde redondeado, cae donde la imagen no tapa. */
  const asoma = (puestas) => {
    for (let y = 0.25; y < GRUESO; y += 0.5) for (let x = 0.25; x < GRUESO; x += 0.5) {
      if (rgba[4 * (Math.floor(y * paso) * LADO + Math.floor(x * paso)) + 3] >= 128) continue;
      let dentro = false;
      for (const r of puestas) for (let i = 0; i < r.length; i++) {
        const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length];
        if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) dentro = !dentro;
        const l = (bx - ax) ** 2 + (by - ay) ** 2, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (l || 1)));
        if (Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) < 0.75) return true;
      }
      if (dentro) return true;
    }
    return false;
  };
  const con = (rondas, tosca) => rondas.filter((r) => area(r) > 4 || tosca < 0.1).map((r) => { const medio = r.length >> 1; return [...menos(r.slice(0, medio + 1), tosca).slice(0, -1), ...menos([...r.slice(medio), r[0]], tosca).slice(0, -1)]; });
  const escrita = (puestas) => puestas.map((puntos) => {
    let [x, y] = puntos[0];
    return `M${x} ${y}l${puntos.slice(1).map(([a, b]) => { const paso = `${a - x} ${b - y}`; [x, y] = [a, b]; return paso; }).join(" ")}z`.replaceAll(" -", "-");
  }).join("");
  const sirven = [1, 2].flatMap((hondo) => {
    const rondas = rondasA(hondo), van = [2.6, 2.2, 1.9, 1.6, 1.4, 1.2, 1, 0.8, 0.01].map((tosca) => con(rondas, tosca)).find((r) => r.length && !asoma(r));
    return van ? [escrita(van)] : [];
  });
  if (!sirven.length) throw new Error("la silueta asoma por detrás de la imagen");
  return sirven.reduce((a, b) => (b.length < a.length ? b : a));
}

/** El color del medio de lo que se ve, sin la sombra ni lo muy oscuro. */
function colorDe(rgba) {
  const s = [0, 0, 0, 0];
  for (let o = 0; o < rgba.length; o += 4) {
    if (rgba[o + 3] < 250 || Math.max(rgba[o], rgba[o + 1], rgba[o + 2]) < 90) continue;
    for (let e = 0; e < 3; e++) s[e] += rgba[o + e];
    s[3]++;
  }
  return `#${s.slice(0, 3).map((v) => Math.round(v / s[3]).toString(16).padStart(2, "0")).join("")}`;
}

/** El premio en su cuadro de `lado` y, debajo, el pedacito de los ojos cerrados que empieza en `x, y`. */
function hojaDe(abierto, cerrado, lado, aire, [x, y, w, h]) {
  const alto = lado + aire + h, hoja = Buffer.alloc(lado * alto * 4);
  hoja.set(abierto);
  for (let j = 0; j < h; j++) hoja.set(cerrado.subarray(4 * ((y + j) * lado + x), 4 * ((y + j) * lado + x + w)), 4 * (lado + aire + j) * lado);
  return [hoja, lado, alto];
}

function aWebp([rgba, ancho, alto], archivo, tope) {
  for (let calidad = 82; ; calidad -= 4) {
    const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${ancho}x${alto}`, "-i", "-", "-frames:v", "1", "-c:v", "libwebp", "-quality", String(calidad), "-compression_level", "6", "-preset", "picture", "-f", "webp", "-"], { input: rgba, maxBuffer: 1 << 24 });
    if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr || r.error}`);
    if (r.stdout.length > tope && calidad > 60) continue;
    writeFileSync(archivo, r.stdout);
    return [r.stdout.length, calidad];
  }
}

const leer = (f, no) => { try { return readFileSync(f, "utf8"); } catch { return no; } };
const huellas = JSON.parse(leer(HUELLAS, "{}")), datos = Object.fromEntries([...leer(DATOS, "").matchAll(/^ {2}(\w+): "([^"]+\|[^"]+)",$/gm)].map((m) => [m[1], m[2]]));
if (pedidos.length && huellas.pintor && huellas.pintor !== huellaDelPintor()) throw new Error("Cambió cómo se pintan: hay que sacarlas todas, sin nombrar ninguna.");
huellas.pintor = huellaDelPintor();
let total = 0, totalGrandes = 0;
for (const cual of van) {
  const molde = moldear(cual), dormido = moldear(cual, true), pintados = (lado) => [pintar(molde, lado), pintar(dormido, lado, { como: molde })];
  const [abierto, cerrado] = pintados(LADO), ojos = loQueCambia(abierto, cerrado), [x, y, w, h] = ojos;
  const [peso, calidad] = aWebp(hojaDe(abierto, cerrado, LADO, AIRE, ojos), new URL(`${cual}.webp`, SALIDA), TOPE);
  const [pesoGrande] = aWebp(hojaDe(...pintados(LADO * DOBLE), LADO * DOBLE, AIRE * DOBLE, ojos.map((v) => v * DOBLE)), new URL(`${cual}.webp`, GRANDES), TOPE_GRANDE);
  total += peso;
  totalGrandes += pesoGrande;
  datos[cual] = `${colorDe(abierto)} ${x} ${y} ${w} ${h}|${silueta(abierto)}`;
  huellas[cual] = huellasDe(molde, dormido);
  console.log(`${cual}: ${peso} bytes, calidad ${calidad}, ojos ${w} por ${h}, la grande ${pesoGrande} bytes`);
}
console.log(`${van.length} imágenes, ${(total / 1024).toFixed(1)} KB, y las grandes ${(totalGrandes / 1024).toFixed(1)} KB`);
const faltan = todos.filter((c) => !datos[c]);
if (faltan.length) throw new Error(`Faltan ${faltan.join(", ")}: hay que sacarlas todas la primera vez.`);
const linea = (c) => `  ${c}: ${JSON.stringify(datos[c])},\n`;
writeFileSync(HUELLAS, `${JSON.stringify(Object.fromEntries(["pintor", ...todos].map((c) => [c, huellas[c]]))).replace(/,"(?=\w+":)/g, ',\n"')}\n`);
writeFileSync(DATOS, `/**
 * Los premios que hay, y lo que hace falta para mostrar la imagen de cada uno. Lo escribe \`scripts/premios-a-imagen.mjs\` a partir de los
 * moldes de \`src/games/tres/premios/\`: no se edita a mano.
 *
 * De cada uno van su color, dónde están sus ojos en la imagen (x, y, ancho y alto, en píxeles) y, después de la barra, su silueta en un
 * cuadro de ${GRUESO}, que es lo que se ve hasta que la imagen llega. Cómo se suma uno está en docs/premios-vivos.md.
 */
export const DIBUJOS = {
${todos.filter((c) => c !== "reverso").map(linea).join("")}} as const;

/** La otra cara de la moneda. */
export const DORSO = {
${linea("reverso")}} as const;

/** La huella de las imágenes. Va en su dirección: si se rehace alguna, nadie sigue con la que tenía guardada. */
export const HUELLA = "${huellaDeLasImagenes(todos)}";

export type Dibujo = keyof typeof DIBUJOS;
/** Lo que se puede pintar: un premio, o la otra cara de la moneda. */
export type Pintable = Dibujo | keyof typeof DORSO;
`);
