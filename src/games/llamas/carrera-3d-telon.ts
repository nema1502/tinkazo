import {
  AdditiveBlending, BufferGeometry, CanvasTexture, CircleGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, type PerspectiveCamera,
  PlaneGeometry, Points, PointsMaterial, SRGBColorSpace, Vector3,
} from "three";
import { hash } from "../tres/ids";
import { manchaBlanda } from "./carrera-3d-llama";
import type { TemaCarrera } from "./carrera-luz";

/**
 * El fondo de la carrera en 3D: el cielo, la cordillera y el Illimani, el nevado de La Paz, con sus tres cumbres (la del sur, a la
 * derecha, es la más alta).
 *
 * La cámara del juego mira casi siempre hacia abajo, desde arriba de la pista: con un horizonte de verdad la montaña quedaba fuera del
 * cuadro y arriba se veía solo un color. Por eso el fondo va colgado de la cámara, como el telón de un teatro: siempre derecho, apoyado
 * justo detrás de donde termina el campo, a la altura que dice quien lo llama. Se corre un poco de lado con el avance de la carrera.
 *
 * - **Oscuro: el atardecer.** El sol se pone detrás de quien mira y enciende la nieve de rosa y naranja, como se lo ve desde El Alto. La
 *   luna sale al lado.
 * - **Claro: la mañana.** Cielo limpio, la nieve blanca con sombras celestes y el sol a la izquierda.
 *
 * Sin azar: la forma sale de un hash del lugar, y lo que se mueve, de la hora del juego.
 */

interface Guarda {
  add<T extends { dispose(): void }>(x: T): T;
}

interface Paleta {
  /** El cielo, del horizonte hacia arriba: a qué altura (en medias pantallas) y de qué color. */
  cielo: readonly (readonly [altura: number, color: number])[];
  bruma: number;
  llano: number;
  nieve: readonly [luz: number, sombra: number];
  roca: readonly [luz: number, sombra: number];
  /** La cordillera de más atrás, y las lomas de adelante, de la más lejana a la más cercana. */
  lejos: readonly [luz: number, sombra: number, nieve: number];
  lomas: readonly number[];
  nube: number;
  nubeAlfa: number;
  astro: number;
  halo: number;
  haloAlfa: number;
  /** Dónde está el astro: en medias pantallas de ancho y sobre el horizonte. */
  astroEn: readonly [x: number, y: number, radio: number];
  sol: readonly [x: number, y: number, z: number];
}

const PALETAS: Record<TemaCarrera, Paleta> = {
  oscuro: {
    cielo: [[-0.1, 0xffc393], [0.06, 0xffab86], [0.2, 0xf0807f], [0.38, 0xb9608f], [0.6, 0x74498f], [0.95, 0x3f3277], [1.6, 0x231d52]],
    bruma: 0xf2a184, llano: 0xb87a5e,
    nieve: [0xffc79c, 0x8d6cb2], roca: [0xa45f6c, 0x513667],
    lejos: [0xa06a97, 0x7a5590, 0xf0b0a6], lomas: [0x86587e, 0x6f4a68, 0x7d5550],
    nube: 0xffb9a2, nubeAlfa: 0.62, astro: 0xfff3dc, halo: 0xffc9b0, haloAlfa: 0.26, astroEn: [0.66, 0.62, 0.062],
    sol: [-0.68, 0.4, 0.62],
  },
  claro: {
    cielo: [[-0.1, 0xf6ead2], [0.04, 0xe9eee2], [0.15, 0xbfe2f0], [0.36, 0x82c5ec], [0.7, 0x4ea6e0], [1.6, 0x2f86cc]],
    bruma: 0xdfe5df, llano: 0xd9c793,
    nieve: [0xffffff, 0x86aedb], roca: [0x8f8890, 0x55627f],
    lejos: [0xa9c2d8, 0x8fadca, 0xf4f8fc], lomas: [0xa9b8b0, 0xb3af86, 0xc0aa6c],
    nube: 0xffffff, nubeAlfa: 0.9, astro: 0xfffdf0, halo: 0xffe9b0, haloAlfa: 0.34, astroEn: [-0.62, 0.7, 0.07],
    sol: [-0.66, 0.55, 0.5],
  },
};

const mezcla = (a: number, b: number, k: number): number => a + (b - a) * k;
const c01 = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => c01(v) * c01(v) * (3 - 2 * c01(v));

