import { Container, Graphics } from "pixi.js";
import { musicHold } from "../../music";
import { nombresDelJuego } from "../nombres";
import { enchufar3D, entradaBase } from "../tres/enchufe";
import type { Montaje3D, Vista3D } from "../tres/tipos";
import { DE_PIE, ID_AVE, entradaVacia, lugarParaRayos, type EntradaGuajojo } from "../tres/guajojo-3d-mapa";
import { anchoMarcador, crearJuego, hashDe, medidasMarcador, reservaDeMarcas, textoMarcador, type Caja, type DefJuego, type Kit, type Lanzador } from "./kit";
import { anfitrionTinkazo, type Anfitrion } from "./kit/anfitrion";
import { MARCADOR } from "./kit/marcador";
import { NOMBRE_PUESTO } from "./nombres-de-quienes-ganan";
import { mountPixi } from "./stage";
import {
  Z_ULTIMOS, cajaDelPalo, cajaDeCuerpo, enPieEn, faseDe, filaDeMarcas, geoDe, planGuajojo, proyectar, sentadaDe, tandaDeLista, xDe, zDe,
  type Ciclo, type Datos, type Geo,
} from "./guajojo-plan";
import { albaDe, llenarEntrada, ojosDe, oscuroDe } from "./guajojo-entrada";
import { DURA_TURNO, POCOS_PREMIOS, PRIMEROS, cajaDeCabezaDelAve, elAveSeTapa, listaDeLaNoche, nombresDelAmanecer, quienesAlAmanecer, seSepara, tapaAQuienSale, turnosDeLaNoche, turnosDeMuchos, type DeQuienSale, type ListaDelPrincipio, type NombresDelAmanecer, type Reparto, type TurnosDeNombres } from "./guajojo-nombres";
import { MARCAS, asomar, cabezaDelNombre, cajaDelNombre, cuerpoAcostado, fichaDeQuienDuerme, puntaDe, puntaDeQuienDuerme, ubicarFichas, type Asoma, type Dueno } from "./guajojo-fichas";
import { bamboleoEn, callanTras, conLaFraseALaVista, miradaALaVista, paseaCon, quienesSalen, rayosEn, salidaEn, SE_LEE } from "./guajojo-salida";
import { TEXTOS } from "./guajojo-textos";

/**
 * Guajojó: la escena.
 *
 * La noche en vela, en el curichi: al fondo, el tronco seco donde está el guajojó,
 * que parece una rama hasta que abre dos ojos amarillos. Cada quien tiene su vela.
 * El canto da sueño, y a quien se le cierran los ojos se le apaga la vela, se
 * acurruca y las luciérnagas lo tapan. La última persona en vela ve amanecer, y el
 * guajojó vuela para ella y le deja una pluma de oro.
 *
 * Todo lo que no es dibujo lo hace el kit (`./kit`): el montaje, la cámara con
 * sus cinco arcos, el foco de quien gana, los subtítulos con cola, el contador
 * (el único, arriba a la izquierda) y el cierre. Y todo lo que decide qué pasa y
 * cuándo lo hace el plan (`guajojo-plan.ts`); acá solo se dibuja como función del
 * segundo `t`: la misma ronda dibuja los mismos cuadros, y saltar da lo mismo que
 * mirar. La leyenda del guajojó no se cuenta acá: va en la tarjeta de después.
 *
 * Lo que se ve de verdad es el 3D (`../tres/guajojo-3d.ts`), que dibuja la noche
 * entera. El dibujo de acá es el respaldo de un equipo que se quedó sin él: cuenta
 * lo mismo a la misma hora, con las mismas palabras.
 */

const INK = 0x1a1330;
const TINTA_NOCHE = 0x0a0d24;
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** Cuánto dura a la vista el nombre de quien se acaba de dormir (con el fundido al final). */
const T_NOMBRE = SE_LEE;
/** El color de lo que era de alguien que ya duerme: el aro y la punta de su nombre. */
const APAGADA = 0x5b679f;
/** Los rayos de la mirada en el dibujo de respaldo. */
const RAYOS_2D = lugarParaRayos();
const c01 = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => {
  const x = c01(v);
  return x * x * (3 - 2 * x);
};
/** Mezcla dos colores, canal por canal. */
function mezcla(a: number, b: number, k: number): number {
  const r = lerp((a >> 16) & 255, (b >> 16) & 255, k);
  const g = lerp((a >> 8) & 255, (b >> 8) & 255, k);
  const bl = lerp(a & 255, b & 255, k);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}

interface Persona {
  raiz: Container;
  piernaI: Container;
  piernaD: Container;
  brazoI: Container;
  brazoD: Container;
  torso: Container;
  cuerpo: Graphics;
  farol: Graphics;
  luz: Graphics;
  sombra: Graphics;
}

interface Escena {
  raiz: Container;
  /** Cielo, copas, orilla y agua: lo que no se mueve, con un tinte que se oscurece al callar. */
  fijo: Container;
  cielo: Graphics;
  sol: Graphics;
  palo: Graphics;
  ojos: Graphics;
  haz: Graphics;
  gente: Container;
  bichos: Graphics;
  /** El humo de las velas que se apagan y las luciérnagas que tapan a quien duerme. */
  sueno: Graphics;
  personas: Persona[];
  /** Los nombres de quienes acaban de dormirse, grandes y pegados a donde pasó. */
  chips: Map<number, Container>;
  /** Dónde va el nombre de cada quien que sale, contado desde donde tenía la cabeza de pie, y su color. La punta va de la ficha a su persona. */
  sitios: Map<number, { x: number; y: number; marca: number }>;
  puntas: Graphics;
  /** Dónde quedó el nombre de quien duerme (el lugar, y cuánto va corrido desde su cabeza), y cuánto asoma. */
  duermen: Map<number, { lugar: number; x: number; y: number; asoma: Asoma }>;
  capaChips: Container;
  /** Cómo se llama cada uno en las fichas: el nombre y el primer apellido. */
  cortos: string[];
  /** La vista 3D de debajo (`src/games/tres/README.md`), o null en el 2D de siempre. */
  v3: Vista3D<EntradaGuajojo> | null;
  entrada3: EntradaGuajojo | null;
  tCorona: number | null;
  /** Los nombres de cada turno: se eligen una vez, así no titilan. Son de esta pantalla (`noche` cambia con ella). */
  turnos?: { noche: EntradaGuajojo["noche"]; son: TurnosDeNombres };
  /** Dónde va cada nombre de la lista del principio, en esta pantalla. */
  lista?: { noche: EntradaGuajojo["noche"]; son: ListaDelPrincipio };
  /** Si la pantalla cambió con la lista empezada, a quién le tocaba en cada rato. */
  reparto: Reparto | null;
  /** Dónde va el nombre de cada quien cuando amanece con varios premios, en esta pantalla. */
  delAlba?: { noche: EntradaGuajojo["noche"]; son: NombresDelAmanecer };
  /** Lo mismo con mucha gente, o en el dibujo de respaldo. */
  deMuchos?: { tope: number; en: (t: number) => readonly number[] };
  /** Dónde está quien gana en la pantalla del 3D: lo pide el foco del plan. */
  focoEn3D(): { x: number; y: number; r: number } | null;
  musica: boolean;
}

/* --------------------------------------------------------------- las figuras */
const CABELLOS = [0x2b1d14, 0x3d2817, 0x151515, 0x5a3a22];

