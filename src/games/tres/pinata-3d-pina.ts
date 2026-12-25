import {
  AdditiveBlending, type BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry,
} from "three";
import { hash } from "./ids";
import { Molde, mezclar, por, rgb, type P3, type RGB, type Relojes } from "./pinata-3d-molde";
import { pintarBrillo } from "./pinata-3d-papel";
import { ACENTOS, coloresPicos, entre, textura, type Ctx } from "./pinata-3d-piezas";

/**
 * La piñata: la olla forrada de papel crepé en capas de flecos, los siete picos forrados igual, sus borlas de tiras, las rajaduras
 * que se abren con cada palo y la soga. Y su rotura: la olla en ocho gajos con sus flecos, los siete picos que salen volando, la
 * lluvia de papel y los confites que rebotan y quedan en el piso.
 *
 * Todo en píxeles del dibujo del 2D, con la olla de radio 1 (el grupo se escala por `R`). El papel se mueve con el aire y se
 * levanta con cada palo: lo hace la placa, con la hora del juego.
 */

const GRAV = 1500;
const PAPEL_MAX = 260;
const CONFITES_MAX = 190;
/** Cuántos palos seguidos pueden tener su papel en el aire, y cuántas tiras suelta cada uno. */
const GOLPES = 3;
const TIRAS_POR_GOLPE = 26;

const suma = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cruz = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norma = (v: P3): P3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * Un fleco de papel crepé: sale pegado de `p`, cae hacia `d` y se levanta y se enrosca en la punta. `u` es su ancho y `n` hacia
 * afuera. En la base va en la sombra de la capa de arriba, y la punta se transparenta.
 */
function fleco(m: Molde, p: P3, u: P3, d: P3, n: P3, ancho: number, largo: number, color: RGB, fase: number, vuelo: number): void {
  const w = ancho / 2, a = p, b = suma(suma(p, d, largo * 0.52), n, vuelo * 0.45), c = suma(suma(p, d, largo * 0.96), n, vuelo);
  const base = por(color, 0.5), medio = por(color, 0.92), punta = mezclar(por(color, 1.16), [1, 1, 1], 0.1);
  const na = norma(suma(n, d, 0.1)), nb = norma(suma(n, d, 0.35)), nc = norma(suma(n, d, -0.35));
  m.cara([suma(b, u, -w * 0.96), suma(b, u, w * 0.96), suma(a, u, w), suma(a, u, -w)], color, { colores: [medio, medio, base, base], normales: [nb, nb, na, na], aire: [[0.4, fase], [0.4, fase], [0, fase], [0, fase]] });
  m.cara([suma(c, u, -w * 0.7), suma(c, u, w * 0.7), suma(b, u, w * 0.96), suma(b, u, -w * 0.96)], color, { colores: [punta, punta, medio, medio], normales: [nc, nc, nb, nb], aire: [[1, fase], [1, fase], [0.4, fase], [0.4, fase]] });
}

/** La olla, o el gajo que va de `lon0` a `lon1`, forrada en capas de arriba abajo. */
function olla(m: Molde, colorDe: (fila: number) => RGB, lon0: number, lon1: number, fina: number, semilla: number): void {
  const FILAS = 15, R = 0.82, vuelta = lon1 - lon0, LADOS = Math.max(3, Math.round(22 * (vuelta / 6.2832)));
  // Lo de abajo del papel, para que entre fleco y fleco no se vea el fondo.
  for (let j = 0; j < 12; j++) for (let i = 0; i < LADOS; i++) {
    const q = [[i, j + 1], [i + 1, j + 1], [i + 1, j], [i, j]].map(([a, b]): P3 => {
      const e = (b! / 12) * Math.PI, l = lon0 + (a! / LADOS) * vuelta;
      return [Math.sin(e) * Math.sin(l), Math.cos(e), Math.sin(e) * Math.cos(l)];
    });
    m.cara(q.map((v) => suma([0, 0, 0], v, R)), por(colorDe(Math.min(FILAS - 1, Math.floor((j / 12) * FILAS))), 0.5), { normales: q, aire: q.map(() => [0, 0] as const) });
  }
  for (let f = 0; f < FILAS; f++) {
    const e = 0.13 + (f / FILAS) * 2.86, se = Math.sin(e), ce = Math.cos(e), color = colorDe(f);
    const cuantos = Math.max(3, Math.round((vuelta * Math.max(0.16, se)) / (0.088 * fina)));
    for (let i = 0; i < cuantos; i++) {
      const id = f * 131 + i + semilla, l = lon0 + ((i + 0.5 + 0.3 * (hash(id, 11) - 0.5)) / cuantos) * vuelta;
      const n: P3 = [se * Math.sin(l), ce, se * Math.cos(l)], u: P3 = [Math.cos(l), 0, -Math.sin(l)];
      // Baja pegado a la olla, y de la mitad para abajo cuelga.
      const pegado: P3 = [ce * Math.sin(l), -se, ce * Math.cos(l)], cuelga = Math.max(0, Math.min(1, (e - 1.9) / 1.3));
      const d = norma([pegado[0] * (1 - cuelga), pegado[1] * (1 - cuelga) - cuelga, pegado[2] * (1 - cuelga)]);
      fleco(m, suma([0, 0, 0], n, R + 0.012), u, d, n, 0.092 * fina, 0.25 * (0.86 + 0.28 * hash(id, 12)), por(color, 0.9 + 0.2 * hash(id, 13)), 6.2832 * hash(id, 14), 0.055 + 0.045 * hash(id, 15));
    }
  }
}

