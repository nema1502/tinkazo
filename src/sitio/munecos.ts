/**
 * La gente de un sorteo con su muñeco (#773), en una página que se abre desde un enlace. Mientras llega se ve la sombra de alguien, y de
 * quien ganó, su premio solo y en grande: nadie sale primero dibujado de otra manera. La figura en color queda donde no hay WebGL, donde lo
 * hay y nunca llega a dibujar y, en la lista, donde el aparato no llega.
 *
 * Hace lo mismo que `src/ui/mundo/retratos.ts`, que es de la herramienta y trae su estado y sus textos. Acá el 3D baja recién con el
 * resultado a la vista, la página terminada de cargar y quieta (`yaSeVio`): lo que se comprueba no espera a nadie.
 */
import { enLoMinimo } from "../games/tres/gente/aparato";
import { hasWebGL } from "../games/webgl";
import type { Clave } from "../personajes/clave";
import { EN_ALTO } from "../personajes/figuras";
import { crearMemoria } from "../personajes/memoria";
import { alDejarlos, cuandoSePuede, pedirRetratos, retratoDeLaLista } from "../personajes/retrato";
import { SOMBRA } from "../personajes/sombra";
import { figuraSvg } from "../personajes/svg";

/** Cuántas veces se pide a alguien si su muñeco no llega: un rato más que la última vez que se prueba bajar el 3D (`con-paciencia.ts`). */
const INSISTE = 24;
/** Cuántos de la lista se piden juntos. */
const DE_A = 8;
/** Un no de la placa puede ser de un momento: cuántas veces se mira antes de creerlo, y cada cuánto, en ms. */
const PRUEBAS = 3, ENTRE_PRUEBAS_MS = 800;
/** El lado de quien ganó, de cuerpo entero. */
const ENTERO = 512;

const esperar = (ms: number): Promise<void> => new Promise((listo) => setTimeout(listo, ms));
/** Lo que se espera después de la vez `i` que no llegó. */
const otroRato = (i: number): Promise<void> => esperar(1000 * Math.min(i, 5));

let abrir = (): void => undefined, visto = false;
/** ¿Hay con qué hacerlos? Se mira recién con el resultado a la vista, porque preguntarle a la placa frena un instante. */
const hayPlaca = new Promise<void>((listo) => (abrir = listo)).then(async () => {
  for (let i = 1; !hasWebGL(true); i++) {
    if (i >= PRUEBAS) return false;
    await esperar(ENTRE_PRUEBAS_MS);
  }
  return true;
});

/** El resultado ya se ve. La página lo dice cada vez que pinta, y cuenta la primera. */
export function yaSeVio(): void {
  if (visto) return;
  visto = true;
  // Con ahorro de datos también: acá ningún juego lo va a bajar después, pesa menos que una foto y sin él no se vería a nadie.
  cuandoSePuede(() => true, () => hasWebGL(), () => false, enLoMinimo);
  alDejarlos(dejarLosDeLaLista);
  const quieta = (): void => void (typeof requestIdleCallback === "function" ? requestIdleCallback(() => abrir(), { timeout: 3000 }) : setTimeout(abrir, 300));
  if (document.readyState === "complete") quieta();
  else addEventListener("load", quieta, { once: true });
}

/** Los píxeles de la pantalla por cada uno de la página. */
const nitidez = (): number => Math.min(3, window.devicePixelRatio || 1);
/** Una copia para colgar de la página, de `px` píxeles de lado: el retrato es de todos y no se mueve de donde está guardado. */
function copiar(r: HTMLCanvasElement, px: number): HTMLCanvasElement {
  const c = document.createElement("canvas"), p = c.getContext("2d");
  c.className = "fig";
  c.width = c.height = Math.min(r.width, Math.ceil(px));
  if (p) p.imageSmoothingQuality = "high";
  p?.drawImage(r, 0, 0, c.width, c.height);
  return c;
}

/** Aparece de a poco en su lugar, mientras se va lo que había. Con el movimiento apagado, de una vez. */
function aparecer(nueva: HTMLElement, vieja: Element | null = null, despues = (): void => undefined): void {
  if (typeof nueva.animate !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches) return despues();
  vieja?.animate([{ opacity: 0 }], { duration: 240, fill: "forwards" });
  nueva.animate([{ opacity: 0 }, { opacity: 1 }], 240).finished.then(despues, despues);
}

