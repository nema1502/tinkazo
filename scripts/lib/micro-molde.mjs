/**
 * El molde del micro de la espera: un micro de juguete, gordo y de canto redondo, de la misma caja que los muñecos y los premios. Cada
 * pieza es una distancia: cuánto falta desde un punto hasta tocarla. Así las letras, la llama, la faja y las placas nacen de la chapa y no
 * quedan apoyadas encima, y todo borde sale redondo. Lo pinta `micro-pintor.mjs`, y no viaja al sitio.
 *
 * Se mide en las unidades del micro (`src/ui/espera-viva/micro/bus.ts`): `x` hacia la trompa, `s` hacia abajo y `z` hacia quien mira, con el
 * costado en z = 0. Por eso lo que la página pone encima cae siempre en su lugar.
 */
import { readFileSync } from "node:fs";
import { ARCO, CARTEL, FAJA, LETRERO, LLAMA_DE_LA_MARCA, MIRADA, NOMBRE, PARRILLA, PLACA, RUEDAS, SUELO, VENTANILLA, VOLANTE } from "../../src/ui/espera-viva/micro/medidas.ts";

const { abs, atan2, cos, max, min, sin, sqrt } = Math;
/** `Math.hypot` cuida casos que acá no hay, y tarda diez veces más. */
const hypot = (a, b, c = 0) => sqrt(a * a + b * b + c * c);

/* ------------------------------------------------------------------ las cuentas */

const techo = (x, a, b) => max(a, min(b, x));
/** Une dos formas con una soldadura de `k`. */
const suelda = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - (h * h * k) / 4; };
/** Saca `b` de `a`, con el borde redondo. */
const saca = (a, b, k) => -suelda(-a, b, k);
/** Un cuadro de puntas redondas, en el plano. */
const cuadro = (x, y, cx, cy, hx, hy, r) => { const a = abs(x - cx) - hx + r, b = abs(y - cy) - hy + r; return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - r; };
/** Una figura del plano con grosor, entre `z0` y `z1`, y el canto redondo. */
const gruesa = (d, z, z0, z1, r) => { const a = d + r, b = abs(z - (z0 + z1) / 2) - (z1 - z0) / 2 + r; return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - r; };
const capsula = (x, y, z, a, b, r) => {
  const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, t = techo(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return hypot(x - ax - t * dx, y - ay - t * dy, z - az - t * dz) - r;
};
const huevo = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k0 = hypot(a, b, c), k1 = hypot(a / rx, b / ry, c / rz);
  return k1 ? (k0 * (k0 - 1)) / k1 : -min(rx, ry, rz);
};

/* ------------------------------------------------------------------ lo que se copia de la marca */

