import { Container, Graphics } from "pixi.js";
import { isMuted } from "../../sound";
import { auditaCon, motionReduced, paceFactor } from "../../state";
import { planNombres, type PlanNombres } from "../nombres";
import { pedirHorario } from "../en-hora";
import { enchufar3D, entradaBase } from "../tres/enchufe";
import type { EntradaBolillas } from "../tres/bolillas-3d";
import { CABEZA_DE, cieloDe, deCerca, enElBanco, filaDeMarcas, lasMarcas, lugarDe, altoDe } from "../tres/bolillas-3d-mira";
import type { Montaje3D, Vista3D } from "../tres/tipos";
import { CHIP_SCALE, CREAM, INK, crearJuego, medidasMarcador, type DefJuego, type Kit, type Lanzador } from "./kit";
import { anfitrionTinkazo, type Anfitrion } from "./kit/anfitrion";
import { golpesDePremios } from "./kit/golpes";
import { MARCADOR } from "./kit/marcador";
import { escalaChipLegible } from "./letra";
import { NOMBRE_PUESTO, nombresDeQuienesGanan, ponerNombres } from "./nombres-de-quienes-ganan";
import { NOMBRE_SIN_COLOR } from "./salida";
import { mountPixi } from "./stage";
import { coloresCanica, dibujarCanica, pintaDe, vidrioDePersona } from "./bolillas-arte";
import { anchoDeCasilla, cuantasEntran, hojasDe, repartoDe, type Hoja } from "./bolillas-grilla";
import { caraDe, masTapada, nombreAdelante, type Zona } from "./bolillas-nombres";
import { aSusPies, antesVa, pareceDeOtro, rotulosDe } from "./bolillas-nombres-3d";
import {
  CANICAS_MAX, aMundo, bolillaDe, cabenEnElHoyo, estanciaDe, hoyoEn, indicesValidos, mapeoConTodos, mapeoDe, planBolillas, radioDe, seVeQueSale, type Datos, type Mapeo,
} from "./bolillas-plan";
import { cuantasNotas, eventosDe, gradoDe } from "./bolillas-sonido";
import { TEXTOS, seLlevaAlgo } from "./bolillas-textos";
import { RAYA, bordeDe } from "./bolillas-tierra";

/**
 * Bolillas: la escena.
 *
 * Hay un hoyo en la tierra donde entra una sola bolilla. De a una, cada persona tira la suya. Si le pega a la que está adentro, la saca y se
 * queda en su lugar. Si no, se va. Gana quien se queda en el hoyo.
 *
 * Se ve en 3D (`tres/bolillas-3d.ts`): el lugar, la gente y las bolillas las dibuja esa vista, y acá quedan los nombres, el sonido y la
 * entrada de cada cuadro. El dibujo plano, para `?motor=pixi`, es el mismo plan visto desde arriba. Todo lo demás (el montaje, la cámara,
 * los subtítulos, el contador y el cierre) lo hace el kit (`./kit`).
 */
interface Escena {
  /** El dibujo plano: el piso con el hoyo y la raya, y una bolilla por persona. */
  mundo: Container;
  piso: Graphics;
  bolillas: Map<number, { g: Graphics; r: number }>;
  /** Cómo se llama cada persona (`games/nombres.ts`). */
  nombres: PlanNombres;
  /** La capa de la pantalla (no la mira la cámara) con los nombres. */
  capa: Container;
  /** La de los nombres de quienes ya tuvieron su golpe: en un celular no se apaga con el cartel (`PixiStage.deQuienesGanan`). */
  capaGana: Container;
  /** Con el cartel y varios premios: los hilos que unen un nombre con su dueño, y dónde quedó el de cada premio. */
  hilos: Graphics;
  puestosDeGanar: (number | undefined)[];
  fichas: Map<number, Container>;
  /** Los nombres del grupo que tira, en el cielo. */
  grilla: Grilla | null;
  /** Quiénes del banco van sentados: su nombre va a la altura del tronco. */
  sentados: ReadonlySet<number>;
  m: Mapeo;
  v3: Vista3D<EntradaBolillas> | null;
  entrada3: EntradaBolillas | null;
}

