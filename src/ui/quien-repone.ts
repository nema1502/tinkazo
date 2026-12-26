/**
 * ¿Al recargar, el sorteo que está a la vista vuelve a su lugar? Eso lo hace la pantalla del mundo (`mundo/noche.ts`), que baja aparte y
 * puede no estar: por eso avisa ella, y quien ofrece recargar pregunta acá. Sin ella, nadie lo repone.
 */
let repone: () => boolean = () => false;
export const ponerQuienRepone = (quien: () => boolean): void => void (repone = quien);
export const alRecargarVuelve = (): boolean => repone();
