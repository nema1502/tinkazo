/**
 * El momento de recién llegada (issue 850): la persona acaba de entrar, o de abrir la herramienta, y todavía no tocó ni desplazó nada. Es
 * el único momento en que el permiso por horas se ofrece solo. Saber si se puede ofrecer lleva varias lecturas de red, y con el wifi de un
 * salón terminaban varios segundos después: la pantalla caía encima de la lista, justo cuando la persona iba a sortear. Lo que llega tarde
 * espera al resultado (`huella-despues.ts`) o a Tu cuenta.
 *
 * El reloj empieza cuando se ve la página, no cuando baja este archivo. Con cualquier toque el momento terminó.
 */

/** Cuánto dura: lo que se tarda en mirar la pantalla recién abierta antes de ponerse a hacer algo. */
export const VENTANA_DE_LLEGADA_MS = 5_000;

let desde: number | null = null;
let toco = false;
let mirando = false;
let enLaHerramienta = false;

/** Empieza de nuevo: acaba de entrar, de abrir la herramienta o de dejar listo este aparato. */
export function llego(): void {
  desde = Date.now();
  toco = false;
}

/** Ya se puso a hacer algo: lo que quedara por ofrecerse solo no se ofrece más. */
export function yaEmpezo(): void {
  toco = true;
}

export function recienLlego(): boolean {
  mirarLaLlegada();
  return desde !== null && !toco && Date.now() - desde <= VENTANA_DE_LLEGADA_MS;
}

/** Hace cuánto que se ve la página. Sin ese dato, desde ahora: todavía no se pintó. */
function haceCuantoSeVe(): number {
  const pintada = performance.getEntriesByName?.("first-contentful-paint")[0]?.startTime;
  return pintada === undefined ? 0 : Math.max(0, performance.now() - pintada);
}

function mirarLaVista(): void {
  const abierta = document.body.dataset.vista === "app";
  if (abierta && !enLaHerramienta) llego();
  enLaHerramienta = abierta;
}

/** Se pone a mirar, una vez por página: cuándo se abre la herramienta y si ya tocó algo. Que alguien entró lo avisa `llego`. */
export function mirarLaLlegada(): void {
  if (mirando) return mirarLaVista();
  mirando = true;
  mirarLaVista();
  // La página ya estaba abierta cuando esto bajó: cuenta desde que se vio, y un toque de antes también cuenta.
  if (enLaHerramienta) {
    desde = Date.now() - haceCuantoSeVe();
    toco = navigator.userActivation?.hasBeenActive === true;
  }
  if (typeof MutationObserver !== "undefined") new MutationObserver(mirarLaVista).observe(document.body, { attributes: true, attributeFilter: ["data-vista"] });
  for (const gesto of ["pointerdown", "keydown", "wheel", "touchmove"]) document.addEventListener(gesto, yaEmpezo, { capture: true, passive: true });
}