/** Una figura del plano guardada en una grilla: adentro es negativa. */
function grilla(x0, y0, ancho, alto, distancia) {
  const FINO = 14, w = Math.ceil(ancho * FINO) + 1, h = Math.ceil(alto * FINO) + 1, v = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) v[j * w + i] = distancia(x0 + i / FINO, y0 + j / FINO);
  return (x, y) => {
    const a = techo((x - x0) * FINO, 0, w - 1.001), b = techo((y - y0) * FINO, 0, h - 1.001), i = a | 0, j = b | 0, f = a - i, g = b - j, o = j * w + i;
    const d = (v[o] * (1 - f) + v[o + 1] * f) * (1 - g) + (v[o + w] * (1 - f) + v[o + w + 1] * f) * g;
    return d + hypot(max(x0 - x, 0, x - x0 - ancho), max(y0 - y, 0, y - y0 - alto));
  };
}
/** Las vueltas de un trazo de SVG con rectas y curvas, hechas puntos. */
function vueltas(d) {
  const salida = [], pasos = d.match(/[MLHVQCZ]|-?[\d.]+/g);
  let i = 0, orden = "", x = 0, y = 0, va = [];
  const n = () => Number(pasos[i++]), pone = (a, b) => { x = a; y = b; va.push([a, b]); };
  while (i < pasos.length) {
    if (/[A-Z]/.test(pasos[i])) orden = pasos[i++];
    if (orden === "Z") { orden = ""; continue; }
    if (orden === "M") { if (va.length) salida.push(va); va = []; pone(n(), n()); orden = "L"; }
    else if (orden === "L") pone(n(), n());
    else if (orden === "H") pone(n(), y);
    else if (orden === "V") pone(x, n());
    else if (orden === "Q") { const [ax, ay, bx, by, cx, cy] = [x, y, n(), n(), n(), n()]; for (let k = 1; k <= 8; k++) { const t = k / 8, q = 1 - t; pone(q * q * ax + 2 * q * t * bx + t * t * cx, q * q * ay + 2 * q * t * by + t * t * cy); } }
    else if (orden === "C") { const [ax, ay, bx, by, cx, cy, dx, dy] = [x, y, n(), n(), n(), n(), n(), n()]; for (let k = 1; k <= 10; k++) { const t = k / 10, q = 1 - t; pone(q ** 3 * ax + 3 * q * q * t * bx + 3 * q * t * t * cx + t ** 3 * dx, q ** 3 * ay + 3 * q * q * t * by + 3 * q * t * t * cy + t ** 3 * dy); } }
    else throw new Error(`un trazo que no se conoce: ${orden}`);
  }
  if (va.length) salida.push(va);
  return salida;
}
/** Cuánto falta para el borde de unas vueltas, por adentro en negativo. */
const deVueltas = (vs) => (x, y) => {
  let cerca = Infinity, dentro = false;
  for (const v of vs) for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
    const [ax, ay] = v[j], [bx, by] = v[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    if (!l) continue;
    const t = techo(((x - ax) * dx + (y - ay) * dy) / l, 0, 1);
    cerca = min(cerca, (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2);
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * dx) dentro = !dentro;
  }
  return sqrt(cerca) * (dentro ? -1 : 1);
};

const LOGO = readFileSync(new URL("../../public/marca/logo-horizontal.svg", import.meta.url), "utf8"), [, TINKA, ZO] = [...LOGO.matchAll(/ d="([^"]+)"/g)].map((m) => vueltas(m[1]));
/** Las letras del logo, llevadas a su lugar en la chapa. */
const letras = (vs) => {
  const todas = [...TINKA, ...ZO].flat(), xs = todas.map((p) => p[0]), ys = todas.map((p) => p[1]), x0 = min(...xs), y0 = min(...ys), kx = NOMBRE.ancho / (max(...xs) - x0), ky = NOMBRE.alto / (max(...ys) - y0);
  const suyas = vs.map((v) => v.map(([x, y]) => [NOMBRE.x + (x - x0) * kx, NOMBRE.y + (y - y0) * ky])), px = suyas.flat().map((p) => p[0]), a = min(...px) - 3, b = max(...px) + 3;
  return { f: grilla(a, NOMBRE.y - 3, b - a, NOMBRE.alto + 6, deVueltas(suyas)), desde: a, hasta: b };
};
const deTinka = letras(TINKA), deZo = letras(ZO);
/** La llama de la marca, con las medidas de `public/marca/llama.svg`, soldada en una sola pieza. */
const LADOS = [...readFileSync(new URL("../../public/marca/llama.svg", import.meta.url), "utf8").matchAll(/<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.-]+)" height="([\d.-]+)"/g)].map((m) => m.slice(1).map(Number));
const llama = (() => {
  const { x, y, k } = LLAMA_DE_LA_MARCA;
  return grilla(x - 3, y - 3, 22 * k + 6, 26 * k + 6, (a, b) => LADOS.reduce((d, [rx, ry, w, h]) => suelda(d, cuadro((a - x) / k, (b - y) / k - 2, rx + w / 2, ry + h / 2, w / 2, h / 2, 0.7), 0.9), 99) * k);
})();

/* ------------------------------------------------------------------ las piezas */

