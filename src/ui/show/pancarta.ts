import "./pancarta.css";
import type { TelaDibujada } from "../../games/tres/fiesta/pancarta";
import type { CajaEnPantalla } from "../../games/tres/fiesta/pancarta-lugar";
import { cargaOpcional } from "../../carga-opcional";
import { anotarPancarta } from "../../games/tres/fiesta/puente";
import { hasWebGL } from "../../games/webgl";
import { logoALienzo, type Logo } from "../../logo";
import { LUGARES, OSCURO_SALA } from "../../logo-lugares";
import type { Visto } from "../../logo-apoyo";
import { crearPieza, posar, type OpcionesPieza } from "../logo-pieza";
import { enPlenoSorteo } from "./en-pleno-sorteo";
import { laOscuraDe, telaDeLaMarca, type TelaDeLaMarca } from "./tela-de-la-marca";

/**
 * La marca de quien pone los premios, en grande atrás de quienes ganaron (#749). Baja sola cuando se abre el juego de un sorteo con logo, y
 * queda lista antes del golpe. Si no llegó, o no hay 3D, sigue el cartelito de la esquina: nada aparece después.
 */

/** Lo que ocupa Cerrar, y al lado el sonido (`show.css`). */
const botones = (H: number): number => Math.max(48, 0.8 * Math.max(H <= 520 ? 46 : 54, 0.07 * H));
/**
 * Lo que la página pone arriba en esta pantalla, tenga ya o no sus botones: llegan con el resultado, y la pancarta no se corre cuando
 * llegan. El título ya está desde el golpe, y se mide lo que tiene escrito.
 */
export function estorbosDe(W: number, H: number, tapas: readonly { readonly w: number; readonly h: number }[] = []): CajaEnPantalla[] {
  const raiz = document.querySelector<HTMLElement>(".sg"), titulo = raiz?.querySelector<HTMLElement>(":scope > .sg-titulo"), parada = H > W * 1.05, b = botones(H), letra = Math.max(14, 0.019 * Math.min(W, H)), firma = 10 * letra + 14;
  // En un ejemplo, un ensayo o un stand, en el celular y con todos juntos, el aviso llega con el resultado y baja todo: la tela entraba y a los segundos
  // se iba. Ahí no va, y la marca queda en su lugar de siempre.
  const { demo, ensayo, stand } = document.body.dataset;
  if (parada && titulo && (demo || ensayo || stand)) return [{ x: 0, y: 0, w: W, h: H }];
  const derecha = 2 * (b + 8) + 14, caja = (x: number, y: number, w: number, h: number): CajaEnPantalla => ({ x, y, w, h }), van = [caja(W - derecha, 0, derecha, b + 20)];
  // Hecho con Tinkazo: en el celular parado y con todos juntos, a la izquierda de los botones. Con una persona, arriba a la izquierda.
  if (parada) van.push(caja(0, 0, W, 44));
  else van.push(titulo ? caja(W - derecha - firma, 0, firma, letra * 1.4 + 18) : caja(0, 0, firma + 14, letra * 1.4 + 18));
  // El nombre del evento va en su propio renglón con todos juntos (`evento-ahora/cinta.css`).
  if (titulo && document.body.dataset.conNombre !== undefined) van.push(caja(0, 0, W, 52));
  if (titulo) {
    // El título ocupa todo el ancho de la página: lo que cuenta es hasta dónde llegan sus letras.
    const escrito = document.createRange(), textos = document.createTreeWalker(titulo, NodeFilter.SHOW_TEXT);
    let fin = 0, pie = 0;
    while (textos.nextNode()) {
      escrito.selectNodeContents(textos.currentNode);
      const r = escrito.getBoundingClientRect();
      [fin, pie] = [Math.max(fin, r.right), Math.max(pie, r.bottom)];
    }
    if (fin) van.push(caja(0, 0, parada ? W : fin, pie));
  }
  // Con una persona: el QR del celular parado, el aviso de un ejemplo y el nombre del evento. El logo que se guardaba ahí ya no está.
  if (parada || document.body.dataset.conNombre !== undefined || raiz?.querySelector(".sg-nota") || document.body.dataset.demo || document.body.dataset.ensayo) for (const t of tapas) van.push(caja(0, 0, t.w, t.h));
  return van;
}