function hacerPersona(i: number, color: number, completa: boolean): Persona {
  const raiz = new Container();
  raiz.label = `persona-${i}`;
  const sombra = new Graphics().ellipse(0, 0, 0.3, 0.07).fill({ color: 0x000000, alpha: 0.35 });
  const luz = new Graphics().circle(0, 0, 0.55).fill({ color: 0xffc65a, alpha: 0.2 }).circle(0, 0, 0.3).fill({ color: 0xffe3a0, alpha: 0.22 });
  luz.blendMode = "add";
  const pierna = (x: number): Container => {
    const c = new Container();
    c.position.set(x, -0.5);
    c.addChild(
      new Graphics().roundRect(-0.065, 0, 0.13, 0.5, 0.05).fill(0x2b2d42).stroke({ width: 0.025, color: INK })
        .roundRect(-0.085, 0.42, 0.17, 0.09, 0.04).fill(0xe9e2d2).stroke({ width: 0.02, color: INK }),
    );
    return c;
  };
  const piernaI = pierna(-0.09);
  const piernaD = pierna(0.09);
  const torso = new Container();
  torso.position.set(0, -0.5);
  const brazo = (x: number): Container => {
    const c = new Container();
    c.position.set(x, -0.3);
    c.addChild(new Graphics().roundRect(-0.05, 0, 0.1, 0.34, 0.045).fill(color).stroke({ width: 0.022, color: INK }).circle(0, 0.37, 0.05).fill(0xc68a5c).stroke({ width: 0.018, color: INK }));
    return c;
  };
  const brazoI = brazo(-0.21);
  const brazoD = brazo(0.21);
  const hair = CABELLOS[Math.floor(hashDe(i, 8) * 4)] as number;
  const cuerpo = new Graphics().roundRect(-0.19, -0.37, 0.38, 0.4, 0.09).fill(color).stroke({ width: 0.028, color: INK });
  // La cabeza, de espaldas: el pelo y, a veces, un chullo.
  cuerpo.circle(-0.125, -0.5, 0.032).fill(0xc68a5c).circle(0.125, -0.5, 0.032).fill(0xc68a5c).circle(0, -0.5, 0.115).fill(hair).stroke({ width: 0.025, color: INK });
  if (completa && hashDe(i, 9) < 0.4) {
    const cc = mezcla(color, 0xffc629, 0.5);
    cuerpo.poly([-0.125, -0.53, -0.115, -0.64, 0, -0.68, 0.115, -0.64, 0.125, -0.53]).fill(cc).stroke({ width: 0.022, color: INK }).circle(0, -0.7, 0.035).fill(0xffc629);
  }
  torso.addChild(brazoI, brazoD, cuerpo);
  // El farolito, en la mano de la derecha.
  const farol = new Graphics().roundRect(-0.045, -0.02, 0.09, 0.11, 0.02).fill(0xffc65a).stroke({ width: 0.02, color: INK }).moveTo(0, -0.02).lineTo(0, -0.07).stroke({ width: 0.018, color: INK });
  farol.position.set(0, 0.36);
  brazoD.addChild(farol);
  raiz.addChild(sombra, luz, piernaI, piernaD, torso);
  return { raiz, piernaI, piernaD, brazoI, brazoD, torso, cuerpo, farol, luz, sombra };
}

/** El árbol de copa ancha del oriente (un toborochi o un ceibo), en silueta. */
function arbol(g: Graphics, x: number, base: number, alto: number, color: number): void {
  g.roundRect(x - alto * 0.035, base - alto * 0.62, alto * 0.07, alto * 0.64, alto * 0.02).fill(color);
  g.ellipse(x, base - alto * 0.7, alto * 0.42, alto * 0.2).fill(color);
  g.ellipse(x - alto * 0.22, base - alto * 0.62, alto * 0.22, alto * 0.12).fill(color);
  g.ellipse(x + alto * 0.24, base - alto * 0.64, alto * 0.2, alto * 0.11).fill(color);
}

/** El 3D no alcanzó en este equipo (`tres/salida-2d.ts`): la escena se vuelve a armar en 2D, en el mismo show y sin mover la cámara. */
function volverA2D(k: Kit): void {
  const e = k.escena as Escena | undefined;
  if (e) {
    e.v3 = null;
    e.entrada3 = null;
    e.raiz.visible = true;
  }
  k.S.bg.visible = true;
  k.S.rearmar?.();
}

