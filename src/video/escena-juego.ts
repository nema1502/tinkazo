/** El final del juego de verdad, en 3D, con el nombre y la cara de cada quien sobre su figura. */

import type { Clave } from "../personajes/clave";
import { lienzoDeFigura } from "../personajes/lienzo";
import type { Dibujo } from "../premios-vivos/dibujos";
import { ANTES, type FuenteDelJuego } from "./juego";
import { RENGLON } from "./letra";
import { COLOR, entre01, escribir, medidor, medirLugar, mezcla, parrafo, premioSuelto } from "./lienzo";
import { ponerMuneco, type Munecos } from "./munecos";
import { gente } from "./publico";
import type { Escena, Medida, Pincel, SorteoDelVideo } from "./tipos";

interface Rotulo {
  /** Lo que se corre de su figura para no pisar a otro, en píxeles. */
  dy: number;
  /** De 0 a 1: aparece y se va de a poco. */
  alfa: number;
  talla: number;
  /** El borde derecho y el medio, en píxeles del video. */
  x: number;
  y: number;
}
interface Figura {
  readonly persona: number;
  readonly x: number;
  readonly y: number;
  readonly alto: number;
}

/** De qué tamaño va un nombre, y el de quien va adelante. */
const LETRA = { todos: 29, adelante: 40 };
/** Una figura más chica que esto en la pantalla está lejos: su nombre no se escribe. */
const LEJOS = 70;
/** Una más grande que esto es un primer plano: ahí va un solo nombre, el de quien va adelante. */
const PRIMER_PLANO = 400;
/** Si todo se corre más que esto de un cuadro al otro, la cámara del juego saltó a otra toma. */
const SALTO = 90;
/** Hasta cuánto se acerca el video a lo que muestra el juego. */
const CERCA = 1.5;
/** El lugar que se guarda al lado del grupo para los nombres. */
const PARA_NOMBRES = 260;