/**
 * Cuánto mide de alto el logo en el cartelito de la esquina de quien ganó, en esta pantalla y sin contar el aire de su archivo: la misma cuenta de
 * `show.ts`, con el tope de `altoDelLogo`. `recorte`, dónde está el logo en su archivo, y `visto`, lo que ya se miró de él.
 */
export function altoEnElCartelito(fuente: HTMLCanvasElement, { recorte, visto }: { readonly recorte: readonly [number, number, number, number]; readonly visto: Visto }, W: number, H: number): number {
  const cual = W <= 700 ? "ganoCel" : "gano", { alto, ancho, ref } = LUGARES[cual], k = Math.min(W / ref[0], H / ref[1]);
  return posar(fuente, OSCURO_SALA, { alto: Math.min(alto * k, Math.max(28, H * (H > W * 1.05 ? 0.07 : 0.1))), ancho: ancho * k }, visto).ph * (recorte[3] - recorte[1]);
}

/**
 * Para repetir un show desde Comprobar: el logo que trae el comprobante al lado de la llama, como en el estadio de la herramienta. Mientras se ve la
 * pancarta sobra (`reproducir-show.css`), y si en esa pantalla ella no entra, la marca está ahí. En un celular angosto se achica hasta lo que dejan
 * libre la equis y el sonido, que va fijo a su lado y no es de esta fila.
 */
export function enLaEsquina(llama: Element | null, logo: Logo): void {
  const fila = llama?.parentElement;
  if (!llama || !fila) return;
  const angosta = innerWidth <= 520, tope = Math.min(80, Math.max(48, 0.054 * innerHeight)), escala = angosta ? 0.68 : 1, op: OpcionesPieza = { lugar: angosta ? "celular" : "show", escala, tope };
  const acomodar = (): void => {
    op.escala = escala;
    pieza.medir?.();
    const boton = fila.querySelector(".rep-x")?.getBoundingClientRect().width, { left, width } = pieza.getBoundingClientRect();
    if (!boton || !width) return;
    // Desde la punta de la fila y no desde la equis, que un logo ancho empuja para afuera.
    const libre = fila.getBoundingClientRect().right - parseFloat(getComputedStyle(fila).paddingRight) - boton * (1 + EL_SONIDO) - 2 * AL_LADO - left;
    if (width <= libre) return;
    op.escala = escala * Math.max(0.1, libre / width);
    pieza.medir?.();
  };
  const pieza = crearPieza(logo, op, acomodar);
  llama.after(pieza);
  // El logo suele abrirse antes de que la fila esté en la página: se mide cuando aparece, y otra vez si se gira el celular.
  if (typeof ResizeObserver === "function") new ResizeObserver(acomodar).observe(fila);
}
/** Lo que separa a la equis, el sonido y el logo (`reproducir-show.css`), y cuántas equis mide de ancho el sonido, que lleva su palabra. */
const AL_LADO = 8, EL_SONIDO = 1.45;

/**
 * Lo demás de la marca, para bajarlo antes de que haga falta: la tela en 3D y la de la foto. Se pide desde acá, que ya baja aparte. Cada una por su lado:
 * si no baja, la marca queda donde está siempre, y no despierta ningún aviso.
 */
export const bajarLoDemas = (): Promise<unknown> => Promise.all([cargaOpcional(import("../../games/tres/fiesta/pancarta")), cargaOpcional(import("../../foto/pancarta"))]);

