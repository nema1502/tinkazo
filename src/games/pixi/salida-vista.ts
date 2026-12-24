import { CanvasSource, Container, Graphics, Sprite, Texture } from "pixi.js";
import { INK, YELLOW, type PixiStage } from "./stage";
import { hashDe } from "./kit/azar";
import type { Caja, Zona } from "./encuadre";
import { INTOCABLE, TIEMPOS, enViaje, lugarDelFarol, lugarDeLaFicha, momentoDe, pisa, terminaDe, type EnLaPantalla, type Sale } from "./salida";

/**
 * Dibuja cómo sale alguien (`salida.ts`): el haz de luz y la ficha grande de a quién le toca, el estallido del hecho, la luz que se va del
 * contador y el farolito que le queda encima para siempre. Va en la interfaz, arriba del 3D o del 2D del juego: cada quien está donde el juego
 * dice que se lo ve. Es la misma en el trompo, la piñata y el sapo, así quien la entendió en uno la entiende en los tres.
 */
export interface CuadroDeSalidas {
  /** La hora del juego. */
  t: number;
  /** Quienes ya salieron y a quienes ya les toca, en el orden en que salen. El juego no dice nadie antes de tiempo. */
  salen: readonly Sale[];
  /** Quiénes llevan ficha grande. */
  conFicha: ReadonlySet<number>;
  /** Dónde se ve a alguien. */
  donde(quien: number): EnLaPantalla | null;
  /** Dónde se ve su trompo o su ranita, si no la tiene encima. */
  suCosa?(quien: number): EnLaPantalla | null;
  /** De dónde sale la luz de quien salió en el lugar `orden` (desde 0), en la pantalla. */
  luz(orden: number): { x: number; y: number; d: number };
  zona: Zona;
  /** Lo que la ficha grande no tapa, y cuánto importa. */
  cuida: readonly (Caja & { peso: number })[];
  /** Lo que ningún farolito tapa: quien ganó, o quienes están adelante. Al acercarse, se apaga. */
  libre?: readonly Caja[];
}

export interface VistaDeSalidas {
  /** Pone todo en su lugar. Devuelve las fichas grandes que hay ahora: los nombres del juego no van encima, y el de esas personas no se repite. */
  cuadro(c: CuadroDeSalidas): ReadonlyMap<number, Caja>;
}

const enCss = (c: number, conBlanco = 0): string => {
  const m = (v: number): number => Math.round(v + (255 - v) * conBlanco);
  return `rgb(${m((c >> 16) & 255)},${m((c >> 8) & 255)},${m(c & 255)})`;
};

