import { acortar, ESPERA_ALTA_MS, valeInsistir } from "../../enlace-corto";

/** Cuánto se espera antes de cada pedido, en segundos: cada vez más, y después del último no se pide más. El cupo es de toda la sala. */
const PAUSAS = [10, 20, 40, 80, 160];

/**
 * El enlace corto no llegó y el QR del resultado salió con el largo, que tiene tantos cuadraditos que ningún celular lo lee. Se lo vuelve
 * a pedir, de a uno por vez, mientras el resultado siga a la vista. Que no salió ya se avisó la primera vez. `seRinde`: no va a llegar.
 */
export function insistirConElCorto(c: { soltar: Array<() => void> }, largo: string, sigue: () => boolean, llego: (corto: string) => unknown, seRinde: () => void): void {
  let reloj: ReturnType<typeof setTimeout> | undefined, va = 0;
  const esperar = (): void => {
    const pausa = PAUSAS[va];
    if (pausa === undefined || !valeInsistir(largo)) return seRinde();
    reloj = setTimeout(async () => {
      if (!sigue()) return;
      // Con la pestaña tapada nadie lo lee: no gasta un pedido.
      if (document.hidden) return esperar();
      va++;
      const otro = await acortar(largo, { callado: true, espera: ESPERA_ALTA_MS });
      if (!sigue()) return;
      if (otro) llego(otro.corto);
      else esperar();
    }, pausa * 1000);
  };
  esperar();
  c.soltar.push(() => clearTimeout(reloj));
}
