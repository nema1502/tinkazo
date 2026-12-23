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

const CLAVE = "tinkazo.mundo";

/**
 * Lo más que la herramienta queda sin verse esperando el mundo. Después se ve la mesa, que hace todo lo mismo. Con dos segundos, una sala
 * con internet lento hacía toda la noche con la cara de antes: quien ya está en la mesa no cambia. Si no baja, no se espera el tope.
 */
export const TOPE_DEL_MUNDO_MS = 8000;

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
  const esperando = 'body[data-mundo="1"][data-vista="app"]:not([data-mundo-listo])', cab = `${esperando} > header`;
  espera.textContent = `${esperando} { overflow: hidden; }
${esperando} main, body[data-mundo-viene] main { visibility: hidden; }
${esperando} :is(.mesa-vitrina, .ficha-escena) { display: none !important; }
${cab} { position: fixed; inset: 0 0 auto; background: none; border: 0; }
${cab} .bar { max-width: none; min-height: 60px; padding: 7px 12px; gap: 8px; flex-wrap: nowrap; }
${cab} .topnav, ${cab} .langs { display: none !important; }
${cab} .wordmark { gap: 10px; font-size: 19px; }
${cab} .wordmark .wm-text { display: inline !important; }
${cab} .wm-llama { width: 36px; height: 36px; border: 2px solid #191919; border-radius: 10px; }
${cab} .header-lado { display: flex; align-items: center; gap: 6px; margin-left: auto; }
${cab} .cuenta-chip { min-width: 46px; min-height: 46px; margin: 0; padding: 0 12px; border: 0; border-radius: 13px; font-size: 16px; font-weight: 800; }
@media (max-width: 699px) { ${cab} :is(.cc-t, .cc-txt) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
@media (min-width: 700px) { ${cab} .bar { min-height: 70px; padding: 11px 20px 11px 24px; } ${cab} .wordmark { font-size: 21px; } }
@media (max-width: 359px) { ${cab} .wordmark .wm-text { display: none !important; } }`;
  document.head.append(espera);
  // Los cuadraditos que dicen que algo viene. Si no bajan, se espera igual y sin ellos.
  void import("./espera").then((m) => espera.append(m.SE_ESTA_ARMANDO)).catch(() => undefined);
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
