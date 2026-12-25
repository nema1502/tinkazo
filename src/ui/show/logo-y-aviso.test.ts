// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ponerElLogoConElAviso } from "./logo-y-aviso";

/** Lo que mide cada cosa en una compu de 1366 por 768, con el aviso al lado del título y el logo debajo de él. */
interface Caja { x: number; y: number; ancho: number; alto: number }
const TITULO: Caja = { x: 68, y: 26, ancho: 1230, alto: 115 }, AVISO: Caja = { x: 862, y: 14, ancho: 372, alto: 40 }, LOGO: Caja = { x: 1113, y: 84, ancho: 125, alto: 98 };
/** Hasta dónde llega lo escrito en el título. */
const ESCRITO = 333;

let avisa: (() => void)[] = [], mirados: Element[] = [];
function escena(que: { titulo?: Caja; aviso?: Caja | null; logo?: Caja | null } = {}, ventana: readonly [number, number] = [1366, 768]) {
  const { titulo = TITULO, aviso = AVISO, logo = LOGO } = que;
  document.body.innerHTML = `<div class="sg"><h2 class="sg-titulo">Ganaron<small class="sg-entre">Salieron entre 18 personas</small></h2>${logo ? '<div class="sg-logo"></div>' : ""}${aviso ? '<p class="sg-nota">Era un ejemplo.</p>' : ""}</div>`;
  const raiz = document.querySelector(".sg") as HTMLElement, cual = (q: string): HTMLElement => document.querySelector(q) as HTMLElement;
  const mide = (e: HTMLElement, c: Caja): void => {
    // Lo que el código le pone le cambia el lugar, como en la página.
    Object.defineProperties(e, { offsetLeft: { value: c.x }, offsetTop: { get: () => (e.style.top ? parseFloat(e.style.top) : c.y) }, offsetWidth: { value: c.ancho, configurable: true }, offsetHeight: { value: c.alto } });
  };
  Object.defineProperty(raiz, "clientWidth", { value: ventana[0] });
  mide(cual(".sg-titulo"), titulo);
  if (aviso) mide(cual(".sg-nota"), aviso);
  if (logo) mide(cual(".sg-logo"), logo);
  vi.stubGlobal("innerWidth", ventana[0]);
  vi.stubGlobal("innerHeight", ventana[1]);
  vi.stubGlobal("ResizeObserver", class { constructor(f: () => void) { avisa.push(f); } observe(e: Element): void { mirados.push(e); } disconnect(): void { mirados = []; } });
  Range.prototype.getBoundingClientRect = () => ({ right: ESCRITO }) as DOMRect;
  const c = { raiz, pedirMedida: vi.fn(), soltar: [] as (() => void)[] };
  ponerElLogoConElAviso(c);
  return { c, titulo: cual(".sg-titulo"), logo: cual(".sg-logo") };
}
afterEach(() => {
  avisa = [];
  mirados = [];
  vi.unstubAllGlobals();
});

describe("el logo de quien organiza, con el aviso del ejemplo y todos juntos", () => {
  it("si entra, va a la izquierda del aviso y a su altura: queda en el renglón del título, y la lista empieza donde siempre", () => {
    const { titulo, logo } = escena();
    expect(logo.style.top).toBe("14px");
    // Termina 16 antes del aviso, y no se le suma lo que ocupa el sonido: el aviso ya lo contó.
    expect(1366 - parseFloat(logo.style.right)).toBe(862 - 16);
    expect(parseFloat(logo.style.marginRight)).toBe(0);
    expect(titulo.offsetTop + Math.max(titulo.offsetHeight, parseFloat(titulo.style.minHeight))).toBe(141);
  });

  it.each([
    ["un logo ancho que tocaría el título", { logo: { ...LOGO, x: 718, ancho: 520 } }],
    ["el aviso arriba, a la izquierda (los turnos y el Amigo secreto)", { aviso: { ...AVISO, x: 14 }, titulo: { ...TITULO, y: 74, alto: 69 } }],
  ])("con %s se queda en su lugar, y el título llega hasta donde termina: la lista empieza debajo de los dos", (_, que) => {
    const { titulo, logo } = escena(que);
    expect(logo.style.top).toBe("");
    expect(titulo.offsetTop + parseFloat(titulo.style.minHeight)).toBe(84 + 98);
  });

  it("un título largo que llega al logo pasa al renglón de abajo antes de tocarlo, y uno corto queda como está", () => {
    const largo = escena({ aviso: { ...AVISO, x: 14 }, logo: { ...LOGO, x: 340 } }).titulo;
    expect(TITULO.x + TITULO.ancho - parseFloat(largo.style.paddingRight)).toBe(340 - 16);
    expect(escena({ aviso: { ...AVISO, x: 14 } }).titulo.style.paddingRight).toBe("");
  });

  it("en un celular y en una ventana bajita no toca nada: ahí ya tienen su lugar", () => {
    for (const ventana of [[390, 844], [844, 390]] as const) {
      const { titulo, logo } = escena({}, ventana);
      expect([logo.style.cssText, titulo.style.cssText]).toEqual(["", ""]);
    }
  });

  it("sin logo, o en un sorteo de verdad, que no lleva aviso, el título queda como está", () => {
    for (const que of [{ logo: null }, { aviso: null }]) expect(escena(que).titulo.style.minHeight).toBe("");
    expect(mirados).toEqual([]);
  });

  it("la imagen del logo llega después: se vuelve a ubicar y la lista se mide otra vez, una sola. Al cerrar deja de mirar", () => {
    const { c, titulo, logo } = escena();
    expect(mirados).toHaveLength(4);
    avisa[0]?.();
    expect(c.pedirMedida).not.toHaveBeenCalled();
    Object.defineProperty(logo, "offsetWidth", { value: 520 });
    avisa[0]?.();
    avisa[0]?.();
    expect(c.pedirMedida).toHaveBeenCalledTimes(1);
    expect([logo.style.top, titulo.style.minHeight]).toEqual(["", `${84 + 98 - 26}px`]);
    for (const f of c.soltar) f();
    expect(mirados).toEqual([]);
  });
});