/** Los nombres del cielo: cada uno en su casilla de la pantalla. */
interface Grilla {
  hojas: Hoja[];
  /** Una por nombre y por hoja: quien sigue puede ir en dos. */
  fichas: Map<string, { c: Container; punto: Graphics; x: number; y: number; s: number }>;
}
/** En una pantalla parada, desde qué parte del alto de su dueño va el nombre: justo debajo de la cara. */
const DEBAJO_DE_LA_CARA = 0.66;
/** El de quien está al lado del hoyo, un poco más arriba: así no tapa el borde ni la bolilla. */
const JUNTO_AL_HOYO = 0.54;
/** Lo que tardan en entrar los nombres de una hoja, de a uno, en segundos de verdad. */
const GRILLA_ENTRA = 0.5;
const acotado = (x: number): number => Math.max(0, Math.min(1, x));

/** `?auditar=fisica`: lo encimadas que quedan las bolillas que se ven, cuadro a cuadro, para `scripts/audit-fisica.mjs`. */
interface AuditoriaFisica {
  juego: string;
  n: number;
  maxOverlap: number;
  maxAt: number;
  escapes: number;
  pasos: number;
  done: boolean;
}

/** La entrada vacía del 3D, armada acá: importa el tipo, no el módulo de three.js. */
const entrada3Vacia = (): EntradaBolillas => ({
  t: 0, w: 0, h: 0, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 }, plan: null, mapeo: { cx: 0, cy: 0, e: 100 }, nombres: [], tr: 0, top: 0, bottom: 0,
});
/** Lo que ve el 3D en el segundo `t`, en la misma entrada de siempre. */
function llenar(en: EntradaBolillas, k: Kit, d: Datos, m: Mapeo, t: number): EntradaBolillas {
  const { top, bottom } = k.pantalla();
  // Desde el golpe, los segundos de verdad: la hora del juego la estira la duración elegida.
  return Object.assign(en, entradaBase(k.S, t), { plan: d, mapeo: m, nombres: k.nombres, tr: Math.max(0, t - d.duracion) * paceFactor(), top, bottom, cartel: k.S.placaBajo(d.ganadores.length), quieto: motionReduced() });
}

/** El 3D no alcanzó en este equipo (`tres/salida-2d.ts`): la escena se vuelve a armar en 2D, en el mismo show y sin mover la cámara. */
function volverA2D(k: Kit): void {
  const e = k.escena as Escena | undefined;
  if (e) e.v3 = e.entrada3 = null;
  k.S.bg.visible = true;
  k.S.rearmar?.();
}