/** La definición del juego. Con `tres` (el 3D) el lienzo queda transparente y el curichi lo dibuja three.js; el 2D sigue decidiendo todo. */
const definicion = (tres?: Montaje3D<EntradaGuajojo>): DefJuego<Datos, Escena> => ({
  id: "guajojo",
  textos: TEXTOS,
  plan: (ctx) => conLaFraseALaVista(planGuajojo(ctx), ctx),

  arma(k, plan, previa) {
    const { S } = k;
    const d = plan.datos;
    const p = k.pantalla();
    const g = geoDe(p);
    const raiz = previa?.raiz ?? new Container();
    if (!previa) S.scene.addChild(raiz);
    raiz.removeChildren().forEach((c) => c.destroy({ children: true }));
    for (const c of previa?.chips.values() ?? []) c.destroy({ children: true });
    previa?.capaChips.destroy({ children: true });
    S.bg.removeChildren().forEach((c) => c.destroy({ children: true }));
    S.bg.addChild(new Graphics().rect(0, 0, p.w, p.h).fill(TINTA_NOCHE));

    const noche = S.dark;
    const W = p.w;
    // Lo fijo del paisaje, que se oscurece entero con el tinte cuando calla el canto.
    const fijo = new Container();
    const cielo = new Graphics();
    const sol = new Graphics();
    fijo.addChild(cielo, sol);
    // Las copas del horizonte, en dos capas.
    const lejos = new Graphics();
    const cerros: number[] = [-W, g.yH + 2];
    for (let i = 0; i <= 40; i++) cerros.push(-W + (i / 40) * W * 3, g.yH - (0.03 + 0.07 * hashDe(i, 31)) * g.alto);
    cerros.push(W * 2, g.yH + 2);
    lejos.poly(cerros).fill(noche ? 0x151b3b : 0x3a2e63);
    for (let i = 0; i < 26; i++) arbol(lejos, -W * 0.4 + (i / 25) * W * 1.8 + hashDe(i, 3) * 40, g.yH + 4, g.alto * (0.12 + 0.08 * hashDe(i, 4)), noche ? 0x0f1430 : 0x2b2250);
    fijo.addChild(lejos);
    // El agua quieta, en perspectiva, con las hojas de victoria por donde se llega al ave.
    const suelo = new Graphics();
    suelo.rect(-W, g.yH, W * 3, p.h * 3).fill(noche ? 0x12324a : 0x7a5a86);
    const a = proyectar(g, -1.25, -0.22), b = proyectar(g, 1.25, -0.22), c = proyectar(g, 1.25, 1.1), e = proyectar(g, -1.25, 1.1);
    suelo.poly([a.x, a.y, b.x, b.y, c.x, c.y, e.x, e.y]).fill(noche ? 0x0b2236 : 0x5c4574);
    // Los juncos de la orilla, que se agrandan al acercarse.
    for (let i = 0; i < 70; i++) {
      const z = hashDe(i, 41) * 1.05 - 0.08;
      const lado = i % 2 ? 1 : -1;
      const q = proyectar(g, lado * (1.27 + 0.35 * hashDe(i, 42)), z);
      const h = g.cuerpo * q.s * (0.16 + 0.16 * hashDe(i, 43));
      suelo.poly([q.x - h * 0.9, q.y, q.x - h * 0.3, q.y - h * 1.2, q.x, q.y - h * 0.5, q.x + h * 0.4, q.y - h * 1.4, q.x + h, q.y]).fill(noche ? 0x0d2a1a : 0x254a2d);
    }
    for (let i = 0; i < 60; i++) {
      const q = proyectar(g, ((i % 9) / 8 - 0.5) * 2.1 + 0.12 * (Math.floor(i / 9) % 2), 0.02 + (Math.floor(i / 9) / 7) * 0.96);
      const l = g.cuerpo * q.s * 0.24;
      suelo.ellipse(q.x, q.y, l, l * 0.3).fill(noche ? 0x2c6b4a : 0x5d8a5a).stroke({ width: Math.max(1, 2 * q.s * p.k), color: noche ? 0x7fb08a : 0xd9a0a8, alpha: 0.6 });
    }
    // Los árboles de al lado, grandes y oscuros, que enmarcan.
    const marco = new Graphics();
    for (const [x, z, h] of [[-1.5, 0.55, 1.9], [1.55, 0.7, 1.6], [-1.9, 0.15, 3.1], [1.95, 0.25, 2.8]] as const) {
      const q = proyectar(g, x, z);
      arbol(marco, q.x, q.y, g.cuerpo * q.s * h * 2.2, noche ? 0x0a0e22 : 0x241c40);
    }
    fijo.addChild(suelo, marco);
    // El palo seco, con sus ojos.
    const palo = new Graphics();
    const ojos = new Graphics();
    const haz = new Graphics();
    const bichos = new Graphics();
    const gente = new Container();
    gente.sortableChildren = true;
    const sueno = new Graphics();
    raiz.addChild(fijo, palo, haz, gente, sueno, ojos, bichos);
    haz.blendMode = "add";
    bichos.blendMode = "add";

    // La gente: las figuras son completas hasta 60; con más, más simples.
    const completa = d.n <= 60;
    const personas = Array.from({ length: d.n }, (_, i) => {
      const pe = hacerPersona(i, S.color(i), completa);
      gente.addChild(pe.raiz);
      return pe;
    });
    const capaChips = new Container();
    const puntas = new Graphics();
    capaChips.addChild(puntas);
    S.hud.addChild(capaChips);
    k.cam.cut(p.w / 2, (p.top + p.bottom) / 2, 1);
    // El 3D (si está prendido y arrancó): el dibujo del 2D se apaga, y la cámara y los nombres siguen siendo los de siempre.
    const v3 = previa ? previa.v3 : enchufar3D(S, tres, () => volverA2D(k));
    v3?.reconstruir?.();
    if (v3) {
      raiz.visible = false;
      S.bg.visible = false;
    }
    const entrada3 = v3 ? previa?.entrada3 ?? entradaVacia(d.n, Array.from({ length: d.n }, (_, i) => S.color(i)), k.nombres, d.ciclos.length) : null;
    const esc: Escena = {
      raiz, fijo, cielo, sol, palo, ojos, haz, gente, bichos, sueno, personas, chips: new Map(), sitios: new Map(), puntas, duermen: new Map(), capaChips, cortos: nombresDelJuego(k.nombres), v3, entrada3,
      tCorona: previa?.tCorona ?? null, musica: previa?.musica ?? false, reparto: previa?.lista?.son.reparto() ?? previa?.reparto ?? null,
      focoEn3D() {
        const q = this.v3?.pantallaDe(d.ganador);
        // De la punta de la pluma a la hoja: el medio del cuerpo queda un poco más abajo de la mitad.
        return q ? { x: q.x, y: q.y + q.alto * 0.66, r: Math.max(36 * p.k, q.alto * 0.42) } : null;
      },
    };
    if (!previa) S.onCleanup(() => musicHold(false));
    // Para el auditor de delatores (`?auditar=`): el brillo de la vela de cada persona, como se la dibujó en este cuadro, en 3D o en el
    // respaldo. Si el de quien gana se distingue, la delata.
    if (new URLSearchParams(location.search).get("auditar")) (window as unknown as { __faroles: () => number[] }).__faroles = () => (esc.v3 && esc.entrada3 ? esc.entrada3.gente.map((q) => q.brilla) : esc.personas.map((pe) => pe.luz.alpha));
    dibujarPalo(esc, g);
    // Para el auditor de emoción: dónde queda quien gana en la pantalla, al pie del ave.
    S.ganadorEn(() => {
      const q = esc.v3?.pantallaDe(d.ganador);
      if (q) return { x: q.x - q.alto * 0.2, y: q.y + q.alto * 0.42, w: q.alto * 0.4, h: q.alto * 0.58 };
      const c = cajaDeCuerpo(g, xDe(d, d.ganador, plan.duracion), zDe(d, d.ganador, plan.duracion));
      const z = k.cam.toScreen(1, 0, p.w, p.h).x - k.cam.toScreen(0, 0, p.w, p.h).x;
      const s = k.cam.toScreen(c.x, c.y, p.w, p.h);
      return { x: s.x, y: s.y, w: c.w * z, h: c.h * z };
    });
    return esc;
  },

  cuadro(k, plan, e, t) {
    const d = plan.datos;
    const { S } = k;
    const p = k.pantalla();
    const g = geoDe(p);
    const noche = S.dark;
    const W = p.w, H = p.h;
    if (k.coronado && e.tCorona === null) e.tCorona = t;
    const tau = e.tCorona === null ? -1 : t - e.tCorona;
    const { fase, ciclo } = faseDe(d, t);

    // El silencio oscurece el monte: solo quedan los ojos y las velas.
    const callado = fase === "silencio" || (fase === "crac" && ciclo !== null);
    const oscuro = oscuroDe(ciclo, fase, t);
    // La música se calla mientras el guajojó mira y vuelve en el uno del compás.
    const quiereCalla = callado && !k.coronado;
    if (quiereCalla !== e.musica) {
      e.musica = quiereCalla;
      musicHold(quiereCalla);
    }
    if (k.coronado && e.musica) {
      e.musica = false;
      musicHold(false);
    }
    e.fijo.tint = mezcla(0xffffff, 0x3a3f6a, oscuro);

    /* ------------------------------------------------------------- el cielo */
    // Antes del amanecer, el cielo; con el golpe, sale el sol.
    const alba = albaDe(d, t, tau);
    const yH = g.yH;
    const bandas: [number, number, number][] = noche
      ? [[0x070a22, 0x5a6fb5, 0], [0x0e1438, 0xb8708d, 0.3], [0x1b2150, 0xf2a2a0, 0.5], [0x2f3470, 0xffd27a, 0.7]]
      : [[0x2b2250, 0x5a6fb5, 0], [0x6b3a78, 0xe08a9a, 0.3], [0xc2527a, 0xf5b080, 0.5], [0xf59e5b, 0xffd78a, 0.7]];
    e.cielo.clear();
    const top = -H * 2;
    const alto = yH - top;
    for (let i = 0; i < bandas.length; i++) {
      const [c0, c1] = bandas[i] as [number, number, number];
      const y0 = top + (alto * i) / bandas.length;
      const y1 = i === bandas.length - 1 ? yH + 2 : top + (alto * (i + 1)) / bandas.length;
      e.cielo.rect(-W, y0, W * 3, y1 - y0 + 1).fill(mezcla(c0, c1, alba));
    }
    // Las estrellas, que se apagan con el día, y la luna, que baja.
    const estrellas = 1 - alba;
    if (estrellas > 0.02) {
      for (let i = 0; i < 46; i++) {
        const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * (0.8 + hashDe(i, 6)) + i));
        e.cielo.circle(hashDe(i, 1) * W, p.top + hashDe(i, 2) * (yH - p.top) * 0.75, (0.8 + hashDe(i, 3) * 1.4) * p.k).fill({ color: 0xffffff, alpha: 0.65 * tw * estrellas });
      }
      const lx = W * 0.8, ly = p.top + (yH - p.top) * (0.28 + 0.4 * alba), lr = g.alto * 0.055;
      e.cielo.circle(lx, ly, lr * 2.6).fill({ color: 0xe9efff, alpha: 0.08 * estrellas }).circle(lx, ly, lr * 1.6).fill({ color: 0xe9efff, alpha: 0.1 * estrellas });
      e.cielo.circle(lx, ly, lr).fill({ color: noche ? 0xeef2ff : 0xfff1d0, alpha: estrellas });
      for (const [dx, dy, r] of [[-0.3, -0.2, 0.22], [0.25, 0.1, 0.17], [-0.05, 0.4, 0.12]] as const) e.cielo.circle(lx + dx * lr, ly + dy * lr, r * lr).fill({ color: noche ? 0xc9d2ee : 0xf0d9a8, alpha: 0.7 * estrellas });
    }
    // El sol sale detrás de las copas, a los pies del palo.
    e.sol.clear();
    if (alba > 0.3 || tau >= 0) {
      const s = tau >= 0 ? suave(tau / 2.2) : 0;
      const sx = W * 0.5, sy = yH + g.alto * 0.05 - g.alto * 0.12 * s, sr = g.alto * 0.09;
      for (const [m, a] of [[3.6, 0.1], [2.4, 0.14], [1.5, 0.2]] as const) e.sol.circle(sx, sy, sr * m).fill({ color: 0xffd27a, alpha: a * s });
      e.sol.circle(sx, sy, sr).fill({ color: 0xffe9a8, alpha: s });
    }

    /* ----------------------------------------------------------- la gente */
    const enPie = enPieEn(d, t);
    const hubo = new Set(enPie);
    const arriba = tau >= 0;
    for (let i = 0; i < d.n; i++) {
      const pe = e.personas[i] as Persona;
      const z = zDe(d, i, t);
      const x = xDe(d, i, t);
      const sent = sentadaDe(d, i, t);
      const q = proyectar(g, x, z);
      // Quienes duermen se acomodan en los costados de la pantalla, de a varios en fila, cada uno en su profundidad.
      const ts = d.sienta[i] as number;
      let sx = q.x;
      let sy = q.y;
      if (sent > 0) {
        const antes = proyectar(g, xDe(d, i, Math.min(t, ts)), z);
        const lado = (d.x0[i] as number) < 0 ? -1 : 1;
        const destino = W / 2 + lado * W * (0.32 + 0.08 * hashDe(i, 70));
        const glide = suave((t - ts - 0.9) / 0.7);
        sx = lerp(antes.x, destino, glide);
        sy = q.y + lado * 0 + (hashDe(i, 71) - 0.5) * g.alto * 0.05 * glide;
      }
      const esc = g.cuerpo * q.s;
      pe.raiz.position.set(sx, sy);
      pe.raiz.scale.set(esc);
      pe.raiz.zIndex = -z * 1000 + (sent > 0 ? -5 : 0);
      const v = (z - zDe(d, i, t - 0.08)) / 0.08;
      const marcha = Math.min(1, v / 0.05) * (1 - sent);
      const ph = z * 80;
      const sw = bamboleoEn(d, i, t);
      // Quien duerme se levanta con el amanecer, uno tras otro.
      const para = arriba ? suave((tau - 0.15 - 0.35 * hashDe(i, 17)) / 0.35) : 0;
      const sentado = sent * (1 - para);
      const ganaEsta = d.enVela.includes(i);
      let salto = 0;
      if (arriba && (para > 0.99 || ganaEsta)) salto = Math.abs(Math.sin(tau * 6.5 + hashDe(i, 18) * 6)) * 0.14;
      // Las piernas: alternadas al caminar, y una levantada al tambalear.
      pe.piernaI.visible = pe.piernaD.visible = sentado < 0.55;
      pe.piernaI.rotation = Math.sin(ph) * 0.55 * marcha - 0.55 * sw;
      pe.piernaD.rotation = -Math.sin(ph) * 0.55 * marcha;
      pe.piernaI.scale.y = 1 - 0.45 * sw;
      pe.torso.position.set(0, -0.5 + 0.3 * sentado - Math.abs(Math.sin(ph)) * 0.035 * marcha - salto);
      pe.torso.scale.y = 1 - 0.1 * sentado;
      pe.torso.rotation = Math.sin(t * 12 + i) * 0.17 * sw - 0.05 * marcha;
      // Los brazos: al compás, en vilo al tambalear, abrazando las rodillas al sentarse, arriba al festejar.
      const alz = arriba && (para > 0.5 || ganaEsta) ? 1 : 0;
      pe.brazoI.rotation = alz ? -2.7 : Math.sin(ph) * 0.5 * marcha + Math.sin(t * 17 + i) * 1.0 * sw - 0.55 * sentado;
      pe.brazoD.rotation = alz ? 2.7 : -Math.sin(ph) * 0.5 * marcha - Math.sin(t * 15 + i + 1) * 1.0 * sw + 0.55 * sentado;
      // En la llamada y la lista calientan: saltitos en el lugar.
      if (fase === "llamada" || fase === "lista") {
        const hop = Math.abs(Math.sin(t * 5 + i * 1.3)) * 0.07;
        pe.torso.y -= hop;
        pe.brazoI.rotation = Math.sin(t * 5 + i) * 0.3;
        pe.brazoD.rotation = -Math.sin(t * 5 + i) * 0.3;
      }
      // La vela de quien gana brilla igual que la de los demás en vela hasta que la ronda se corona: con más brillo desde el arranque, la sala
      // aprendía el final mirando el más claro. En la final de tres, los que siguen en juego brillan igual entre sí.
      pe.luz.alpha = (arriba && ganaEsta) || (hubo.has(i) && enPie.length <= 3) ? 1 : sentado > 0.5 ? 0 : 0.8;
      pe.luz.position.set(0.2, -0.42 + 0.3 * sentado - salto);
      pe.farol.alpha = 1 - 0.7 * sentado;
      pe.sombra.alpha = 1 - 0.3 * sentado;
    }

    /* ----------------------------------------- el palo, los ojos y la mirada */
    const m = miradaALaVista(d, t);
    const ab = tau >= 0 ? 0 : ojosDe(d, t);
    e.haz.clear();
    dibujarOjos(e, g, ab, m ? m.x : 0);
    if (m && ab > 0.02 && tau < 0) {
      // La mirada: un cono desde los ojos hasta el lugar que mira.
      const zs = enPie.length ? enPie.map((i) => zDe(d, i, t)).sort((a, b) => a - b) : [0.5];
      const zMed = ciclo?.ultimo ? Z_ULTIMOS : Math.max(0.12, Math.min(0.85, zs[Math.floor(zs.length / 2)] as number));
      const caja = cajaDelPalo(g);
      const ex = caja.x + caja.w / 2, ey = caja.y + caja.h * 0.2;
      const ow = caja.w * 0.2;
      // Mientras pasa, un cono solo. Clavada, uno para cada quien, y la hoja iluminada. De uno a otro nunca de golpe.
      const hay = rayosEn(d, t, RAYOS_2D);
      const cono = (x: number, z: number, angosto: number, alfa: number): void => {
        if (alfa < 0.004) return;
        const spot = proyectar(g, x, z), ancho = g.mitad * spot.s * lerp(0.17, 0.1, angosto);
        e.haz.poly([ex - ow, ey, ex + ow, ey, spot.x + ancho * 1.3, spot.y, spot.x - ancho * 1.3, spot.y]).fill({ color: 0xffe27a, alpha: 0.11 * alfa });
        e.haz.poly([ex - ow * 0.5, ey, ex + ow * 0.5, ey, spot.x + ancho * 0.6, spot.y, spot.x - ancho * 0.6, spot.y]).fill({ color: 0xfff1b0, alpha: 0.1 * alfa });
        e.haz.ellipse(spot.x, spot.y, ancho * 1.4, ancho * 0.45).fill({ color: 0xffe27a, alpha: 0.2 * alfa });
      };
      cono(m.x, zMed, 0, ab * paseaCon(RAYOS_2D, hay));
      for (let q = 0; q < hay; q++) {
        const r = RAYOS_2D[q]!;
        cono(lerp(m.x, xDe(d, r.i, Math.min(t, d.sienta[r.i] as number)), r.va), lerp(zMed, zDe(d, r.i, t), r.va), r.va, 2 * ab * r.va * r.luz);
      }
    }

    /* ------------------------------------- luciérnagas, humo y mantas */
    e.bichos.clear();
    const bichos = d.n > 64 ? 14 : 26;
    for (let i = 0; i < bichos; i++) {
      const z = hashDe(i, 61) * 0.9;
      const q = proyectar(g, (hashDe(i, 62) - 0.5) * 3, z);
      const bx = q.x + Math.sin(t * 0.7 + i * 2) * 16 * q.s * p.k;
      const by = q.y - g.cuerpo * q.s * (0.5 + hashDe(i, 63) * 1.4) + Math.cos(t * 0.9 + i) * 10 * q.s * p.k;
      const pulso = 0.25 + 0.75 * Math.max(0, Math.sin(t * (1 + hashDe(i, 64)) + i * 3));
      const r = (1.3 + 1.6 * q.s) * p.k;
      e.bichos.circle(bx, by, r * 3.2).fill({ color: 0xc8ff5a, alpha: 0.1 * pulso * (1 - alba)}).circle(bx, by, r).fill({ color: 0xeaff9a, alpha: 0.9 * pulso * (1 - alba) });
    }
    e.sueno.clear();
    for (let i = 0; i < d.n; i++) {
      const hace = t - (d.sienta[i] as number), pe = e.personas[i] as Persona;
      if (hace < 0 || tau > 0.6) continue;
      const x = pe.raiz.x, y = pe.raiz.y, l = pe.raiz.scale.y;
      // El hilo de humo de su vela.
      if (hace < 1.6) for (let j = 0; j < 7; j++) {
        const f = j / 7, sube = Math.min(1, hace / 0.8);
        if (f < sube) e.sueno.circle(x + l * (0.24 + 0.09 * Math.sin(f * 7 - t * 2)), y - l * (0.3 + 0.8 * f), l * (0.025 + 0.05 * f)).fill({ color: 0xc8d6ec, alpha: 0.5 * (1 - f) * (1 - hace / 1.6) });
      }
      // Las luciérnagas que lo tapan como una manta.
      const tapa = suave((hace - 0.5) / 1.1), cuantas = d.n > 40 ? 5 : 12;
      for (let j = 0; j < cuantas; j++) {
        const an = Math.PI * (1 + hashDe(i * 13 + j, 73)), rr = l * 0.3 * Math.sqrt(hashDe(i * 13 + j, 74)) + (1 - tapa) * l * 1.4;
        const late = 0.45 + 0.55 * Math.abs(Math.sin(t * (0.9 + hashDe(j, 75)) + i + j));
        e.sueno.circle(x + Math.cos(an) * rr, y - l * 0.02 + Math.sin(an) * rr * 0.9, l * 0.03).fill({ color: 0xd6ff7a, alpha: tapa * late });
      }
    }

    /* ------------------------------------------------------------ los nombres */
    if (e.v3 && e.entrada3) {
      const en = e.entrada3;
      Object.assign(en, entradaBase(S, t));
      llenarEntrada(en, d, t, tau, (i) => xDe(d, i, t));
      // El aro de quien se está yendo, del color de su ficha: el lugar de la ficha se elige cuando aparece.
      for (const i of quienesSalen(d, t, p.retrato)) {
        const q = en.gente[i]!, sitio = e.sitios.get(i), dt = t - (d.sienta[i] as number), apagada = suave(dt / 0.25);
        // Cuando se le apaga la vela, el aro se apaga con su nombre: brillante parecía un premio.
        if (sitio) [q.marca, q.aro] = [mezcla(sitio.marca, APAGADA, apagada), (1 - 0.6 * apagada) * (1 - suave((dt - T_NOMBRE + 0.3) / 0.3))];
      }
      // Al pasar lista, el aro es del color de la punta que va de cada nombre a su persona.
      const rato = e.lista && e.lista.noche === en.noche ? e.lista.son.en(t) : null;
      if (rato) for (const { i, marca } of rato.van) [en.gente[i]!.marca, en.gente[i]!.aro] = [MARCAS[marca % MARCAS.length]!, 0.9 * suave(Math.min(t - rato.desde, rato.hasta - t) / 0.12)];
      e.v3.frame(en);
    }
    nombres(k, d, e, g, t, fase, ciclo, enPie);
  },

  // La palabra de la sala («¡DESPIERTOS!»): aparece con los ojos del ave, a su lado, sin taparla ni tapar a nadie de quienes siguen en
  // vela (en el 3D, donde los dibujó su cámara).
  palabra(k, plan, e, t) {
    const d = plan.datos;
    const p = k.pantalla();
    const g = geoDe(p);
    const zc = k.cam.toScreen(1, 0, p.w, p.h).x - k.cam.toScreen(0, 0, p.w, p.h).x;
    const enPantalla = (c: Caja): Caja => {
      const s = k.cam.toScreen(c.x, c.y, p.w, p.h);
      return { x: s.x, y: s.y, w: c.w * zc, h: c.h * zc };
    };
    const palo = cajaDelAve(e) ?? enPantalla(cajaDelPalo(g));
    const duras: Caja[] = [palo];
    for (const i of enPieEn(d, t)) {
      const q = e.v3?.pantallaDe(i);
      if (q) duras.push({ x: q.x - q.alto * 0.35, y: q.y - q.alto * 0.15, w: q.alto * 0.7, h: q.alto * 1.2 });
      else duras.push(enPantalla(cajaDeCuerpo(g, xDe(d, i, t), zDe(d, i, t))));
    }
    return { duras, centro: { x: palo.x + palo.w / 2, y: palo.y + palo.h * 0.2 } };
  },
});