/** Un pico: un cono forrado en polleras de papel, de la base a la punta. */
function pico(m: Molde, base: P3, eje: P3, colorDe: (fila: number) => RGB, fina: number, semilla: number): void {
  const LARGO = 1.02, RADIO = 0.37, FILAS = 11, e1 = norma(cruz(eje, Math.abs(eje[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), e2 = cruz(eje, e1);
  const hacia = (a: number): P3 => [e1[0] * Math.cos(a) + e2[0] * Math.sin(a), e1[1] * Math.cos(a) + e2[1] * Math.sin(a), e1[2] * Math.cos(a) + e2[2] * Math.sin(a)];
  const punta = suma(base, eje, LARGO);
  for (let i = 0; i < 9; i++) {
    const a = hacia((i / 9) * 6.2832), b = hacia(((i + 1) / 9) * 6.2832);
    m.cara([suma(base, a, RADIO * 0.86), suma(base, b, RADIO * 0.86), punta], por(colorDe(1), 0.5), { normales: [a, b, norma(suma(a, b))], aire: [[0, 0], [0, 0], [0, 0]] });
  }
  for (let f = 0; f < FILAS; f++) {
    const s = 0.12 + (f / FILAS) * 0.87, r = RADIO * 0.94 * (1 - s) + 0.01, cuantos = Math.max(5, Math.round((6.2832 * (r + 0.05)) / (0.084 * fina)));
    for (let i = 0; i < cuantos; i++) {
      const id = f * 41 + i + semilla, a = ((i + 0.5 * (f % 2) + 0.3 * (hash(id, 21) - 0.5)) / cuantos) * 6.2832, n = hacia(a), u = norma(cruz(eje, n));
      const cae = norma(suma([-eje[0], -eje[1], -eje[2]], n, 0.3));
      fleco(m, suma(suma(base, eje, LARGO * s), n, r), u, cae, n, 0.084 * fina, 0.16 * (0.86 + 0.3 * hash(id, 22)), por(colorDe(f), 0.9 + 0.2 * hash(id, 23)), 6.2832 * hash(id, 24), 0.012 + 0.018 * hash(id, 25));
    }
  }
}

/** La borla de un pico: tiras largas de papel que cuelgan de la punta, siempre para abajo. */
function borla(m: Molde, p: P3, colores: readonly number[], corre: number): void {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.2832, x = Math.cos(a) * 0.045, z = Math.sin(a) * 0.045, c = rgb(colores[(i + corre) % 7]!), largo = 0.4 * (0.8 + 0.45 * hash(i, corre + 31)), fase = 6.2832 * hash(corre, 32) + i * 0.25, T = 5;
    for (let k = 0; k < T; k++) {
      const en = (q: number, lado: number): P3 => [p[0] + x * (1 + q * 1.7) + lado * 0.019, p[1] + 0.02 - q * largo, p[2] + z * (1 + q * 1.7) + 0.012 * Math.sin(q * 7 + i)];
      const s = k / T, t = (k + 1) / T, w = (q: number): readonly [number, number] => [q * 2.6, fase];
      m.cara([en(t, -1), en(t, 1), en(s, 1), en(s, -1)], c, { normal: norma([Math.cos(a) * 0.4, 0.2, 0.9]), colores: [por(c, 0.95 + 0.25 * t), por(c, 0.95 + 0.25 * t), por(c, 0.75 + 0.35 * s), por(c, 0.75 + 0.35 * s)], aire: [w(t), w(t), w(s), w(s)] });
    }
  }
  m.torno(p[0], p[2], [[0.01, p[1] - 0.05], [0.055, p[1] - 0.01], [0.045, p[1] + 0.04], [0.01, p[1] + 0.06]], 7, rgb(0xffd86b));
}

/** Hacia dónde va cada pico: en ronda, y apenas hacia quien mira. */
export const ejeDelPico = (i: number): P3 => {
  const a = -Math.PI / 2 + (i / 7) * Math.PI * 2;
  return norma([Math.cos(a), -Math.sin(a), 0.18]);
};

/** La piñata entera, con su papel. `fina` agranda los flecos: con menos, en un equipo justo. */
export function moldeDeLaPinata(tema: "claro" | "oscuro", fina = 1): Molde {
  const m = new Molde(), [mag, nar, tur, ama] = ACENTOS[tema], picos = coloresPicos(tema), crema = 0xfff1da;
  const tiras = [ama, ama, nar, nar, nar, ama, mag, mag, mag, ama, nar, nar, nar, tur, tur];
  olla(m, (f) => rgb(tiras[f]!), 0, 6.2832, fina, 0);
  for (let i = 0; i < 7; i++) {
    const eje = ejeDelPico(i), base: P3 = [eje[0] * 0.73, eje[1] * 0.73, eje[2] * 0.2], propio = rgb(picos[i]!), otro = rgb(picos[(i + 3) % 7]!);
    pico(m, base, eje, (f) => (f === 7 ? rgb(crema) : f === 8 ? otro : f % 2 ? por(propio, 0.84) : propio), fina, 1000 + i * 400);
    borla(m, suma(base, eje, 1), picos, i);
  }
  // La argolla de arriba, de donde la agarra la soga.
  m.torno(0, 0, [[0.08, 0.8], [0.1, 0.88], [0.05, 0.95], [0.03, 1]], 8, rgb(0xcaa06a));
  return m;
}

/** Las ocho rajaduras: el cartón rasgado y, por adentro, la luz de la estrella. Cada palo muestra una más. */
export function moldeDeRajaduras(): { molde: Molde; porPalo: number } {
  const m = new Molde(), carton = rgb(0xffd48a), adentro: RGB = [2.2, 1.55, 0.62];
  const z = (x: number, y: number): number => Math.sqrt(1 - Math.min(0.9, x * x + y * y)) * 0.88 + 0.1;
  let porPalo = 0;
  for (let i = 0; i < 8; i++) {
    const antes = m.pos.length / 3, a = hash(i, 17) * Math.PI * 2, eje: [number, number][] = [[Math.cos(a) * 0.15, -Math.sin(a) * 0.15]];
    for (let s = 0; s < 3; s++) {
      const g = a + (hash(i, s) - 0.5) * 1.2, [x, y] = eje[s]!;
      eje.push([x + Math.cos(g) * 0.28, y - Math.sin(g) * 0.28]);
    }
    // El camino, partido en más puntos y quebrado para los costados.
    const pts: [number, number, number][] = [], T = 9;
    for (let k = 0; k <= T; k++) {
      const q = (k / T) * 3, s = Math.min(2, Math.floor(q)), [x0, y0] = eje[s]!, [x1, y1] = eje[s + 1]!, f = q - s, zig = (k % 2 ? 1 : -1) * 0.022 * (k > 0 && k < T ? 1 : 0);
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      pts.push([(x0 + (x1 - x0) * f - ((y1 - y0) / l) * zig) * 0.84, (y0 + (y1 - y0) * f + ((x1 - x0) / l) * zig) * 0.84, 0.01 + 0.036 * Math.sin((k / T) * Math.PI) * (0.7 + 0.6 * hash(i * 11 + k, 41))]);
    }
    for (const [mas, color, sube] of [[0.022, carton, 0], [0, adentro, 0.012]] as const) for (let k = 0; k < T; k++) {
      const [ax, ay, aw] = pts[k]!, [bx, by, bw] = pts[k + 1]!, l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l, ny = (bx - ax) / l;
      const en = (x: number, y: number, w: number): P3 => [x + nx * w, y + ny * w, z(x, y) + sube];
      m.cara([en(ax, ay, -aw - mas), en(bx, by, -bw - mas), en(bx, by, bw + mas), en(ax, ay, aw + mas)], color, { normal: [0, 0, 1] });
    }
    porPalo = m.pos.length / 3 - antes;
  }
  return { molde: m, porPalo };
}

/** Lo que la piñata tiene de propio: cuánta luz le sale de adentro y qué parte de los flecos ya perdió. */
interface Adentro { luz: { value: number }; pelada: { value: number } }

/**
 * Un material de papel: toma la luz, se mece y se levanta con el golpe. Con `a`, además se le ve la luz de adentro, que atraviesa el papel
 * y se cuela entre las capas, lleva un borde de luz que la separa del fondo, y pierde flecos con cada palo.
 */
function papelVivo(r: Relojes, a?: Adentro): MeshLambertMaterial {
  const mat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uT: r.t, uGolpe: r.golpe, ...(a ? { uAdentro: a.luz, uPelada: a.pelada } : {}) });
    if (a) s.fragmentShader = `uniform float uAdentro;\nvarying float vHondo;\n${s.fragmentShader.replace("#include <opaque_fragment>", `
  float deCanto = 1. - abs( dot( normalize( normal ), normalize( vViewPosition ) ) );
  outgoingLight += diffuseColor.rgb * vec3( 1.5, .92, .34 ) * uAdentro * ( .16 + 1.5 * vHondo * vHondo );
  outgoingLight += vec3( 1., .78, .52 ) * .34 * pow( deCanto, 3. ) * ( .5 + .5 * normal.y );
#include <opaque_fragment>`)}`;
    s.vertexShader = `attribute vec2 aire;\nuniform float uT;\nuniform float uGolpe;\n${a ? "uniform float uPelada;\nvarying float vHondo;\n" : ""}${s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
${a ? "  vHondo = 1. - min( aire.x, 1. );\n  if ( aire.y > 0. && fract( aire.y * 7.31 ) < uPelada ) transformed = vec3( 0. );\n" : ""}  transformed += normal * min(aire.x, 1.0) * (0.013 * sin(uT * 2.6 + aire.y) + uGolpe * (0.1 + 0.06 * sin(uT * 41.0 + aire.y * 3.0)));
  if (aire.x > 1.0) {
    transformed.x += (aire.x - 1.0) * (0.05 * sin(uT * 2.3 + aire.y) + 0.12 * uGolpe * sin(uT * 23.0 + aire.y));
    transformed.z += (aire.x - 1.0) * 0.035 * cos(uT * 1.9 + aire.y);
  }`)}`;
  };
  mat.customProgramCacheKey = () => (a ? "pinata-papel-luz" : "pinata-papel");
  return mat;
}

/** Cuántas veces más larga es la soga que lo que hay hasta el gancho: con la cámara lejos se le veía la punta suelta en el cielo. */
const SOGA = 5;
/** En cuántos segundos la recogen después del golpe. */
const RECOGE = 0.3;

export interface Pina {
  /** Pone la piñata (si se ve) y su cuerda. `(x, y)` es el centro de la olla en el escenario; `cx, cy` de dónde cuelga. */
  poner(o: { ver: boolean; corona: number; x: number; y: number; z: number; R: number; escX: number; escY: number; rot: number; grietas: number; adentro: number; t: number; cx: number; cy: number; cz: number; k: number }): void;
}

export function crearPina(c: Ctx, r: Relojes): Pina {
  const { B, tema, escenario } = c;
  const grupo = new Group();
  const giro = new Group();
  grupo.add(giro);
  grupo.userData.figura = "pinata";
  escenario.add(grupo);

  const adentro: Adentro = { luz: { value: 0 }, pelada: { value: 0 } };
  const papel = B.add(papelVivo(r, adentro));
  const justo = c.motor.ajustes.nivel === "baja" || c.motor.ajustes.nivel === "minima";
  giro.add(new Mesh(B.add(moldeDeLaPinata(tema, justo ? 1.5 : 1).geometria()), papel));

  const { molde, porPalo } = moldeDeRajaduras();
  const geoGrietas = B.add(molde.geometria());
  const matGrietas = B.add(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false }));
  const grietas = new Mesh(geoGrietas, matGrietas);
  grietas.frustumCulled = false;
  giro.add(grietas);
  // La luz que se escapa: un resplandor por detrás de la piñata y otro, más chico, por donde está rajada.
  const matHalo = B.add(new MeshBasicMaterial({ color: 0xffb040, map: textura(c, 128, 128, pintarBrillo), transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }));
  const geoHalo = B.add(new PlaneGeometry(1, 1)), detras = new Mesh(geoHalo, matHalo), delante = new Mesh(geoHalo, matHalo);
  detras.renderOrder = 1;
  delante.renderOrder = 4;
  escenario.add(detras, delante);

  // La soga: dos cabos que se tuercen, entre el gancho y la argolla de la piñata.
  const geoSoga = B.add(new CylinderGeometry(1, 1, 1, 6, 60 * SOGA, true)), pos = geoSoga.getAttribute("position"), colores: number[] = [], claro = rgb(tema === "oscuro" ? 0xd8b183 : 0xc49a63);
  for (let i = 0; i < pos.count; i++) {
    const v = 0.72 + 0.32 * Math.sin(Math.atan2(pos.getZ(i), pos.getX(i)) * 2 + pos.getY(i) * 150 * SOGA);
    colores.push(claro[0] * v, claro[1] * v, claro[2] * v);
  }
  geoSoga.setAttribute("color", new Float32BufferAttribute(colores, 3));
  const cuerda = new Mesh(geoSoga, B.add(new MeshBasicMaterial({ vertexColors: true, fog: false })));
  cuerda.frustumCulled = false;
  cuerda.userData.que = "cuerda";
  escenario.add(cuerda);

  return {
    poner(o) {
      grupo.visible = o.ver;
      detras.visible = delante.visible = o.ver && o.adentro > 0;
      if (o.ver) {
        grupo.position.set(o.x, o.y, o.z);
        grupo.rotation.set(0, 0, -o.rot);
        grupo.scale.set(o.R * o.escX, o.R * o.escY, o.R);
        // Gira despacio sobre su soga: se le ven los picos de costado.
        giro.rotation.y = Math.sin(o.t * 0.9) * 0.43;
        geoGrietas.setDrawRange(0, Math.min(8, o.grietas) * porPalo);
        grietas.visible = o.grietas > 0;
        // Titila apenas, como una luz que está viva.
        const vive = o.adentro * (0.94 + 0.06 * Math.sin(o.t * 7.3) * Math.sin(o.t * 3.1));
        adentro.luz.value = vive;
        adentro.pelada.value = Math.min(0.46, 0.055 * o.grietas);
        matGrietas.color.setScalar(0.35 + 0.75 * vive);
        matHalo.opacity = 0.62 * vive;
        detras.position.set(o.x, o.y, o.z - o.R * 1.1);
        detras.scale.setScalar(o.R * 7.4);
        delante.position.set(o.x, o.y - o.R * 0.1, o.z + o.R * 1.15);
        delante.scale.setScalar(o.R * (1.2 + 0.22 * Math.min(8, o.grietas)));
      }
      // La soga llega a la argolla desde bien arriba del gancho, y con el golpe la recogen: en la fiesta no cruza por delante de nadie.
      cuerda.visible = o.corona < RECOGE;
      const x = o.x + Math.sin(o.rot) * o.R * 0.92 * o.escY, y = o.y + Math.cos(o.rot) * o.R * 0.92 * o.escY, sube = 1500 * o.k * Math.max(0, o.corona / RECOGE) ** 2;
      entre(cuerda, x + (o.cx - x) * SOGA, y + (o.cy - y) * SOGA + sube, o.z + (o.cz - o.z) * SOGA, x, y + sube, o.z, 2.1 * o.k);
    },
  };
}

/** Un palo que pegó: hace cuánto, dónde (en el escenario) y con qué semilla vuela su papel. */
export interface Golpe { edad: number; x: number; y: number; semilla: number }

export interface Rotura {
  /** Los pedazos de la rotura, `edad` segundos después del golpe, desde `(ox, oy, oz)` (el centro de la olla). */
  poner(o: { edad: number; ox: number; oy: number; oz: number; R: number; k: number; rot: number; particulas: number }): void;
  /** El papel que se desprende con cada palo. */
  golpes(gs: readonly Golpe[], R: number, k: number, particulas: number): void;
}

/** Dónde está un confite `t` segundos después de salir: vuela, rebota dos veces y se queda en el piso. Devuelve su altura y cuánto se movió de costado, de 0 a su alcance. */
export function vueloDelConfite(t: number, y0: number, vy: number, g: number, piso: number): { y: number; anda: number } {
  let y = y0, v = vy, falta = t, anda = 0, rapidez = 1;
  for (let rebote = 0; rebote < 3; rebote++) {
    // Cuánto tarda en llegar al piso desde acá.
    const cae = (v + Math.sqrt(Math.max(0, v * v + 2 * g * (y - piso)))) / g;
    if (falta <= cae) return { y: y + v * falta - (g * falta * falta) / 2, anda: anda + falta * rapidez };
    falta -= cae;
    anda += cae * rapidez;
    v = Math.abs(v - g * cae) * 0.36;
    y = piso;
    rapidez *= 0.45;
  }
  return { y: piso, anda };
}

/** A qué altura están las caras en el patio, de las de adelante a las de la grada, y en cuánto se achica una tira antes de llegar. */
const CARAS = { de: 52, a: 192, borde: 16 } as const;
/** El papel cae por toda la escena, y una tira que pasa por delante de una cara la tapa: a esa altura no se ve ninguna. `y`, en unidades del patio. Da de 0 a 1. */
export function lejosDeLasCaras(y: number): number {
  const f = Math.max(0, Math.min(1, Math.max(CARAS.de - y, y - CARAS.a) / CARAS.borde));
  return f * f * (3 - 2 * f);
}

export function crearRotura(c: Ctx, r: Relojes): Rotura {
  const { B, tema, escenario } = c;
  const picos = coloresPicos(tema), [mag, nar, tur, ama] = ACENTOS[tema];
  const d = new Object3D();
  const col = new Color();
  const papelLit = B.add(papelVivo(r));

  // Los siete picos que salen volando, con sus flecos: en grises, y cada uno con su color.
  const mPico = new Molde();
  pico(mPico, [0, 0, 0], [0, 1, 0], (f) => (f === 7 ? [1.4, 1.4, 1.4] : f % 2 ? [0.84, 0.84, 0.84] : [1, 1, 1]), 1.3, 5000);
  const pinchos = new InstancedMesh(B.add(mPico.geometria()), papelLit, 7);
  for (let i = 0; i < 7; i++) pinchos.setColorAt(i, col.setHex(picos[i] as number));
  // Los ocho gajos de la olla: de polo a polo, con el cartón por adentro. Desde el frente, una porción de torta.
  const mGajo = new Molde();
  olla(mGajo, (f) => (f % 3 === 2 ? [1.25, 1.25, 1.25] : [1, 1, 1]), -Math.PI / 8, Math.PI / 8, 1.4, 7000);
  const mCarton = new Molde();
  for (let j = 0; j < 8; j++) {
    const q = [[1, j], [-1, j], [-1, j + 1], [1, j + 1]].map(([s, b]): P3 => {
      const e = (b! / 8) * Math.PI, l = (s! * Math.PI) / 8;
      return [Math.sin(e) * Math.sin(l) * 0.78, Math.cos(e) * 0.78, Math.sin(e) * Math.cos(l) * 0.78];
    });
    mCarton.cara(q, por(rgb(0xc99a63), 0.75 + 0.25 * Math.sin((j / 8) * Math.PI)), { normal: [0, 0, -1] });
  }
  const parar = (g: BufferGeometry): BufferGeometry => B.add(g).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
  const geoGajo = parar(mGajo.geometria());
  const carton = new InstancedMesh(parar(mCarton.geometria()), B.add(new MeshLambertMaterial({ vertexColors: true })), 8);
  const gajos = new InstancedMesh(geoGajo, papelLit, 8);
  for (let i = 0; i < 8; i++) gajos.setColorAt(i, col.setHex([mag, nar, tur, ama][i % 4] as number));

  // La lluvia de papel crepé: tiras curvas que giran.
  const mTira = new Molde();
  for (let k = 0; k < 3; k++) {
    const p = (q: number, s: number): P3 => [s * 0.5, 0.5 - q, 0.24 * Math.sin(q * Math.PI)];
    mTira.cara([p((k + 1) / 3, -1), p((k + 1) / 3, 1), p(k / 3, 1), p(k / 3, -1)], por([1, 1, 1], [0.8, 1, 0.88][k]!), { propia: true });
  }
  const geoTira = B.add(mTira.geometria()), matTira = B.add(new MeshBasicMaterial({ side: DoubleSide, vertexColors: true, fog: false }));
  const papel = new InstancedMesh(geoTira, matTira, PAPEL_MAX);
  for (let i = 0; i < PAPEL_MAX; i++) papel.setColorAt(i, col.setHex(picos[i % 7] as number));
  const sueltas = new InstancedMesh(geoTira, matTira, GOLPES * TIRAS_POR_GOLPE);
  for (let i = 0; i < GOLPES * TIRAS_POR_GOLPE; i++) sueltas.setColorAt(i, col.setHex(picos[(i * 3) % 7] as number));
  papel.name = sueltas.name = "papel";
  // Los confites: chiquitos, redondos y sin cara. Los caramelos con nombre son los de siempre.
  const confites = new InstancedMesh(B.add(new IcosahedronGeometry(1, 1)), B.add(new MeshLambertMaterial({ emissive: 0xffffff, emissiveIntensity: 0.08 })), CONFITES_MAX);
  for (let i = 0; i < CONFITES_MAX; i++) confites.setColorAt(i, col.setHex(i % 6 === 5 ? 0xfff6e2 : (picos[(i * 2) % 7] as number)));
  // El fogonazo del golpe final.
  const brillo = textura(c, 128, 128, pintarBrillo);
  const destello = new Mesh(B.add(new PlaneGeometry(1, 1)), B.add(new MeshBasicMaterial({ color: 0xfff0c2, map: brillo, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, fog: false })));
  destello.visible = false;
  destello.renderOrder = 6;
  escenario.add(destello);
  for (const m of [pinchos, gajos, carton, papel, confites, sueltas]) {
    m.frustumCulled = false;
    m.visible = false;
    B.add({ dispose: () => m.dispose() });
    escenario.add(m);
  }

  return {
    golpes(gs, R, k, particulas) {
      const por1 = Math.round(TIRAS_POR_GOLPE * Math.min(1, 0.3 + particulas));
      let n = 0;
      for (const g of gs) {
        if (g.edad < 0 || g.edad > 1.3 || n + por1 > GOLPES * TIRAS_POR_GOLPE) continue;
        for (let i = 0; i < por1; i++) {
          const s = g.semilla * 7, a = 0.5 + 2.4 * hash(i, s + 1), v = (110 + 330 * hash(i, s + 2)) * k, freno = (1 - Math.exp(-2.6 * g.edad)) / 2.6;
          const chico = Math.min(1, (1.3 - g.edad) / 0.35) * (0.7 + 0.6 * hash(i, s + 3));
          d.position.set(
            g.x + Math.cos(a) * v * freno + Math.sin(g.edad * 6 + i) * 5 * k,
            g.y + Math.sin(a) * v * freno * 1.25 - 210 * k * g.edad * g.edad,
            R * 0.7 + (hash(i, s + 4) - 0.25) * 260 * k * freno,
          );
          d.rotation.set(i + g.edad * (4 + 7 * hash(i, s + 5)), i * 2 + g.edad * 3, i * 1.3);
          const ve = chico * lejosDeLasCaras(d.position.y / k);
          d.scale.set(7 * k * ve, 21 * k * ve, 12 * k * ve);
          d.updateMatrix();
          sueltas.setMatrixAt(n++, d.matrix);
        }
      }
      sueltas.count = n;
      sueltas.visible = n > 0;
      if (n) sueltas.instanceMatrix.needsUpdate = true;
    },
    poner(o) {
      const ver = o.edad >= 0;
      pinchos.visible = gajos.visible = carton.visible = papel.visible = confites.visible = ver;
      destello.visible = ver && o.edad < 0.45;
      if (!ver) return;
      const { edad, ox, oy, oz, R, k } = o;
      if (destello.visible) {
        destello.position.set(ox, oy, oz + R);
        destello.scale.setScalar(R * (5 + 16 * edad));
        destello.material.opacity = 0.85 * (1 - edad / 0.45);
      }
      // Los pedazos grandes se deshacen en papel antes de llegar adonde está la gente.
      const queda = R * (1 - Math.min(1, Math.max(0, (edad - 0.1) / 0.28)) ** 2);
      pinchos.visible = gajos.visible = carton.visible = queda > 0.01 * R;
      d.rotation.order = "ZXY";
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i / 7) * Math.PI * 2;
        const dist = R * 0.8 + edad * 520 * k;
        const caida = 0.5 * GRAV * k * edad * edad * 0.6;
        d.position.set(ox + Math.cos(a) * dist, oy - Math.sin(a) * dist - caida, oz + (0.3 + hash(i, 71)) * 340 * k * edad);
        d.rotation.set(edad * (2 + hash(i, 72) * 3), 0, -a - Math.PI / 2 - edad * (2 + 0.6 * i) * (i % 2 ? 1 : -1));
        d.scale.setScalar(queda);
        d.updateMatrix();
        pinchos.setMatrixAt(i, d.matrix);
      }
      for (let i = 0; i < 8; i++) {
        const am = ((i + 0.5) / 8) * Math.PI * 2;
        const v = (260 + hash(i, 61) * 260) * k;
        const alcance = v * edad;
        const caida = -180 * k * edad + 0.5 * GRAV * k * edad * edad * 0.7;
        d.position.set(ox + Math.cos(am) * alcance, oy - Math.sin(am) * alcance - caida, oz + (hash(i, 64) - 0.2) * 300 * k * edad);
        d.rotation.set(edad * (1.5 + hash(i, 63) * 2.5), 0, -am + edad * (2.5 + hash(i, 62) * 3) * (i % 2 ? 1 : -1));
        d.scale.setScalar(queda);
        d.updateMatrix();
        gajos.setMatrixAt(i, d.matrix);
        carton.setMatrixAt(i, d.matrix);
      }
      d.rotation.order = "XYZ";
      const particulas = Math.max(0, Math.min(1, o.particulas));
      const hay = Math.round(PAPEL_MAX * particulas);
      papel.count = hay;
      for (let i = 0; i < hay; i++) {
        const a = hash(i, 51) * Math.PI * 2, v = (200 + hash(i, 52) * 620) * k, vida = 3.4 - hash(i, 56) * 0.9;
        const resto = Math.max(0, Math.min(1, (vida - edad) / 0.5)), freno = (1 - Math.exp(-1.7 * edad)) / 1.7;
        d.position.set(
          ox + Math.cos(a) * v * freno + Math.sin(edad * (2.4 + hash(i, 57) * 2) + hash(i, 58) * 6) * 14 * k,
          oy + Math.sin(a) * v * freno * 0.9 + 120 * k * freno - 58 * k * edad * edad,
          oz + (hash(i, 55) - 0.3) * 520 * k * freno,
        );
        d.rotation.set(hash(i, 53) * 6 + edad * (3 + hash(i, 54) * 6), hash(i, 59) * 6 + edad * 2, hash(i, 60) * 6);
        const ve = resto * lejosDeLasCaras(d.position.y / k);
        d.scale.set(8.5 * k * ve, 25 * k * ve, 14 * k * ve);
        d.updateMatrix();
        papel.setMatrixAt(i, d.matrix);
      }
      const cuantos = Math.round(CONFITES_MAX * Math.min(1, 0.2 + particulas));
      confites.count = cuantos;
      for (let i = 0; i < cuantos; i++) {
        const t = Math.max(0, edad - 0.12 * hash(i, 80)), a = hash(i, 81) * Math.PI * 2, tam = (2.7 + 2 * hash(i, 82)) * k, alcance = (90 + 330 * Math.sqrt(hash(i, 83))) * k;
        const vuela = vueloDelConfite(t, oy + R * 0.3 * Math.sin(a), (40 + 420 * hash(i, 84)) * k, GRAV * 0.72 * k, tam * 0.8);
        d.position.set(ox + Math.cos(a) * alcance * vuela.anda, vuela.y, oz + (Math.sin(a) * 0.42 + 0.04) * alcance * vuela.anda);
        d.rotation.set(i + vuela.anda * 9, i * 2, vuela.anda * 7);
        d.scale.set(tam, tam * 0.82, tam);
        d.updateMatrix();
        confites.setMatrixAt(i, d.matrix);
      }
      for (const m of [pinchos, gajos, carton, papel, confites]) m.instanceMatrix.needsUpdate = true;
    },
  };
}

