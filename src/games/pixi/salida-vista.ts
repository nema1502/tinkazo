import { CanvasSource, Container, Graphics, Sprite, Texture } from "pixi.js";
import { AMARILLO, CLARO } from "../cara";
import { INK, type PixiStage } from "./stage";
import { hashDe } from "./kit/azar";
import type { Caja, Zona } from "./encuadre";
import { DE_OTRA, INTOCABLE, LUZ_QUE_VIAJA, NOMBRE_SIN_COLOR, SE_VA, despegar, enViaje, lugarDelFarol, lugarDeLaFicha, luzCorta, momentoDe, pisa, sigueEnSuLugar, terminaDe, type EnLaPantalla, type Sale } from "./salida";

/**
 * Dibuja cómo sale alguien (`salida.ts`): el haz de luz y la ficha grande de a quién le toca, el apagón del hecho, la luz que se va del
 * contador y el farolito que le queda encima para siempre. Va en la interfaz, arriba del 3D o del 2D del juego: cada quien está donde el juego
 * dice que se lo ve. Es la misma en el trompo, la piñata y el sapo, así quien la entendió en uno la entiende en los tres.
 *
 * El haz, el apagón y el farolito se van: los reemplazan la viñeta y la fila de `src/games/vineta/`, cuando cada uno de los tres pase a ellas.
 */
export interface CuadroDeSalidas {
  /** La hora del juego. */
  t: number;
  /** Quienes ya salieron y a quienes ya les toca, en el orden en que salen. El juego no dice nadie antes de tiempo. */
  salen: readonly Sale[];
  /** Quiénes llevan ficha grande. */
  conFicha: ReadonlySet<number>;
  /** A quiénes, sin ficha, les cae igual la luz (`conHaz`). */
  conHaz?: ReadonlySet<number>;
  /** Dónde se ve a alguien. */
  donde(quien: number): EnLaPantalla | null;
  /** Dónde se ve su trompo o su ranita, si no la tiene encima. */
  suCosa?(quien: number): EnLaPantalla | null;
  /**
   * Lo que señala la ficha grande de alguien, si lo que se mueve no es su persona: `ancla` es donde va la ficha y `punta`, adónde llega el pico ahora. Sin
   * `punta`, a su persona.
   */
  senala?(quien: number): { ancla: EnLaPantalla; punta: EnLaPantalla | null } | null;
  /** De dónde sale la luz de quien salió en el lugar `orden` (desde 0), en la pantalla. */
  luz(orden: number): { x: number; y: number; d: number };
  zona: Zona;
  /** El contador: ninguna ficha lo tapa. */
  contador: Caja;
  /** Lo demás que la ficha grande no tapa, y cuánto importa. Se pide solo al buscarle lugar a una ficha. */
  cuida(): readonly (Caja & { peso: number })[];
  /** Lo que ningún farolito tapa: quien ganó, o quienes están adelante. Al acercarse, se apaga. Se pide solo si hay farolitos. */
  libre?(): readonly Caja[];
  /** Con el cartel puesto en una pantalla parada la interfaz se apaga entera. A estas personas el farolito les queda igual: están adelante, al lado de quien gana, y es lo que dice que no ganaron. */
  conElCartel?: ReadonlySet<number> | undefined;
  /** Si la ficha grande de alguien se apaga donde está, sin irse hacia su persona: en el camino hay algo que se tiene que leer. */
  seApagaAhi?: ((s: Sale) => boolean) | undefined;
}

export interface VistaDeSalidas {
  /** Pone todo en su lugar. Devuelve las fichas grandes que hay ahora: los nombres del juego no van encima, y el de esas personas no se repite. */
  cuadro(c: CuadroDeSalidas): ReadonlyMap<number, Caja>;
}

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

/** El piso alumbrado: un disco para teñir y su borde. */
const pintarPiso = (borde: boolean): Texture => pintar(128, 42, (x) => {
  x.beginPath();
  x.ellipse(64, 21, 60, 17, 0, 0, Math.PI * 2);
  x.fillStyle = "#fff";
  x.strokeStyle = "#fff3c4";
  x.lineWidth = 4;
  if (borde) x.stroke();
  else x.fill();
});