const V = VENTANILLA, PAREDES = 34;
/** El costado es apenas panzón: arriba mira al cielo y abajo al suelo. */
const panza = (s) => 2.1 * ((s - 40) / 25) ** 2;
const hueco = (x, s) => {
  const i = techo(Math.round((x - V.x - V.ancho / 2) / V.paso), 0, 4);
  return min(cuadro(x, s, V.x + i * V.paso + V.ancho / 2, V.y + V.alto / 2, V.ancho / 2, V.alto / 2, 3.4), cuadro(x, s, VOLANTE.x + VOLANTE.ancho / 2, VOLANTE.y + VOLANTE.alto / 2, VOLANTE.ancho / 2, VOLANTE.alto / 2, 4.2));
};
const arco = (x, s) => min(hypot(x - RUEDAS[0], s - SUELO + 1), hypot(x - RUEDAS[1], s - SUELO + 1)) - ARCO;
/** La ola de la panza, donde cambia el color. */
export const ola = (x) => 53.4 - 2.2 * sin(x / 11 + 0.4);

function chapa(x, s, z) {
  const q = z + panza(s);
  // La caja, con la punta de adelante más redonda, y la trompa corta soldada adelante.
  const caja = gruesa(max(cuadro(x, s, 57.6, 41, 54.6, 27, 9.5), s - 64.5), q, -PAREDES, 0, 4.6);
  const nariz = gruesa(cuadro(x, s - 0.14 * (x - 112), 110, 54.4, 15, 14.4, 8.5), q, -PAREDES + 2.4, -1.1, 5.4);
  let d = suelda(caja, max(nariz, s - 64.3), 3);
  // Los guardabarros: un labio gordo alrededor de cada rueda.
  const a = arco(x, s), labio = hypot(a - 1.1, q - 0.1) - 1.55;
  d = suelda(d, max(labio, s - 63.6), 1.6);
  d = saca(d, max(a, -z - 13), 0.9);
  // Las ventanillas, caladas en la pared, y el lugar de la gente adentro.
  d = saca(d, max(hueco(x, s), -q - 4), 0.7);
  d = max(d, -max(cuadro(x, s, 57.4, 27, 49.6, 9.2, 3), abs(q + PAREDES / 2) - PAREDES / 2 + 2.6));
  // Los junquillos son la misma chapa, que ahí sale: por eso siguen a la trompa y nunca quedan en el aire.
  if (z < -9) return d;
  const j = junquillo(x, s);
  return j > 0 ? d - 0.62 * sqrt(j) : d;
}
/** El junquillo de abajo del techo, el de abajo de las ventanillas y el de la ola: 1 en el medio, y nada afuera. */
function junquillo(x, s) {
  const en = (d, r, punta) => 1 - (d * d + max(0, punta) ** 2) / (r * r);
  return max(en(s - 17.2, 0.85, abs(x - 57.6) - 50.6), en(s - 34.7, 0.75, abs(x - 57) - 51), en(s - ola(x), 0.95, max(4.2 - x, x - 117.6, 2.7 - arco(x, s))));
}
/** De qué color es la chapa en cada punto: el techo crema, el costado del color del micro y la panza más oscura. */
const colorDeLaChapa = (x, s, z) => {
  if (arco(x, s) < -0.35 && z < -0.6) return "hueco";
  if (z < -4.2 && cuadro(x, s, 57.4, 27, 49.6, 9.2, 3) < 0.4) return "adentro";
  if (junquillo(x, s) > 0 && z > -9) return "junquillo";
  // Atrás la pintura del techo baja: visto apenas desde arriba, el borde queda derecho.
  if (x < 113 && s + z * MIRADA < 17) return "techo";
  return s > ola(x) ? "panza" : "chapa";
};

const lisa = (z0, z1, r, f) => (x, s, z) => gruesa(f(x, s), z + panza(s), z0, z1, r);
const caja = (x0, s0, x1, s1, z0, z1) => [x0, s0, z0, x1, s1, z1];
const piezas = [];
/** `capa`: lo de adelante va encima de la gente, y lo de atrás, debajo. */
const pieza = (de, donde, f, capa = "adelante") => piezas.push({ de: typeof de === "function" ? de : () => de, donde, f, capa: typeof capa === "function" ? capa : () => capa });

