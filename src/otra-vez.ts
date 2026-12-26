/**
 * Una imagen que no bajó vuelve a pedirse sola. La usan los premios y los iconos (`premios-vivos/`), la llama, las cosas y la gente
 * (`ui/imagen-caida.ts`) y el juego sin 3D (`games/mundo/en-llama.ts`). No importa nada: la carga también el celular de quien se anota.
 */

/**
 * Cuánto se espera para pedir otra vez una imagen que no bajó, cada vez más y después siempre lo último. Con señal floja el aparato se cree conectado y nunca avisa que la
 * conexión volvió: por eso hay reloj, y no solo ese aviso.
 */
export const OTRA_VEZ_MS = [3_000, 15_000, 60_000];
/**
 * Las veces que se pide de nuevo una imagen, sumando el reloj, la conexión que vuelve y la pestaña que se mira otra vez: una que no existe no se
 * pide sin fin. La que las gastó se pide una más cada vez que la conexión vuelve: con señal floja se gastan solo desbloqueando el celular.
 */
export const VECES = 10;

interface Pendiente {
  readonly pedir: () => void;
  readonly lugar: Node | undefined;
  readonly gastada: boolean;
}
/** Todas las que esperan, con un solo oyente para todas. */
const esperan = new Set<Pendiente>();
let oye = false;

/** Suelta las que esperaban en una pantalla que ya se cerró. */
export function descartar(): void {
  for (const p of esperan) if (p.lugar?.isConnected === false) esperan.delete(p);
}

function yaMismo({ type }: Event): void {
  descartar();
  const vuelve = type === "online";
  if (!vuelve && (document.visibilityState !== "visible" || !navigator.onLine)) return;
  for (const p of [...esperan]) if (vuelve || !p.gastada) esperan.delete(p) && p.pedir();
}

/** Pide otra vez en un rato. `vez` es cuántas veces ya se insistió, y `lugar`, dónde se ve: si sale de la página, no se pide más. */
export function enUnRato(pedir: () => void, vez: number, lugar?: Node): void {
  const p: Pendiente = { pedir, lugar, gastada: vez >= VECES }, ms = OTRA_VEZ_MS[Math.min(vez, 2)] as number;
  esperan.add(p);
  descartar();
  if (!oye) {
    oye = true;
    addEventListener("online", yaMismo);
    document.addEventListener("visibilitychange", yaMismo);
  }
  // Con algo de azar: en un salón fallan todos los celulares a la vez, y no tienen que volver todos a la vez.
  if (!p.gastada) setTimeout(() => {
    descartar();
    if (navigator.onLine && esperan.delete(p)) pedir();
  }, ms * (1 + Math.random() / 3));
}

/** Cuántas veces ya se insistió con la imagen de cada copia. */
const veces = new WeakMap<Element, number>();

/** Saca de un dibujo una imagen que no bajó, y la pide otra vez en su mismo lugar. La que otro ya sacó no se vuelve a pedir: en una página pueden mirar varios. */
export function otraVez(img: Element): void {
  if (!img.parentNode) return;
  const hueco = new Text(), vez = veces.get(img) ?? 0;
  img.replaceWith(hueco);
  enUnRato(() => {
    // Una copia y no la misma: el navegador no vuelve a pedir la de un elemento que ya falló. Y recién ahora, porque la copia pide su imagen
    // apenas nace, aunque todavía no esté en la página. Va sin verse hasta que baja: si falla, el ícono de imagen rota no llega a aparecer.
    const otra = img.cloneNode() as Element;
    veces.set(otra, vez + 1);
    otra.setAttribute("opacity", "0");
    otra.addEventListener("load", () => otra.removeAttribute("opacity"));
    hueco.replaceWith(otra);
  }, vez, hueco);
}