/** El aro que rodea su trompo o su ranita. */
const pintarAro = (): Texture => pintar(128, 128, (x) => {
  for (const [ancho, color] of [[15, "rgba(22,22,31,0.8)"], [8, "#ffffff"]] as const) {
    x.beginPath();
    x.arc(64, 64, 54, 0, Math.PI * 2);
    x.lineWidth = ancho;
    x.strokeStyle = color;
    x.stroke();
  }
});

/** El apagón: seis rayos cada dibujo, en blanco para teñirlos, que se cierran sobre la persona. Los del otro van en el medio y son más largos. */
const pintarRayos = (largos: boolean): Texture => pintar(160, 160, (x) => {
  x.lineCap = "round";
  x.lineWidth = 9;
  x.strokeStyle = "#fff";
  for (let i = largos ? 1 : 0; i < 12; i += 2) {
    const a = (i / 12) * Math.PI * 2, r0 = 47, r1 = largos ? 74 : 62;
    x.beginPath();
    x.moveTo(80 + Math.cos(a) * r0, 80 + Math.sin(a) * r0);
    x.lineTo(80 + Math.cos(a) * r1, 80 + Math.sin(a) * r1);
    x.stroke();
  }
});

/**
 * El farolito de papel, prendido. Cuelga de su hilo: el hilo termina en lo alto de la imagen. Son dos dibujos para todos: el papel con su
 * resplandor, que se tiñe del color de cada persona, y encima la luz de adentro con el borde y las varillas.
 */