// Del techo se ve, atrás, lo que pisan los bultos. Adelante queda su canto.
pieza(colorDeLaChapa, caja(2, 13, 126, 66, -35, 2.5), chapa, (x, s, z, de) => (de === "adentro" || de === "hueco" || (s < 17 && z < -4.4) ? "atras" : "adelante"));
// El marco de cada ventanilla.
pieza("marco", caja(4, 17, 111, 36, -5, 2), (x, s, z) => { const h = hueco(x, s) - 0.35, q = z + panza(s); return hypot(h, max(abs(q + 0.7) - 0.9, 0)) - 0.95; });
// Las letras del logo, la llama y la faja de aguayo: salen de la chapa, con el canto gordo.
pieza("letra", caja(deTinka.desde, NOMBRE.y - 1, deTinka.hasta, NOMBRE.y + NOMBRE.alto + 1, -2, 3), lisa(-1.4, 1.35, 0.75, (x, s) => deTinka.f(x, s) - 0.42));
pieza("zo", caja(deZo.desde, NOMBRE.y - 1, deZo.hasta, NOMBRE.y + NOMBRE.alto + 1, -2, 3), lisa(-1.4, 1.35, 0.75, (x, s) => deZo.f(x, s) - 0.42));
pieza("zo", caja(LLAMA_DE_LA_MARCA.x - 1, LLAMA_DE_LA_MARCA.y - 1, LLAMA_DE_LA_MARCA.x + 22 * LLAMA_DE_LA_MARCA.k + 1, LLAMA_DE_LA_MARCA.y + 26 * LLAMA_DE_LA_MARCA.k + 1, -3, 3), lisa(-1.4, 1.35, 0.75, (x, s) => llama(x, s) - 0.12));
{
  const F = FAJA, cy = F.y + F.alto / 2, paso = 5.7, marco = (x, s) => cuadro(x, s, F.x + F.ancho / 2, cy, F.ancho / 2, F.alto / 2, 2.6), donde = caja(F.x - 1, F.y - 1, F.x + F.ancho + 1, F.y + F.alto + 1, -3, 3);
  const en = (x) => { const k = techo(Math.round((x - F.x - F.ancho / 2) / paso), -2, 2); return [k, x - (F.x + F.ancho / 2 + k * paso)]; }, rombo = (x, s, r) => (abs(x) * 1.12 + abs(s - cy) - r) * 0.67;
  pieza((x, s) => (marco(x, s) > -1.05 ? "letra" : "noche"), donde, lisa(-1.4, 0.75, 0.6, marco));
  pieza((x) => ["zo", "junquillo2"][abs(en(x)[0]) % 2], donde, lisa(-1.2, 1.5, 0.6, (x, s) => max(rombo(en(x)[1], s, 2.9) - 0.2, marco(x, s) + 1.2)));
  pieza("letra", donde, lisa(-1.2, 2, 0.4, (x, s) => rombo(en(x)[1], s, 0.85) - 0.2));
  // Los triángulos de los bordes, entre rombo y rombo.
  pieza("chapa", donde, lisa(-1.2, 1.3, 0.35, (x, s) => { const [, dx] = en(x + paso / 2), b = F.alto / 2 - 1.3 - abs(s - cy); return max((abs(dx) + b - 1.3) * 0.7 - 0.1, marco(x, s) + 1.3); }));
}
// La placa de Stellar: lisa, oscura, con su marco y sus cuatro tornillos. Encima va su archivo, sin tocar.
{
  const C = CARTEL, cx = C.x + C.ancho / 2, cy = C.y + C.alto / 2, donde = caja(C.x - 2, C.y - 2, C.x + C.ancho + 2, C.y + C.alto + 2, -4, 3), borde = (x, s) => cuadro(x, s, cx, cy, C.ancho / 2, C.alto / 2, 3.2);
  pieza("placa", donde, lisa(-2, 0.95, 0.5, (x, s) => borde(x, s)));
  pieza("cromo", donde, (x, s, z) => hypot(borde(x, s) - 0.1, z + panza(s) - 0.75) - 0.82);
  const tx = C.ancho / 2 - 2.35, ty = C.alto / 2 - 2.35;
  pieza("cromo", donde, (x, s, z) => { const a = abs(x - cx) - tx, b = abs(s - cy) - ty, q = z + panza(s) - 0.95; return max(huevo(a, b, q, 0, 0, 0, 0.78, 0.78, 0.6), -max(abs(a + b) * 0.7 - 0.13, 0.32 - q)); });
}
// Las cortinitas: la tela fruncida y sus pompones, que cuelgan en ronda.
{
  const vano = (x) => { for (let i = 0; i < 5; i++) if (x < V.x + i * V.paso + V.ancho + 1.5) return [V.x + i * V.paso + V.ancho / 2, V.ancho / 2, V.y]; return [VOLANTE.x + VOLANTE.ancho / 2, VOLANTE.ancho / 2, VOLANTE.y]; };
  const donde = caja(5, 17.5, 110, 25, -4, 1), cae = (x, c, w) => { const t = (x - c) / w; return 1.7 + 1.1 * t * t; };
  pieza("cortina", donde, (x, s, z) => { const [c, w, y] = vano(x), pliegue = 0.36 * cos((x - c) * 2.7); return gruesa(max(abs(x - c) - w + 0.3, y - 1 - s, s - y - cae(x, c, w), hueco(x, s) - 0.8), z + 2.5 + pliegue, -0.62, 0.62, 0.4) * 0.7; });
  pieza("fleco", donde, (x, s, z) => { const [c, w, y] = vano(x), n = 8, p = (w * 2) / n, k = techo(Math.floor((x - c + w) / p), 0, n - 1), q = c - w + (k + 0.5) * p; return hypot(x - q, s - y - cae(q, c, w) - 0.65, z + 2.4) - 0.8; });
}
// Los asientos, con su pañito tejido en la cabecera.
{
  const donde = caja(6, 19, 90, 37, -20, -6), en = (x) => V.x + techo(Math.round((x - V.x - V.ancho / 2) / V.paso), 0, 4) * V.paso + V.ancho / 2;
  pieza("asiento", donde, (x, s, z) => gruesa(cuadro(x, s, en(x), 33, 5.4, 8.8, 3.8), z + 0.4 * abs(cos((x - en(x)) * 1.15)), -16, -10.5, 2.2) * 0.85, "atras");
  pieza((x, s) => ((s - 27.6 - 0.5 * abs((((x - en(x)) * 0.9 + 20) % 2) - 1)) > 0.55 ? "zo2" : "letra2"), donde, (x, s, z) => gruesa(cuadro(x, s, en(x), 26, 3.8, 2.9, 1.2), z, -16.4, -9.9, 0.8), "atras");
  pieza("asiento", caja(91, 20, 103, 37, -20, -6), (x, s, z) => gruesa(cuadro(x + (s - 30) * 0.12, s, 94.6, 32, 2.2, 9.5, 2), z, -18, -9, 1.8), "atras");
  // El volante.
  pieza("goma", caja(101, 26, 111, 37, -20, -4), (x, s, z) => { const a = (x - 106.4) * 0.9 + (s - 31.6) * 0.44, b = (s - 31.6) * 0.9 - (x - 106.4) * 0.44; return hypot(hypot(b, z + 11) - 4.2, a) - 0.62; }, "atras");
}
// La parrilla del techo: caños cromados, el de adelante delante de los bultos y el de atrás, detrás.
{
  const { x: a, hasta: b, alto } = PARRILLA, postes = 5, paso = (b - a) / (postes - 1);
  for (const [z, capa] of [[-5.4, "adelante"], [-29, "atras"]]) {
    const donde = caja(a - 2, 14 - alto - 1.5, b + 2, 16, z - 1.5, z + 1.5);
    pieza("cromo", donde, (x, s, q) => { const h = cuadro(x, s, (a + b) / 2, 14 - alto / 2 + 2, (b - a) / 2, alto / 2 + 2, 2.4); return max(hypot(h, q - z) - 0.66, s - 14.8); }, capa);
    pieza("cromo", donde, (x, s, q) => { const p = a + techo(Math.round((x - a) / paso), 1, postes - 2) * paso; return min(capsula(x, s, q, [p, 14 - alto, z], [p, 14.6, z], 0.5), capsula(x, s, q, [a, 14 - alto / 2 + 0.2, z], [b, 14 - alto / 2 + 0.2, z], 0.46)); }, capa);
  }
}
// El letrero: una caja con su pantalla negra. Las lucecitas las prende la página, con el lugar a donde va.
{
  const L = LETRERO, cx = L.x + L.ancho / 2, cy = L.y + L.alto / 2, donde = caja(L.x - 3, L.y - 3, L.x + L.ancho + 3, 17, -15, -2), sube = 3.6 * MIRADA;
  pieza("chapa", donde, (x, s, z) => saca(gruesa(cuadro(x, s - sube, cx, cy + 0.6, L.ancho / 2 + 1.6, L.alto / 2 + 2.1, 3), z, -13, -2.9, 1.5), gruesa(cuadro(x, s - sube, cx, cy, L.ancho / 2, L.alto / 2, 1.5), z, -3.7, 9, 0.2), 0.5));
  pieza("pantalla", donde, (x, s, z) => gruesa(cuadro(x, s - sube, cx, cy, L.ancho / 2 + 0.4, L.alto / 2 + 0.4, 1.2), z, -5, -3.5, 0.2));
}
// Los faros, las luces, la defensa brillosa y el espejo.
{
  // Miran adelante y un poco a quien mira, como un ojo.
  const donde = caja(114, 43, 129, 59, -13, 6), faro = (x, s, z) => { const a = x - 121, b = z + 2.3; return [a * 0.5 + b * 0.866, s - 50.4, b * 0.5 - a * 0.866]; };
  pieza("cromo", donde, (x, s, z) => { const [u, v, w] = faro(x, s, z); return hypot(hypot(v, w) - 4.3, u) - 1.15; });
  pieza("faro", donde, (x, s, z) => { const [u, v, w] = faro(x, s, z); return huevo(u, v, w, 0, 0, 0, 1.9, 4, 4); });
}
pieza("ambar", caja(112, 43, 119, 50, -5, 2), (x, s, z) => huevo(x, s, z, 115.4, 46.6, -1.5, 1.8, 1.15, 1.2));
pieza("roja", caja(0, 45, 7, 55, -9, 1), (x, s, z) => capsula(x, s, z, [3.6, 48.2, -4.2], [3.6, 51.8, -4.2], 1.55));
pieza("cromo", caja(110, 58, 130, 68, -36, 3), (x, s, z) => gruesa(cuadro(x, s, 121.3, 62.9, 6.6, 2.2, 2.1), z, -33, 0.6, 2.1));
pieza("cromo", caja(-2, 58, 13, 68, -36, 3), (x, s, z) => gruesa(cuadro(x, s, 4.6, 62.9, 5.6, 2, 1.9), z, -34, 0.8, 1.9));
pieza("cromo", caja(106, 22, 119, 36, -6, 5), (x, s, z) => min(capsula(x, s, z, [109.6, 31.4, -2], [115.4, 29.4, 0.6], 0.55), capsula(x, s, z, [109.6, 25.4, -2], [115.4, 27, 0.6], 0.55)));
pieza("chapa", caja(111, 21, 121, 36, -4, 5), (x, s, z) => gruesa(cuadro(x, s, 116.2, 28.2, 2.3, 4.4, 1.9), z, -0.6, 2.5, 1.2));
// El caño de escape.
pieza("cromo", caja(-5, 62, 14, 71, -14, 1), (x, s, z) => saca(capsula(x, s, z, [-1.4, 67.2, -5], [8, 64.4, -5], 1.3), capsula(x, s, z, [-6, 68.6, -5], [0, 67, -5], 0.8), 0.2));

