import { buscaLugarFicha, type CajaF } from "./carrera-fichas";

/**
 * Dónde va cada ficha de nombre de la carrera en 3D, puro (sin Pixi ni three.js): en cada cuadro recibe dónde cae la cabeza de cada
 * llama en la pantalla y devuelve dónde se dibuja su ficha y con cuánta transparencia.
 *
 * La regla: **lo que se compara es lo que se dibuja**. Antes se elegía un lugar libre para cada ficha y la ficha se iba deslizando
 * hacia él, y en el camino pasaba por encima de otra (o la otra por encima de ella) sin que nadie lo mirara. Acá cada ficha sale de
 * donde quedó dibujada en el cuadro anterior y solo llega a un lugar que ya se comprobó contra las que se dibujan en este mismo cuadro:
 *
 * - se ubican de la que más manda a la que menos (`peso`), y la que va adelante (`firme`) va primero y no se calla por ninguna otra;
 * - la ficha viaja con su llama y vuelve de a poco a su lugar, encima de la cabeza, cuando está libre;
 * - si otra se le acerca, se corre lo justo para no tocarla, a una velocidad con tope: nunca salta. Se mira un instante adelante
 *   (`AVISO`), así se empieza a correr antes de que se toquen;
 * - si no hay para dónde correrse, se apaga antes de que se toquen, y vuelve cuando su lugar lleva un rato libre (`DESCANSO`): no titila;
 * - si no entran todas, se ven menos y enteras.
 *
 * No sabe quién va a ganar: ningún dato de la entrada lo dice. Quien llama arma los pesos con lo que se ve en la pista.
 */

export const FICHA3D = {
  /** La separación mínima entre dos fichas, en altos de ficha. */
  aire: 0.1,
  /** Cuánto se mira adelante para correrse a tiempo, en segundos. */
  aviso: 0.16,
  /** Lo mismo para aparecer: el lugar tiene que seguir libre este rato. */
  avisoAparece: 0.45,
  /** Lo más rápido que se corre una ficha para dejar pasar a otra, en altos de ficha por segundo. */
  empuje: 11,
  /** Un lugar al que no se llega en este rato, a esa velocidad, ya no sirve para correrse. */
  alcanza: 0.2,
  /** Lo más rápido que vuelve a su lugar, en altos de ficha por segundo. */
  vuelta: 3.2,
  /** Cuánto tarda en apagarse y en encenderse, en segundos. */
  apaga: 0.12,
  enciende: 0.18,
  /** Cuánto queda callada una ficha que se apagó por falta de lugar. */
  descanso: 0.6,
  /** Un lugar nuevo tiene que quedar más cerca de la cabeza que el de ahora por esto, en altos de ficha: si no, la ficha no se muda. */
  mejora: 0.75,
  /** Más tiempo que esto entre dos cuadros (o ir para atrás) es un corte. */
  corte: 0.25,
  /** Cuántos renglones y cuántos medios anchos se puede alejar de su lugar. */
  renglones: 4,
  lados: 2,
} as const;

export interface FichaPedida {
  persona: number;
  /** La cabeza de su llama en la pantalla. */
  x: number;
  y: number;
  /** El alto de la llama en la pantalla. */
  alto: number;
  /** El tamaño de la ficha dibujada y lo que asoma el rótulo a la izquierda, en píxeles. */
  w: number;
  h: number;
  izq: number;
  /** Quién manda: la de más peso se ubica primero. */
  peso: number;
  /** La que va adelante: solo se corre por lo que no es una ficha (un letrero, el cartel) y no se calla por falta de lugar. */
  firme: boolean;
  /** Si tiene que verse. */
  quiere: boolean;
  /** Si no se ve, se va en el acto y no con el fundido (los turnos de la largada). */
  deGolpe?: boolean;
  /** Dónde va el centro de la ficha respecto de la cabeza, si no es encima (al costado, en el cierre apaisado). */
  casa?: { dx: number; dy: number };
  /** Cuántos renglones se puede alejar de su lugar, si son menos que `FICHA3D.renglones`. */
  renglones?: number;
  /** Cajas que solo ella tiene que esquivar (el cuerpo de su propia llama en el cierre). */
  evita?: readonly CajaF[];
}

