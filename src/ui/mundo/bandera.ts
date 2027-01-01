/**
 * La bandera de la pantalla del mundo (#773): `VITE_MUNDO`. **Apagada por defecto**: sin la variable y sin el parámetro, la
 * herramienta es la de siempre y no baja nada de esta carpeta, salvo estas líneas.
 *
 * Se prende como las otras de la herramienta: `VITE_MUNDO=1` al construir, para todo el sitio, o `?mundo=1` en la dirección, que
 * se recuerda en la pestaña porque entrar con la cuenta es irse y volver sin él. Cualquier otro valor de `?mundo=` la apaga y la
 * olvida en esa pestaña, salvo que el sitio se haya construido con la variable.
 *
 * El mundo se arma encima de la mesa por momentos (`../momentos/momentos.ts`): prenderlo la prende también. La página lleva
 * `body[data-mundo="1"]`, y mientras baja lo que falta la herramienta no se ve a medio vestir: la cabecera y la cuenta sí. Si tarda
 * se ve la mesa, y a quien la está mirando no se le cambia la página en la mano: el mundo se arma la próxima vez que entre.
 */

import { conTodosSusEstilos } from "../../carga-con-salida";
import { cargaOpcional } from "../../carga-opcional";

const CLAVE = "tinkazo.mundo";

/**
 * Lo más que la herramienta queda sin verse esperando el mundo. Después se ve la mesa, que hace todo lo mismo pero con la cara de antes, y
 * quien ya está en la mesa no cambia en toda la noche. Con internet muy lento (700 kb/s) el mundo tarda más de ocho segundos: se lo espera,
 * con los tres puntos y, si se hace largo, con la palabra. Si no baja, no se espera el tope.
 */
export const TOPE_DEL_MUNDO_MS = 30_000;

/** La mesa quedó a la vista porque el mundo tardó. */
let tarda = false;

/** Corre `f` una vez, al abrirse la herramienta, o ya si está abierta. */
export function alAbrirse(f: () => void): void {
  const { body } = document;
  if (body.dataset.vista === "app") return f();
  const mo = new MutationObserver(() => {
    if (body.dataset.vista !== "app") return;
    mo.disconnect();
    f();
  });
  mo.observe(body, { attributeFilter: ["data-vista"] });
}

let adelantar = (): void => undefined;
/** Quien se acerca al botón de sortear: el mundo empieza a bajar un momento antes. */
export const adelantarElMundo = (): void => adelantar();

/**
 * Baja el mundo al abrirse la herramienta, una sola vez: quien lee la portada no descarga lo que solo usa quien organiza, como con
 * las hojas de la herramienta (`../../herramienta-carga.ts`). `yaEntra`: llega directo a la herramienta, y se pide enseguida.
 */
export function pedirElMundo<T>(bajar: () => Promise<T>, yaEntra: boolean): Promise<T> {
  return new Promise((llega, falla) => {
    adelantar = () => {
      adelantar = () => undefined;
      bajar().then(llega, falla);
    };
    if (yaEntra) adelantar();
    else alAbrirse(adelantarElMundo);
  });
}

/** Un celular, o una pantalla baja: todo lo que mira `despues-chica.css`. */
export const PANTALLA_CHICA = "(max-width: 699px), (max-height: 700px)";

/**
 * El mundo con sus reglas de pantalla chica, que bajan a la vez y solo donde hacen falta: en la compu no pesan. Si ahí no llegan es como si
 * faltara la hoja del mundo, y queda la mesa. Al achicar la ventana o girar el aparato se piden en ese momento, y si no llegan, otra vez al
 * volver internet o en el cambio que sigue.
 */
export function conLoDeLaChica<T>(mundo: Promise<T>, bajar: () => Promise<unknown>): Promise<T> {
  const chica = window.matchMedia?.(PANTALLA_CHICA);
  if (chica?.matches) return Promise.all([mundo, bajar()]).then(([m]) => m);
  const pedir = (): void => void cargaOpcional(conTodosSusEstilos(bajar())).then((llegaron) => {
    if (llegaron) chica?.removeEventListener("change", pedir);
    else addEventListener("online", pedir, { once: true });
  });
  chica?.addEventListener?.("change", pedir);
  return mundo;
}