export const PIEZAS = piezas;

/* ------------------------------------------------------------------ la rueda, aparte */

/** Gira en la página: va de frente, con el medio en el cero. */
const estrella = (x, y, r) => {
  const a = 0.809017, b = 0.587785, bx = 0.5 * b, by = 0.5 * a - 1;
  let p = abs(x), q = -y, k = 2 * max(p * a - q * b, 0);
  p -= k * a; q += k * b;
  k = 2 * max(-p * a - q * b, 0);
  p = abs(p + k * a); q += k * b - r;
  const h = techo((p * bx + q * by) / (bx * bx + by * by), 0, r);
  return hypot(p - bx * h, q - by * h) * (q * bx - p * by > 0 ? 1 : -1);
};
export const RUEDA = [
  { de: () => "goma", f: (x, y, z) => { const r = hypot(x, y), t = hypot(max(abs(r - 6.9) - 0.75, 0), max(abs(z) - 0.8, 0)) - 1.25; return t + 0.09 * max(0, cos(atan2(y, x) * 26)) * (r > 7.6 ? 1 : 0); } },
  { de: () => "cromo", f: (x, y, z) => hypot(hypot(x, y) - 5.15, z - 1.2) - 0.62 },
  { de: () => "letra", f: (x, y, z) => { const r = hypot(x, y); return max(huevo(x, y, z, 0, 0, -0.6, 5.4, 5.4, 2.3), r - 5) ; } },
  { de: () => "rosa", gira: true, f: (x, y, z) => gruesa(estrella(x, y, 3.9) - 0.5, z, -1, 2.35 - 0.05 * hypot(x, y), 0.55) },
  { de: () => "cromo", f: (x, y, z) => huevo(x, y, z, 0, 0, 2.1, 1.15, 1.15, 0.9) },
].map((p) => ({ ...p, donde: [-9.2, -9.2, -4, 9.2, 9.2, 5], capa: () => "adelante" }));