export function escenaDelJuego(s: SorteoDelVideo, m: Medida, fuente: FuenteDelJuego, caras: readonly (Clave | null)[], cortos: readonly string[], dibujos: readonly Dibujo[], munecos: Munecos | null = null): Escena {
  const rotulos = new Map<number, Rotulo>(), piso = m.arriba + 74, techo = m.alto - m.abajo;
  // En vertical queda tierra vacía abajo: ahí se para la gente, la misma que en las otras escenas.
  const publico = m.alto > m.ancho ? gente(caras, { x: 0, ancho: m.ancho, arriba: 1130, abajo: m.alto }, 6, [], munecos) : null;
  let mira: { x: number; y: number; z: number } | null = null, antes: readonly Figura[] = [];

  /** Si la cámara saltó: lo que venía de la toma anterior no sirve para esta. */
  const cambioDeToma = (figuras: readonly Figura[]): boolean => {
    const era = new Map(antes.map((f) => [f.persona, f])), corren = figuras.flatMap((f) => { const e = era.get(f.persona); return e ? [Math.hypot(f.x - e.x, f.y - e.y)] : []; }).sort((a, b) => a - b);
    antes = figuras;
    return (corren[corren.length >> 1] ?? 0) > SALTO;
  };

  /** Se acerca al grupo sin salirse de lo que el juego dibujó: el mismo cuadro de siempre, con menos tierra alrededor. */
  const encuadrar = (figuras: readonly Figura[]): { x: number; y: number; z: number } => {
    const cerca = figuras.filter((f) => f.alto > LEJOS * 0.8 && f.x > 0 && f.x < fuente.ancho && f.y > 0 && f.y < fuente.alto);
    if (!cerca.length) return mira ?? { x: fuente.ancho / 2, y: fuente.alto / 2, z: 1 };
    const x0 = Math.min(...cerca.map((f) => f.x - f.alto * 0.85)), x1 = Math.max(...cerca.map((f) => f.x + f.alto * 0.25)), y0 = Math.min(...cerca.map((f) => f.y)), y1 = Math.max(...cerca.map((f) => f.y + f.alto));
    const z = Math.max(1, Math.min(CERCA, (m.ancho - PARA_NOMBRES - 40) / (x1 - x0), (techo - piso - 60) / (y1 - y0)));
    const va = { x: x0 - (PARA_NOMBRES + 20) / z + m.ancho / (2 * z), y: (y0 + y1) / 2 + (m.alto / 2 - (piso + techo) / 2) / z, z };
    mira = mira ? { x: mezcla(mira.x, va.x, 0.1), y: mezcla(mira.y, va.y, 0.1), z: mezcla(mira.z, va.z, 0.1) } : va;
    return mira;
  };

  const pintarRotulo = (c: Pincel, persona: number, r: Rotulo): void => {
    const px = Math.round(r.talla), texto = cortos[persona] ?? "", { ancho, alto, cara } = medidasDe(c, texto, px), x = Math.round(Math.max(12, r.x - ancho)), y = Math.round(r.y - alto / 2);
    c.save();
    c.globalAlpha = r.alfa;
    c.fillStyle = "rgba(23,17,38,.92)";
    c.beginPath();
    c.roundRect(x, y, ancho, alto, alto * 0.3);
    c.fill();
    c.save();
    c.clip();
    const suya = caras[persona] ?? null, muneco = munecos?.cara(suya), cx = Math.round(x + px * 0.15), cy = Math.round(y + alto * 0.05);
    if (muneco) ponerMuneco(c, muneco, cx, cy, cara);
    else c.drawImage(lienzoDeFigura(suya, cara, { nivel: "chico" }), cx, cy);
    c.restore();
    escribir(c, texto, x + cara + px * 0.35, y + alto * 0.68, px, { peso: 800 });
    c.restore();
  };

  /**
   * El nombre va detrás de cada quien, a la altura del lomo, donde la pista está vacía: así no le tapa la cara a nadie. Manda quien va
   * adelante, después los que ya se leen y los más cercanos, y el que no tiene lugar se corre o se calla.
   * `deUna`: en una toma nueva los nombres ya están, no aparecen de a poco.
   */
  const repartir = (c: Pincel, figuras: readonly Figura[], adelante: number | null, deUna: boolean): void => {
    const puestos: { x0: number; y0: number; x1: number; y1: number }[] = [], visto = new Set<number>();
    const deCerca = figuras.some((f) => f.alto > PRIMER_PLANO && f.x > 0 && f.x < m.ancho);
    // En un primer plano el nombre va arriba de la cabeza: al costado está la de al lado.
    const lugarDe = (f: Figura, ancho: number): readonly [x: number, y: number] =>
      deCerca ? [Math.min(m.ancho - 12, Math.max(12 + ancho, f.x + ancho / 2)), Math.max(piso + 40, f.y - 44)] : [Math.max(12 + ancho, f.x - f.alto * 0.78), f.y + f.alto * 0.42];
    const sePisa = (x0: number, x1: number, y0: number, y1: number): boolean => puestos.some((p) => x0 - 4 < p.x1 && x1 + 4 > p.x0 && y0 < p.y1 && y1 > p.y0);
    // El que ya se lee conserva su lugar: si no, dos que corren a la par se lo pelean en cada cuadro.
    const seLee = (f: Figura): number => Number((rotulos.get(f.persona)?.alfa ?? 0) > 0.5);
    const vistas = figuras.filter((f) => (!deCerca || f.persona === adelante) && f.alto > LEJOS && f.x > 40 && f.x < m.ancho + f.alto * 0.4 && f.y > piso - 20 && f.y + f.alto * 0.5 < techo)
      .sort((a, b) => Number(b.persona === adelante) - Number(a.persona === adelante) || seLee(b) - seLee(a) || b.alto - a.alto || a.persona - b.persona);
    for (const f of vistas) {
      const r = rotulos.get(f.persona) ?? { dy: 0, alfa: deUna ? 0.75 : 0, talla: LETRA.todos, x: 0, y: 0 };
      r.talla += ((f.persona === adelante ? LETRA.adelante : LETRA.todos) - r.talla) * 0.25;
      const { ancho, alto } = medidasDe(c, cortos[f.persona] ?? "", r.talla), [x, y] = lugarDe(f, ancho), medio = alto / 2 + 3;
      // Al que ya se ve se le perdona un poco el borde de arriba: si no, se prende y se apaga.
      const tope = r.alfa > 0.5 ? piso - 14 : piso;
      const libre = [0, -0.35, 0.35, -0.7, 0.7, -1.05, 1.05, -1.4, 1.4].map((k) => k * alto).find((dy) => y + dy - medio > tope && y + dy + medio < techo && !sePisa(x - ancho, x, y + dy - medio, y + dy + medio));
      if (libre === undefined) continue;
      r.dy = r.alfa < 0.05 || deUna ? libre : r.dy + (libre - r.dy) * 0.35;
      r.x = x;
      r.y = y + r.dy;
      puestos.push({ x0: x - ancho, x1: x, y0: y + libre - medio, y1: y + libre + medio });
      r.alfa = Math.min(1, r.alfa + 0.25);
      rotulos.set(f.persona, r);
      visto.add(f.persona);
    }
    for (const [persona, r] of rotulos) if (!visto.has(persona)) {
      r.alfa -= 0.34;
      const f = figuras.find((q) => q.persona === persona), { ancho, alto } = medidasDe(c, cortos[persona] ?? "", r.talla);
      if (f) [r.x, r.y] = [lugarDe(f, ancho)[0], f.y + f.alto * 0.42 + r.dy];
      // El que se va no pisa a nadie: si no le queda lugar, se va de una vez.
      if (r.alfa <= 0 || !f || sePisa(r.x - ancho, r.x, r.y - alto / 2, r.y + alto / 2)) rotulos.delete(persona);
      else puestos.push({ x0: r.x - ancho, x1: r.x, y0: r.y - alto / 2, y1: r.y + alto / 2 });
    }
    // De lejos a cerca: el nombre de quien va primero queda arriba de todos.
    for (const [persona, r] of [...rotulos].sort((a, b) => a[1].talla - b[1].talla || a[1].y - b[1].y)) pintarRotulo(c, persona, r);
  };

  return {
    segundos: fuente.segundos,
    dibujar(c, t) {
      const { lienzo, figuras, adelante, escala } = fuente.cuadro(), enVideo = figuras.map((f): Figura => ({ persona: f.persona, x: f.x * escala, y: f.y * escala, alto: f.alto * escala }));
      const otraToma = cambioDeToma(enVideo);
      if (otraToma) {
        mira = null;
        rotulos.clear();
      }
      const { x, y, z } = encuadrar(enVideo), w = m.ancho / z, h = m.alto / z, x0 = Math.max(0, Math.min(fuente.ancho - w, x - w / 2)), y0 = Math.max(0, Math.min(fuente.alto - h, y - h / 2)), k = lienzo.width / fuente.ancho;
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
      c.drawImage(lienzo, x0 * k, y0 * k, w * k, h * k, 0, 0, m.ancho, m.alto);
      c.imageSmoothingEnabled = false;
      // Arriba, un poco de noche para que se lea lo que está en juego.
      const sombra = c.createLinearGradient(0, 0, 0, piso + 60);
      sombra.addColorStop(0, "rgba(23,17,38,.8)");
      sombra.addColorStop(1, "rgba(23,17,38,0)");
      c.fillStyle = sombra;
      c.fillRect(0, 0, m.ancho, piso + 60);
      repartir(c, enVideo.map((f) => ({ persona: f.persona, x: (f.x - x0) * z, y: (f.y - y0) * z, alto: f.alto * z })), adelante, otraToma);
      publico?.(c, t, t >= ANTES - 0.2 ? ANTES - 0.2 : -1);
      const nombre = s.ganaron[0]?.premio.trim() || s.evento, lado = 72, margen = 40, entra = entre01(t / 0.2);
      const n = medirLugar(c, nombre, { ancho: m.ancho - margen * 2 - lado - 12, max: 44, renglones: 2, alto: 64 });
      // Sobre lo suyo oscuro: atrás pasan los carteles y los banderines del estadio.
      c.globalAlpha = entra * 0.92;
      c.fillStyle = COLOR.noche;
      c.beginPath();
      c.roundRect(margen - 14, m.arriba - 14, lado + 40 + Math.max(...n.lineas.map((x) => medidor(c)(x))) * n.px, 80, 22);
      c.fill();
      c.globalAlpha = entra;
      c.drawImage(premioSuelto(dibujos[0] ?? "sorpresa", lado), margen - 8, m.arriba - 10);
      parrafo(c, n, margen + lado + 6, m.arriba + 26 - (n.lineas.length * n.px * RENGLON) / 2);
      c.globalAlpha = 1;
    },
    soltar: fuente.soltar,
  };
}

/** Lo que ocupa un rótulo: la cara, el nombre y su aire. */
function medidasDe(c: Pincel, texto: string, px: number): { ancho: number; alto: number; cara: number } {
  // La cara mide un número entero de píxeles por cuadrito: diecinueve entran en el lienzo de una figura chica.
  const cara = Math.max(1, Math.round((px * 1.75) / 19)) * 19;
  return { ancho: Math.round(medidor(c, 800)(texto) * px + cara + px * 0.85), alto: Math.round(px * 1.6), cara };
}
