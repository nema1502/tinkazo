import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, Matrix4, Points, Quaternion, ShaderMaterial, Vector3 } from "three";
import { coloresCanica, vidrioDePersona } from "../pixi/bolillas-arte";
import { CANICAS_MAX, bolillaDe, dondeCaen, estanciaDe, hoyoEn, radioDe, temblorDe, type Datos, type Mapeo, type Pun, type Tramo } from "../pixi/bolillas-plan";
import { BOLILLA_R, hundida, radioCon, radioDelHoyo } from "../pixi/bolillas-tierra";
import { golpesDePremios } from "../pixi/kit/golpes";
import { armarClaro, type Claro } from "./bolillas-3d-claro";
import { armarGente, clavesDeLaRonda, cuantasSeVen, detalleDeLaRonda, type GenteDelJuego } from "./bolillas-3d-gente";
import { K, esFina } from "./bolillas-3d-luces";
import { A_TODAS, CABEZA_DE, SALTO, claroDe, crearMira, esParada, lomaEn, luzDe, puestoDeGanar, seJuega, solDe, suLuz, suave, tomaAbierta, tomaDelLugar, type Hora, type P3, type Pant, type Puesto, type Toma } from "./bolillas-3d-mira";
import { armarVidrios, type Tres, type Vidrios } from "./bolillas-3d-vidrio";
import { perfil } from "./camara";
import type { ConFiesta } from "./fiesta";
import { POCOS, alCostado } from "./fiesta/costados";
import type { Distancia } from "./gente/gente";
import { hash } from "./ids";
import { compilarYa, definir3D } from "./motor";
import type { EntradaBase, Fabrica3D, Lanzador, Montaje3D, Vista3D } from "./tipos";

/**
 * Bolillas en 3D: un hoyo en la tierra donde entra una sola bolilla, bajo un árbol enorme.
 *
 * De a una, cada persona baja a la raya y tira la suya con el dedo. Si le pega a la que está adentro, la saca y se para al lado del hoyo. Si
 * no, se sienta en el pasto con la suya brillando al lado. Gana quien se queda en el hoyo.
 *
 * El plan (`pixi/bolillas-plan.ts`) decide todo y esta vista lo dibuja: cada cuadro es función de la hora. Dónde están la cámara y la
 * gente lo dice `bolillas-3d-mira.ts`, qué hace cada persona, `bolillas-3d-gente.ts`, cómo se tira, `bolillas-3d-dedo.ts`, el lugar,
 * `bolillas-3d-claro.ts`, y el vidrio, `bolillas-3d-vidrio.ts`.
 *
 * Se registra solo (`registro.ts` busca todo `*-3d.ts` que exporte `lanzador3D`) y se enchufa por `bolillasPixi3D`.
 */

/** Lo que el juego le pasa en cada cuadro. */
export interface EntradaBolillas extends EntradaBase {
  /** El plan de la ronda, o null mientras no esté. */
  plan: Datos | null;
  /** Cómo cae el hoyo en la escena de PixiJS. Esta vista tiene su propia cámara y no lo usa: queda para quien la mida. */
  mapeo: Mapeo;
  /** La lista, en su orden: de cada nombre sale su personaje. */
  nombres: readonly string[];
  /** Los segundos reales desde el golpe del último lugar, y 0 antes. */
  tr: number;
  /** Lo que queda libre entre la barra de arriba y el relator. */
  top: number;
  bottom: number;
  /** Hasta dónde baja el cartel de quien gana (`Pant.cartel`). */
  cartel?: number;
  /** La cámara de la largada, que está quieta. En el show no va. */
  toma?: Toma;
  /** Quien mira pidió menos movimiento: el golpe no sacude la pantalla. */
  quieto?: boolean;
}

/** Los colores de uno de los doce vidrios, y los de la bolilla de alguien. */
const vidrio = (cual: number): Tres => {
  const c = coloresCanica(cual);
  return [c.base, c.llama, c.llama2];
};
const vidrioDe = (d: Datos, persona: number): Tres => vidrio(vidrioDePersona(d, persona));

