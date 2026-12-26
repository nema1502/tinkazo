import { esLineaDePersona } from "../campana/forma-persona";
import { conMundo } from "../games/cara";
import { vanLosRetratos } from "../games/tres/gente/aparato";
import type { Lang } from "../idioma";
import { clave, type Clave } from "../personajes/clave";
import { altoConBorde, grilla, LADO, LADO_DE_POSE, TROFEO, type Momento, type Pose } from "../personajes/figuras";
import { lugarEnLienzo, pintarFigura } from "../personajes/lienzo";
import { crearMemoria } from "../personajes/memoria";
import { pedirRetratos } from "../personajes/retrato";
import { AIRE_DEL_LUGAR, TONOS, TONOS_GANA, type Tonos } from "../personajes/tonos";
import { cualPremio } from "../premios-vivos/cual";
import type { Pintable } from "../premios-vivos/dibujos";
import { AIRE, cargarPremios, cuandoLlegue, pintarPremio } from "../premios-vivos/lienzo";
import { quienEsQuien, type QuienEsQuien } from "../quien-es-quien";
import { MARCO } from "./escena";
import type { Figura, Pieza } from "./medir";
import type { Figurantes } from "./pintar";

/**
 * Quien dibuja a las personas y sus premios en la foto. Trae los dibujos, así que baja recién al compartir (`ui/foto.ts`), y la foto
 * sale igual sin él. Cada persona tiene el mismo personaje que en la herramienta: sale de la lista entera, en su orden.
 */

const { oscuro } = TONOS;
/** El público va con sus colores, más perdidos en la noche cuanto más atrás: el que se mira es quien ganó. */
const DE: Readonly<Record<Figura["tono"], Tonos>> = {
  gana: TONOS_GANA.oscuro,
  claro: oscuro,
  publico: { ...oscuro, aire: [AIRE_DEL_LUGAR.noche, 0.3] },
  fondo: { ...oscuro, aire: [AIRE_DEL_LUGAR.noche, 0.55] },
};

/** Los personajes de cada lista, una sola vez: las tres fotos llevan los mismos. */
const listas = new WeakMap<readonly string[], QuienEsQuien>();

/* ------------------------------------------------------------- los muñecos */

/** Lo que mide un muñeco, en sus unidades: el cuadrado de `estudio.ts`, dónde pisa y a qué altura le quedan las manos en alto. */
const CUADRO = 72, PISA = 2, MANOS = 62;
/**
 * Lo más que esperan las fotos de un sorteo por los muñecos, las tres juntas: alguien ya tocó el botón. Con diez que ganaron un celular
 * flojo tarda más de un segundo. Lo que no llegó sigue haciéndose para la próxima, y esta va con la figura de cada uno: nunca mitad y mitad.
 */
const PLAZO_MS = 3_000;
/** Hasta cuándo se espera por los de cada lista. */
const plazos = new WeakMap<readonly string[], number>();
/** Lo ya dibujado, para las tres fotos del mismo sorteo. */
const HECHOS = /* @__PURE__ */ crearMemoria<HTMLCanvasElement | null>(24 * 1024 * 1024);

/** Cuánto se corre a la izquierda quien levanta un premio, y cuánto más grande va: con el premio al costado, arriba de su cabeza sobra lugar. */
const AL_COSTADO = TROFEO.corre, MAS_GRANDE = 1.18;
/** Cuántos cuadritos mide una unidad del muñeco, y cuántos esconde la placa. Saludando, sus manos quedan donde las de la figura. */
function talla({ nivel, gesto }: Figura): { u: number; hunde: number } {
  if (typeof gesto === "number") return { u: 21 / MANOS, hunde: 1 };
  const alto = gesto === "gana" ? { chico: 18, grande: 58 }[nivel] * MAS_GRANDE : MARCO[nivel].quieta.alto, hunde = nivel === "grande" ? 3.5 : 1;
  return { u: (alto - hunde) / MANOS, hunde };
}
const ladoDe = (g: Figura): number => Math.min(1024, Math.ceil((CUADRO * talla(g).u * g.celda) / 16) * 16);
/** Qué hace cada uno: la ola del público es de verdad distinta en cada persona, por la hora. */
const queHace = (g: Figura): { pose: "gana" | "saluda" | "quieto" | "aplaude" | "alienta"; hora: number; oro: boolean } => {
  const oro = g.tono === "gana";
  if (g.gesto === "gana" || g.gesto === "saluda") return { pose: g.gesto, hora: 0.7, oro };
  return { pose: g.gesto === 0 ? "quieto" : g.gesto === 1 ? "alienta" : "aplaude", hora: 0.35 + (Math.round(g.x) % 7) * 0.23, oro };
};

