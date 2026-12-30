import "./pancarta.css";
import type { TelaDibujada } from "../../games/tres/fiesta/pancarta";
import type { CajaEnPantalla } from "../../games/tres/fiesta/pancarta-lugar";
import { cargaOpcional } from "../../carga-opcional";
import { anotarPancarta } from "../../games/tres/fiesta/puente";
import { hasWebGL } from "../../games/webgl";
import { logoALienzo, type Logo } from "../../logo";
import { LUGARES, OSCURO_SALA } from "../../logo-lugares";
import { luzDe, type Visto } from "../../logo-apoyo";
import { crearPieza, posar } from "../logo-pieza";
import { OSCURA, telaPara } from "./tela-de-la-pancarta";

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
 * pancarta sobra (`reproducir-show.css`), y si en esa pantalla ella no entra, la marca está ahí.
 */
export function enLaEsquina(llama: Element | null, logo: Logo): void {
  const angosta = innerWidth <= 520, tope = Math.min(80, Math.max(48, 0.054 * innerHeight));
  llama?.after(crearPieza(logo, { lugar: angosta ? "celular" : "show", escala: angosta ? 0.68 : 1, tope }));
}

/** Lo demás de la marca, para bajarlo antes de que haga falta: la tela en 3D y la de la foto. Se pide desde acá, que ya baja aparte. */
export const bajarLoDemas = (): Promise<unknown> => Promise.all([import("../../games/tres/fiesta/pancarta"), import("../../foto/pancarta")]);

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
    const [abierto, tres] = await Promise.all([logoALienzo(logo), cargaOpcional(import("../../games/tres/fiesta/pancarta"))]);
    if (!abierto || !tres || mia !== turno) return;
    const { crearPancarta } = tres;
    let fuente = abierto, dibujo = telaPara(fuente);
    const otro = oscuro && oscuro.b !== logo.b && (!dibujo || luzDe(dibujo.fondo) <= OSCURA) ? await logoALienzo(oscuro) : null;
    if (mia !== turno) return;
    const suyo = otro && telaPara(otro);
    if (otro && suyo) [fuente, dibujo] = [otro, suyo];
    // En ninguna tela se lee: la marca queda en su esquina.
    if (!dibujo) return;
    const { lienzo, placa, marco, p, ...visto } = dibujo;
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
