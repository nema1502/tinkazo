import { acortar } from "../../enlace-corto";

/** Cada cuánto se vuelve a pedir el enlace corto que no llegó, y lo que se le espera cada vez. */
const OTRO_CORTO_MS = 10_000;

/**
 * El enlace corto no llegó a tiempo y el QR del resultado salió con el largo, que tiene tantos cuadraditos que ningún celular lo lee. Se
 * lo vuelve a pedir mientras el resultado siga a la vista. Que no salió ya se avisó la primera vez.
 */
export function insistirConElCorto(c: { soltar: Array<() => void> }, largo: string, sigue: () => boolean, llego: (corto: string) => unknown): void {
  let reloj: ReturnType<typeof setTimeout>;
  const esperar = (): void => {
    reloj = setTimeout(async () => {
      const otro = sigue() ? await acortar(largo, { callado: true, espera: OTRO_CORTO_MS }) : null;
      if (!sigue()) return;
      if (otro) llego(otro.corto);
      else esperar();
    }, OTRO_CORTO_MS);
  };
  esperar();
  c.soltar.push(() => clearTimeout(reloj));
}