export const guajojoPixi = crearJuego<Datos, Escena>(definicion());

/** El mismo juego con el 3D debajo: lo lanza `src/games/tres/guajojo-3d.ts`. */
const anfitrion3D: Anfitrion = { ...anfitrionTinkazo, montar: (baliza, listo, alSaltar, o) => mountPixi(baliza, listo, alSaltar, { music: o.musica, transparente: true }) };
export const guajojoPixi3D = (tres: Montaje3D<EntradaGuajojo>): Lanzador => crearJuego<Datos, Escena>(definicion(tres), anfitrion3D);

/* --------------------------------------------------------------- el palo seco */
function dibujarPalo(e: Escena, g: Geo): void {
  const caja = cajaDelPalo(g);
  const cx = caja.x + caja.w / 2;
  const base = caja.y + caja.h - g.alto * 0.04;
  const alto = base - caja.y;
  const ancho = caja.w;
  const corteza = 0x5b4a3c, sombra = 0x3a2e26, claro = 0x8a7660;
  const gr = e.palo.clear();
  // El tronco, más ancho abajo, y la punta rota arriba: de día es un palo.
  gr.poly([
    cx - ancho * 0.3, base, cx - ancho * 0.23, base - alto * 0.5, cx - ancho * 0.19, base - alto * 0.82, cx - ancho * 0.15, base - alto * 0.95, cx - ancho * 0.1, caja.y + alto * 0.03,
    cx - ancho * 0.02, caja.y + alto * 0.012, cx + ancho * 0.05, caja.y + alto * 0.06, cx + ancho * 0.13, base - alto * 0.93, cx + ancho * 0.2, base - alto * 0.8, cx + ancho * 0.24, base - alto * 0.5, cx + ancho * 0.32, base,
  ]).fill(corteza).stroke({ width: Math.max(1.5, ancho * 0.03), color: INK, join: "round" });
  // La veta de la madera seca y el jaspeado del plumaje: se parecen.
  for (let i = 0; i < 9; i++) {
    const x = cx - ancho * 0.2 + ancho * 0.4 * ((i * 0.37) % 1);
    const y0 = caja.y + alto * (0.08 + 0.7 * ((i * 0.53) % 1));
    gr.moveTo(x, y0).lineTo(x + ancho * 0.02 * (i % 2 ? 1 : -1), y0 + alto * 0.1).stroke({ width: Math.max(1, ancho * 0.015), color: i % 3 ? sombra : claro, alpha: 0.7 });
  }
  // Una rama muerta que sale del costado.
  gr.moveTo(cx + ancho * 0.22, base - alto * 0.5).lineTo(cx + ancho * 0.42, base - alto * 0.5).lineTo(cx + ancho * 0.55, base - alto * 0.42)
    .stroke({ width: Math.max(2, ancho * 0.04), color: corteza, cap: "round" });
  // La cara plana del ave, sobre la punta.
  gr.ellipse(cx, caja.y + alto * 0.2, ancho * 0.2, alto * 0.14).fill({ color: claro, alpha: 0.16 });
}