/* ---------- La lista y el buscador ---------- */

/** Quién va en cada lugar de la página. */
const lugares = new WeakMap<HTMLElement, { readonly clave: Clave | null; readonly lado: number }>();
/** Los que se ven y esperan su muñeco, y los que ya lo tienen. */
const esperan = new Set<HTMLElement>(), puestos = new Set<HTMLElement>();
/** `hubo`: en esta lista ya se dibujó a alguien, así que la placa puede. */
let sinMunecos = false, atendiendo = false, hubo = false;

/** Pone a alguien en `caja`, de `lado` píxeles: su muñeco si ya está hecho, o la sombra mientras llega. Sin nadie, la sombra. */
export function ponerCara(caja: HTMLElement, clave: Clave | null, lado: number): void {
  const sigue = lugares.get(caja)?.clave === clave && (puestos.has(caja) || esperan.has(caja));
  lugares.set(caja, { clave, lado });
  if (sigue) return;
  esperan.delete(caja);
  puestos.delete(caja);
  const r = retratoDeLaLista(clave);
  if (r) {
    puestos.add(caja);
    return caja.replaceChildren(copiar(r, lado * nitidez()));
  }
  const conFigura = clave !== null && sinMunecos;
  caja.innerHTML = conFigura ? figuraSvg(clave, "chico") : SOMBRA;
  if (clave === null || conFigura) return;
  esperan.add(caja);
  void atender();
}

/** Ese lugar quedó lejos de la vista: queda la sombra. Con miles de nombres, un lienzo por cada uno es más memoria de la que tiene un celular. */
function soltarCara(caja: HTMLElement): void {
  esperan.delete(caja);
  if (puestos.delete(caja)) caja.innerHTML = SOMBRA;
}

/** Lo que mide la cara de un renglón en la hoja (`comprobar.css`). */
const EN_SU_RENGLON = 40;
let ojo: IntersectionObserver | null = null;
/** La lista con su personaje al lado de cada nombre. Cada uno se pide cuando su renglón está por verse: con miles no espera nadie. `suya`: quién es el de cada renglón. */
export function vestirLaLista(lista: HTMLElement, suya: (fila: Element) => Promise<Clave | null>): void {
  const filas = lista.querySelectorAll(":scope > i"), cerca = new Set<Element>(), cara = (fila: Element): HTMLElement | null => fila.querySelector(".s-carita");
  const acercarse = (fila: Element): void => {
    const caja = cara(fila);
    cerca.add(fila);
    if (caja) void suya(fila).then((quien) => void (cerca.has(fila) && ponerCara(caja, quien, EN_SU_RENGLON)));
  };
  ojo?.disconnect();
  if (typeof IntersectionObserver !== "function") return filas.forEach(acercarse);
  ojo = new IntersectionObserver((vistas) => {
    for (const { isIntersecting, target } of vistas) {
      if (isIntersecting) acercarse(target);
      else if (cerca.delete(target)) {
        const caja = cara(target);
        if (caja) soltarCara(caja);
      }
    }
  }, { root: lista, rootMargin: "300px" });
  for (const fila of filas) ojo.observe(fila);
}

/** Los primeros que esperan en este momento: quien recorre miles de nombres no deja una fila atrás. Los de una lista que ya no está se olvidan. */
function losQueSeVen(): HTMLElement[] {
  for (const van of [esperan, puestos]) for (const caja of van) if (!caja.isConnected) van.delete(caja);
  return [...esperan].slice(0, DE_A);
}