const definicion = (tres?: Montaje3D<EntradaBolillas>): DefJuego<Datos, Escena> => ({
  id: "bolillas",
  textos: TEXTOS,
  plan: (ctx) => ({ ...planBolillas(ctx), filaDeMarcas }),
  pinta: pintaDe,
  // Sin el foco de la casa: está hecho para el cuerpo de una persona, y acá la luz sale del hoyo.
  foco: false,

  arma(k, plan, previa) {
    const { S } = k, p = k.pantalla(), d = plan.datos, parada = p.w < p.h, mundo = previa?.mundo ?? new Container();
    if (!previa) S.scene.addChild(mundo);
    // Al cambiar de tamaño se tira lo viejo y se pide de nuevo.
    mundo.removeChildren().forEach((c) => c.destroy({ children: true }));
    const piso = mundo.addChild(new Graphics());
    let m = mapeoDe(p);
    k.cam.cut(m.cx, m.cy, 1);
    previa?.capa.destroy({ children: true });
    const capa = S.hud.addChild(new Container());
    previa?.capaGana.destroy({ children: true });
    const capaGana = S.deQuienesGanan.addChild(new Container()), nombres = previa?.nombres ?? planNombres(k.nombres);
    if (!previa) {
      // Para el auditor de emoción: dónde queda en la pantalla la bolilla de quien gana (con el aire de su vidrio).
      S.ganadorEn(() => {
        const e = k.escena as Escena | undefined, en3 = e?.v3?.pantallaDe(d.ganador);
        return en3 ? { x: en3.x - en3.alto * 0.65, y: en3.y - en3.alto * 0.15, w: en3.alto * 1.3, h: en3.alto * 1.3 } : null;
      });
      if (auditaCon("fisica")) (window as unknown as { __fisica: AuditoriaFisica }).__fisica = { juego: "bolillas", n: d.n, maxOverlap: 0, maxAt: 0, escapes: 0, pasos: 0, done: false };
    }
    const v3 = previa ? previa.v3 : enchufar3D(S, tres, () => volverA2D(k));
    v3?.reconstruir?.();
    mundo.visible = !v3;
    if (!v3) m = mapeoPlano(d, p);
    if (v3) S.bg.visible = false;
    const entrada3 = v3 ? previa?.entrada3 ?? entrada3Vacia() : null;
    // El mundo se arma acá, antes de que corra el reloj: en el primer cuadro del juego se notaba como un tirón.
    if (v3 && entrada3 && !previa) v3.frame(llenar(entrada3, k, d, m, 0));
    const banco = enElBanco(Math.min(d.n, CANICAS_MAX), parada, altoDe(d.n, parada, true), true), sentados = new Set(d.finalistas.filter((_, i) => banco[i]?.sentada));
    return {
      mundo, piso, bolillas: new Map(), nombres, capa, capaGana, hilos: capaGana.addChild(new Graphics()), puestosDeGanar: [], fichas: new Map(), grilla: armarGrilla(k, d, nombres, capa), sentados, m, v3, entrada3,
    };
  },

  cuadro(k, plan, e, t) {
    const d = plan.datos;
    // Va antes que los nombres, que se apoyan donde el 3D dibujó a cada quien en este mismo cuadro.
    if (e.v3 && e.entrada3) e.v3.frame(llenar(e.entrada3, k, d, e.m, t));
    else dibujarPlano(k, d, e, t);
    pintarGrilla(k, d, e, t);
    pintarNombres(k, d, e, t);
    // El sonido, por la voz del kit (muda con el estadio en silencio), una sola vez por evento.
    for (const ev of eventosDe(d, t, !isMuted())) {
      k.sonido.una(ev.clave, () => {
        const tocar = (): void => k.sonido.tono(ev.grado, ev.cat, { ...(ev.dur === undefined ? {} : { dur: ev.dur }), ...(ev.timbre ? { timbre: ev.timbre } : {}), ...(ev.vol === undefined ? {} : { vol: ev.vol }) });
        if (ev.retrasoMs) k.sonido.despues(ev.retrasoMs, tocar);
        else tocar();
      });
    }
    // Con el golpe suenan juntas todas las notas de quienes se fueron.
    if (k.coronado && cuantasNotas(d)) k.sonido.una("todas", () => k.sonido.escalera(Array.from({ length: cuantasNotas(d) }, (_, i) => gradoDe(i))));
    if ((globalThis as { __fisica?: unknown }).__fisica) medirFisica(d, t);
  },
});

/**
 * Si los premios no entran en el hoyo, el show no arranca y va directo al resultado completo, en los dos motores. El sitio ya manda esos
 * sorteos a la ruleta antes de llegar acá (`playableGame` en `state.ts`), así que esta es la red.
 */
function conPremios(jugar: Lanzador): Lanzador {
  return async (nombres, ganadores, baliza, listo) => {
    const validos = indicesValidos(nombres.length, ganadores);
    if (!validos.length || !cabenEnElHoyo(validos.length)) {
      pedirHorario(null);
      listo();
      return;
    }
    return jugar(nombres, validos, baliza, listo);
  };
}

export const bolillasPixi = conPremios(crearJuego<Datos, Escena>(definicion()));

/** El mismo juego con el 3D debajo: lo lanza `src/games/tres/bolillas-3d.ts`. Se ve por defecto, como los demás juegos de la lista. */
const anfitrion3D: Anfitrion = { ...anfitrionTinkazo, montar: (baliza, listo, alSaltar, o) => mountPixi(baliza, listo, alSaltar, { music: o.musica, transparente: true }) };
export const bolillasPixi3D = (tres: Montaje3D<EntradaBolillas>): Lanzador => conPremios(crearJuego<Datos, Escena>(definicion(tres), anfitrion3D));

/** Cómo cae el lugar en el dibujo plano: el banco, la raya y el pasto entran enteros en cualquier pantalla. */
export const mapeoPlano = (d: Datos, p: Parameters<typeof mapeoDe>[0]): Mapeo =>
  mapeoConTodos(p, d.estancias.flatMap((xs, i) => xs.map((x) => ((q) => ({ x: q.x, y: q.z }))(lugarDe(d, i, x, p.w < p.h)))), Math.max(...Array.from({ length: d.n }, (_, i) => radioDe(d, i, d.duracion))));