/** Los ojos del guajojó: dos discos amarillos que se abren, con su pupila que sigue la mirada. El brillo va aparte, sumando luz. */
function dibujarOjos(e: Escena, g: Geo, abierto: number, mira: number): void {
  const caja = cajaDelPalo(g);
  const cx = caja.x + caja.w / 2;
  const ey = caja.y + caja.h * 0.2;
  const r = caja.w * 0.105;
  const sep = caja.w * 0.19;
  const gr = e.ojos.clear();
  for (const lado of [-1, 1]) {
    const x = cx + lado * sep;
    if (abierto < 0.04) {
      // Cerrados: una rendija oscura, como la grieta del palo.
      gr.moveTo(x - r * 0.8, ey).lineTo(x + r * 0.8, ey).stroke({ width: Math.max(1.5, r * 0.22), color: 0x2a2018, alpha: 0.9 });
      continue;
    }
    gr.ellipse(x, ey, r * 1.1, r * (0.12 + 0.98 * abierto)).fill(0xffd23a).stroke({ width: Math.max(1.5, r * 0.12), color: 0x3a2a08 });
    gr.ellipse(x + Math.max(-1, Math.min(1, mira)) * r * 0.3, ey, r * 0.38, r * (0.1 + 0.38 * abierto)).fill(0x120c06);
  }
  // El resplandor de los ojos.
  if (abierto >= 0.04) {
    for (const lado of [-1, 1]) {
      const x = cx + lado * sep;
      e.haz.circle(x, ey, r * 3.1).fill({ color: 0xffd23a, alpha: 0.1 * abierto }).circle(x, ey, r * 1.9).fill({ color: 0xffd23a, alpha: 0.16 * abierto });
    }
  }
}

