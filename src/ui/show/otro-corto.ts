import { acortar, ESPERA_ALTA_MS, valeInsistir } from "../../enlace-corto";

/** Cuánto se espera antes de cada pedido, en segundos: cada vez más, y después del último no se pide más. El cupo es de toda la sala. */
const PAUSAS = [10, 20, 40, 80, 160];
/** Lo menos que pasa entre dos pedidos cuando vuelve internet: uno que va y viene no se gasta el cupo. */
const ENTRE_PEDIDOS_MS = 10_000;

/**
 * El enlace corto no llegó y el QR del resultado salió con el largo, que tiene tantos cuadraditos que ningún celular lo lee. Se lo vuelve
 * a pedir, de a uno por vez, mientras el resultado siga a la vista. Sin internet no se gasta ninguno, y cuando vuelve se pide enseguida, con
 * las pausas desde el principio. Que no salió ya se avisó la primera vez.
 */
export function insistirConElCorto(c: { soltar: Array<() => void> }, largo: string, sigue: () => boolean, llego: (corto: string) => unknown): void {
  let reloj: ReturnType<typeof setTimeout> | undefined, va = 0, pidio = -Infinity, pidiendo = false, listo = false;
  const pedir = async (): Promise<void> => {
    if (!sigue()) return;
    // Con la pestaña tapada nadie lo lee, y sin internet no llega: no gasta un pedido.
    if (document.hidden || navigator.onLine === false) return esperar();
    va++;
    pidio = performance.now();
    pidiendo = true;
    const otro = await acortar(largo, { callado: true, espera: ESPERA_ALTA_MS });
    pidiendo = false;
    if (!sigue()) return;
    listo = !!otro;
    if (otro) llego(otro.corto);
    else esperar();
  };
  const esperar = (): void => {
    const pausa = PAUSAS[va];
    if (pausa === undefined || !valeInsistir(largo)) return;
    reloj = setTimeout(() => void pedir(), pausa * 1000);
  };
  const volvio = (): void => {
    if (listo || !sigue() || !valeInsistir(largo)) return;
    va = 0;
    if (pidiendo) return;
    clearTimeout(reloj);
    reloj = setTimeout(() => void pedir(), Math.max(0, pidio + ENTRE_PEDIDOS_MS - performance.now()));
  };
  addEventListener("online", volvio);
  esperar();
  c.soltar.push(() => {
    clearTimeout(reloj);
    removeEventListener("online", volvio);
  });
}