/** El dibujo plano, para auditores: el claro desde arriba, con la bolilla de cada quien en la tierra o en el lugar de su dueño. */
function dibujarPlano(k: Kit, d: Datos, e: Escena, t: number): void {
  const { m, piso } = e, p = k.pantalla(), hoyo = hoyoEn(d, t), oscuro = k.S.dark;
  piso.clear().rect(m.cx - 2 * p.w, m.cy - 2 * p.h, 4 * p.w, 4 * p.h).fill(oscuro ? 0x7c3f2a : 0xc4714b);
  piso.moveTo(m.cx + RAYA.r * m.e * Math.cos(RAYA.medio - RAYA.abre), m.cy + RAYA.r * m.e * Math.sin(RAYA.medio - RAYA.abre)).arc(m.cx, m.cy, RAYA.r * m.e, RAYA.medio - RAYA.abre, RAYA.medio + RAYA.abre).stroke({ width: 5 * p.k, color: 0x5a2415 });
  piso.circle(m.cx, m.cy, hoyo * 1.2 * m.e).fill(0xe09a72).circle(m.cx, m.cy, hoyo * m.e).fill(0x4a1c10);
  for (let i = 0; i < d.n; i++) {
    const b = bolillaDe(d, i, t), r = radioDe(d, i, t) * m.e, q = b.p && b.donde === "tierra" ? b.p : ((x) => ({ x: x.x, y: x.z }))(lugarDe(d, i, estanciaDe(d, i, t).ahora, p.w < p.h)), w = aMundo(m, q);
    let suya = e.bolillas.get(i);
    if (!suya || Math.abs(suya.r - r) > 0.5) {
      suya?.g.destroy();
      const g = new Graphics();
      dibujarCanica(g, r, coloresCanica(vidrioDePersona(d, i)), INK);
      e.bolillas.set(i, (suya = { g: e.mundo.addChild(g), r }));
    }
    suya.g.position.set(w.x, w.y);
  }
}

/** Dónde está la cabeza de alguien en la pantalla y cuánto mide entero: en el dibujo plano, su bolilla. */
function enPantalla(k: Kit, d: Datos, e: Escena, i: number, t: number): { x: number; y: number; alto: number } | null {
  if (e.v3) return e.v3.pantallaDe(CABEZA_DE + i);
  const p = k.pantalla(), g = e.bolillas.get(i)?.g;
  if (!g) return null;
  const r = radioDe(d, i, t) * e.m.e, s = k.cam.toScreen(g.x, g.y - r, p.w, p.h), q = k.cam.toScreen(g.x, g.y + r, p.w, p.h);
  return { x: s.x, y: s.y, alto: q.y - s.y };
}