function pintar(w: number, h: number, dibuja: (x: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement("canvas"), x = c.getContext("2d");
  c.width = w;
  c.height = h;
  if (x) dibuja(x);
  return new Texture({ source: new CanvasSource({ resource: c, autoGenerateMipmaps: true, scaleMode: "linear" }) });
}

/** El haz: angosto arriba, ancho abajo y con los bordes blandos. */
const pintarHaz = (): Texture => pintar(64, 128, (x) => {
  for (let j = 0; j < 128; j++) {
    const v = j / 127, medio = 9 + 21 * v, g = x.createLinearGradient(32 - medio, 0, 32 + medio, 0), a = 0.12 + 0.75 * v;
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.3, `rgba(255,255,255,${a})`);
    g.addColorStop(0.7, `rgba(255,255,255,${a})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(32 - medio, j, 2 * medio, 1);
  }
});

/** Una luz redonda y blanda. */
const pintarLuz = (): Texture => pintar(64, 64, (x) => {
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.32, "rgba(255,244,200,0.95)");
  g.addColorStop(0.45, "rgba(255,205,70,0.55)");
  g.addColorStop(1, "rgba(255,190,40,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
});

/** El farolito de papel, prendido, del color de su persona. Cuelga de su hilo: el hilo termina en lo alto de la imagen. */
const FAROL = { w: 96, h: 116, cuerpo: 62, centro: 66 } as const;
const pintarFarol = (color: number): Texture => pintar(FAROL.w, FAROL.h, (x) => {
  const cx = FAROL.w / 2, cy = FAROL.centro, r = FAROL.cuerpo / 2, halo = x.createRadialGradient(cx, cy, r * 0.6, cx, cy, FAROL.w / 2);
  halo.addColorStop(0, enCss(color, 0.35).replace("rgb", "rgba").replace(")", ",0.8)"));
  halo.addColorStop(1, enCss(color, 0.35).replace("rgb", "rgba").replace(")", ",0)"));
  x.fillStyle = halo;
  x.fillRect(0, 0, FAROL.w, FAROL.h);
  x.lineWidth = 5;
  x.strokeStyle = "#16161f";
  const luz = x.createRadialGradient(cx, cy + 4, 3, cx, cy, r);
  luz.addColorStop(0, "#fffbe0");
  luz.addColorStop(0.42, enCss(color, 0.55));
  luz.addColorStop(1, enCss(color));
  x.beginPath();
  x.ellipse(cx, cy, r, r * 0.9, 0, 0, Math.PI * 2);
  x.fillStyle = luz;
  x.fill();
  x.stroke();
  // Las varillas del papel.
  x.lineWidth = 2;
  x.globalAlpha = 0.4;
  for (const k of [0.38, 0.8]) {
    x.beginPath();
    x.ellipse(cx, cy, r * k, r * 0.9, 0, 0, Math.PI * 2);
    x.stroke();
  }
  x.globalAlpha = 1;
  x.fillStyle = "#16161f";
  x.fillRect(cx - 12, cy - r * 0.9 - 6, 24, 9);
  x.fillRect(cx - 10, cy + r * 0.9 - 4, 20, 8);
  x.fillRect(cx - 2, cy + r * 0.9 + 2, 4, 14);
});

export function crearSalidas(S: PixiStage, o: { nombre(i: number): string; entero(i: number): string; color(i: number): number; cara?(i: number): Texture | null }): VistaDeSalidas {
  let haz: Texture | null = null, luz: Texture | null = null;
  const faroles = new Map<number, Texture>();
  S.onCleanup(() => [haz, luz, ...faroles.values()].forEach((x) => x?.destroy(true)));
  const farolDe = (i: number): Texture => {
    const c = o.color(i);
    let tx = faroles.get(c);
    if (!tx) faroles.set(c, (tx = pintarFarol(c)));
    return tx;
  };
  /** Lo dibujado de cada persona. Con otra pantalla el juego vacía la interfaz: ahí se arma todo de nuevo. */
  interface Capas { atras: Container; adelante: Container; trazo: Graphics; marcos: Graphics; haces: Map<number, Sprite>; faroles: Map<number, Sprite>; viajes: Map<number, Sprite>; fichas: Map<number, { c: Container; w: number; h: number; e: number; marco: Graphics; puesto: number | undefined }> }
  let capas: Capas | null = null;
  const armar = (): Capas => {
    const c: Capas = { atras: new Container(), adelante: new Container(), trazo: new Graphics(), marcos: new Graphics(), haces: new Map(), faroles: new Map(), viajes: new Map(), fichas: new Map() };
    c.atras.addChild(c.trazo);
    S.hud.addChildAt(c.atras, 0);
    S.hud.addChild(c.adelante);
    return c;
  };
  const hecho = <K>(m: Map<K, Sprite>, k: K, en: Container, tx: () => Texture, ax: number, ay: number): Sprite => {
    let s = m.get(k);
    if (!s) {
      s = en.addChild(new Sprite(tx()));
      s.anchor.set(ax, ay);
      m.set(k, s);
    }
    s.visible = true;
    return s;
  };
  const puestas = new Map<number, Caja>();
  return {
    cuadro(c) {
      puestas.clear();
      if (capas && (capas.atras.destroyed || capas.adelante.destroyed)) capas = null;
      if (!c.salen.length) {
        if (capas) capas.atras.visible = capas.adelante.visible = false;
        return puestas;
      }
      const L = (capas ??= armar()), k = S.u();
      L.atras.visible = L.adelante.visible = true;
      L.trazo.clear();
      for (const m of [L.haces, L.faroles, L.viajes]) for (const s of m.values()) s.visible = false;
      for (const f of L.fichas.values()) f.c.visible = f.marco.visible = false;
      const ahora = c.salen.map((s, orden) => ({ s, orden, x: c.t - s.at }));
      for (const { s, orden, x } of ahora) {
        const q = c.donde(s.quien);
        if (!q) continue;
        const m = momentoDe(x, s), alto = Math.max(1, q.pie - q.arriba), color = o.color(s.quien), cuelga = q.arriba - 0.03 * alto;
        if (m.farol > 0) {
          // El farolito, colgado encima de su cabeza. Se mece un poco, cada uno a su ritmo.
          const f = hecho(L.faroles, s.quien, L.atras, () => farolDe(s.quien), 0.5, 1), mide = Math.max(15, Math.min(44 * k, 0.4 * alto)) / FAROL.cuerpo;
          f.scale.set(mide * m.farol);
          const y = cuelga - 0.5 * FAROL.cuerpo * mide, r = 0.5 * FAROL.cuerpo * mide, corrido = lugarDelFarol(q.x, y, r, c.libre ?? []);
          f.position.set(corrido.x, cuelga + 8 * mide);
          f.alpha = corrido.alfa;
          f.rotation = 0.09 * Math.sin(c.t * 1.7 + 5 * hashDe(s.quien, 7));
        }
        if (m.luz > 0 && c.conFicha.has(s.quien)) {
          const h = hecho(L.haces, s.quien, L.atras, () => (haz ??= pintarHaz()), 0.5, 1), ancho = Math.max(q.ancho * 1.9, 0.62 * alto);
          h.width = ancho * (0.4 + 0.6 * m.luz);
          h.height = alto * 2.3;
          h.position.set(q.x, q.pie + 0.05 * alto);
          h.alpha = (x < 0 ? 0.5 : 0.3) * m.luz;
          h.tint = x < 0 || s.casi ? 0xfff3c4 : color;
          L.trazo.ellipse(q.x, q.pie, ancho * 0.46, ancho * 0.15).fill({ color, alpha: 0.4 * m.luz }).stroke({ width: 3 * k, color: 0xfff3c4, alpha: m.luz });
          const suya = c.suCosa?.(s.quien);
          if (suya && x < 0.05) {
            const r = Math.max(suya.ancho, suya.pie - suya.arriba) * (0.62 + 0.5 * (1 - m.luz) + 0.04 * Math.sin(c.t * 16));
            L.trazo.circle(suya.x, (suya.arriba + suya.pie) / 2, r).stroke({ width: 7 * k, color: INK, alpha: 0.8 * m.luz }).circle(suya.x, (suya.arriba + suya.pie) / 2, r).stroke({ width: 4 * k, color: YELLOW, alpha: m.luz });
          }
        }
        if (m.estalla >= 0) {
          const u = 1 - (1 - m.estalla) ** 3, cy = (q.arriba + q.pie) / 2, r0 = alto * (0.36 + 0.2 * u), r1 = alto * (0.44 + 0.42 * u);
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2 + hashDe(s.quien, 3), l = i % 2 ? 1 : 0.8;
            L.trazo.moveTo(q.x + Math.cos(a) * r0, cy + Math.sin(a) * r0).lineTo(q.x + Math.cos(a) * r1 * l, cy + Math.sin(a) * r1 * l)
              .stroke({ width: Math.max(2, 0.075 * alto) * (1 - m.estalla), color: i % 2 ? 0xffffff : color, alpha: 1 - m.estalla ** 3, cap: "round" });
          }
        }
        if (m.viaja >= 0) {
          const de = c.luz(orden), p = enViaje(m.viaja, de, { x: q.x, y: cuelga - 0.2 * alto }), v = hecho(L.viajes, s.quien, L.adelante, () => (luz ??= pintarLuz()), 0.5, 0.5);
          v.width = v.height = de.d * (2.6 + 1.1 * Math.sin(Math.PI * m.viaja));
          v.position.set(p.x, p.y);
        }
      }
      // Las fichas grandes, al final y las que recién entran primero: se acomodan sin taparse entre ellas.
      const cuida = [...c.cuida];
      for (const { s, x } of ahora.filter((q) => c.conFicha.has(q.s.quien) && !q.s.callada && q.x >= -TIEMPOS.avisa && q.x < terminaDe(q.s)).sort((a, b) => b.x - a.x)) {
        const q = c.donde(s.quien), m = momentoDe(x, s);
        if (!q || m.ficha <= 0.08) continue;
        let f = L.fichas.get(s.quien);
        if (!f) {
          const marco = L.adelante.addChild(new Graphics()), chip = L.adelante.addChild(S.chip(o.nombre(s.quien), S.portrait() ? 1.25 : 1.45, o.entero(s.quien), o.cara?.(s.quien) ?? null));
          f = { c: chip, w: chip.width, h: chip.height, e: chip.scale.x, marco, puesto: undefined };
          L.fichas.set(s.quien, f);
          // Hasta que tenga su lugar, no se ve: recién hecha está en la esquina.
          chip.visible = marco.visible = false;
        }
        // Con su marco y lo que crece con el golpe.
        const aireDeMas = 9 * k + 0.07 * f.w, caja = lugarDeLaFicha(q, f.w + 2 * aireDeMas, f.h + 18 * k, c.zona, cuida, 10 * k, f.puesto), suya = { x: caja.x + aireDeMas, y: caja.y + 9 * k, w: f.w, h: f.h };
        f.puesto = caja.puesto;
        const seVa = s.casi ? 0 : Math.max(0, (x - terminaDe(s) + 0.2) / 0.2), color = o.color(s.quien);
        // Se achica hacia donde se prende su farolito.
        const cx = suya.x + f.w / 2, cy = suya.y + f.h / 2, x1 = cx + (q.x - cx) * seVa, y1 = cy + (q.arriba - cy) * seVa;
        const ahi = { x: x1 - (f.w * m.ficha) / 2, y: y1 - (f.h * m.ficha) / 2, w: f.w * m.ficha, h: f.h * m.ficha };
        if (c.cuida.some((b) => b.peso >= INTOCABLE && pisa(ahi, b) > 0.03 * ahi.w * ahi.h)) continue;
        f.c.visible = f.marco.visible = true;
        f.c.scale.set(f.e * m.ficha);
        f.c.position.set(x1 - (f.w * m.ficha) / 2, y1);
        const aire = (x < 0 ? 5 + 1.5 * Math.sin(c.t * 14) : 6) * k * m.ficha, w = f.w * m.ficha, h = f.h * m.ficha;
        // El pico la une con su persona: se ve de quién es sin buscarlo.
        const arribaDe = y1 < q.arriba, debajoDe = y1 > q.pie, px = Math.max(x1 - w * 0.36, Math.min(x1 + w * 0.36, q.x)), tono = x < 0 || s.casi ? YELLOW : color;
        const pico = arribaDe || debajoDe
          ? [px - 9 * k, y1, px + 9 * k, y1, q.x, arribaDe ? Math.max(y1 + h / 2 + 9 * k, q.arriba - 0.04 * (q.pie - q.arriba)) : Math.min(y1 - h / 2 - 9 * k, q.pie)]
          : [x1, y1 - 8 * k, x1, y1 + 8 * k, q.x < x1 ? Math.min(x1 - w / 2 - 9 * k, q.x + 0.3 * q.ancho) : Math.max(x1 + w / 2 + 9 * k, q.x - 0.3 * q.ancho), Math.max(q.arriba, Math.min(q.pie, y1))];
        f.marco.clear().poly(pico).fill(tono).stroke({ width: 2.5 * k, color: INK, alpha: m.ficha > 0.6 ? 1 : 0 }).roundRect(x1 - w / 2 - aire, y1 - h / 2 - aire, w + 2 * aire, h + 2 * aire, 10 * k).fill(tono).stroke({ width: 2.5 * k, color: INK });
        puestas.set(s.quien, caja);
        cuida.push({ ...caja, peso: 9 });
      }
      return puestas;
    },
  };
}