/** La zeta que le queda pegada al nombre de quien se durmió, en la esquina de una ficha de ese tamaño. */
function zeta(ancho: number, alto: number): Graphics {
  const r = alto * 0.34, m = r * 0.42;
  const g = new Graphics().circle(0, 0, r).fill(0x2a2f6b).stroke({ width: r * 0.16, color: 0xffffff });
  g.moveTo(-m, -m).lineTo(m, -m).lineTo(-m, m).lineTo(m, m).stroke({ width: r * 0.26, color: 0xffffff, join: "round", cap: "round" });
  g.position.set(ancho - r * 0.5, -alto * 0.08);
  return g;
}

/** La cabeza del ave en la pantalla del 3D: ahí no va ningún nombre ni ninguna palabra. */
function cajaDelAve(e: Escena): Caja | null {
  const q = e.v3?.pantallaDe(ID_AVE);
  return q ? cajaDeCabezaDelAve(q) : null;
}

/** Con hasta cuánta gente el nombre de quien se durmió se queda a la vista toda la noche, y hasta cuánta se mira a quién tapa el de quien sale. */
const SE_QUEDA_EL_NOMBRE = 6, SE_CUIDAN = 64;

/** Hasta cuántas personas se cuida que ningún nombre le tape la cara a nadie. Con más, las caras son muy chicas. */
const CON_CARA = 24;