/** Los nombres sobre la gente: quien espera en el banco, quien tira, quien va ganando y quien se acaba de ir (`rotulosDe`). */
function pintarNombres(k: Kit, d: Datos, e: Escena, t: number): void {
  const p = k.pantalla(), parada = p.w < p.h, aire = 5 * p.k;
  for (const f of e.fichas.values()) f.visible = false;
  const ficha = (persona: number): Container => {
    let c = e.fichas.get(persona);
    if (!c) {
      // Sin la cara: el muñeco ya es su figura. Con muchos, o en un celular, la inicial del apellido, para todos por igual.
      c = k.S.chip(e.nombres.formas[persona]?.[(d.n > (parada ? 3 : 6) ? 2 : 3) - 1] ?? "", 1, k.nombres[persona] ?? "", null, false);
      c.label = NOMBRE_PUESTO;
      e.fichas.set(persona, c);
      e.capa.addChild(c);
    }
    return c;
  };
  const poner = (persona: number, x: number, y: number, alfa: number, capa = e.capa): void => {
    const c = ficha(persona);
    if (c.parent !== capa) capa.addChild(c);
    c.position.set(Math.min(p.w - 4 - c.width, Math.max(4, x - c.width / 2)), y);
    c.alpha = alfa;
    c.visible = alfa > 0.02;
  };
  const cabeza = (i: number): { x: number; y: number; alto: number } | null => enPantalla(k, d, e, i, t);
  const bajoElCartel = k.coronado ? k.S.cartelBajo() : null, golpes = golpesDePremios(d.ganadores.length, d.n).en, real = k.coronado ? (t - d.duracion) * paceFactor() : -1;
  e.hilos.clear();
  if (k.coronado) {
    if (d.ganadores.length < 2) return;
    if (bajoElCartel !== null) {
      // Con el cartel y varios premios, todos los que ganan llevan su nombre, también el primero (`nombres-de-quienes-ganan.ts`).
      const fichas = d.ganadores.map((i) => ficha(i)), quienes = d.ganadores.map((i, lugar) => {
        const q = cabeza(i), c = fichas[lugar] as Container;
        return q ? { x: q.x, arriba: q.y, menton: q.y + 0.54 * q.alto, pies: q.y + q.alto, w: c.width, h: c.height } : null;
      });
      const caras = Array.from({ length: d.n }, (_, i) => cabeza(i)).flatMap((q) => (q ? [caraDe(q)] : []));
      const lugares = nombresDeQuienesGanan(quienes, { x0: 4, y0: bajoElCartel + aire, x1: p.w - 4, y1: k.S.piso() - aire }, caras, aire, e.puestosDeGanar);
      fichas.forEach((c, lugar) => {
        if (c.parent !== e.capaGana) e.capaGana.addChild(c);
        c.alpha = lugar ? nombreAdelante(lugar, real, golpes) ?? 1 : acotado((real - 0.45) / 0.25);
      });
      ponerNombres(fichas, quienes, lugares, { hilos: e.hilos, antes: e.puestosDeGanar, k: p.k, tinta: INK, papel: CREAM });
      return;
    }
    // Antes del cartel, el de cada quien aparece una sola vez, cuando cae adelante: a sus pies.
    const cayeron = d.ganadores.flatMap((g, lugar) => (real >= (golpes[lugar] ?? Infinity) ? cabeza(g) ?? [] : []));
    d.ganadores.forEach((i, lugar) => {
      const alfa = nombreAdelante(lugar, real, golpes), q = cabeza(i);
      if (alfa === null || lugar > 2 || !q) return;
      const c = ficha(i), y = aSusPies(p, d.ganadores.length, q.y + q.alto, c.height), caja = { x0: q.x - c.width / 2, x1: q.x + c.width / 2, y0: y - c.height / 2, y1: y + c.height / 2 };
      if (!pareceDeOtro(caja, cayeron.filter((o) => o !== q && Math.abs(o.x - q.x) > 1), aire)) poner(i, q.x, y, alfa, e.capaGana);
    });
    return;
  }
  const orden = antesVa(d, t), rotulos = rotulosDe(d, t, e.sentados, parada).map((r) => ({ ...r, va: orden(r) })).sort((a, b) => a.va - b.va);
  /** Las caras de quienes están adelante del banco: a esas no les cae encima ningún nombre de atrás. Y los nombres que ya tienen su lugar. */
  const espera = (i: number): boolean => estanciaDe(d, i, t).ahora.donde === "banco", lasDe = (gente: readonly number[]): Zona[] => gente.flatMap((i) => ((q) => (q ? [caraDe(q)] : []))(cabeza(i)));
  const caras = lasDe(d.finalistas.filter((i) => !espera(i))), atras = lasDe(d.finalistas.filter(espera)), puestos: Zona[] = [];
  /** Los cuerpos de quien tira y de quien va ganando: un nombre del banco encima de uno se lee como el suyo. */
  const delante = rotulos.flatMap((r) => (r.va < 2 ? cabeza(r.quien) ?? [] : []));
  for (const { quien, donde, alfa: suAlfa, va } of rotulos) {
    // En el celular, mientras se mira la mano de cerca, los del banco no llevan su nombre: ahí quedarían encima de todo.
    const q = cabeza(quien), alfa = parada && va === 3 ? suAlfa * (1 - deCerca(d, t)) : suAlfa;
    if (!q || alfa <= 0.02) continue;
    const c = ficha(quien), alto = c.height, x = Math.min(p.w - 4 - c.width / 2, Math.max(4 + c.width / 2, q.x));
    const caja = (y: number): Zona => ({ x0: x - c.width / 2, x1: x + c.width / 2, y0: y - alto / 2, y1: y + alto / 2 }), pisa = (z: Zona): boolean => masTapada(z, puestos) > 0.03 || masTapada(z, va === 3 ? caras : []) > 0.03;
    const y = donde === "pies" ? q.y + q.alto + aire + alto / 2 : donde === "banco" ? q.y + q.alto * 0.98 + alto / 2 : donde === "pecho" ? q.y + q.alto * (va === 1 ? JUNTO_AL_HOYO : DEBAJO_DE_LA_CARA) + alto / 2 : q.y - aire - alto / 2;
    // Dos vecinos con nombres largos: el segundo va un renglón más arriba. Si alguien está parado adelante de quien espera sentado, el
    // nombre de atrás va sobre su cabeza, si ahí no le tapa la cara a nadie. El que no entra no va.
    const sobre = q.y - aire - alto / 2, otro = donde === "cabeza" ? [y - alto - aire] : donde === "banco" && masTapada(caja(sobre), atras) <= 0.03 ? [sobre] : [];
    const lugar = [y, ...otro].find((v) => !pisa(caja(v)) && !(va === 3 && pareceDeOtro(caja(v), delante, aire)));
    if (lugar === undefined) continue;
    puestos.push(caja(lugar));
    poner(quien, x, lugar, alfa);
    // El de quien ya salió pierde el color: así no se lee como el de quien sigue. Donde quien se va también se lleva algo, no.
    c.tint = (seVeQueSale(d, quien) ?? Infinity) <= t && !seLlevaAlgo() ? NOMBRE_SIN_COLOR : 0xffffff;
  }
}

