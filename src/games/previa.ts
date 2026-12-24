/**
 * Lo que pasa mientras la sala lee el título del juego: el mundo ya está armado detrás, con la hora del juego parada en cero.
 *
 * Es el rato para lo que la placa hace una sola vez (`tres/armado.ts`). El 3D deja acá lo que le falta y el estadio le da un paso por
 * cuadro. Hasta que termina no se muestra: el título sigue con su foto, sin trabarse, y el mundo aparece entero. Si el juego larga antes,
 * se dibuja con lo que haya.
 */
let abierta = false;
let falta: (() => boolean) | null = null;

export const enLaPrevia = (): boolean => abierta;

export function abrirPrevia(si: boolean): void {
  abierta = si;
  falta = null;
}

/** `paso` hace un poco cada vez que se lo llama y devuelve si ya no queda nada. Fuera de la previa nadie lo llamaría: no se guarda. */
export function dejarPendiente(paso: () => boolean): void {
  if (abierta) falta = paso;
}

/** Da un paso de lo que falta. Devuelve si el mundo ya se puede mostrar. */
export function mundoArmado(): boolean {
  if (falta && !falta()) return false;
  falta = null;
  return true;
}