/** Algo que ninguna ficha tapa: un letrero, la tarjeta, el cartel. `clave` lo reconoce de un cuadro al otro, para saber hacia dónde va. */
export interface Fija extends CajaF {
  clave: string;
  /** No se mira hacia dónde va: solo dónde está (lo que entra creciendo, como el cartel). */
  quieta?: boolean;
  /** Lo que se le deja alrededor, en altos de ficha. */
  mx?: number;
  my?: number;
}

export interface CuadroFichas {
  t: number;
  /** La cámara cortó: las fichas se ubican de cero. */
  corte: boolean;
  /** Lo que se ve de la pantalla. */
  lim: CajaF;
  /** Cuánto se separa la ficha de la cabeza, en píxeles. */
  sobre: number;
  fichas: readonly FichaPedida[];
  fijas: readonly Fija[];
}

export interface FichaPuesta {
  x: number;
  y: number;
  alfa: number;
}

/** Cuánto tiene que sostener la punta una llama para que su ficha pase a mandar, en segundos. */
export const SOSTIENE = 0.25;

/**
 * Quién va adelante, para las fichas: la primera por el hocico, cuando lleva la punta `SOSTIENE` segundos (o cuando la de antes ya no corre). En un cabeza a cabeza la
 * punta cambia varias veces por segundo, y sin esto los nombres se empujarían uno al otro en cada cambio.
 */
export function seguirPrimera(): (t: number, fichas: readonly { persona: number; nariz: number; corre: boolean }[]) => number {
  let actual = -1, otra = -1, desde = 0;
  return (t, fichas) => {
    const p = primeraPorNariz(fichas);
    if (p !== otra || t < desde) {
      otra = p;
      desde = t;
    }
    if (t - desde >= SOSTIENE || !fichas.some((f) => f.persona === actual && f.corre)) actual = p;
    return actual;
  };
}

/** El peso de la ficha que manda sobre todas: la amarilla y, desde que cruza, la dorada de quien ganó. */
export const PESO_MANDA = 3e6;
/** El de la que va primera por el hocico cuando la amarilla (que no cambia con cada cabezazo) todavía la lleva otra, o nadie. */
const PESO_PRIMERA = 2.8e6;
/** El de la que lleva la marca de aviso: el relator la está nombrando. */
export const PESO_MARCADA = 2.5e6;
/** El de quien se queda en el camino, mientras se la señala: su nombre va pegado a su llama y las demás le hacen lugar. */
export const PESO_SALE = 3.2e6;
/** Cuánto manda una ficha, por lo que se ve en la pista: la de quien se queda, la amarilla (o la dorada, después del cruce), la que lleva la marca, la que se acaba de echar y el resto. */
export const pesoDeFicha = (o: { amarilla: boolean; dorada: boolean; marcada: boolean; reciente: boolean; sale?: boolean }): number =>
  o.sale ? PESO_SALE : o.amarilla || o.dorada ? PESO_MANDA : o.marcada ? PESO_MARCADA : o.reciente ? 2e6 : 1e6;
/**
 * Lo mismo con el orden de la pista: entre las que mandan igual, primero la que va más adelante (`nariz`, dónde va su hocico, en anchos de pantalla desde la salida).
 * `primera` es la que va adelante en la pista (`seguirPrimera`), o -1.
 */
export const mandoDeFicha = (f: { persona: number; peso: number }, nariz: number, primera: number): { peso: number; firme: boolean } => ({
  peso: (f.persona === primera ? Math.max(f.peso, PESO_PRIMERA) : f.peso) + nariz,
  firme: f.persona === primera || f.peso === PESO_MANDA,
});