/**
 * Los nombres del grupo que tira, en el cielo, en el orden de la lista: así quien mira se busca y ve si el suyo sigue. La letra nunca baja de
 * la que se lee: si no entran todos con su apellido, van con la inicial, y si tampoco entran, pasan de a hojas (`hojasDe`).
 *
 * Las fichas son propias y no las del estadio (`S.chip`): están quietas en su casilla, y la revisión de cada cuadro del estadio compara cada
 * nombre con todos los demás.
 */
function armarGrilla(k: Kit, d: Datos, nombres: PlanNombres, capa: Container): Grilla | null {
  const { S } = k, p = k.pantalla(), parada = p.w < p.h;
  if (!hojasDe(d, 1).length) return null;
  const debajo = p.top + (MARCADOR.y + 8) * p.k + medidasMarcador(p.k).alto + lasMarcas(p, d.n).alto, y1 = p.top + (p.bottom - p.top) * cieloDe(p, d.n) - 6 * p.k;
  // Al lado del contador en una pantalla ancha, y debajo de él en una parada.
  const lado = parada ? 0 : (MARCADOR.x + Math.max(250, lasMarcas(p, d.n).ancho / p.k + 20)) * p.k, x0 = lado || p.w * 0.02, y0 = parada ? debajo : p.top + 8 * p.k;
  const w = parada ? p.w * 0.96 : p.w * 0.985 - lado, h = Math.max(40 * p.k, (parada ? Math.max(y1, debajo + 0.16 * p.h) : y1) - y0), u = CHIP_SCALE * p.k, alto = 22 * u, aire = { x: 8 * p.k, y: 6 * p.k }, letra = escalaChipLegible(p.k);
  const textos = Array.from({ length: d.n }, () => S.text("", { fontSize: 12 * u, fontWeight: "800", fill: INK }));
  const medir = (nivel: 2 | 3): number => {
    textos.forEach((tx, i) => (tx.text = nombres.formas[i]?.[nivel - 1] ?? ""));
    return anchoDeCasilla(textos.map((tx) => tx.width)) + 14 * u + aire.x;
  };
  const larga = medir(3), corta = medir(2), muchos = Math.max(...hojasDe(d, Infinity).map((x) => x.gente.length)), celda = cuantasEntran(w, h, larga, alto + aire.y, letra) < muchos ? corta : larga;
  medir(celda === corta ? 2 : 3);
  const hojas = hojasDe(d, Math.max(1, cuantasEntran(w, h, celda, alto + aire.y, letra))), s = repartoDe(hojas.reduce((m, x) => Math.max(m, x.gente.length), 1), w, h, celda, alto + aire.y, 1.1).s, fichas: Grilla["fichas"] = new Map();
  const puestos = new Set<number>();
  hojas.forEach((hoja, cual) => {
    const { cols, filas } = repartoDe(hoja.gente.length, w / s, h / s, celda, alto + aire.y, 1);
    hoja.gente.forEach((i, j) => {
      const de = textos[i] as (typeof textos)[number], tx = puestos.has(i) ? S.text(de.text, { fontSize: 12 * u, fontWeight: "800", fill: INK }) : de;
      puestos.add(i);
      // El que es más largo que su casilla se achica él solo, sin tocar a los demás.
      tx.scale.set(Math.min(1, (celda - aire.x - 14 * u) / Math.max(1, tx.width)));
      const ancho = tx.width + 14 * u;
      tx.position.set(-tx.width / 2, -tx.height / 2);
      const c = new Container(), punto = new Graphics().circle(0, 0, 6.5 * u).fill(coloresCanica(vidrioDePersona(d, i)).base).stroke({ width: 2 * u, color: INK });
      punto.position.set(-ancho / 2 + u, -alto / 2 + 2 * u);
      c.addChild(new Graphics().roundRect(-ancho / 2 + 3 * u, -alto / 2 + 3 * u, ancho, alto, 5 * u).fill(INK).roundRect(-ancho / 2, -alto / 2, ancho, alto, 5 * u).fill(S.dark ? CREAM : 0xffffff).stroke({ width: 2 * u, color: INK }), tx, punto);
      c.visible = false;
      capa.addChild(c);
      fichas.set(`${cual} ${i}`, { c, punto, x: x0 + w / 2 + ((j % cols) - (cols - 1) / 2) * celda * s, y: y0 + (parada ? 0 : h / 2 - (filas * (alto + aire.y) * s) / 2) + (Math.floor(j / cols) + 0.5) * (alto + aire.y) * s, s });
    });
  });
  return { hojas, fichas };
}