/** Lo que giró una bolilla hasta este segundo: rueda lo que anduvo, y ninguna vuelve de golpe a como estaba. */
export function giroDe(d: Datos, persona: number, t: number, sale: Quaternion): Quaternion {
  const eje = new Vector3(), q = new Quaternion(), r = radioDe(d, persona, t);
  const gira = (x: number, z: number, cuanto: number): void => void sale.premultiply(q.setFromAxisAngle(eje.set(x, 0, z).normalize(), cuanto));
  sale.setFromAxisAngle(eje.set(hash(persona, 91) - 0.5, hash(persona, 92) - 0.5, hash(persona, 93) - 0.5).normalize(), 6.28 * hash(persona, 94));
  for (const x of d.caminos[persona] as Tramo[]) {
    if (t < x.t0) break;
    const u = Math.min(1, (t - x.t0) / Math.max(1e-6, x.t1 - x.t0));
    if (x.que === "rueda" || x.que === "arco") {
      const dx = x.b.x - x.a.x, dz = x.b.y - x.a.y, l = Math.hypot(dx, dz), f = x.que === "rueda" ? u + x.frena * u * (1 - u) : u;
      if (l > 1e-6) gira(dz, -dx, (l * f) / r);
    } else if (x.que === "vuelta") {
      const f = 1 - (1 - u) ** (1 + x.frena), a = x.a0 + (x.a1 - x.a0) * f;
      gira(Math.cos(a), Math.sin(a), ((x.a1 - x.a0) * f * x.r) / r);
    }
  }
  return sale;
}

/**
 * La bolilla que sube de adelante del pecho al puño, por el costado de la mano que la lleva: a la altura de la cara nunca va por delante de
 * ella. `cabeza` es el medio de la cabeza, `mano` la que la levanta, `alto` lo que mide la persona y `r` el radio de la bolilla.
 */
export function porElCostado(p: P3, cabeza: P3, mano: P3, alto: number, r: number): P3 {
  const lado = mano[0] < cabeza[0] ? -1 : 1, falta = 0.25 * alto + r - (p[0] - cabeza[0]) * lado;
  return falta <= 0 ? p : [p[0] + lado * falta * suave(1.6 * Math.max(0, 1 - Math.abs(p[1] - cabeza[1]) / (0.5 * alto))), p[1], p[2]];
}

/** Un golpe que levanta tierra: cuándo, dónde y con cuánta fuerza. `real`, en segundos desde el golpe final. */
interface Tierra {
  t: number;
  x: number;
  z: number;
  f: number;
  real?: boolean;
}
/**
 * El ¡TINK! con peso, todo en un solo lugar: los pedacitos de tierra que saltan donde pega o cae una bolilla, y cuánto se sacude la pantalla
 * a la hora `t`, en partes de su alto. Que las dos frenen un instante lo dice el plan.
 */
export function golpesConPeso(d: Datos): { tierra: Tierra[]; sacude(t: number): { x: number; y: number } } {
  const tierra: Tierra[] = [], fuertes: { t: number; f: number }[] = [];
  for (const x of d.tiros) {
    const sale = (d.caminos[x.quien] as Tramo[]).find((y) => y.que === "rueda" && Math.abs(y.t0 - x.tTira) < 1e-6);
    if (sale?.que === "rueda") tierra.push({ t: x.tTira, x: sale.a.x, z: sale.a.y, f: 0.4 });
    if (x.como === "saca" || x.como === "vueltas" || x.como === "refilon") {
      tierra.push({ t: x.t, x: 0, z: 0, f: x.como === "refilon" ? 0.7 : 1.3 });
      fuertes.push({ t: x.t, f: x.como === "refilon" ? 0.5 : x.como === "vueltas" ? 1.3 : 1 });
    }
  }
  for (const xs of d.caminos) for (const x of xs) if (x.que === "arco") tierra.push({ t: x.t1, x: x.b.x, z: x.b.y, f: 0.55 });
  for (const y of d.tandas) fuertes.push({ t: y.t, f: 0.6 });
  return {
    tierra,
    sacude(t) {
      const x = fuertes.find((y) => t >= y.t && t < y.t + 0.24 * d.E);
      if (!x) return { x: 0, y: 0 };
      const u = (t - x.t) / (0.24 * d.E), k = 0.0075 * x.f * (1 - u) ** 2;
      return { x: k * Math.sin(u * 23), y: k * Math.cos(u * 19) };
    },
  };
}