/** La que va primera por el hocico entre las que siguen en pie, o -1. Con dos justo iguales, la de menor número: no depende de quién gane. */
export function primeraPorNariz(fichas: readonly { persona: number; nariz: number; corre: boolean }[]): number {
  let mejor: { persona: number; nariz: number } | null = null;
  for (const f of fichas) if (f.corre && (!mejor || f.nariz > mejor.nariz || (f.nariz === mejor.nariz && f.persona < mejor.persona))) mejor = f;
  return mejor?.persona ?? -1;
}

/**
 * Dónde va el nombre de quien gana en el cierre: encima de su llama, o al costado si entre el cartel y el piso no entran los dos (el celular apaisado). `banda` es el alto
 * libre entre el cartel y el piso, `alto` lo que mide la llama en el festejo y `w, h` el tamaño de la ficha, en píxeles; `ancho` es el de la pantalla.
 */
export function nombreAlCostado(o: { banda: number; alto: number; w: number; h: number; ancho: number }): boolean {
  return o.banda - o.h < 0.85 * o.alto && o.ancho / 2 > o.w + 0.65 * o.alto;
}

/**
 * En el golpe, con la pantalla más ancha que alta, el nombre de quien gana espera `rampa` segundos a que la cámara deje su llama debajo del cartel. Se va en el acto,
 * con el destello, y no con el fundido: apagándose a la par de la espera no siempre llegaba a apagarse, y se quedaba donde había caído en el primer cuadro (debajo de
 * su llama, tapándole las patas).
 */
export function esperaAlCartel(o: { golpeEn: number | null; t: number; rampa: number; retrato: boolean }): { quiere: boolean; deGolpe: boolean } {
  const espera = !o.retrato && o.golpeEn !== null && o.t >= o.golpeEn && o.t - o.golpeEn < o.rampa;
  return { quiere: !espera, deGolpe: espera };
}

interface Estado {
  /** Lo que el centro de la ficha está corrido de la cabeza de su llama. */
  ox: number;
  oy: number;
  alfa: number;
  /** Se está apagando por falta de lugar: sigue hasta apagarse. */
  sale: boolean;
  /** La hora en que se apagó. */
  callada: number;
  /** La cabeza en el cuadro anterior. */
  x: number;
  y: number;
  /** Dónde se dibujó la ficha en el cuadro anterior y a qué velocidad va en la pantalla (la de su llama más lo que se corre). */
  fx: number;
  fy: number;
  vx: number;
  vy: number;
  /** El ancho con que se dibujó, con su rótulo. */
  ancho: number;
}

/** Una caja que hay que esquivar, con su velocidad en la pantalla y el aire que se le deja. */
interface Estorbo extends CajaF {
  vx: number;
  vy: number;
  ax: number;
  ay: number;
}

const corrida = (c: CajaF, dx: number, dy: number): CajaF => ({ x0: c.x0 + dx, y0: c.y0 + dy, x1: c.x1 + dx, y1: c.y1 + dy });
/** ¿Se tocan más de un píxel? */
const seTocan = (a: CajaF, b: CajaF): boolean => a.x0 < b.x1 - 1 && a.x1 > b.x0 + 1 && a.y0 < b.y1 - 1 && a.y1 > b.y0 + 1;
const encaja = (v: number, a: number, b: number): number => (b < a ? (a + b) / 2 : Math.max(a, Math.min(b, v)));

/** El estorbo con su aire y con lo que barre en `aviso` segundos visto desde una ficha que va a `vx, vy`. */
function barrido(e: Estorbo, vx: number, vy: number, aviso: number): CajaF {
  const dx = (e.vx - vx) * aviso, dy = (e.vy - vy) * aviso;
  return { x0: e.x0 - e.ax + Math.min(0, dx), x1: e.x1 + e.ax + Math.max(0, dx), y0: e.y0 - e.ay + Math.min(0, dy), y1: e.y1 + e.ay + Math.max(0, dy) };
}