/** El mundo y, a la vez, lo que suma al sellar (`al-llegar.ts`): pedido recién con el mundo ya puesto era otro viaje de red. No lo frena, y si falla se vuelve a pedir. */
export function conLoDeAlSellar<T>(mundo: Promise<T>, bajar: () => Promise<unknown>): Promise<T> {
  void cargaOpcional(bajar());
  return mundo;
}

/** ¿Va el mundo? Lo que pide la dirección se recuerda (o se olvida) al leerlo. */
export function mundoActivo(valor: unknown = import.meta.env.VITE_MUNDO, search: string = location.search): boolean {
  const pedido = new URLSearchParams(search).get("mundo");
  let si = pedido === "1";
  try {
    if (si) sessionStorage.setItem(CLAVE, "1");
    else if (pedido !== null) sessionStorage.removeItem(CLAVE);
    else si = sessionStorage.getItem(CLAVE) === "1";
  } catch {
    /* sin almacenamiento, la bandera vale mientras la dirección la trae */
  }
  return si || valor === "1" || valor === 1;
}

/** Al arrancar la página: con la bandera, marca el cuerpo y prende la mesa. Apagada no toca nada. Devuelve si quedó prendida. */
export function aplicarMundo(valor?: unknown, search?: string): boolean {
  if (!mundoActivo(valor, search)) return false;
  const { body } = document;
  body.dataset.mundo = "1";
  body.dataset.ficha = "momentos";
  const espera = document.createElement("style");
  // La cabecera toma ya la forma de la nueva (`mundo.css`): la de antes no se ve ni un momento, y el logo y la cuenta no saltan.
  // La foto de la mesa no se arma mientras tanto: escondida igual se bajaba, y el lugar ya pide la suya. Si queda la mesa, baja ahí.
  // El sello de la red y el pie son los de antes, y el mundo no los lleva: la misma lista que esconde su hoja.
  const esperando = 'body[data-mundo="1"][data-vista="app"]:not([data-mundo-listo])', cab = `${esperando} > header`;
  // Lo escondido tampoco se acomoda: la mesa se arma ahí abajo en varios turnos (`../etapas-del-armado.ts`), y en cada uno el navegador volvía a
  // calcular la página entera sin que nadie la viera. Donde no lo entiende, queda escondida igual.
  // Tres cuadraditos dicen que algo viene, recién a las tres décimas: nadie mira una pantalla vacía. También mientras baja lo del stand
  // (`data-mundo-viene`, mundo.ts). Van en esta misma hoja: pedidos aparte llegaban cuando el mundo ya casi estaba. Cuelgan de la página y no de
  // la herramienta, que sin sus hojas está transparente. Con menos movimiento, o con las animaciones apagadas, aparecen igual y quedan quietos.
  const puntos = `:is(${esperando}, body[data-mundo-viene])::before`, quietos = "{ opacity: .5; animation: mundo-esta 1ms .3s backwards; }";
  // Quien llega directo ya mira esos cuadraditos y, si tarda, la palabra (`[data-directo]` en styles.css, que el vigía todavía no sacó). Con el
  // mismo nombre y los mismos tiempos de allá, el navegador sigue la animación donde iba en vez de empezarla de cero. Los quietos, quietos.
  const yaEsperaba = document.documentElement.hasAttribute("data-directo"), sigue = `${esperando}::before { animation: none; }`;
  espera.textContent = `${esperando} { overflow: hidden; }
${esperando} main, body[data-mundo-viene] main { visibility: hidden; }
${esperando} main { content-visibility: hidden; }
${esperando} :is(.mesa-vitrina, .ficha-escena), ${esperando} > :is(#siguiente, #sin-cuenta-franja, footer) { display: none !important; }
${cab} { position: fixed; inset: 0 0 auto; background: none; border: 0; }
${cab} .bar { max-width: none; min-height: 60px; padding: 7px 12px; gap: 8px; flex-wrap: nowrap; }
${cab} :is(.topnav, .langs, .netbadge:not(.bad)) { display: none !important; }
${cab} .wordmark { gap: 10px; font-size: 19px; }
${cab} .wordmark .wm-text { display: inline !important; }
${cab} .wm-llama { width: 36px; height: 36px; border: 2px solid #191919; border-radius: 10px; }
${cab} .header-lado { display: flex; align-items: center; gap: 6px; margin-left: auto; }
${cab} #wallet-box .cuenta-chip { min-width: 46px; min-height: 46px; margin: 0; padding: 0 12px; border: 0; border-radius: 13px; box-shadow: none; font-size: 16px; font-weight: 800; }
@media (max-width: 699px) { ${cab} :is(.cc-t, .cc-txt) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
@media (min-width: 700px) { ${cab} .bar { min-height: 70px; padding: 11px 20px 11px 24px; } ${cab} .wordmark { font-size: 21px; } }
@media (max-width: 359px) { ${cab} .wordmark .wm-text { display: none !important; } }
@keyframes mundo-viene { 0%, 100% { opacity: 0; } 50% { opacity: .7; } }
@keyframes mundo-esta { 0%, 100% { opacity: 0; } }
${puntos} { content: ""; position: fixed; left: calc(50% - 7px); top: 45%; width: 14px; height: 14px; background: currentColor; box-shadow: -28px 0, 28px 0; animation: mundo-viene 1s ease-in-out .3s infinite backwards; }
${esperando}::after { content: "Cargando..."; position: fixed; left: 0; right: 0; top: calc(45% + 34px); text-align: center; font-size: 18px; font-weight: 800; animation: ${yaEsperaba ? "algo-tarda .3s 1.5s" : "mundo-esta 1ms 5s"} backwards; }
html[lang="en"] ${esperando}::after { content: "Loading..."; }
@media (prefers-reduced-motion: reduce) { ${puntos} ${quietos} }
html[data-mov="apagado"] ${puntos} ${quietos}${yaEsperaba ? `
@media (prefers-reduced-motion: reduce) { ${sigue} }
html[data-mov="apagado"] ${sigue}` : ""}`;
  document.head.append(espera);
  tarda = false;
  // La espera corre desde que se abre la herramienta: leyendo la portada no se espera nada.
  alAbrirse(() => setTimeout(() => {
    if (body.dataset.mundoListo) return;
    tarda = true;
    quedaLaMesa();
  }, TOPE_DEL_MUNDO_MS));
  return true;
}

/** Lo que oye la página para volver a pintar la mesa sin el mundo. */
export const SIN_EL_MUNDO = "tinkazo:sin-mundo";

/** El mundo no llegó, o todavía no: se ve la mesa, como con su propia bandera. */
export function quedaLaMesa(): void {
  delete document.body.dataset.mundo;
  mundoListo();
  document.dispatchEvent(new Event(SIN_EL_MUNDO));
}

/** El mundo terminó de bajar: se arma ya. Si tardó y se está mirando la mesa, recién cuando la persona sale de ella. */
export function cuandoVaElMundo(armar: () => void): void {
  const { body } = document;
  const enLaMesa = (): boolean => tarda && body.dataset.vista === "app" && body.dataset.tab !== "historial";
  const va = (): void => {
    body.dataset.mundo = "1";
    armar();
  };
  if (!enLaMesa()) return va();
  const mo = new MutationObserver(() => {
    if (enLaMesa()) return;
    mo.disconnect();
    va();
  });
  mo.observe(body, { attributeFilter: ["data-vista", "data-tab"] });
}

/** Ya se puede ver la herramienta: el mundo está armado, no llegó, o tardó de más. */
export const mundoListo = (): void => {
  document.body.dataset.mundoListo = "1";
};