/** Un ruido parejo de 0 a 1: el hash de las cuatro esquinas de la casilla, mezclado. */
export function ruido(x: number, y: number, semilla = 0): number {
  const i = Math.floor(x), j = Math.floor(y), u = suave(x - i), v = suave(y - j);
  const h = (a: number, b: number): number => hash(i + a + 5000, (j + b) * 131 + semilla);
  return mezcla(mezcla(h(0, 0), h(1, 0), u), mezcla(h(0, 1), h(1, 1), u), v);
}
/** El mismo ruido plegado: filos en vez de lomas. */
const filo = (x: number, y: number, semilla: number): number => 1 - Math.abs(2 * ruido(x, y, semilla) - 1);

/** Las cumbres del Illimani, como se lo ve desde El Alto: el pico Norte a la izquierda, el Central y el Sur, el más alto. Lugar, alto y ancho. */
export const CUMBRES: readonly (readonly [x: number, alto: number, ancho: number])[] = [
  [-1.16, 0.2, 0.46], [-0.8, 0.33, 0.4], [-0.43, 0.505, 0.43], [-0.06, 0.465, 0.36], [0.33, 0.56, 0.47], [0.76, 0.335, 0.44], [1.16, 0.19, 0.5],
];

/** Lo alto del Illimani en un lugar: `z` va del pie (1) a la cresta (0) y sigue un poco del otro lado. */
export function altoDelIllimani(x: number, z: number): number {
  let alto = 0;
  for (const [px, ph, pw] of CUMBRES) {
    const d = Math.hypot((x - px) / pw, z / 1.02);
    const v = ph * Math.pow(Math.max(0, 1 - d), 0.92);
    // Las cumbres se juntan en un macizo y no en conos sueltos.
    alto = Math.max(alto, v) + 0.24 * Math.min(alto, v);
  }
  const quiebre = filo(x * 4.2 + 3, z * 3.1 + 1, 7) * 0.62 + filo(x * 9.5, z * 6.4, 11) * 0.38;
  return Math.max(0, alto * (0.8 + 0.36 * quiebre) - 0.02 * z);
}

export interface Telon3D {
  readonly grupo: Group;
  /** `base`: dónde se apoya, de -1 (abajo de la pantalla) a 1 (arriba). `giro`: hacia dónde mira la cámara. `avance`: cuánto va de la carrera, de 0 a 1. */
  cuadro(t: number, camara: PerspectiveCamera, base: number, giro: number, avance: number): void;
}

/** A qué distancia de la cámara cuelga. */
const LEJOS = 2300;