async function atender(): Promise<void> {
  if (atendiendo) return;
  atendiendo = true;
  if (!(await hayPlaca)) dejarLosDeLaLista();
  let fallaron = 0;
  for (let van = losQueSeVen(); van.length && fallaron < INSISTE; van = losQueSeVen()) {
    const claves = van.map((caja) => lugares.get(caja)?.clave ?? null), hechos = await pedirRetratos(claves);
    van.forEach((caja, i) => {
      const r = hechos[i], suyo = lugares.get(caja);
      // Mientras tanto ese lugar pudo pasar a ser de otra persona, o quedar lejos.
      if (!r || !suyo || suyo.clave !== claves[i] || !esperan.delete(caja)) return;
      puestos.add(caja);
      const nueva = copiar(r, suyo.lado * nitidez()), sombra = caja.firstElementChild;
      // Encima de su sombra mientras aparece: el lugar es cuadrado.
      nueva.style.marginTop = "-100%";
      caja.append(nueva);
      aparecer(nueva, sombra, () => {
        nueva.style.marginTop = "";
        if (nueva.parentElement === caja) caja.replaceChildren(nueva);
      });
    });
    if (hechos.some(Boolean)) [fallaron, hubo] = [0, true];
    else if (esperan.size) await otroRato(++fallaron);
  }
  atendiendo = false;
  if (fallaron < INSISTE) return;
  // Hay placa y nunca dibujó a nadie, o el 3D no bajó en todo este rato: todos con su figura. Si ya había dibujado, quien tiene su muñeco lo
  // conserva y los demás van con la suya. Se piden otra vez con el próximo que se vea, porque la placa puede haber vuelto, y en una lista
  // corta, donde ya no hay próximo, tampoco queda nadie en sombras.
  if (!hubo) return dejarLosDeLaLista();
  for (const caja of esperan) conSuFigura(caja);
}

/** La figura de quien va en ese lugar. */
function conSuFigura(caja: HTMLElement): void {
  const clave = lugares.get(caja)?.clave;
  if (clave) caja.innerHTML = figuraSvg(clave, "chico");
}

/** Los de la lista acá no van: todos con su figura, también quien ya tenía su muñeco. Media lista de cada uno se vería rota. */
function dejarLosDeLaLista(): void {
  sinMunecos = true;
  for (const caja of [...esperan, ...puestos]) conSuFigura(caja);
  esperan.clear();
  puestos.clear();
}

/* ---------- Quienes ganaron ---------- */

const ENTEROS = /* @__PURE__ */ crearMemoria<HTMLCanvasElement | null>(12 * 1024 * 1024);
const { persona, cosa } = EN_ALTO, pc = (v: number): string => `${v * 100}%`;

/**
 * Quienes ganaron, de cuerpo entero y todos a la vez, cada uno en su caja y con su premio en la mano. En dorado, solo con `oro`. Si no llegan
 * se insiste un rato, y mientras tanto queda el premio. Contesta `false` si acá no hay con qué hacerlos, o si después de ese rato no llegó ninguno: ahí va la figura.
 * A quien ya se le veía su muñeco no se lo sacan: si lo que no llegó es el dorado, se queda con el que tiene.
 */
export async function traerEnteros(cajas: readonly HTMLElement[], claves: readonly (Clave | null)[], oro: boolean, sigue: () => boolean): Promise<boolean> {
  const llave = (k: Clave): string => `${oro ? "oro" : ""}|${k}`;
  let hechos = claves.map((k) => (k === null ? null : ENTEROS.pedir(llave(k), () => null, () => Infinity)));
  const estan = (): boolean => claves.every((k, i) => k === null || hechos[i]), deUna = estan();
  if (!deUna && !(await hayPlaca)) return false;
  for (let i = 1; !estan() && sigue(); i++) {
    hechos = await pedirRetratos(claves, { vista: "entero", pose: "gana", hora: 0.7, oro, lado: ENTERO, ya: true });
    if (estan()) break;
    if (i >= INSISTE) return cajas.some((caja) => caja.querySelector(":scope > canvas.fig"));
    await otroRato(i);
  }
  if (!sigue()) return true;
  cajas.forEach((caja, i) => {
    const r = hechos[i], k = claves[i];
    if (!r || !k) return;
    ENTEROS.pedir(llave(k), () => r, () => ENTERO * ENTERO * 4);
    // Entero también si se ve más chico: al girar el celular su lugar crece.
    const nueva = copiar(r, nitidez() < 2 ? ([256, 384].find((px) => px >= caja.clientWidth) ?? ENTERO) : ENTERO), vieja = caja.querySelector(":scope > .fig");
    Object.assign(nueva.style, { position: "absolute", left: pc(persona.x), bottom: pc(persona.abajo), width: pc(persona.lado), height: "auto" });
    if (vieja) vieja.replaceWith(nueva);
    else caja.prepend(nueva);
    // Lo suyo, a su mano.
    const lleva = caja.querySelector<HTMLElement>(".s-lleva");
    if (lleva) Object.assign(lleva.style, { left: pc(cosa.x), top: pc(cosa.y), width: pc(cosa.lado) });
    if (!deUna) aparecer(nueva);
  });
  return true;
}
