import { cuentaConectada } from "../campana/en-curso";
import { conDemo } from "../ensayo-modo";
import { huellaLogo, validarLogo } from "../logo";
import { alCambiarLogo, esDePrueba, guardarLogo, logoActual, quitarLogo } from "../logo-guardado";
import { activaVencida, alCambiarLaMarca, anotarActiva, anotarDuena, esDeOtraCuenta, guardarMarca, marcaActiva, marcaGuardada, ponerAvisoDeLaMarca } from "./marca";

/**
 * Poner y sacar la marca de un sorteo. Con la marca puesta, su logo es el del próximo sorteo, en el mismo lugar donde vivió siempre
 * (`logo-guardado.ts`): el sello, la espera, el show, la foto y el enlace no se enteran de que ahora viene de una marca. Sin marca no
 * hay logo puesto, y ninguna pantalla lo ofrece.
 *
 * En la demostración (`?demo=`) nunca hay marca, y acá no se toca nada: lo guardado es de los sorteos de verdad, también los de otra pestaña.
 */
const sinTocar = (): boolean => conDemo() || esDePrueba();

/** Pone el logo de la marca activa como el del próximo sorteo. */
function ponerElLogo(): void {
  const l = marcaActiva()?.logo, leido = l ? validarLogo(l) : null;
  if (leido) {
    if (logoActual()?.huella !== huellaLogo(leido.logo)) guardarLogo(leido);
  } else if (logoActual()) quitarLogo();
}

/** Sortear ahora con mi marca. Devuelve false si todavía no hay una. */
export function sortearConMiMarca(): boolean {
  if (conDemo() || !anotarActiva(true)) return false;
  ponerAvisoDeLaMarca(null);
  ponerElLogo();
  return true;
}
/** Sin mi marca: el próximo sorteo es común. La marca queda guardada para la otra vez. */
export function sortearSinMiMarca(): void {
  if (conDemo()) return;
  anotarActiva(false);
  if (!esDePrueba() && logoActual()) quitarLogo();
}

/**
 * Un logo puesto de antes, cuando el logo era para cualquier sorteo, sigue puesto: pasa a ser el de Tu marca, y esa marca queda puesta.
 * Nadie tiene que hacer un paso más con la gente adelante. Si el navegador no tiene lugar para guardarla, vale hasta recargar, el logo no se
 * saca y la próxima vez se intenta otra vez. Si Tu marca ya tenía otro logo, el de antes queda en Tus logos y se dice que hay una marca.
 * Devuelve si había uno.
 */
export function guardarElDeAntes(): boolean {
  if (sinTocar() || marcaActiva()) return false;
  const l = logoActual();
  if (!l) return false;
  if (esDeOtraCuenta(l.huella)) {
    quitarLogo();
    return false;
  }
  // La que se guardó, no la que se arma con la última campaña: el logo de una campaña no es un motivo para perder este.
  const suyo = marcaGuardada()?.logo;
  if (suyo && huellaLogo(suyo) !== l.huella) {
    ponerAvisoDeLaMarca("espera");
    quitarLogo();
    return true;
  }
  if (!suyo) guardarMarca({ logo: l.logo, oscuro: null });
  sortearConMiMarca();
  ponerAvisoDeLaMarca("puesto");
  return true;
}

let puesto = false;
/** Al abrir la herramienta: la marca de otro día espera, el logo de antes pasa a Tu marca, y el de la marca puesta queda listo. */
export function iniciarLaMarca(enCurso: () => boolean = () => false): void {
  if (!conDemo() && activaVencida() && !enCurso()) {
    // Se saca, y se dice: quien vuelve al otro día la pone de nuevo con un toque, y no se entera en pleno show.
    sortearSinMiMarca();
    ponerAvisoDeLaMarca("vencida");
  }
  guardarElDeAntes();
  if (marcaActiva() && !esDePrueba()) ponerElLogo();
  if (puesto) return;
  puesto = true;
  // Lo que se edita en la herramienta con la marca puesta es el logo de la marca. Quitarlo del próximo sorteo no lo borra de ella.
  alCambiarLogo(() => {
    const l = logoActual(), m = marcaActiva();
    if (l && m && !esDePrueba() && (!m.logo || huellaLogo(m.logo) !== l.huella)) guardarMarca({ logo: l.logo });
  });
  // Y al revés: lo que se cambia en Tu marca es el logo del próximo sorteo.
  alCambiarLaMarca(() => {
    if (marcaActiva() && !esDePrueba()) ponerElLogo();
  });
  document.addEventListener("tinkazo:cuenta", () => {
    if (conDemo()) return;
    const c = cuentaConectada();
    if (c) anotarDuena(c);
    // Entró otra cuenta: la marca de la anterior no va en los sorteos de esta. Si vuelve la primera, vuelve su logo.
    if (!esDePrueba() && !enCurso()) ponerElLogo();
  });
}