const FAROL = { w: 96, h: 116, cuerpo: 62, centro: 66 } as const;
const pintarFarol = (papel: boolean): Texture => pintar(FAROL.w, FAROL.h, (x) => {
  const cx = FAROL.w / 2, cy = FAROL.centro, r = FAROL.cuerpo / 2;
  if (papel) {
    const halo = x.createRadialGradient(cx, cy, r * 0.6, cx, cy, FAROL.w / 2);
    halo.addColorStop(0, "rgba(255,255,255,0.8)");
    halo.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = halo;
    x.fillRect(0, 0, FAROL.w, FAROL.h);
    x.beginPath();
    x.ellipse(cx, cy, r, r * 0.9, 0, 0, Math.PI * 2);
    x.fillStyle = "#fff";
    x.fill();
    return;
  }
  const luz = x.createRadialGradient(cx, cy + 4, 3, cx, cy, r);
  luz.addColorStop(0, "rgba(255,251,224,1)");
  luz.addColorStop(0.42, "rgba(255,255,255,0.55)");
  luz.addColorStop(1, "rgba(255,255,255,0)");
  x.lineWidth = 5;
  x.strokeStyle = "#16161f";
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

const DIBUJOS = {
  haz: pintarHaz, luz: pintarLuz, piso: () => pintarPiso(false), borde: () => pintarPiso(true), aro: pintarAro, cortos: () => pintarRayos(false),
  largos: () => pintarRayos(true), papel: () => pintarFarol(true), farol: () => pintarFarol(false),
} as const;
type Dibujo = keyof typeof DIBUJOS;

/**
 * El color de la ficha cuenta qué pasó, sin leer: mientras le toca es el de esa persona, cuando sale lo pierde, y si se salva se pone verde. El amarillo y
 * el oro son de quien gana y acá no van.
 */
export const SIN_COLOR = 0x8d899e, SE_SALVA = 0x37c871;
/** El farolito de quien ya volvió sin que se sepa si perdió: papel blanco, el de nadie. */
export const FAROL_NEUTRO = 0xffffff;
export const tonoDeLaFicha = (x: number, s: Pick<Sale, "casi" | "llega" | "neutra">, suyo: number): number => (s.neutra ? suyo : s.casi ? (x >= s.llega ? SE_SALVA : suyo) : x >= 0 ? SIN_COLOR : suyo);

/** El amarillo de la paleta en el tema oscuro. */
const AMARILLO_DE_NOCHE = 0xffd24d;
/** El color de alguien que sale: a quien le tocó el amarillo, el claro de la marca, porque hasta el resultado el amarillo no es de nadie. */
const sinAmarillo = (color: number): number => (color === AMARILLO || color === AMARILLO_DE_NOCHE ? CLARO : color);

/** El largo del pico tal como se dibuja: después se estira hasta su persona. */
const PICO = 100;

/**
 * Nada se dibuja de nuevo en cada cuadro: los dibujos se hacen una vez y después solo se mueven, se estiran y se tiñen. En un celular común eso es lo que
 * deja el juego igual de fluido que sin esto.
 */
export function crearSalidas(S: PixiStage, o: { nombre(i: number): string; entero(i: number): string; color(i: number): number; cara?(i: number): Texture | null }): VistaDeSalidas {
  const dibujos = new Map<Dibujo, Texture>(), colores = new Map<number, number>();
  const colorDe = (i: number): number => {
    let c = colores.get(i);
    if (c === undefined) colores.set(i, (c = sinAmarillo(o.color(i))));
    return c;
  };
  S.onCleanup(() => dibujos.forEach((x) => x.destroy(true)));
  const dibujo = (d: Dibujo): Texture => {
    let tx = dibujos.get(d);
    if (!tx) dibujos.set(d, (tx = DIBUJOS[d]()));
    return tx;
  };
  interface Ficha { c: Container; w: number; h: number; e: number; marco: Graphics; pico: Graphics; puesto: number | undefined }
  interface Farol { c: Container; papel: Sprite; lado: number; queda: boolean }
  /** Lo dibujado de cada persona, para una pantalla: con otra se arma todo de nuevo, lo haya vaciado el juego o no. */
  interface Capas { pantalla: string; queda: Container | null; atras: Container; adelante: Container; picos: Container; luces: Container; faroles: Map<number, Farol>; sueltos: Map<Dibujo, Sprite[]>; usados: Map<Dibujo, number>; fichas: Map<number, Ficha>; vistos: Set<Container> }
  let capas: Capas | null = null;
  const pantallaDeAhora = (): string => `${S.u()}|${S.portrait()}`;
  const armar = (): Capas => {
    const c: Capas = { pantalla: pantallaDeAhora(), queda: null, atras: new Container(), adelante: new Container(), picos: new Container(), luces: new Container(), faroles: new Map(), sueltos: new Map(), usados: new Map(), fichas: new Map(), vistos: new Set() };
    // Los picos van detrás de los nombres del juego, y las luces que viajan, detrás de todas las fichas: nada le cruza el nombre a nadie.
    c.adelante.addChild(c.luces);
    S.hud.addChildAt(c.picos, 0);
    S.hud.addChildAt(c.atras, 0);
    S.hud.addChild(c.adelante);
    return c;
  };
  /** Un dibujo suelto para este cuadro: se vuelve a usar el que quedó libre. */
  const suelto = (L: Capas, d: Dibujo, en: Container, ay = 0.5): Sprite => {
    const lista = L.sueltos.get(d) ?? [], i = L.usados.get(d) ?? 0;
    if (!i) L.sueltos.set(d, lista);
    L.usados.set(d, i + 1);
    let s = lista[i];
    if (!s) {
      s = en.addChild(new Sprite(dibujo(d)));
      s.anchor.set(0.5, ay);
      lista.push(s);
    }
    L.vistos.add(s);
    return s;
  };
  /** Lo de este cuadro se ve y lo demás no. Al final y de una vez: prender y apagar lo mismo en cada cuadro obligaba a armar de nuevo toda la interfaz. */
  const mostrar = (L: Capas): void => {
    for (const lista of L.sueltos.values()) for (const s of lista) s.visible = L.vistos.has(s);
    for (const f of L.faroles.values()) f.c.visible = L.vistos.has(f.c);
    for (const f of L.fichas.values()) f.c.visible = f.marco.visible = f.pico.visible = L.vistos.has(f.c);
  };
  const farolDe = (L: Capas, i: number, queda: boolean): Farol => {
    let f = L.faroles.get(i);
    if (!f) {
      f = { c: L.atras.addChild(new Container()), papel: new Sprite(dibujo("papel")), lado: 0, queda: false };
      const luz = new Sprite(dibujo("farol"));
      f.papel.anchor.set(0.5, 1);
      luz.anchor.set(0.5, 1);
      f.c.addChild(f.papel, luz);
      L.faroles.set(i, f);
    }
    if (queda && !f.queda) {
      f.queda = true;
      (L.queda ??= S.deQuienesGanan.addChildAt(new Container(), 0)).addChild(f.c);
    }
    L.vistos.add(f.c);
    return f;
  };
  const fichaDe = (L: Capas, i: number): Ficha => {
    let f = L.fichas.get(i);
    if (!f) {
      const k = S.u(), pico = L.picos.addChild(new Graphics()), marco = L.adelante.addChild(new Graphics()), chip = L.adelante.addChild(S.chip(o.nombre(i), S.portrait() ? 1.25 : 1.45, o.entero(i), o.cara?.(i) ?? null));
      f = { c: chip, w: chip.width, h: chip.height, e: chip.scale.x, marco, pico, puesto: undefined };
      const w = f.w + 12 * k, h = f.h + 12 * k;
      marco.roundRect(-w / 2, -h / 2, w, h, 10 * k).fill(0xffffff).stroke({ width: 2.5 * k, color: INK });
      pico.poly([-11 * k, 0, 11 * k, 0, 0, PICO]).fill(INK).poly([-7.5 * k, 0, 7.5 * k, 0, 0, PICO * 0.8]).fill(0xffffff);
      L.fichas.set(i, f);
      // Hasta que tenga su lugar, no se ve: recién hecha está en la esquina.
      chip.visible = marco.visible = pico.visible = false;
    }
    return f;
  };
  /** Las fichas de quienes siguen se hacen antes, de a una por cuadro: escribir varios nombres en el cuadro en que a alguien le toca se notaba. */
  const adelantar = (L: Capas, conFicha: ReadonlySet<number>): void => {
    let faltan = 3;
    for (const i of conFicha) {
      const f = L.fichas.get(i);
      if (f?.puesto !== undefined) continue;
      if (!f) {
        fichaDe(L, i);
        return;
      }
      if (--faltan <= 0) return;
    }
  };
  const puestas = new Map<number, Caja>();
  const soltar = (L: Capas): void => {
    for (const x of [L.atras, L.picos, L.adelante, L.queda]) if (x && !x.destroyed) x.destroy({ children: true });
    capas = null;
  };
  return {
    cuadro(c) {
      puestas.clear();
      if (capas && (capas.atras.destroyed || capas.adelante.destroyed)) soltar(capas);
      // Giró el celular o cambió la ventana: las fichas tienen el tamaño de la pantalla de antes.
      if (capas && capas.pantalla !== pantallaDeAhora()) soltar(capas);
      const L = (capas ??= armar()), k = S.u(), hay = c.salen.length > 0;
      L.atras.visible = L.picos.visible = L.adelante.visible = hay;
      adelantar(L, c.conFicha);
      if (!hay) return puestas;
      L.usados.clear();
      L.vistos.clear();
      let libre: readonly Caja[] | null = null;
      const grandes: { s: Sale; x: number; q: EnLaPantalla; ficha: number; ancla: EnLaPantalla; punta: EnLaPantalla }[] = [];
      c.salen.forEach((s, orden) => {
        const x = c.t - s.at, m = momentoDe(x, s), suya = c.conFicha.has(s.quien), luz = suya ? m.luz : c.conHaz?.has(s.quien) ? luzCorta(x, s) : 0, conLuz = luz > 0, conSuFicha = suya && m.ficha > 0.08;
        if (m.farol <= 0 && !conLuz && !conSuFicha && m.estalla < 0 && m.viaja < 0) return;
        const q = c.donde(s.quien);
        if (!q) return;
        const alto = Math.max(1, q.pie - q.arriba), color = colorDe(s.quien), cuelga = q.arriba - 0.03 * alto;
        if (m.farol > 0) {
          // El farolito, colgado encima de su cabeza. Se mece un poco, cada uno a su ritmo.
          const suyo = farolDe(L, s.quien, c.conElCartel?.has(s.quien) ?? false), { c: f, papel } = suyo, entero = Math.max(15, Math.min(44 * k, 0.4 * alto)) / FAROL.cuerpo;
          const corrido = lugarDelFarol(q.x, cuelga, 0.5 * FAROL.cuerpo * entero, (libre ??= c.libre?.() ?? []), suyo.lado), mide = entero * corrido.mide;
          // Mientras no se sabe si perdió, el papel es blanco para todas. Después, del color de cada una.
          papel.tint = s.neutra ? FAROL_NEUTRO : color;
          suyo.lado = corrido.lado;
          f.scale.set(mide * m.farol);
          f.position.set(corrido.x, cuelga + 8 * mide);
          f.alpha = corrido.alfa;
          f.rotation = 0.09 * Math.sin(c.t * 1.7 + 5 * hashDe(s.quien, 7));
        }
        if (conLuz) {
          const h = suelto(L, "haz", L.atras, 1), ancho = Math.max(q.ancho * 1.9, 0.62 * alto);
          h.width = ancho * (0.4 + 0.6 * luz);
          h.height = alto * 2.3;
          h.position.set(q.x, q.pie + 0.05 * alto);
          h.alpha = (x < 0 ? 0.5 : 0.3) * luz;
          h.tint = x < 0 || s.casi || s.neutra ? 0xfff3c4 : SIN_COLOR;
          for (const d of ["piso", "borde"] as const) {
            const p = suelto(L, d, L.atras);
            p.width = ancho * 0.98;
            p.height = ancho * 0.37;
            p.position.set(q.x, q.pie);
            p.alpha = (d === "piso" ? 0.4 : 1) * luz;
            if (d === "piso") p.tint = tonoDeLaFicha(x, s, color);
          }
          const cosa = x < 0.05 ? c.suCosa?.(s.quien) : null;
          if (cosa) {
            const a = suelto(L, "aro", L.atras), r = Math.max(cosa.ancho, cosa.pie - cosa.arriba) * (0.62 + 0.5 * (1 - luz) + 0.04 * Math.sin(c.t * 16));
            a.width = a.height = (2 * r * 64) / 54;
            a.position.set(cosa.x, (cosa.arriba + cosa.pie) / 2);
            a.alpha = luz;
          }
        }
        if (m.estalla >= 0) {
          // Se cierra, no se abre: algo que se apaga, y no un festejo.
          const u = m.estalla ** 2;
          for (const d of ["cortos", "largos"] as const) {
            const e = suelto(L, d, L.atras);
            e.width = e.height = 2 * alto * (0.92 - 0.42 * u);
            e.position.set(q.x, (q.arriba + q.pie) / 2);
            e.rotation = hashDe(s.quien, 3);
            e.alpha = 0.9 * Math.min(1, m.estalla / 0.15) * (1 - m.estalla ** 3);
            e.tint = NOMBRE_SIN_COLOR;
          }
        }
        if (m.viaja >= 0) {
          const de = c.luz(orden), p = enViaje(m.viaja, de, { x: q.x, y: cuelga - 0.2 * alto }), v = suelto(L, "luz", L.luces);
          v.width = v.height = de.d * (LUZ_QUE_VIAJA + 1.1 * Math.sin(Math.PI * m.viaja));
          v.position.set(p.x, p.y);
        }
        if (conSuFicha) {
          const otra = c.senala?.(s.quien);
          grandes.push({ s, x, q, ficha: m.ficha, ancla: otra?.ancla ?? q, punta: otra?.punta ?? q });
        }
      });
      // Las fichas grandes, al final y las que recién entran primero: se acomodan sin taparse entre ellas.
      const contador = { ...c.contador, peso: INTOCABLE };
      // El borde de verdad del relator: con una frase de tres renglones sube, y la última guardia del estadio correría el nombre sin su marco.
      const zona = grandes.length ? { ...c.zona, y1: Math.max(c.zona.y0, Math.min(c.zona.y1, S.piso() - 6 * k)) } : c.zona;
      let cuida: (Caja & { peso: number })[] | null = null;
      for (const { s, x, q, ficha, ancla, punta: p } of grandes.sort((a, b) => b.x - a.x)) {
        const f = fichaDe(L, s.quien), aireDeMas = 9 * k + 0.07 * f.w, w0 = f.w + 2 * aireDeMas, h0 = f.h + 18 * k, otras = [...puestas.values()];
        // Con su marco y lo que crece con el golpe. La que ya tiene su puesto lo conserva: solo se mira que no tape el contador.
        const caja = despegar(sigueEnSuLugar(ancla, w0, h0, zona, contador, 10 * k, f.puesto)
          ?? lugarDeLaFicha(ancla, w0, h0, zona, [...(cuida ??= [contador, ...c.cuida()]), ...otras.map((b) => ({ ...b, peso: DE_OTRA }))], 10 * k, f.puesto), otras, zona);
        f.puesto = caja.puesto;
        const seVa = s.casi || c.seApagaAhi?.(s) ? 0 : Math.max(0, (x - terminaDe(s) + SE_VA) / SE_VA), tono = tonoDeLaFicha(x, s, colorDe(s.quien));
        // Se achica hacia donde se prende su farolito.
        const cx = caja.x + w0 / 2, cy = caja.y + h0 / 2, x1 = cx + (q.x - cx) * seVa, y1 = cy + (q.arriba - cy) * seVa, w = f.w * ficha, h = f.h * ficha;
        if (pisa({ x: x1 - w / 2, y: y1 - h / 2, w, h }, contador) > 0.03 * w * h) continue;
        L.vistos.add(f.c).add(f.marco).add(f.pico);
        // Mientras se achica también se apaga: un nombre que ya no se llega a leer no queda prendido.
        f.c.alpha = f.marco.alpha = f.pico.alpha = Math.max(0, Math.min(1, (ficha - 0.2) / 0.5));
        f.c.scale.set(f.e * ficha);
        f.c.position.set(x1 - w / 2, y1);
        f.marco.scale.set(ficha * (x < 0 ? 1 + 0.02 * Math.sin(c.t * 14) : 1));
        f.marco.position.set(x1, y1);
        f.marco.tint = f.pico.tint = tono;
        f.c.tint = tono === SIN_COLOR ? NOMBRE_SIN_COLOR : 0xffffff;
        // El pico la une con su persona, o con lo suyo que se mueve: se ve de quién es sin buscarlo.
        const arribaDe = y1 < p.arriba, debajoDe = y1 > p.pie, deLado = !arribaDe && !debajoDe, px = deLado ? x1 : Math.max(x1 - w * 0.36, Math.min(x1 + w * 0.36, p.x));
        const hx = !deLado ? p.x : p.x < x1 ? Math.min(x1 - w / 2 - 12 * k, p.x + 0.3 * p.ancho) : Math.max(x1 + w / 2 + 12 * k, p.x - 0.3 * p.ancho);
        const hy = deLado ? Math.max(p.arriba, Math.min(p.pie, y1)) : arribaDe ? Math.max(y1 + h / 2 + 12 * k, p.arriba - 0.04 * (p.pie - p.arriba)) : Math.min(y1 - h / 2 - 12 * k, p.pie);
        f.pico.position.set(px, y1);
        f.pico.rotation = Math.atan2(hy - y1, hx - px) - Math.PI / 2;
        f.pico.scale.set(1, Math.hypot(hx - px, hy - y1) / PICO);
        puestas.set(s.quien, caja);
      }
      mostrar(L);
      return puestas;
    },
  };
}
