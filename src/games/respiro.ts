import { musicBreath } from "../music";
import { APARTE, EN_EL_GOLPE } from "../ui/tapa-la-sala";

/**
 * El silencio de antes del golpe, en cualquiera de los juegos: la música se corta una sola vez. Quien había vuelto a la página con Atrás
 * vive el golpe: el show que seguía aparte se muestra acá, y desde este cuadro Atrás ya no lo esconde (#955). Se llama en cada cuadro.
 */
export function crearRespiro(): (llego: boolean, cortaLaMusica?: boolean) => void {
  let ya = false;
  return (llego, cortaLaMusica = true) => {
    if (!llego) return;
    document.body.removeAttribute(APARTE);
    if (!ya) document.body.setAttribute(EN_EL_GOLPE, "");
    if (!ya && cortaLaMusica) musicBreath();
    ya = true;
  };
}