/* ------------------------------------------------------------------ las placas de quien organiza, aparte */

/** Una placa lisa de crema con su marco y sus tornillos: el logo va encima, derecho y con aire. Tapa las letras o la faja. */
const AIRE_DE_PLACA = 2;
export function placas(cual) {
  const P = PLACA[cual], w = P.ancho / 2, h = P.alto / 2, borde = (x, s) => cuadro(x, s, 0, 0, w, h, 2.8), donde = [-w - 2, -h - 2, -4, w + 2, h + 2, 4], tx = w - 1.9, ty = h - 1.9;
  return [
    { de: () => "letra", f: (x, s, z) => gruesa(borde(x, s), z, -2, 1.9, 0.6) },
    { de: () => "cromo", f: (x, s, z) => hypot(borde(x, s) - 0.1, z - 1.6) - 0.85 },
    { de: () => "cromo", f: (x, s, z) => { const a = abs(x) - tx, b = abs(s) - ty, q = z - 1.9; return max(huevo(a, b, q, 0, 0, 0, 0.72, 0.72, 0.6), -max(abs(a + b) * 0.7 - 0.12, 0.32 - q)); } },
  ].map((p) => ({ ...p, donde, capa: () => "adelante" }));
}
placas.cuadro = (cual) => { const P = PLACA[cual], a = AIRE_DE_PLACA; return { cuadro: [-P.ancho / 2 - a, -P.alto / 2 - a, P.ancho + 2 * a, P.alto + 2 * a], mirada: 0 }; };

/** Los huecos de la chapa: por ahí se ve lo de atrás, con la sombra que le hace el borde. */
export const huecos = (x, s) => (s > 18 && s < 36 ? hueco(x, s) < 0.6 : s > 55 && s < 64 && arco(x, s) < 0.6);