/** La última tela que se hizo: con varios premios es la misma en cada juego, y hacerla otra vez trababa el arranque en un celular. */
let hecha: { readonly de: string; readonly tela: Promise<TelaDeLaMarca | null> } | null = null;
function laTelaDe(logo: Logo, oscura: Logo | null): Promise<TelaDeLaMarca | null> {
  const otra = oscura && oscura.b !== logo.b ? oscura : null, de = `${logo.b} ${otra?.b ?? ""}`;
  if (hecha?.de === de) return hecha.tela;
  const tela = logoALienzo(logo).then((abierto) => {
    if (abierto) return telaDeLaMarca(abierto, otra);
    // Lo que no se pudo abrir no se recuerda: otra vez puede salir.
    if (hecha?.tela === tela) hecha = null;
    return null;
  });
  hecha = { de, tela };
  tela.catch(() => {
    if (hecha?.tela === tela) hecha = null;
  });
  return tela;
}

const ratoLibre = (): Promise<void> => new Promise((listo) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => listo(), { timeout: 2_000 }) : setTimeout(listo, 200)));
/** Con un logo puesto y la página quieta: baja lo suyo y deja su tela hecha, para que del toque en adelante no quede nada por hacer. */
export async function prepararLaMarca(logo: Logo, oscura: Logo | null = laOscuraDe(logo)): Promise<void> {
  try {
    await bajarLoDemas();
    await ratoLibre();
    // Si ya empezó un sorteo, la hace su juego.
    if (hasWebGL() && !enPlenoSorteo()) await laTelaDe(logo, oscura);
  } catch (err) {
    console.warn("[pancarta] se hace con el juego", err);
  }
}

/** La pancarta que se está viendo: la de un juego que ya se fue no toca lo de la que sigue. */
let laQueSeVe: object | null = null;
let turno = 0;
/**
 * Prepara la del juego que se abre. `null`: este sorteo no lleva logo, o el juego ya se cerró. La que está puesta sigue con su fiesta. `oscuro`, el
 * que esa marca hizo para lo oscuro, si tiene: es el que va si a su logo le toca una tela oscura, el mismo del cartelito.
 */
export async function pancartaDe(logo: Logo | null, oscuro: Logo | null = logo): Promise<void> {
  const mia = ++turno;
  anotarPancarta(null);
  // Sin 3D no hay dónde plantarla, y no se baja nada.
  if (!logo || !hasWebGL()) return;
  try {
    const [suya, tres] = await Promise.all([laTelaDe(logo, oscuro), cargaOpcional(import("../../games/tres/fiesta/pancarta"))]);
    // Sin tela, porque no se abrió o porque no se lee en ninguna, la marca queda en su esquina.
    if (!suya || !tres || mia !== turno) return;
    const { crearPancarta } = tres, { fuente, tela: { lienzo, placa, marco, p, ...visto } } = suya;
    const tela: TelaDibujada = {
      lienzo, placa, marco, p, estorbos: (W, H, { tapas }) => estorbosDe(W, H, tapas), minimo: (W, H) => altoEnElCartelito(fuente, visto, W, H),
      // Con la lista a todo el alto el mundo queda detrás de un velo: la marca va una sola vez y limpia, en su esquina.
      tapada: () => document.querySelector(".sg-en-el-mundo.sg-sin-podio") !== null,
      // Mientras se ve sobra el cartelito, y apenas deja de verse vuelve.
      seVe(si) {
        if (si) document.body.dataset.pancarta = "1";
        else if (laQueSeVe === tela) {
          // Al empezar otro juego queda la foto del último cuadro, que ya tiene la marca: en esa pantalla el cartelito no vuelve hasta que se va.
          const conFoto = document.querySelector(".sg > .sg-foto-del-mundo + #tres-canvas")?.parentElement;
          if (conFoto) conFoto.dataset.pancarta = "1";
          delete document.body.dataset.pancarta;
        }
        if (si || laQueSeVe === tela) laQueSeVe = si ? tela : null;
      },
    };
    anotarPancarta(() => crearPancarta(tela));
  } catch (err) {
    console.warn("[pancarta] queda el logo de la esquina", err);
  }
}