export function crearTelon3D(b: Guarda, tema: TemaCarrera): Telon3D {
  const P = PALETAS[tema], sol = new Vector3(...P.sol).normalize();
  const grupo = new Group(), monte = new Group();
  const color = (h: number): Color => new Color(h);
  const bruma = color(P.bruma), llano = color(P.llano);
  const malla = (pos: number[], col: number[], o: { idx?: number[]; alfa?: boolean } = {}): Mesh => {
    const g = b.add(new BufferGeometry());
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new Float32BufferAttribute(col, o.alfa ? 4 : 3));
    if (o.idx) g.setIndex(o.idx);
    const m = new Mesh(g, b.add(new MeshBasicMaterial({ vertexColors: true, fog: false, side: DoubleSide, ...(o.alfa ? { transparent: true, depthWrite: false } : {}) })));
    m.frustumCulled = false;
    return m;
  };

  /* ---- el cielo, y el llano que se pierde en la bruma por debajo del horizonte ---- */
  {
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const paradas: (readonly [number, Color])[] = [[-2.4, llano], [-0.55, llano], [-0.03, bruma], ...P.cielo.map(([y, c]) => [Math.max(y, -0.02), color(c)] as const), [3, color(P.cielo.at(-1)?.[1] ?? 0)]];
    paradas.forEach(([y, c], i) => {
      pos.push(-6, y, 0, 6, y, 0);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
    });
    const m = malla(pos, col, { idx });
    m.position.z = -1.6;
    // Al final de lo que no es transparente: lo que tapa el campo no se pinta dos veces.
    m.renderOrder = 20;
    (m.material as MeshBasicMaterial).dithering = true;
    grupo.add(m);
  }

  /* ---- las estrellas del atardecer, arriba de todo ---- */
  if (tema === "oscuro") {
    const pos: number[] = [], col: number[] = [];
    for (let i = 0; i < 90; i++) {
      const y = 0.52 + 1.1 * Math.pow(hash(i, 3), 0.8), f = 0.35 + 0.65 * hash(i, 4);
      pos.push((hash(i, 1) - 0.5) * 6, y, -1.55);
      col.push(1, 0.95, 0.9, f * c01((y - 0.45) * 2.4));
    }
    const g = b.add(new BufferGeometry());
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new Float32BufferAttribute(col, 4));
    const m = new Points(g, b.add(new PointsMaterial({ size: 2.4, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false })));
    m.frustumCulled = false;
    m.renderOrder = 21;
    grupo.add(m);
  }

  /* ---- la luna o el sol, con su luz alrededor ---- */
  const astro = new Group();
  {
    const [, , r] = P.astroEn, mancha = manchaBlanda(b);
    const halo = (radio: number, alfa: number): Mesh => {
      const m = new Mesh(b.add(new PlaneGeometry(radio * 2, radio * 2)), b.add(new MeshBasicMaterial({ color: P.halo, transparent: true, opacity: alfa, depthWrite: false, fog: false, blending: AdditiveBlending, ...(mancha ? { map: mancha } : {}) })));
      m.renderOrder = 22;
      return m;
    };
    if (mancha) astro.add(halo(r * 7, P.haloAlfa * 0.5), halo(r * 2.8, P.haloAlfa));
    // Va después de su luz, que se suma: si no, la lavaba.
    const disco = new Mesh(b.add(new CircleGeometry(r, 40)), b.add(new MeshBasicMaterial({ color: P.astro, fog: false, transparent: true, depthWrite: false })));
    disco.renderOrder = 22.5;
    astro.add(disco);
    if (tema === "oscuro") {
      // Los mares de la luna.
      const mar = b.add(new MeshBasicMaterial({ color: 0xf3dcc8, fog: false, transparent: true, depthWrite: false }));
      for (const [x, y, k] of [[-0.34, 0.3, 0.34], [-0.02, 0.44, 0.24], [-0.46, -0.06, 0.26], [0.36, -0.42, 0.2]] as const) {
        const m = new Mesh(b.add(new CircleGeometry(r * k, 18)), mar);
        m.position.set(r * x, r * y, 0);
        m.renderOrder = 22.6;
        astro.add(m);
      }
    }
    astro.position.z = -1.5;
    grupo.add(astro);
  }

  /* ---- las nubes, largas y bajas, que pasan despacio por detrás de la cordillera ---- */
  const nubes: { m: Mesh; x: number; y: number; v: number }[] = [];
  {
    const l = typeof document === "undefined" ? null : document.createElement("canvas"), c = l && (l.width = 256, l.height = 96, l.getContext("2d"));
    if (l && c) {
      for (let i = 0; i < 26; i++) {
        const k = i / 25, x = 34 + 188 * k, r = (10 + 20 * Math.sin(Math.PI * k)) * (0.7 + 0.5 * hash(i, 21)), y = 62 - r * 0.42 * hash(i, 22);
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, "rgba(255,255,255,0.75)");
        g.addColorStop(0.6, "rgba(255,255,255,0.4)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = g;
        c.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      const mapa = b.add(new CanvasTexture(l));
      mapa.colorSpace = SRGBColorSpace;
      const mat = b.add(new MeshBasicMaterial({ map: mapa, color: P.nube, transparent: true, opacity: P.nubeAlfa, depthWrite: false, fog: false }));
      const plano = b.add(new PlaneGeometry(1, 0.375));
      for (let i = 0; i < 7; i++) {
        const m = new Mesh(plano, mat), k = 0.5 + 0.9 * hash(i, 23);
        m.scale.set(k * 1.25, k * (0.5 + 0.35 * hash(i, 24)), 1);
        m.renderOrder = 23;
        m.position.z = -1.45;
        nubes.push({ m, x: (i / 7) * 6.4 + hash(i, 25), y: 0.16 + 0.72 * hash(i, 26), v: 0.006 + 0.008 * hash(i, 27) });
        grupo.add(m);
      }
    }
  }

  /* ---- la cordillera Real, más baja y más lejos ---- */
  {
    const pos: number[] = [], col: number[] = [], luz = color(P.lejos[0]), sombra = color(P.lejos[1]), nieve = color(P.lejos[2]), c = new Color(), N = 96;
    const cresta = (i: number): readonly [number, number] => [-4.4 + (8.8 * (i + 0.5 * hash(i, 31))) / N, 0.09 + 0.13 * filo(i * 0.33, 2.2, 5) * (0.55 + 0.45 * hash(i, 32))];
    for (let i = 0; i < N; i++) {
      const [xa, ya] = cresta(i), [xb, yb] = cresta(i + 1), baja = ya > yb, xm = (xa + xb) / 2 + 0.02, ym = Math.min(ya, yb) * 0.42;
      const cara = (p: readonly (readonly [number, number])[], q: Color): void => p.forEach(([x, y]) => {
        c.copy(q).lerp(bruma, 0.25 + 0.75 * c01(1 - y / 0.16));
        pos.push(x, y, 0);
        col.push(c.r, c.g, c.b);
      });
      const tono = baja ? luz : sombra;
      cara([[xa, ya], [xm, ym], [xb, yb]], Math.max(ya, yb) > 0.165 ? nieve : tono);
      cara([[xa, ya], [xa, -0.05], [xm, ym]], sombra);
      cara([[xm, ym], [xa, -0.05], [xb, -0.05]], tono);
      cara([[xm, ym], [xb, -0.05], [xb, yb]], tono);
    }
    const m = malla(pos, col);
    m.position.z = -1.1;
    monte.add(m);
  }

  /* ---- el Illimani ---- */
  {
    const NX = 92, NZ = 24, pos: number[] = [], col: number[] = [];
    const nl = color(P.nieve[0]), ns = color(P.nieve[1]), rl = color(P.roca[0]), rs = color(P.roca[1]);
    const punto = (i: number, j: number): Vector3 => {
      const x = -1.62 + (3.24 * (i + 0.55 * (hash(i, j * 7 + 1) - 0.5))) / NX, z = -0.18 + (1.2 * (j + 0.5 * (hash(j, i * 5 + 3) - 0.5))) / NZ;
      return new Vector3(x, altoDelIllimani(x, z), z);
    };
    const red = Array.from({ length: NX + 1 }, (_, i) => Array.from({ length: NZ + 1 }, (_, j) => punto(i, j)));
    const u = new Vector3(), v = new Vector3(), n = new Vector3(), c = new Color(), medio = new Vector3();
    const cara = (p: Vector3, q: Vector3, r: Vector3, id: number): void => {
      n.crossVectors(u.subVectors(q, p), v.subVectors(r, p)).normalize();
      if (n.y < 0) n.negate();
      medio.copy(p).add(q).add(r).multiplyScalar(1 / 3);
      const luz = c01((n.dot(sol) - 0.3) / 0.6);
      // La nieve se queda en lo alto y en lo que no es pared: abajo asoma en lenguas entre la roca.
      const linea = 0.2 + 0.12 * (ruido(medio.x * 5, medio.z * 5, 17) - 0.35), nevado = medio.y > linea && (n.y > 0.3 || medio.y > linea + 0.24);
      c.copy(nevado ? ns : rs).lerp(nevado ? nl : rl, luz).multiplyScalar(0.97 + 0.06 * hash(id, 41));
      for (const w of [p, q, r]) {
        const k = 0.82 * Math.pow(c01(1 - w.y / 0.2), 1.3);
        pos.push(w.x, w.y, w.z);
        col.push(mezcla(c.r, bruma.r, k), mezcla(c.g, bruma.g, k), mezcla(c.b, bruma.b, k));
      }
    };
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const a = red[i]![j]!, d = red[i + 1]![j]!, e = red[i]![j + 1]!, f = red[i + 1]![j + 1]!;
      if ((i + j) % 2) {
        cara(a, e, d, i * NZ + j);
        cara(d, e, f, i * NZ + j + 5000);
      } else {
        cara(a, e, f, i * NZ + j);
        cara(a, f, d, i * NZ + j + 5000);
      }
    }
    const m = malla(pos, col);
    m.position.z = -1.05;
    monte.add(m);
  }
  grupo.add(monte);

  /* ---- la bruma de sus pies ---- */
  {
    const c = [bruma.r, bruma.g, bruma.b], m = malla([-6, -0.06, 0, 6, -0.06, 0, -6, 0.05, 0, 6, 0.05, 0, -6, 0.2, 0, 6, 0.2, 0], [...c, 1, ...c, 1, ...c, 0.55, ...c, 0.55, ...c, 0, ...c, 0], { idx: [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5], alfa: true });
    m.position.z = 0.02;
    m.renderOrder = 24;
    grupo.add(m);
  }

  /* ---- las lomas de la pampa, de la más lejana a la más cercana ---- */
  const lomas = P.lomas.map((h, k) => {
    const pos: number[] = [], col: number[] = [], idx: number[] = [], N = 70, c = color(h), pie = color(h).lerp(bruma, 0.72 - 0.2 * k), alto = [0.105, 0.07, 0.04][k] ?? 0.04;
    for (let i = 0; i <= N; i++) {
      const x = -5 + (10 * i) / N, y = alto * (0.3 + 0.95 * ruido(i * (0.16 + 0.05 * k) + k * 9, 0.5, 51 + k)) - 0.012 * k;
      const fin = k === P.lomas.length - 1 ? llano : pie;
      pos.push(x, y, 0, x, y - 0.05, 0, x, fin === llano ? -2.4 : -0.2, 0);
      col.push(c.r, c.g, c.b, mezcla(c.r, pie.r, 0.7), mezcla(c.g, pie.g, 0.7), mezcla(c.b, pie.b, 0.7), fin.r, fin.g, fin.b);
      // La de adelante sigue hasta abajo, del color del llano: si no, se le veía el corte.
      if (i < N) for (const f of [0, 1]) idx.push(3 * i + f, 3 * i + f + 1, 3 * i + f + 3, 3 * i + f + 3, 3 * i + f + 1, 3 * i + f + 4);
    }
    const m = malla(pos, col, { idx });
    m.position.z = 0.06 + 0.05 * k;
    grupo.add(m);
    return m;
  });

  /* ---- los cóndores: dan vueltas despacio, muy arriba ---- */
  const matAve = b.add(new MeshBasicMaterial({ color: tema === "oscuro" ? 0x33234d : 0x3b4660, fog: false, side: DoubleSide }));
  const geoAve = b.add(new BufferGeometry());
  geoAve.setAttribute("position", new Float32BufferAttribute([0, 0, 0, -0.52, 0.2, 0, -0.46, 0.05, 0, 0, 0, 0, -0.46, 0.05, 0, -0.1, -0.09, 0, -0.52, 0.2, 0, -1, 0.07, 0, -0.46, 0.05, 0, 0, 0, 0, 0.46, 0.05, 0, 0.52, 0.2, 0, 0, 0, 0, 0.1, -0.09, 0, 0.46, 0.05, 0, 0.52, 0.2, 0, 0.46, 0.05, 0, 1, 0.07, 0, -0.07, -0.02, 0, 0.07, -0.02, 0, 0, -0.2, 0], 3));
  const aves = [0, 1, 2].map((i) => {
    const m = new Mesh(geoAve, matAve);
    m.position.z = -0.3;
    m.frustumCulled = false;
    grupo.add(m);
    return { m, i };
  });

  return {
    grupo,
    cuadro(t, camara, base, giro, avance) {
      const mitad = LEJOS * Math.tan((camara.fov * Math.PI) / 360), aspecto = camara.aspect || 1;
      grupo.position.set(0, base * mitad, -LEJOS);
      grupo.scale.set(mitad, mitad, mitad * 0.15);
      const lado = 0.3 * Math.tanh((giro - 0.22) * 1.6) - 0.2 * (avance - 0.5) + (aspecto < 1 ? 0.2 : 0);
      // Entra entero: ni más ancho que la pantalla ni más alto que lo que queda libre arriba. Con poco lugar se aplasta un poco, y en una
      // pantalla parada se sale por los costados: si no, quedaba chica.
      const ancho = Math.max(0.78, Math.min(aspecto * 0.95, 1.4)), alto = Math.max(0.5, Math.min(ancho, (0.96 - base) / 0.56));
      monte.scale.set(Math.min(ancho, alto * 1.7), alto, 1);
      monte.position.x = aspecto * lado;
      lomas.forEach((m, k) => void (m.position.x = aspecto * lado * (1.25 + 0.5 * k)));
      const libre = Math.max(0.25, 0.95 - base);
      astro.position.x = aspecto * (P.astroEn[0] + 0.35 * lado);
      astro.position.y = Math.min(P.astroEn[1], libre * 0.8);
      for (const n of nubes) {
        n.m.position.x = ((n.x + t * n.v + aspecto * lado * 0.4 + 3.2) % 6.4 + 6.4) % 6.4 - 3.2;
        n.m.position.y = n.y * Math.min(1, libre * 1.15);
      }
      for (const { m, i } of aves) {
        const a = t * (0.16 + 0.03 * i) + i * 2.1, k = 0.03 + 0.008 * i;
        m.position.x = aspecto * (-0.36 + 0.3 * i) + 0.2 * Math.cos(a);
        m.position.y = libre * (0.6 + 0.1 * i) + 0.045 * Math.sin(a);
        m.rotation.z = 0.24 * Math.cos(a);
        m.scale.set(k, k * (0.85 + 0.35 * Math.sin(t * 1.4 + i * 2)), 1);
      }
    },
  };
}