/** Los nombres: la lista de a ocho, los que siguen en el canto, y el de quien se acaba de dormir, pegado a donde pasó. */
function nombres(k: Kit, d: Datos, e: Escena, g: Geo, t: number, fase: string, ciclo: Ciclo | null, enPie: number[]): void {
  const { S } = k;
  const p = k.pantalla();
  const sobreLaCabeza = (i: number): { x: number; y: number } | null => {
    // Con el 3D, la cabeza cae donde la dibujó la cámara de three.js (que mira lo mismo que el director).
    if (e.v3) return e.v3.pantallaDe(i);
    const q = proyectar(g, xDe(d, i, t), zDe(d, i, t));
    return k.cam.toScreen(q.x, q.y - g.cuerpo * q.s * 1.12, p.w, p.h);
  };
  const dondeSuNombre = (i: number): { x: number; y: number } | null => (e.v3 ? e.v3.pantallaDe(cabezaDelNombre(i, !!ciclo?.ultimo)) : sobreLaCabeza(i));
  // Desde que se le clava la mirada: se sabe quién es antes de que pase, y no después.
  const recientes = new Set(quienesSalen(d, t, p.retrato));
  let quienes: number[] = [];
  /** Cuánto se corre cada nombre para no taparle la cara a otra persona, en píxeles. */
  const corre = new Map<number, { x: number; y: number }>();
  /** En la lista del principio y cuando amanece con varios premios, dónde va cada nombre, su color y si lleva una punta hasta su cabeza. */
  const anotados = new Map<number, { x: number; y: number; color: number; punta: boolean; corto?: boolean | undefined }>();
  // Ningún nombre tapa la cara del ave ni el contador.
  const esquina = filaDeMarcas(p), reserva = reservaDeMarcas(k.nombres.length, S.u(), p.w, esquina?.ancho, esquina?.filas);
  // El contador lleva el total («QUEDAN  18 DE 18») y debajo la fila de marcas: se reserva lo que miden de verdad, desde donde
  // el kit lo pone (`S.top() + 10u`, con su sombra), y no una altura de ojo.
  const contador = { x: 0, y: S.top() + MARCADOR.y * S.u(), width: MARCADOR.x * S.u() + Math.max(anchoMarcador(textoMarcador(k.txt("marcadorQuedan"), k.nombres.length, { de: k.txt("marcadorDe"), cuantos: k.nombres.length }), S.u()) + 5 * S.u(), reserva.ancho), height: medidasMarcador(S.u()).alto + 5 * S.u() + reserva.alto };
  const enEstaPantalla = (tope: number): Parameters<typeof listaDeLaNoche>[3] => ({ w: p.w, h: p.h, u: S.u(), tope, techo: S.top() + 2 * S.u(), piso: p.bottom - 3 * S.u(), contador: { x: contador.x, y: contador.y, w: contador.width, h: contador.height }, lados: S.lados(), cartel: S.placaCaja(d.enVela.length) });
  const mide = (i: number, corto = false): { w: number; h: number } => S.tagSize(k.nombres as string[], i, corto);
  if (fase === "llamada" || fase === "lista") {
    quienes = tandaDeLista(d, t);
    // Con poca gente se le ve la cara a cada una, y ningún nombre la tapa.
    const noche = e.v3 && d.n <= CON_CARA ? e.entrada3?.noche : null;
    if (noche && e.lista?.noche !== noche) e.lista = { noche, son: listaDeLaNoche(d, noche, mide, enEstaPantalla(0), e.lista?.son.reparto() ?? e.reparto) };
    if (noche) {
      const van = e.lista?.son.en(t)?.van;
      // Se arma de a poco desde antes de que empiece el juego. Si a un equipo flojo no le alcanzó, van sobre su cabeza, y nada se traba.
      e.lista?.son.adelanta();
      quienes = van?.map((q) => q.i) ?? [...(e.lista?.son.leToca(t) ?? quienes)];
      for (const { i, x, y, marca, punta, corto } of van ?? []) anotados.set(i, { x, y, color: MARCAS[marca % MARCAS.length]!, punta, corto });
    }
  }
  // Al amanecer, el nombre de quienes llegaron en vela: la sala no los mira a ciegas. Con el golpe, el de una sola persona ya está en el cartel.
  // Hasta el golpe van en el orden de la lista y no en el de los premios.
  else if (fase === "amanecer") quienes = k.coronado ? (d.enVela.length === 1 ? [] : d.enVela.slice(0, 10)) : [...d.enVela].sort((a, b) => a - b).slice(0, 10);
  else {
    // Hasta ocho de quienes siguen en vela, por turnos: primero quien hace más que no ve el suyo.
    const tope = ciclo?.ultimo ? 2 : p.retrato ? 5 : 8;
    const turno = Math.floor(t / DURA_TURNO);
    // Con hasta 24 personas se les ve la cara a todas: en cada turno van los nombres que no tapan a nadie, y a todas les toca.
    const noche = e.v3 && d.n <= CON_CARA && !ciclo?.ultimo ? e.entrada3?.noche : null;
    if (!noche) {
      if (e.deMuchos?.tope !== tope) e.deMuchos = { tope, en: turnosDeMuchos(d, tope) };
      quienes = e.deMuchos.en(t).filter((i) => enPie.includes(i) && !recientes.has(i));
    }
    if (noche) {
      if (e.turnos?.noche !== noche) e.turnos = { noche, son: turnosDeLaNoche(d, noche, mide, enEstaPantalla(tope)) };
      const van = e.turnos.son.en(turno).filter((q) => enPie.includes(q.i));
      for (const q of van) corre.set(q.i, { x: q.corre, y: q.baja });
      quienes = van.map((q) => q.i);
    }
    // Mientras a alguien se le apaga la vela, el nombre que se lee es el suyo: el de los demás tapaba a quien se estaba durmiendo.
    if (salidaEn(d, t, callanTras(d.n))) quienes = [];
    // En el último silencio, el de quien sigue en vela no se va: si no, el único nombre a la vista era el de quien se dormía, y parecía la ganadora.
    if (ciclo?.ultimo) quienes = enPie.slice(0, 8);
  }
  // Cuando amanece con varios premios, cada nombre tiene su lugar, que se busca desde el último silencio.
  const alba = e.v3 && d.enVela.length > POCOS_PREMIOS && (fase === "amanecer" || ciclo?.ultimo) ? e.entrada3?.noche : null;
  if (alba) {
    if (e.delAlba?.noche !== alba) e.delAlba = { noche: alba, son: nombresDelAmanecer(d, alba, mide, enEstaPantalla(0)) };
    e.delAlba.son.adelanta();
  }
  if (alba && fase === "amanecer") {
    const son = e.delAlba?.son, van = son?.en(t) ?? null;
    // Con el golpe, la persona del primer premio salta a la hoja del medio: ahí la espera su nombre. Si todavía no se sabe dónde, va sobre su cabeza.
    const salta = k.coronado ? d.ganador : -1, medio = van && k.coronado ? son?.delMedio() : null;
    const conElGolpe = van && k.coronado ? (son?.primeros() ?? []) : [];
    quienes = quienesAlAmanecer(quienes, van, k.coronado ? [...d.enVela.slice(0, PRIMEROS), ...conElGolpe.map((q) => q.i)] : [], van ? son?.faltan() : []);
    for (const { i, x, y, marca, punta, corto } of [...(van ?? []), ...conElGolpe, ...(van && k.coronado ? (son?.mudan() ?? []) : [])]) if (i !== salta) anotados.set(i, { x, y, color: MARCAS[marca % MARCAS.length]!, punta, corto });
    if (medio) anotados.set(salta, { ...medio, color: MARCAS[medio.marca % MARCAS.length]! });
    // Los que quedarían debajo del cartel se van con el golpe: el cartel los nombra o no les quedó otro lugar.
    if (van && k.coronado) for (const i of son?.seVan() ?? []) {
      anotados.delete(i);
      quienes = quienes.filter((j) => j !== i);
    }
  }
  const palo = cajaDelPalo(g), ave = cajaDelAve(e);
  const zc = k.cam.toScreen(1, 0, p.w, p.h).x - k.cam.toScreen(0, 0, p.w, p.h).x;
  const pa = k.cam.toScreen(palo.x, palo.y, p.w, p.h);
  const evitar = [
    ave ? { x: ave.x, y: ave.y, width: elAveSeTapa(fase, k.coronado) ? ave.w : 0, height: ave.h } : { x: pa.x, y: pa.y, width: palo.w * zc, height: palo.h * zc * 0.55 },
    contador,
    // El nombre que no tiene su lugar elegido no se pone encima de los que sí.
    ...(alba && quienes.some((i) => !anotados.has(i)) ? [...anotados].map(([i, { x, y, corto }]) => { const { w, h } = mide(i, corto); return { x: x - w / 2, y: y - h, width: w, height: h }; }) : []),
  ];
  // Quien sale: su nombre grande, con una punta que va a su persona y su color. Se elige una vez dónde van todos y ahí se quedan.
  for (const c of e.chips.values()) c.visible = false;
  e.puntas.clear();
  const puestos: Caja[] = [], margen = 8 * p.k, { izq, der } = S.lados(), zona = { x0: margen + izq, y0: S.top() + 4 * p.k, x1: p.w - margen - der, y1: p.bottom };
  const vedas: Caja[] = evitar.map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
  const enLaPantalla = (i: number): { i: number; x: number; y: number; alto: number } | null => {
    const q = sobreLaCabeza(i);
    return q && { i, x: q.x, y: q.y, alto: "alto" in q ? (q.alto as number) : g.cuerpo * 0.5 };
  };
  /** Donde estaba de pie: ahí se ancla su nombre. Con su cabeza se iba encima de otra persona justo cuando se desplomaba. */
  const dePie = (q: NonNullable<ReturnType<typeof enLaPantalla>>): typeof q => {
    const a = e.v3?.pantallaDe(DE_PIE - q.i);
    return a ? { i: q.i, x: a.x, y: a.y, alto: a.alto } : q;
  };
  // En el último silencio también está el de quien sigue en vela, al lado: entran los dos.
  const juntas = recientes.size > 1 || !!ciclo?.ultimo;
  const fichaDe = (i: number, marca: number): Container => {
    let c = e.chips.get(i);
    if (!c) {
      // De a varias en un celular van un poco más chicas: así entran cerca de su persona.
      c = S.chip(e.cortos[i] ?? "", juntas && p.retrato ? 1.05 : 1.25, k.nombres[i] ?? "");
      const { width: w, height: h } = c, b = 3 * p.k;
      c.addChildAt(new Graphics().roundRect(-b, -b, w + 2 * b, h + 2 * b, 8 * p.k).fill(marca).stroke({ width: 1.5 * p.k, color: INK }), 0);
      c.addChild(zeta(w, h));
      // Su lugar lo decide esto y no la guardia del estadio, que lo corría de un cuadro al otro.
      c.label = NOMBRE_PUESTO;
      e.chips.set(i, c);
      e.capaChips.addChild(c);
    }
    return c;
  };
  const salen = [...recientes].flatMap((i, j) => {
    const q = enLaPantalla(i), marca = e.sitios.get(i)?.marca ?? MARCAS[j % MARCAS.length]!;
    return q ? [{ ...q, ancla: dePie(q), marca, c: fichaDe(i, marca) }] : [];
  });
  if (salen.some((q) => !e.sitios.has(q.i))) {
    const gente = e.v3 && d.n <= SE_CUIDAN ? Array.from({ length: d.n }, (_, i) => enLaPantalla(i)).filter((q) => q !== null).map((q) => (t < (d.sienta[q.i] as number) ? q : { ...q, acostada: cuerpoAcostado(dePie(q)) })) : [];
    // Los nombres de quienes ya duermen tampoco se tapan.
    const dormidos = [...e.duermen].flatMap(([i, q]): Caja[] => {
      const c = e.chips.get(i), w = q.asoma.ve > 0 ? enLaPantalla(i) : null;
      return c && w ? [{ x: w.x + q.x, y: w.y + q.y, w: c.width, h: c.height }] : [];
    });
    for (const q of salen) q.c.scale.set(1);
    const siguen = ciclo?.ultimo ? enPie.slice(0, 8).flatMap((i) => { const q = dondeSuNombre(i); return q ? [cajaDelNombre(q, e.cortos[i] ?? "", S.u(), zona)] : []; }) : [];
    ubicarFichas(salen.map((q): Dueno => ({ ...q.ancla, w: q.c.width, h: q.c.height })), gente, [...vedas, ...siguen, ...dormidos], zona).forEach((r, j) => {
      const q = salen[j]!;
      e.sitios.set(q.i, { x: r.x - q.ancla.x, y: r.y - q.ancla.y, marca: q.marca });
    });
  }
  const queda = d.n <= SE_QUEDA_EL_NOMBRE && !!e.v3;
  /** La punta que va de una ficha a su persona, con la base adentro de la ficha. */
  const punta = (caja: Caja, [x0, y0, x1, y1]: ReturnType<typeof puntaDe>, color: number, alpha: number): void => {
    const base = 7 * p.k, mete = 4 * p.k, deCostado = y0 > caja.y && y0 < caja.y + caja.h, x = x0 + (deCostado ? (x0 > caja.x ? -mete : mete) : 0), y = y0 + (deCostado ? 0 : y0 > caja.y ? -mete : mete);
    e.puntas.poly(deCostado ? [x, y - base, x, y + base, x1, y1] : [x - base, y, x + base, y, x1, y1]).fill({ color, alpha }).stroke({ width: 1.5 * p.k, color: INK, alpha, join: "round" });
  };
  const deQuienesSalen: DeQuienSale[] = [];
  for (const q of salen) {
    const { c } = q, dt = t - (d.sienta[q.i] as number), sitio = e.sitios.get(q.i)!, z = c.children[c.children.length - 1]!;
    // Cuando se le apaga la vela, su nombre se apaga con ella y le queda una zeta.
    c.tint = mezcla(0xffffff, 0x8492d6, suave(dt / 0.25));
    z.visible = false;
    c.scale.set(1);
    const w = c.width, h = c.height;
    const caja: Caja = { x: Math.max(zona.x0, Math.min(zona.x1 - w, q.ancla.x + sitio.x)), y: Math.max(zona.y0, Math.min(zona.y1 - h, q.ancla.y + sitio.y)), w, h };
    puestos.push(caja);
    c.visible = true;
    c.alpha = 1 - suave((dt - (T_NOMBRE - 0.3)) / 0.3);
    const va = puntaDe(caja, q);
    deQuienesSalen.push({ caja, va });
    punta(caja, va, mezcla(q.marca, APAGADA, suave(dt / 0.25)), c.alpha);
    z.visible = dt >= 0;
    z.scale.set(1 + 0.6 * (1 - suave(dt / 0.35)));
    // La ficha está anclada por la izquierda al medio.
    c.position.set(caja.x, caja.y + h / 2);
  }
  // Con poca gente el nombre de quien duerme se queda con quien duerme, apagado y chico, hasta que amanece: donde no tape a nadie que siga
  // ni parezca de otra persona que duerme al lado.
  // Cuando amanece, o si alguien le salta por delante, se va de a poco.
  if (queda) {
    const deNoche = fase !== "amanecer", enVela = enPie.map(enLaPantalla).filter((q) => q !== null), acostadas = d.sienta.map((ts, i) => {
      const q = t >= ts ? enLaPantalla(i) : null;
      return q && cuerpoAcostado(dePie(q));
    });
    d.sienta.forEach((ts, i) => {
      const q = t >= ts && !recientes.has(i) ? enLaPantalla(i) : null, cuerpo = acostadas[i];
      if (!q || !cuerpo) return;
      const antes = e.duermen.get(i);
      if (!antes && !deNoche) return;
      const c = fichaDe(i, e.sitios.get(i)?.marca ?? MARCAS[0]), z = c.children[c.children.length - 1]!;
      z.visible = false;
      c.scale.set(0.8);
      const va = deNoche ? fichaDeQuienDuerme({ cuerpo, w: c.width, h: c.height }, enVela, [...vedas, ...puestos], zona, antes?.lugar, acostadas.filter((o, j) => o !== null && j !== i) as Caja[]) : null, asoma = asomar(antes?.asoma, va !== null, t), estaba = antes && antes.asoma.ve > 0 ? antes : null;
      if (!va && !estaba) {
        if (antes) e.duermen.set(i, { ...antes, asoma });
        return;
      }
      // Si se muda, va hasta ahí sin saltar. Si se quedó sin lugar, se apaga donde estaba.
      const pasa = antes ? t - antes.asoma.t : -1, f = estaba && pasa >= 0 && pasa < 0.5 ? 1 - Math.exp(-10 * pasa) : 1, x = va ? va.caja.x - q.x : estaba!.x, y = va ? va.caja.y - q.y : estaba!.y;
      const quedo = { lugar: va?.lugar ?? estaba!.lugar, x: estaba ? lerp(estaba.x, x, f) : x, y: estaba ? lerp(estaba.y, y, f) : y, asoma };
      e.duermen.set(i, quedo);
      const caja: Caja = { x: q.x + quedo.x, y: q.y + quedo.y, w: c.width, h: c.height };
      if (va) puestos.push(caja);
      c.tint = 0x8492d6;
      c.alpha = suave(asoma.ve);
      c.visible = z.visible = true;
      z.scale.set(1);
      punta(caja, puntaDeQuienDuerme(caja, cuerpo), APAGADA, c.alpha);
      c.position.set(caja.x, caja.y + caja.h / 2);
    });
  }
  // Las etiquetas de quienes siguen esquivan las de quienes duermen. Si no hay ninguna, la guardia del estadio alcanza para separarlas.
  if (quienes.length) for (const o of puestos) evitar.push({ x: o.x, y: o.y, width: o.w, height: o.h });
  // Al empezar a amanecer todavía se lee el de quien se acaba de dormir: los nombres que lo taparían esperan a que se vaya.
  if (alba && deQuienesSalen.length) quienes = quienes.filter((i) => {
    const suyo = anotados.get(i), q = suyo?.punta ? e.v3!.pantallaDe(DE_PIE - i) : null;
    if (!suyo) return true;
    const { w, h } = mide(i, suyo.corto), caja = { x: suyo.x - w / 2, y: suyo.y - h, w, h };
    return !tapaAQuienSale(caja, q && puntaDe(caja, q), deQuienesSalen);
  });
  S.tags(k.nombres as string[], quienes, (i) => {
    const alMedio = k.coronado && i === d.ganador, suyo = anotados.get(i), q = suyo && fase === "amanecer" && !alMedio ? e.v3!.pantallaDe(DE_PIE - i) : dondeSuNombre(i), c = corre.get(i);
    if (q && suyo) {
      const { x, y, color, corto = false } = suyo;
      return { x, y, color, corto, punta: (caja: Caja) => {
        // Mientras la cámara llega, su persona se corre un poco: si se separó, también lleva punta.
        const va = puntaDe(caja, { ...q, alto: "alto" in q ? (q.alto as number) : 0 });
        // La del primer premio lo sigue mientras salta a la hoja del medio, y ahí se va.
        return suyo.punta || (seSepara(va, S.u()) && (!alMedio || va[3] > va[1])) ? va : null;
      } };
    }
    return q && c ? { x: q.x + c.x, y: q.y + c.y } : q;
  }, evitar);
}