/** Los nombres del cielo en el segundo `t`: entran de a uno, y cuando se sabe quiénes siguen, esos llevan su color y los demás se apagan. */
function pintarGrilla(k: Kit, d: Datos, e: Escena, t: number): void {
  const g = e.grilla;
  if (!g) return;
  g.hojas.forEach((hoja, cual) => {
    const apaga = acotado((t - hoja.hasta + 0.16 * d.E) / (0.16 * d.E)), seVe = t >= hoja.desde && t < hoja.hasta && !k.coronado, sabe = acotado((t - hoja.sabe) / (0.3 * d.E));
    hoja.gente.forEach((i, j) => {
      const f = g.fichas.get(`${cual} ${i}`);
      if (!f) return;
      const entra = acotado((t - hoja.desde - (j / Math.max(1, hoja.gente.length)) * GRILLA_ENTRA * d.E) / (0.2 * d.E)), sigue = d.finalistas.includes(i);
      f.c.visible = seVe && entra > 0;
      if (!f.c.visible) return;
      f.c.position.set(f.x, f.y);
      f.c.scale.set(f.s * (0.82 + 0.18 * entra) * (sigue ? 1 + 0.08 * Math.sin(Math.PI * sabe) : 1));
      f.c.alpha = entra * (1 - apaga) * (sigue || !sabe ? 1 : 1 - 0.62 * sabe);
      f.punto.scale.set(sigue ? sabe * (1 + 0.6 * Math.sin(Math.PI * sabe)) : 0);
    });
  });
}

/**
 * `?auditar=fisica` (`scripts/audit-fisica.mjs`): lo más encimadas que quedan dos bolillas que están en la tierra, en fracción de la suma de
 * sus radios, y si alguna quedó hundida en el piso afuera del hoyo. Las que alguien tiene en la mano no cuentan.
 */
function medirFisica(d: Datos, t: number): void {
  const a = (globalThis as unknown as { __fisica?: AuditoriaFisica }).__fisica;
  if (!a || a.done) return;
  a.pasos++;
  const hoyo = hoyoEn(d, t), van = Array.from({ length: d.n }, (_, i) => ({ b: bolillaDe(d, i, t), r: radioDe(d, i, t) })).flatMap(({ b, r }) => (b.donde === "tierra" && b.p ? [{ p: b.p, r }] : []));
  van.forEach((x, i) => {
    const lejos = Math.hypot(x.p.x, x.p.y);
    if (lejos > hoyo + 0.02 && x.p.h < x.r + bordeDe(lejos, hoyo) - 0.004) a.escapes++;
    for (const y of van.slice(i + 1)) {
      const encima = 1 - Math.hypot(x.p.x - y.p.x, x.p.y - y.p.y, x.p.h - y.p.h) / (x.r + y.r);
      if (encima > a.maxOverlap) [a.maxOverlap, a.maxAt] = [encima, Math.round(t * 100) / 100];
    }
  });
  if (t >= d.duracion + 0.5) a.done = true;
}
