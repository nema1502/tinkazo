/**
 * Los muñecos de las páginas de quien participa (#773): el de la persona, de cuerpo entero, y el de cada quien en la lista. Son los de los
 * juegos, hechos una imagen (`src/personajes/retrato.ts`). El de la persona sale de su nombre solo: el celular no conoce la lista, y en la sala
 * a quien se parece a otro se le cambia el pelo o la ropa (`src/quien-es-quien.ts`).
 *
 * Todo esto baja con `import()`, después de pintar y con la página quieta (`cuandoSeCalme`), y nadie lo espera: si no baja, si se cuelga o si falla
 * queda la silueta y la página anda igual. La figura dibujada queda solo donde no hay WebGL.
 */
import { enLoMinimo, vanLosRetratos } from "../../games/tres/gente/aparato";
import { hasWebGL } from "../../games/webgl";
import { clave, type Clave } from "../../personajes/clave";
import { cuandoSePuede, pedirRetratos, retratoListo, seDejaron } from "../../personajes/retrato";
import { SOMBRA } from "../../personajes/sombra";
import { figuraSvg } from "../../personajes/svg";
import type { Gesto } from "./figuras";

/** Cuántas veces se pide a alguien si su muñeco no llega: poco más de un minuto, como en el show. */
const INSISTE = 20;
/** Un no de la placa puede ser de un momento: cuántas veces se mira antes de creerlo, y cada cuánto, en ms. */
const PRUEBAS = 3, ENTRE_PRUEBAS_MS = 800;
/** El lado de la persona, de cuerpo entero: nítido en el lugar más grande que tiene en un celular. */
const ENTERO = 512;
/** Cuántos de la lista se piden juntos, y cuántos en un aparato lento. Y lo que mide la cara de un renglón en la hoja (`lista.css`). */
const DE_A = 8, DE_A_EN_LO_LENTO = 2, EN_SU_RENGLON = 44;

const esperar = (ms: number): Promise<void> => new Promise((listo) => setTimeout(listo, ms));
/** Lo que se espera después de la vez `i` que no llegó. */
const otroRato = (i: number): Promise<void> => esperar(1000 * Math.min(i, 5));

/** ¿Hay con qué hacerlos? Solo el no se vuelve a mirar: preguntarle a la placa frena un instante. */
async function hayPlaca(): Promise<boolean> {
  for (let i = 1; !hasWebGL(true); i++) {
    if (i >= PRUEBAS) return false;
    await esperar(ENTRE_PRUEBAS_MS);
  }
  return true;
}

let libre = (): boolean => true;
/** La página dice cuándo no: con la persona escribiendo, o con la pestaña escondida, no se dibuja a nadie. */
export function prepararMunecos(ocupada: () => boolean): void {
  libre = () => !document.hidden && !ocupada();
  cuandoSePuede(libre, vanLosRetratos, () => false, enLoMinimo);
}

/**
 * El muñeco como una dirección que lleva la imagen adentro. Se comprime con `toBlob`, aparte: hacerlo con `toDataURL` frenaba la página un cuarto
 * de segundo en un celular lento, justo cuando la persona aparece y saluda. Donde `toBlob` no contesta, como antes.
 */
const comoDireccion = (r: HTMLCanvasElement): Promise<string> =>
  new Promise((listo) => {
    const deUna = (): void => listo(r.toDataURL("image/webp", 0.92));
    r.toBlob((b) => {
      if (!b) return deUna();
      const lee = new FileReader();
      lee.onload = () => listo(String(lee.result));
      lee.onerror = deUna;
      lee.readAsDataURL(b);
    }, "image/webp", 0.92);
  });

/** El dibujo de alguien como una dirección que lleva la imagen adentro: se guarda en la pestaña y se cuelga sin pedir nada. */
const plana = (quien: Clave, gesto: Gesto): string => `data:image/svg+xml,${encodeURIComponent(figuraSvg(quien, "grande", gesto === "quieto" ? undefined : gesto))}`;

/**
 * La persona de cuerpo entero, con su gesto. En dorado solo la que ganó, y ya se le dijo. Si no llega se insiste un rato mientras `sigue`
 * diga que hace falta, y si al final no llegó contesta `null`: queda lo que había.
 */