/** La luz del sol que cae a los pies de quien va ganando: clara, nunca dorada. Alrededor lleva el color de su bolilla, y se ve cuál es la suya. */
const AL_SOL = 0xffe9c2;
const mezcla = (a: P3, b: P3, k: number, sube = 0): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + sube * 4 * k * (1 - k), a[2] + (b[2] - a[2]) * k];

/** Cuántos pétalos tiene, como mucho, la flor de colores del golpe. */
const PETALOS = 24;
/** Lo que mide una bolilla que vuelve a la mano, contra su tamaño: se achica donde quedó y crece con su dueño. */
export const seLevanta = (u: number): number => Math.max(0.001, u < 0.5 ? 1 - suave(u / 0.5) : suave((u - 0.5) / 0.5));

interface Escena {
  d: Datos;
  g: GenteDelJuego;
  v: Vidrios;
  mira: (h: Hora) => Toma;
  /** Con qué pantalla se hizo la cámara. */
  pantalla: string;
  parada: boolean;
  peso: ReturnType<typeof golpesConPeso>;
  tierra: readonly Tierra[];
  /** Con varios premios, en qué lugar del hoyo cae cada una. */
  caen: ReadonlyMap<number, Pun>;
  soltar(): void;
}

/** La vista, sobre un motor. `montaje` es lo que usa el juego: esta suelta la arman las pruebas, con un motor sin placa. */
export const fabrica: Fabrica3D<EntradaBolillas> = (motor, o) => {
  const B = motor.basura, mundo = new Group();
  mundo.scale.setScalar(K);
  motor.escena.add(mundo);
  let claro: Claro | null = null;
  let esc: Escena | null = null;
  /** Los programas de la placa se arman en el primer cuadro, que sale con la tarjeta puesta. */
  let preparado = false;

  // Los pedacitos de tierra de cada golpe y el polvo que se prende al pasar por la luz.
  const GRANOS = 340, polvo = B.add(new BufferGeometry());
  const deGranos = new BufferAttribute(new Float32Array(GRANOS * 3), 3).setUsage(DynamicDrawUsage), tonos = new BufferAttribute(new Float32Array(GRANOS * 4), 4).setUsage(DynamicDrawUsage), uPantalla = { value: 1000 };
  polvo.setAttribute("position", deGranos);
  polvo.setAttribute("tono", tonos);
  const granos = new Points(polvo, B.add(new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uPantalla },
    vertexShader: "attribute vec4 tono; uniform float uPantalla; varying vec4 vT; void main() { vT = tono; vec4 p = modelViewMatrix * vec4( position, 1. ); gl_Position = projectionMatrix * p; gl_PointSize = max( 1.5, .14 * uPantalla * projectionMatrix[ 1 ][ 1 ] / - p.z ); }",
    fragmentShader: "varying vec4 vT; void main() { float a = vT.a * smoothstep( 1., .5, length( gl_PointCoord - .5 ) * 2. ); if ( a < .01 ) discard; gl_FragColor = vec4( vT.rgb, a );\n#include <colorspace_fragment>\n}",
  })));
  granos.frustumCulled = false;
  granos.renderOrder = 10;
  mundo.add(granos);

  const sacadas = new Set<number>();
  /** Con cuánto detalle va la ronda en esta pantalla y con lo que aguanta el aparato ahora. */
  const detalle = (d: Datos, mira: Escena["mira"], p: Pant): Distancia => detalleDeLaRonda(motor.ajustes.nivel, p, mira({ t: Number.isFinite(d.duracion) ? d.duracion : 0, tr: 9 }));
  const deLaPantalla = (p: Pant): string => [p.w, p.h, p.k, p.top, p.bottom, p.cartel].join(" ");
  /** La toma con que se miden el cielo y las hojas: la de la ronda recién empezada. */
  const laDelLugar = (d: Datos, p: Pant): Toma => (esParada(p) && seJuega(d) && d.n <= CANICAS_MAX ? tomaAbierta(p, d.n, d.ganadores.length, d.n) : tomaDelLugar(p, d.n, Math.max(1, d.ganadores.length)));
  const conSuTierra = (d: Datos, peso: Escena["peso"], parada: boolean): Tierra[] => {
    const golpes = golpesDePremios(d.ganadores.length, d.n).en;
    return [...peso.tierra, ...d.ganadores.map((_, i) => {
      const q = puestoDeGanar(i, d.ganadores.length, parada);
      return { t: (golpes[i] as number) + SALTO - 0.03, x: q.x, z: q.z, f: 1.7, real: true };
    })];
  };

  const armar = (d: Datos, nombres: readonly string[], p: Pant): Escena => {
    const parada = esParada(p), mira = crearMira(d, p), nivel = motor.ajustes.nivel, fina = esFina(nivel), S = (claro ??= armarClaro(motor, o.tema, mundo));
    S.acomodar(claroDe(d.n, parada, seJuega(d)), laDelLugar(d, p), p);
    const g = armarGente(d, clavesDeLaRonda(nombres, d.n), parada, { cerca: detalle(d, mira, p), lejos: d.n > 40 || !fina ? "muylejos" : "lejos", cambia: fina, cuantas: cuantasSeVen(nivel) });
    mundo.add(...g.mallas);
    for (const quien of sacadas) g.sacar(quien);
    // Lugar para la sombra, la luz y el chorro de cada una, y para la sombra de cada quien.
    const v = armarVidrios(B, mundo, S, d.n, 3 * d.n + Math.min(d.n, A_TODAS) + PETALOS + 8, fina);
    for (let i = 0; i < d.n; i++) v.pintar(i, vidrioDe(d, i));
    const peso = golpesConPeso(d);
    return {
      d, g, v, mira, parada, pantalla: deLaPantalla(p), peso, tierra: conSuTierra(d, peso, parada), caen: dondeCaen(d),
      soltar() {
        g.destruir();
        v.soltar();
      },
    };
  };

  const m = new Matrix4(), q1 = new Quaternion(), punto = new Vector3(), color = new Color();
  /** Dónde quedó cada bolilla en el último cuadro, para los nombres. */
  const puestas = new Map<number, { p: P3; r: number }>();
  let vista: Hora = { t: 0, tr: 0 };
  /** Desde que empieza la fiesta, la última hora que contó el juego: cuando su escena en 2D cierra, el claro sigue desde ahí. */
  let enFiesta: Hora | null = null;

  // Si el aparato baja de nivel en el medio del juego, se simplifica lo que ya está: no se vuelve a armar nada, y no se saca a nadie.
  motor.alCambiarNivel((a) => {
    if (esFina(a.nivel)) return;
    esc?.g.aliviar();
    esc?.v.aliviar();
  });

  /** Las bolillas y lo que dejan en la tierra. */
  const ponerBolillas = (e: Escena, h: Hora, luz: ReturnType<typeof luzDe>, pasado: (lugar: number) => number): void => {
    const { d, g, v } = e, E = d.E, giroSol = Math.atan2(0.72, -0.69), dx = Math.sin(giroSol), dz = Math.cos(giroSol), hoyo = hoyoEn(d, h.t), M = d.ganadores.length;
    const enMano = (quien: number, cual: "manos" | "habil" | "otra" | "cabeza", sube = 0): P3 => {
      punto.setFromMatrixPosition(g.mano(quien, cual, m));
      return [punto.x, punto.y + sube, punto.z];
    };
    /** Donde la tiene: entre las dos manos y, si la levanta, arriba del puño. */
    const enPuno = (quien: number, r: number): P3 => {
      const juntas = enMano(quien, "manos", r * 0.55), puno = enMano(quien, "habil"), dos = enMano(quien, "otra"), alza = suave((puno[1] - dos[1]) / 0.1);
      return mezcla(juntas, [puno[0], puno[1] + r * 0.95, puno[2]], alza);
    };
    const enTierra: [P3, number, number][] = [], brillan: { p: P3; r: number; quien: number; k: number }[] = [];
    puestas.clear();
    for (let quien = 0; quien < d.n; quien++) {
      if (sacadas.has(quien)) {
        v.sacar(quien);
        continue;
      }
      if (!g.seVe(quien)) {
        // Sin muñeco en este aparato: la suya se ve cuando rueda.
        const b = bolillaDe(d, quien, h.t);
        if (b.donde !== "tierra" || !b.p) {
          v.sacar(quien);
          continue;
        }
      }
      const b = bolillaDe(d, quien, h.t), lugar = d.ganadores.indexOf(quien), pasa = pasado(lugar), r0 = radioDe(d, quien, h.t), r = r0 * (pasa > 0 ? 1 + 0.45 * suave(pasa / 0.5) : b.donde === "aLaMano" ? seLevanta(b.u) : 1);
      const { ahora } = estanciaDe(d, quien, h.t), sale = (h.t - ahora.desde) / E;
      let donde: P3, prende = 0, enPiso = false;
      if (pasa > 0) {
        // La de quien ganó: con varios premios cae al hoyo con su golpe, en su lugar, y de ahí, a la mano de su dueño.
        const p = (b.p ?? { x: 0, y: 0, h: r }) as { x: number; y: number; h: number }, enElBorde: P3 = [p.x, p.h, p.y], suyo = e.caen.get(quien) ?? { x: 0, y: 0 }, cayo: P3 = M > 1 ? mezcla(enElBorde, [suyo.x, hundida(r0) + 0.02, suyo.y], suave(pasa / 0.16), 0.05) : enElBorde;
        // Primero va a la altura del pecho, del lado de la mano que la levanta, y recién ahí sube: así no le cruza la cara.
        const puno = enMano(quien, "habil"), cabeza = enMano(quien, "cabeza"), alto = g.donde(quien, h).alto, lado = puno[0] < cabeza[0] ? -1 : 1, pecho: P3 = [cabeza[0] + lado * (0.25 * alto + r), cabeza[1] - 0.42 * alto, Math.max(puno[2], cabeza[2])];
        donde = porElCostado(mezcla(mezcla(cayo, pecho, suave((pasa - (M > 1 ? 0.16 : 0.1)) / (M > 1 ? 0.24 : 0.28)), 0.04), enPuno(quien, r), suave((pasa - 0.36) / 0.24)), cabeza, puno, alto, r);
        prende = 1;
      } else if (b.donde === "tierra") {
        const p = b.p as { x: number; y: number; h: number }, tiembla = temblorDe(d, h.t) * (ahora.donde === "hoyo" && !b.rueda ? 0.014 : 0);
        donde = [p.x + tiembla * Math.sin(h.t * 61), p.h, p.y + tiembla * Math.cos(h.t * 53)];
        enPiso = true;
      } else if (b.donde === "mano") {
        donde = enPuno(quien, r);
        const q = g.donde(quien, h);
        if (ahora.donde === "pasto") {
          // Sentado, la deja al lado, en el pasto, y ahí se queda brillando.
          const [lx, ly, lz] = suLuz(q as Puesto), k = suave((sale - 1.15) / 0.3), suelo: P3 = [lx, lomaEn(lz) + r * 0.96, lz];
          donde = mezcla(donde, suelo, k, 0.05);
          prende = k;
          if (k > 0) brillan.push({ p: [lx, ly, lz], r, quien, k });
        }
      } else {
        const p = b.p as { x: number; y: number; h: number }, suelo: P3 = [p.x, p.h, p.y], vuelve = b.donde === "aLaMano", k = vuelve ? 0 : 1 - suave(b.u);
        // Al volver no cruza la pantalla sola por el aire: se achica donde quedó y crece en la mano de su dueño.
        donde = vuelve ? (b.u < 0.5 ? [p.x, p.h - r0 + r, p.y] : enPuno(quien, r)) : mezcla(suelo, enMano(quien, "habil"), k, 0.03);
        enPiso = vuelve ? b.u < 0.5 : k < 0.6;
      }
      v.poner(quien, donde, r, giroDe(d, quien, h.t, q1), prende, lugar >= 0 ? suave(pasa / 0.3) : 0);
      puestas.set(quien, { p: donde, r });
      if (enPiso && Math.hypot(donde[0], donde[2]) > hoyo) enTierra.push([donde, r, quien]);
    }
    // Primero las sombras de la gente, después las de las bolillas y arriba las luces.
    if (motor.ajustes.sombras !== "mapa") for (let i = 0; i < Math.min(d.n, 400); i++) {
      if (sacadas.has(i) || !g.seVe(i) || (d.n > A_TODAS && !d.finalistas.includes(i))) continue;
      const q = g.donde(i, h);
      v.enLaTierra(2, q.x + dx * q.alto * 0.16, lomaEn(q.z), q.z + dz * q.alto * 0.16, q.alto * 0.62, q.alto * (0.75 + 0.5 * luz.baja), giroSol, 0.75);
    }
    for (const [p, r, quien] of enTierra) {
      const sube = Math.max(0, p[1] - r), largo = r * (2.5 + 1.6 * luz.baja), lejos = largo * 0.32 + sube * 0.9;
      v.enLaTierra(0, p[0] + dx * lejos, 0.002, p[2] + dz * lejos, r * 2.3, largo, giroSol, (1 - suave(sube / 0.5)) * 0.95, vidrioDe(d, quien));
    }
    for (const i of d.finalistas) {
      // Quien va ganando está parado en un claro de sol.
      const luce = sacadas.has(i) || pasado(d.ganadores.indexOf(i)) >= 0 ? 0 : solDe(d, i, h.t);
      if (luce <= 0) continue;
      const q = g.donde(i, h);
      v.enLaTierra(1, q.x, 0.001, q.z, q.alto * 0.95, q.alto * 0.62, 0, luce, [AL_SOL, vidrioDe(d, i)[0], vidrioDe(d, i)[1]]);
    }
    for (const { p, r, quien, k } of brillan) v.enLaTierra(1, p[0], p[1] + 0.004, p[2], r * 6.4 * k, r * 6.4 * k, 0.6 * quien, 0.95 * k, vidrioDe(d, quien));
    // Con el golpe, los colores de todas corren por la tierra hasta el hoyo.
    const golpe = golpesDePremios(M, d.n).en[0] as number, corre = M && h.t >= d.duracion ? (h.tr - golpe) / 0.75 : 0;
    if (corre > 0) {
      // Y del hoyo se abre una flor con esos mismos colores, que pinta la tierra y el pasto alrededor de quienes ganan. Se queda ahí.
      const son = Math.min(PETALOS, Math.max(12, d.n)), abre = suave(corre * 0.9);
      for (let i = 0; i < son; i++) {
        const fuera = i % 2, a = (6.2832 * i) / son + 0.13, l = (fuera ? 2.9 : 2) * abre, desde = hoyo * 0.9, medio = desde + l / 2;
        v.enLaTierra(4, Math.sin(a) * medio, 0.008, Math.cos(a) * medio, (6.2832 * (fuera ? 3.1 : 2.3)) / son, l, a, 0.9 * Math.min(1, corre * 3), vidrioDe(d, i % d.n));
      }
      const queda = 1 - 0.55 * suave((h.tr - golpe - 1.1) / 0.9);
      for (const { p, r, quien } of brillan) {
        const l = Math.hypot(p[0], p[2]) || 1, a = hoyo * 0.8, medio = (l + a) / 2 / l;
        v.enLaTierra(3, p[0] * medio, 0.012, p[2] * medio, r * 2.6, l - a, Math.atan2(p[0], p[2]), queda, vidrioDe(d, quien), Math.min(1, corre));
      }
    }
  };

  const ponerGranos = (e: Escena, h: Hora, hayGolpe: boolean, luz: ReturnType<typeof luzDe>): void => {
    let n = 0;
    const grano = (x: number, y: number, z: number, luce: number, tinte: number): void => {
      if (n >= GRANOS) return;
      deGranos.setXYZ(n, x, y, z);
      color.setHex(tinte);
      tonos.setXYZW(n++, color.r, color.g, color.b, luce);
    };
    for (const [i, x] of e.tierra.entries()) {
      const edad = x.real ? (hayGolpe ? h.tr : -1) - x.t : (h.t - x.t) / e.d.E;
      if (edad < 0 || edad > 0.55) continue;
      for (let j = 0; j < 12; j++) {
        const a = 6.283 * hash(i * 31 + j, 411), va = (0.25 + 0.5 * hash(i * 31 + j, 412)) * x.f, sube = (0.4 + 0.64 * hash(i * 31 + j, 413)) * x.f;
        grano(x.x + Math.cos(a) * va * edad, Math.max(0.004, 0.02 + sube * edad - 2.4 * edad * edad), x.z + Math.sin(a) * va * edad * 0.8, 1, j % 3 ? 0xa8512f : 0xe09a6c);
      }
    }
    // El polvo que flota y se prende al pasar por un rayo de sol, más fuerte con el golpe.
    const flotan = Math.round(90 * motor.ajustes.particulas);
    for (let i = 0; i < flotan; i++) {
      const x = ((hash(i, 421) + h.t * 0.005 * (0.5 + hash(i, 424))) % 1) * 6 - 3, y = 0.1 + 1.3 * hash(i, 423) + 0.05 * Math.sin(h.t * 0.6 + i);
      grano(x, y, 1.4 - 4 * hash(i, 422), (0.08 + 0.6 * Math.max(0, Math.sin(h.t * (0.7 + hash(i, 425)) + i * 1.7)) ** 3) * (0.7 + 0.5 * luz.golpe), 0xffe6b0);
    }
    uPantalla.value = motor.tamano().h * motor.ajustes.pixelRatio;
    polvo.setDrawRange(0, n);
    deGranos.needsUpdate = tonos.needsUpdate = true;
  };

  /** Lo que todos miran: la bolilla que rueda, y si no hay ninguna, a quien está en la raya, o el hoyo. */
  const queMirar = (e: Escena, h: Hora): P3 => {
    const { d, g } = e;
    const tiro = d.tiros.find((x) => h.t > x.tTira - 0.9 * d.E && h.t < x.t + 0.45 * d.E);
    if (!tiro) return [0, 0.1, 0.1];
    if (h.t >= tiro.tTira) {
      const p = bolillaDe(d, tiro.quien, h.t).p;
      if (p) return [p.x, p.h, p.y];
    }
    const q = g.donde(tiro.quien, h);
    return [q.x, 0.4 * q.alto, q.z];
  };

  const laVista: Vista3D<EntradaBolillas> & ConFiesta = {
    conSuGente: true,
    gradasConVarios: true,
    /** La fiesta, sin cambiar de lugar: quien ganó, adelante del hoyo y con su bolilla en la mano, y atrás el claro lleno de luces. */
    fiesta({ ganadores, retrato }) {
      if (!esc) return null;
      const { d, g, v, parada } = esc, alto = 1.05 * K, ahora = vista, adelante = puestoDeGanar(0, d.ganadores.length, parada).z + 0.33;
      enFiesta = { ...vista };
      const { w, h } = motor.tamano(), otros = d.n > POCOS ? [] : Array.from({ length: d.n }, (_, i) => i).filter((i) => !ganadores.includes(i) && g.seVe(i));
      g.apartar(alCostado(otros.map((persona) => ({ persona, x: g.donde(persona, ahora).x, z: g.donde(persona, ahora).z })), ganadores.length, { delante: adelante, alto: 1.05, aspecto: w / Math.max(1, h) }), ahora.tr);
      return {
        lugar: { x: 0, y: 0, z: adelante * K, giro: 0, alto },
        // Con tan pocos atrás, si la cámara girara los volvería a tapar. Y en una pantalla parada entran justos: girando, los de un costado se iban.
        ...(otros.length || retrato ? { vuelta: 0.04 } : {}),
        // La suya, aunque haya ganado otro premio. De quien ya no está en la lista no se sabe cuál era: va una por puesto.
        obsequio: (k, persona = -1) => ({ cosa: v.suelta(persona < 0 ? vidrio(k) : vidrioDe(d, persona), 6.4), donde: "habil", yaLoTiene: true }),
        gente: {
          donde(persona) {
            if (!g.seVe(persona)) return null;
            const q = g.donde(persona, vista);
            return { x: q.x * K, y: q.y * K, z: q.z * K, giro: q.giro, alto: q.alto * K };
          },
          sacar(persona) {
            sacadas.add(persona);
            g.sacar(persona);
          },
        },
      };
    },

    frame(e) {
      motor.cuadro(e, perfil(), (_mapa, pose) => {
        const d = e.plan;
        if (!d) return;
        const p: Pant = { w: e.w, h: e.h, k: e.u, top: e.top, bottom: e.bottom, ...(e.cartel === undefined ? {} : { cartel: e.cartel }) }, h: Hora = { t: e.t, tr: e.tr }, parada = esParada(p);
        if (enFiesta) {
          if (h.tr > enFiesta.tr) enFiesta = { ...h };
          else h.tr = enFiesta.tr + Math.max(0, h.t - enFiesta.t);
        }
        vista = h;
        // Dónde va cada quien depende de si la pantalla está parada: si se gira, se mudan. Si solo cambió de tamaño, se acomoda la cámara y nada más.
        if (!esc || esc.d !== d) {
          // La nueva antes de soltar la vieja: así los moldes de la gente no se hacen otra vez.
          const vieja = esc;
          esc = armar(d, e.nombres, p);
          vieja?.soltar();
        } else if (esc.pantalla !== deLaPantalla(p)) {
          if (esc.parada !== parada) {
            esc.parada = parada;
            esc.g.mudar(parada);
            esc.tierra = conSuTierra(d, esc.peso, parada);
          }
          claro?.acomodar(claroDe(d.n, parada, seJuega(d)), laDelLugar(d, p), p);
          esc.mira = crearMira(d, p);
          esc.pantalla = deLaPantalla(p);
          esc.g.detallar(detalle(d, esc.mira, p));
        }
        const { g, v } = esc, S = claro as Claro;

        // La cámara es la suya, con el horizonte siempre derecho.
        const toma = e.toma ?? esc.mira(h), sacude = e.quieto ? { x: 0, y: 0 } : esc.peso.sacude(h.t);
        Object.assign(pose, { pos: toma.pos.map((x) => x * K), mira: toma.mira.map((x) => x * K), fov: toma.fov, giro: 0 });
        motor.camara.setViewOffset(p.w, p.h, -toma.cx - sacude.x * p.h, -toma.cy - sacude.y * p.h, p.w, p.h);

        const luz = luzDe(d, h), golpes = golpesDePremios(d.ganadores.length, d.n).en, hayGolpe = h.t >= d.duracion && d.ganadores.length > 0, desde = h.t / d.E;
        const pasado = (lugar: number): number => (hayGolpe && lugar >= 0 && lugar < d.ganadores.length ? h.tr - (golpes[lugar] as number) : -1);
        const hoyo = hoyoEn(d, h.t), suyo = radioDelHoyo(Math.max(1, d.ganadores.length)), k = d.n > CANICAS_MAX ? Math.min(1, Math.max(0, (hoyo - suyo) / 0.02)) : 0;
        S.cuadro({ hora: h.t, baja: luz.baja, cerca: luz.cerca, golpe: luz.golpe, hoyo, r: BOLILLA_R + (radioCon(d.n) - BOLILLA_R) * k, foco: Number.isFinite(d.duracion) ? suave(desde / 0.8) * (1 - suave((desde - 2.8) / 0.7)) : 0.6, entra: Number.isFinite(d.duracion) ? 1 - suave(desde / 2.2) : 0, corre: toma.cy / p.h }, pose.pos, pose.mira);

        g.cuadro(h, queMirar(esc, h));
        ponerBolillas(esc, h, luz, pasado);
        v.fin();
        ponerGranos(esc, h, hayGolpe, luz);
        if (!preparado) {
          preparado = true;
          compilarYa(motor, o.caja);
        }
      });
    },

    pantallaDe(id) {
      if (!esc) return null;
      const { h } = motor.tamano();
      if (id >= CABEZA_DE) {
        const q = esc.g.donde(id - CABEZA_DE, vista);
        return motor.pantalla([q.x * K, (q.y + q.alto) * K, q.z * K], [q.x * K, q.y * K, q.z * K]);
      }
      const a = puestas.get(id), s = a && motor.proyectar(a.p[0] * K, a.p[1] * K, a.p[2] * K);
      if (!a || !s) return null;
      const de = motor.camara.position, lejos = Math.hypot(de.x - a.p[0] * K, de.y - a.p[1] * K, de.z - a.p[2] * K);
      const r = (a.r * K * h) / 2 / Math.tan((motor.camara.fov * Math.PI) / 360) / Math.max(0.1, lejos);
      return { x: s.x, y: s.y - r, alto: 2 * r };
    },

    destruir() {
      esc?.soltar();
      esc = null;
      motor.camara.clearViewOffset();
      motor.escena.remove(mundo);
    },
  };
  return laVista;
};

export const montaje = definir3D(fabrica);

/** Lo que `registro.ts` busca: el módulo se registra solo por llamarse `bolillas-3d.ts` y exportar esto. */
export const lanzador3D = async (): Promise<Lanzador> => {
  const m = await import("../pixi/bolillas");
  return m.bolillasPixi3D(montaje as Montaje3D<EntradaBolillas>);
};