/** El escalón de quien está en una fila de atrás: ve por encima de los de adelante y pisa algo. */
function escalon(c: CanvasRenderingContext2D, g: Figura, y: number, hasta: number, ancho = Math.round(MARCO[g.nivel].quieta.ancho * g.celda * 1.08)): void {
  const x = Math.round(g.x - ancho / 2);
  c.fillStyle = g.tono === "fondo" ? "#20183a" : "#2f2450";
  c.fillRect(x, y, ancho, hasta - y);
  c.fillStyle = g.tono === "fondo" ? "#2b2149" : "#463770";
  c.fillRect(x, y, ancho, Math.max(3, Math.round(g.celda * 0.6)));
}

/** Lo que mide el cuadro de la figura quieta, a qué altura del piso empieza, y lo que ocupan sus zapatos, en unidades del muñeco. */
const QUIETA = 48, DESDE = 15.6, PISADA = 21;
/**
 * La figura de quien está atrás, sin su muñeco: de cuerpo entero y parada en su escalón, con la cabeza y las manos donde ya estaban. Entre
 * un escalón y el de al lado queda aire: pegados eran un muro con medios cuerpos apoyados.
 */
function pintarDePie(c: CanvasRenderingContext2D, g: Figura, de: Clave | null, hasta: number): void {
  const pose: Pose = g.gesto === "saluda" ? { sube: 0, cara: "saluda" } : { sube: g.gesto === "gana" ? 1 : g.gesto };
  // Lo que mide una unidad. La grande con los brazos en alto ya va de cuerpo entero: sus `LADO_DE_POSE` celdas son 100 unidades.
  const entera = LADO_DE_POSE.grande / 100, yaPisa = g.nivel === "grande" && g.gesto !== "saluda", u = g.celda * (yaPisa ? entera : LADO[g.nivel] / QUIETA);
  const lado = (altoConBorde("grande", pose) * u) / entera, pisa = yaPisa ? g.y : g.y + DESDE * u;
  if (hasta > pisa - u) escalon(c, g, Math.round(pisa - u), hasta, Math.round(PISADA * u));
  pintarFigura(c, grilla(de, "grande", pose), g.x - lado / 2, pisa - lado, lado, DE[g.tono]);
}

/** El muñeco en el lugar de la figura. */
function pintarMuneco(c: CanvasRenderingContext2D, r: HTMLCanvasElement, g: Figura): void {
  const { u, hunde } = talla(g), lado = CUADRO * u * g.celda, pisa = g.y - hunde * g.celda, x = g.x - lado / 2 - (g.gesto === "gana" && g.premio ? AL_COSTADO * u * g.celda : 0), y = pisa - lado + PISA * u * g.celda;
  if (g.hasta && g.hasta > pisa) escalon(c, g, Math.round(pisa - g.celda * 0.6), g.hasta);
  const aire = DE[g.tono].aire;
  c.save();
  c.imageSmoothingQuality = "high";
  if (aire) {
    // Más perdido en la noche cuanto más atrás, como su figura.
    const propio = document.createElement("canvas"), p = ((propio.width = propio.height = r.width), propio.getContext("2d"));
    if (p) {
      p.drawImage(r, 0, 0);
      p.globalCompositeOperation = "source-atop";
      p.globalAlpha = +aire[1];
      p.fillStyle = aire[0];
      p.fillRect(0, 0, r.width, r.width);
      c.drawImage(propio, x, y, lado, lado);
    }
  } else {
    if (g.tono === "gana") {
      c.shadowColor = "rgb(255 198 41 / .72)";
      c.shadowBlur = 5 * g.celda;
    }
    c.drawImage(r, x, y, lado, lado);
  }
  c.restore();
}