const choca = (c: CajaF, cs: readonly CajaF[]): boolean => cs.some((b) => c.x0 < b.x1 && c.x1 > b.x0 && c.y0 < b.y1 && c.y1 > b.y0);

/** El lugar libre más cercano a `c`, pegado al borde de algo que estorba, o null. Se mira lo que choca y sus esquinas. */
function corrimiento(c: CajaF, cs: readonly CajaF[], vale: (dx: number, dy: number) => boolean): { dx: number; dy: number } | null {
  const xs = [0], ys = [0];
  // Lo que choca, y lo que choca al correrse por lo primero: dos vueltas alcanzan para salir de entre dos vecinas.
  const w = c.x1 - c.x0, h = c.y1 - c.y0;
  const cerca = { x0: c.x0 - w, x1: c.x1 + w, y0: c.y0 - 2 * h, y1: c.y1 + 2 * h };
  for (const b of cs) {
    if (!(cerca.x0 < b.x1 && cerca.x1 > b.x0 && cerca.y0 < b.y1 && cerca.y1 > b.y0)) continue;
    xs.push(b.x0 - c.x1, b.x1 - c.x0);
    ys.push(b.y0 - c.y1, b.y1 - c.y0);
  }
  const cand: { dx: number; dy: number; d: number }[] = [];
  for (const dx of xs) cand.push({ dx, dy: 0, d: Math.abs(dx) });
  for (const dy of ys) cand.push({ dx: 0, dy, d: Math.abs(dy) });
  if (xs.length < 14) for (const dx of xs) for (const dy of ys) cand.push({ dx, dy, d: Math.hypot(dx, dy) });
  cand.sort((a, b) => a.d - b.d);
  for (const k of cand) if (vale(k.dx, k.dy) && !choca(corrida(c, k.dx, k.dy), cs)) return { dx: k.dx, dy: k.dy };
  return null;
}