export async function traerEntero(quien: Clave, gesto: Gesto, sigue: () => boolean): Promise<string | null> {
  const gana = gesto === "gana";
  if (!(await hayPlaca())) return plana(quien, gesto);
  for (let i = 1; sigue() && i <= INSISTE; i++) {
    // Quien ganó no espera turno. En un aparato que resultó lento es uno solo y se hace igual, pero nunca mientras la persona escribe.
    while (!gana && seDejaron() && !libre() && sigue()) await esperar(400);
    if (!sigue()) break;
    const [r] = await pedirRetratos([quien], { vista: "entero", pose: gesto, hora: gesto === "quieto" ? 0.4 : 0.7, oro: gana, lado: ENTERO, ya: gana || seDejaron() });
    if (r) return comoDireccion(r);
    await otroRato(i);
  }
  return null;
}

/** Lo mismo con quien entró con este nombre. */
export async function traerAQuien(nombre: string, gesto: Gesto, sigue: () => boolean): Promise<string | null> {
  const quien = clave(nombre);
  return quien === null ? null : traerEntero(quien, gesto, sigue);
}

/* ---------- La lista para buscarse ---------- */

/** De quién es cada lugar que está cerca de la vista, los que esperan su muñeco y los que ya lo tienen. */
const deQuien = new Map<HTMLElement, Clave>(), esperan = new Set<HTMLElement>(), puestos = new Set<HTMLElement>();
let atendiendo = false, sinMunecos = false;

function colgar(caja: HTMLElement, r: HTMLCanvasElement): void {
  const c = document.createElement("canvas"), p = c.getContext("2d");
  c.width = c.height = Math.min(r.width, Math.ceil(EN_SU_RENGLON * Math.min(3, window.devicePixelRatio || 1)));
  c.className = "cara-aparece";
  if (p) p.imageSmoothingQuality = "high";
  p?.drawImage(r, 0, 0, c.width, c.height);
  caja.replaceChildren(c);
  esperan.delete(caja);
  puestos.add(caja);
}

/** Ese renglón está por verse: su muñeco si ya está hecho, o se pide y mientras tanto queda la silueta. */
export function acercar(caja: HTMLElement, quien: Clave): void {
  if (deQuien.get(caja) === quien) return;
  deQuien.set(caja, quien);
  const r = retratoListo(quien);
  if (r) return colgar(caja, r);
  if (sinMunecos) return void (caja.innerHTML = figuraSvg(quien, "chico"));
  esperan.add(caja);
  void atender();
}

/** Quedó lejos: vuelve la silueta. Con miles de nombres, un lienzo por cada uno es más memoria de la que tiene un celular. */
export function alejar(caja: HTMLElement): void {
  deQuien.delete(caja);
  esperan.delete(caja);
  if (puestos.delete(caja)) caja.innerHTML = SOMBRA;
}

/** Los primeros que esperan ahora: quien recorre miles de nombres no deja una fila atrás. Los de una lista que ya no está se olvidan. */
function losQueSeVen(): HTMLElement[] {
  for (const caja of deQuien.keys()) if (!caja.isConnected) alejar(caja);
  return [...esperan].slice(0, seDejaron() ? DE_A_EN_LO_LENTO : DE_A);
}

async function atender(): Promise<void> {
  if (atendiendo) return;
  atendiendo = true;
  if (!(await hayPlaca())) sinPlaca();
  let fallaron = 0;
  for (let van = losQueSeVen(); van.length && fallaron < INSISTE; van = losQueSeVen()) {
    // En un aparato que resultó lento se hacen igual, de a menos y cuando la persona no está escribiendo: a la vista entran pocos.
    const ya = seDejaron();
    while (ya && !libre()) await esperar(400);
    const claves = van.map((caja) => deQuien.get(caja) ?? null), hechos = await pedirRetratos(claves, { ya });
    van.forEach((caja, i) => {
      const r = hechos[i];
      // Mientras tanto ese renglón pudo quedar lejos.
      if (r && esperan.has(caja) && deQuien.get(caja) === claves[i]) colgar(caja, r);
    });
    if (hechos.some(Boolean)) fallaron = 0;
    else if (esperan.size) await otroRato(++fallaron);
  }
  atendiendo = false;
}

/** Acá no hay WebGL: todos con su figura dibujada. */
function sinPlaca(): void {
  sinMunecos = true;
  for (const [caja, quien] of deQuien) caja.innerHTML = figuraSvg(quien, "chico");
  esperan.clear();
}