/** `plazo`: cuánto se esperan los muñecos. La muestra de Tu logo, que nadie está por mandar, los espera más. */
export function crearFigurantes(idioma: Lang, plazo = PLAZO_MS): Figurantes {
  const claveDe = ({ nombre, gente }: Figura): Clave | null => {
    if (!gente) return clave(nombre);
    let de = listas.get(gente);
    if (!de) listas.set(gente, (de = quienEsQuien(gente)));
    if (de.esta(nombre)) return de.clave(nombre);
    // Una lista de personas sin sus nombres: lo que dice la fila es un lugar, y a un lugar no se le inventa una cara.
    return gente.some(esLineaDePersona) ? null : clave(nombre);
  };
  const llaveDelMuneco = (g: Figura): string => JSON.stringify([claveDe(g), ladoDe(g), queHace(g)]);
  /** Los premios que salieron en silueta. */
  const enSilueta = new Set<Pintable>();
  const pintar = (c: CanvasRenderingContext2D, premio: string, x: number, y: number, lado: number): void => {
    const cual = cualPremio(premio, idioma);
    if (!pintarPremio(c, cual, x, y, lado)) enSilueta.add(cual);
  };
  /** Los muñecos de este plan, si están todos. */
  let munecos = new Map<string, HTMLCanvasElement>();
  return {
    async preparar(plan) {
      munecos = new Map();
      if (!conMundo() || !vanLosRetratos()) return;
      const gente = new Map(plan.piezas.filter((p): p is Extract<Pieza, { tipo: "figura" }> => p.tipo === "figura" && claveDe(p) !== null).map((g) => [llaveDelMuneco(g), g]));
      const hacer = [...gente].map(async ([llave, g]) => {
        const hecho = HECHOS.pedir(llave, () => null, () => Infinity) ?? (await pedirRetratos([claveDe(g)], { vista: "entero", lado: ladoDe(g), ya: true, ...queHace(g) }))[0] ?? null;
        return [llave, HECHOS.pedir(llave, () => hecho, (r) => (r ? r.width * r.height * 4 : Infinity))] as const;
      });
      const lista = [...gente.values()].find((g) => g.gente)?.gente, vence = (lista && plazos.get(lista)) ?? performance.now() + plazo;
      if (lista) plazos.set(lista, vence);
      const hechos = await Promise.race([Promise.all(hacer), new Promise<null>((listo) => setTimeout(listo, Math.max(0, vence - performance.now()), null))]);
      if (hechos?.every((h): h is readonly [string, HTMLCanvasElement] => h[1] !== null)) munecos = new Map(hechos);
    },
    figura(c, g) {
      const muneco = munecos.get(llaveDelMuneco(g));
      const momento: Momento = typeof g.gesto === "number" ? { sube: g.gesto } : g.gesto, de = claveDe(g);
      // El cuadrado donde la figura mide `celda` justo, apoyada en `y`.
      const lado = altoConBorde(g.nivel, momento) * g.celda, x = g.x - lado / 2, y = g.y - lado;
      // Quien no tiene un nombre que mostrar no tiene brazos: no levanta nada.
      if (muneco) pintarMuneco(c, muneco, g);
      else if (de !== null && g.hasta && g.hasta > g.y) pintarDePie(c, g, de, g.hasta);
      else {
        if (g.hasta && g.hasta > g.y) escalon(c, g, Math.round(g.y - g.celda * 0.6), g.hasta);
        pintarFigura(c, grilla(de, g.nivel, momento), x, y, lado, DE[g.tono]);
      }
      if (!g.premio || g.gesto !== "gana") return;
      if (muneco) {
        // En la palma de su muñeco.
        const { u, hunde } = talla(g), k = u * g.celda, suyo = Math.round(TROFEO.lado * k);
        return pintar(c, g.premio, Math.round(g.x + (TROFEO.x - AL_COSTADO) * k - suyo / 2), Math.round(g.y - hunde * g.celda - TROFEO.y * k - suyo), suyo);
      }
      // Y al costado de la figura, igual.
      const lugar = lugarEnLienzo(g.nivel, x, y, lado), suLado = Math.round(lugar.lado * AIRE), aire = (suLado - lugar.lado) / 2;
      pintar(c, g.premio, lugar.x - aire, lugar.y - aire, suLado);
    },
    premios: (nombres) => cargarPremios(nombres.map((n) => cualPremio(n, idioma))),
    premio: (c, p) => pintar(c, p.premio, p.x, p.y, p.lado),
    tarde: (lugar) => [...enSilueta].map((cual) => cuandoLlegue(cual, lugar)),
  };
}