/** Las fichas de una carrera en 3D: guarda dónde quedó dibujada cada una. */
export function crearFichas3D() {
  const estados = new Map<number, Estado>();
  let tPrev = -Infinity;
  let fijasPrev = new Map<string, CajaF>();

  function cuadro(e: CuadroFichas): Map<number, FichaPuesta> {
    const dtBruto = e.t - tPrev;
    const corte = e.corte || !(dtBruto >= 0) || dtBruto > FICHA3D.corte;
    const dt = corte ? 0 : dtBruto;
    tPrev = e.t;
    if (corte) estados.clear();
    const velocidad = (a: number, b: number): number => (dt > 0 ? (a - b) / dt : 0);

    const fijas: { f: Fija; vx: number; vy: number }[] = e.fijas.map((f) => {
      const p = f.quieta ? undefined : fijasPrev.get(f.clave);
      return { f, vx: p && !corte ? velocidad(f.x0 + f.x1, p.x0 + p.x1) / 2 : 0, vy: p && !corte ? velocidad(f.y0 + f.y1, p.y0 + p.y1) / 2 : 0 };
    });
    fijasPrev = new Map(e.fijas.map((f) => [f.clave, f]));

    /** La velocidad de cada cabeza, y la caja que ninguna ficha ajena tapa. */
    const cabezas = e.fichas.map((f) => {
      const s = estados.get(f.persona);
      return { de: f.persona, vx: s ? velocidad(f.x, s.x) : 0, vy: s ? velocidad(f.y, s.y) : 0, x0: f.x - f.alto * 0.24, x1: f.x + f.alto * 0.24, y0: f.y - f.alto * 0.04, y1: f.y + f.alto * 0.27 };
    });
    const cabezaDe = new Map(cabezas.map((c) => [c.de, c]));

    const salida = new Map<number, FichaPuesta>();
    const puestas: (CajaF & { vx: number; vy: number })[] = [];
    // Las que se van se ubican al final: no corren a ninguna, y si una que se queda llega a tocarlas, ya no se dibujan.
    const orden = [...e.fichas].sort((a, b) => Number(b.quiere) - Number(a.quiere) || b.peso - a.peso || a.persona - b.persona);
    /** Dónde siguen, en este cuadro, las que ya estaban a la vista: una que aparece no cae encima de ninguna, mande quien mande. */
    const vistas = new Map<number, CajaF & { vx: number; vy: number }>();
    for (const f of e.fichas) {
      const s = estados.get(f.persona), c = cabezaDe.get(f.persona)!;
      if (s && s.alfa > 0) vistas.set(f.persona, { x0: f.x + s.ox - f.w / 2 - f.izq, x1: f.x + s.ox + f.w / 2, y0: f.y + s.oy - f.h / 2, y1: f.y + s.oy + f.h / 2, vx: s.vx, vy: s.vy });
    }
    /** El lugar que espera la que va adelante cuando está ocupado: las demás lo dejan libre y entonces aparece. */
    const reservas: (CajaF & { vx: number; vy: number })[] = [];
    for (const f of orden) {
      vistas.delete(f.persona);
      let s = estados.get(f.persona);
      const nueva = !s;
      if (!s) {
        s = { ox: 0, oy: 0, alfa: 0, sale: false, callada: -Infinity, x: f.x, y: f.y, fx: 0, fy: 0, vx: 0, vy: 0, ancho: f.w + f.izq };
        estados.set(f.persona, s);
      }
      const st = s;
      const cab = cabezaDe.get(f.persona)!;
      /** La ficha queda dibujada en `x, y`: es un estorbo para las que siguen. */
      const poner = (x: number, y: number): void => {
        const seguia = st.fx !== 0 || st.fy !== 0;
        st.vx = seguia ? velocidad(x, st.fx) : cab.vx;
        st.vy = seguia ? velocidad(y, st.fy) : cab.vy;
        st.fx = x;
        st.fy = y;
        st.ancho = f.w + f.izq;
        puestas.push({ ...caja(x, y), vx: st.vx, vy: st.vy });
        salida.set(f.persona, { x, y, alfa: st.alfa });
      };
      const callar = (): void => {
        st.alfa = 0;
        st.sale = false;
        st.callada = e.t;
        st.fx = st.fy = 0;
      };
      s.x = f.x;
      s.y = f.y;
      const { w, h } = f;
      const caja = (cx: number, cy: number): CajaF => ({ x0: cx - w / 2 - f.izq, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 });
      const dentroX = (cx: number): number => encaja(cx, e.lim.x0 + w / 2 + f.izq, e.lim.x1 - w / 2);
      const dentroY = (cy: number): number => encaja(cy, e.lim.y0 + h / 2, e.lim.y1 - h / 2);
      const cabe = (c: CajaF): boolean => c.x0 >= e.lim.x0 - 0.5 && c.x1 <= e.lim.x1 + 0.5 && c.y0 >= e.lim.y0 - 0.5 && c.y1 <= e.lim.y1 + 0.5;

      if (!f.quiere) {
        s.sale = false;
        s.alfa = f.deGolpe || corte ? 0 : Math.max(0, s.alfa - dt / FICHA3D.apaga);
        if (s.alfa > 0) {
          const c = caja(dentroX(f.x + s.ox), dentroY(f.y + s.oy));
          if (puestas.some((b) => seTocan(c, b)) || fijas.some((b) => seTocan(c, b.f))) callar();
          else poner((c.x0 + f.izq + c.x1) / 2, (c.y0 + c.y1) / 2);
        } else callar();
        // No se fue por falta de lugar: cuando la vuelvan a pedir, aparece sin esperar.
        s.callada = -Infinity;
        continue;
      }

      // Lo que tiene que esquivar: las fichas ya puestas, los letreros y las cabezas (la suya también: la ficha no le tapa la cara).
      const aire = FICHA3D.aire * h;
      const estorbos: Estorbo[] = [
        ...[...puestas, ...reservas].map((b) => ({ ...b, ax: aire, ay: aire })),
        ...fijas.map((b) => ({ x0: b.f.x0, x1: b.f.x1, y0: b.f.y0, y1: b.f.y1, vx: b.vx, vy: b.vy, ax: (b.f.mx ?? FICHA3D.aire) * h, ay: (b.f.my ?? FICHA3D.aire) * h })),
        ...(f.evita ?? []).map((b) => ({ ...b, vx: cab.vx, vy: cab.vy, ax: 0, ay: 0 })),
      ];
      // La cara de su propia llama: ahí no se queda, pero puede pasar por encima si vuelve a su lugar (desde abajo no hay otro camino).
      const cara: CajaF = { x0: cab.x0, x1: cab.x1, y0: f.y, y1: cab.y1 };
      if (!f.firme) for (const c of cabezas) if (c.de !== f.persona) estorbos.push({ ...c, ax: 0, ay: 0 });
      const cerca = estorbos.map((b) => barrido(b, cab.vx, cab.vy, FICHA3D.aviso));

      // Su lugar: centrada encima de la cabeza, metida en la pantalla.
      const casa = { x: dentroX(f.x + (f.casa?.dx ?? 0)), y: dentroY(f.y + (f.casa?.dy ?? -e.sobre - h / 2)) };
      const paso = h * 1.08;
      /** El mejor lugar libre alrededor del suyo, con lo que estorba visto `aviso` segundos adelante. */
      const busca = (cs: readonly CajaF[]): { x: number; y: number } | null => {
        const c0 = caja(casa.x, casa.y);
        const l = buscaLugarFicha(
          (dx, dy) => choca(corrida(c0, dx, dy), cs),
          (dx, dy) => cabe(corrida(c0, dx, dy)),
          paso,
          w,
          f.renglones ?? FICHA3D.renglones,
          FICHA3D.lados,
        );
        return l ? { x: casa.x + l.dx, y: casa.y + l.dy } : null;
      };

      if (s.alfa <= 0) {
        s.sale = false;
        // Apagada: aparece donde haya lugar, y si se apagó por falta de lugar, recién después de un rato.
        if (!corte && !nueva && !f.firme && e.t - s.callada < FICHA3D.descanso) continue;
        const aviso = corte || f.firme ? 0 : FICHA3D.avisoAparece;
        const lejos = estorbos.map((b) => barrido(b, cab.vx, cab.vy, aviso));
        const ocupado = [...vistas.values()].map((b) => barrido({ ...b, ax: aire, ay: aire }, cab.vx, cab.vy, aviso));
        const l = busca([...lejos, ...ocupado, cara]);
        if (!l) {
          const espera = f.firme ? busca([...lejos, cara]) : null;
          if (espera) reservas.push({ ...caja(espera.x, espera.y), vx: cab.vx, vy: cab.vy });
          continue;
        }
        s.ox = l.x - f.x;
        s.oy = l.y - f.y;
        s.alfa = corte ? 1 : Math.min(1, dt / FICHA3D.enciende);
        if (s.alfa > 0) poner(l.x, l.y);
        continue;
      }

      // A la vista: sale de donde quedó, corrida con su llama.
      const toca = (c: CajaF): boolean => puestas.some((b) => seTocan(c, b)) || fijas.some((b) => seTocan(c, b.f));
      let x0 = dentroX(f.x + s.ox), y0 = dentroY(f.y + s.oy);
      // La ficha creció de golpe (pasó a ser la amarilla, o le salió la marca de aviso): se acomoda ella, en el acto y a lo más lo que
      // creció (y nunca más que un renglón), para no caer encima de sus vecinas.
      const crecio = w + f.izq - s.ancho;
      if (crecio > 2) {
        const c = caja(x0, y0);
        const m = corrimiento(c, [...estorbos, ...vistas.values()], (dx, dy) => cabe(corrida(c, dx, dy)));
        if (m && Math.hypot(m.dx, m.dy) <= Math.min(crecio, h)) {
          x0 += m.dx;
          y0 += m.dy;
        }
      }
      const aqui = caja(x0, y0);
      const libreAqui = !choca(aqui, cerca);
      let x = x0, y = y0;
      let lugar = libreAqui;
      // Vuelve hacia su lugar (o hacia uno mejor que el de ahora), si el camino está libre.
      const lejosDeCasa = Math.hypot(x0 - casa.x, y0 - casa.y);
      if (lejosDeCasa > 0.25) {
        const meta = busca([...cerca, cara]);
        if (meta) {
          const dm = Math.hypot(meta.x - casa.x, meta.y - casa.y);
          if (dm < 0.5 || dm < lejosDeCasa - FICHA3D.mejora * h || choca(aqui, [cara])) {
            const dx = meta.x - x0, dy = meta.y - y0, dist = Math.hypot(dx, dy);
            const anda = Math.min(dist, FICHA3D.vuelta * h * dt, dist * 6 * dt + 0.2);
            // Derecho a su lugar; si algo se cruza, primero sube o baja y después se corre de costado.
            const pasos = dist > 0 ? [[(dx / dist) * anda, (dy / dist) * anda], [0, Math.sign(dy) * Math.min(Math.abs(dy), anda)], [Math.sign(dx) * Math.min(Math.abs(dx), anda), 0]] as const : [];
            for (const [px, py] of pasos) {
              if ((px === 0 && py === 0) || choca(caja(x0 + px, y0 + py), cerca)) continue;
              x = x0 + px;
              y = y0 + py;
              lugar = true;
              break;
            }
          }
        }
      }
      if (!lugar) {
        // Algo se le viene encima: se corre lo justo, a lo más `empuje`.
        const tope = FICHA3D.empuje * h * dt;
        const alcance = { x: (FICHA3D.lados * w) / 2 + w / 2, y: (FICHA3D.renglones + 0.5) * paso };
        const vale = (dx: number, dy: number): boolean => cabe(corrida(aqui, dx, dy)) && Math.abs(x0 + dx - casa.x) <= alcance.x && Math.abs(y0 + dy - casa.y) <= alcance.y;
        const m = corrimiento(aqui, [...cerca, cara], vale) ?? corrimiento(aqui, cerca, vale);
        if (m) {
          const dist = Math.hypot(m.dx, m.dy), k = dist > tope ? tope / dist : 1;
          // Un lugar del otro lado de una vecina no sirve: para llegar habría que pasarle por encima.
          if (!toca(caja(x0 + m.dx * k, y0 + m.dy * k)) && dist <= FICHA3D.empuje * h * FICHA3D.alcanza) {
            x = x0 + m.dx * k;
            y = y0 + m.dy * k;
            lugar = true;
          }
        }
      }
      // Lo que se dibuja no toca nada, ni a mitad de camino.
      const real = caja(x, y);
      if (toca(real)) {
        callar();
        continue;
      }
      s.sale = !lugar && !f.firme;
      s.ox = x - f.x;
      s.oy = y - f.y;
      s.alfa = s.sale ? Math.max(0, s.alfa - dt / FICHA3D.apaga) : Math.min(1, s.alfa + dt / FICHA3D.enciende);
      if (s.alfa <= 0) callar();
      else poner(x, y);
    }
    const estan = new Set(e.fichas.map((f) => f.persona));
    for (const q of [...estados.keys()]) if (!estan.has(q)) estados.delete(q);
    return salida;
  }

  return { cuadro, olvidar: (): void => estados.clear() };
}

export type Fichas3D = ReturnType<typeof crearFichas3D>;
