import { cuentaConectada } from "../campana/en-curso";
import { conDemo } from "../ensayo-modo";
import { huellaLogo, validarLogo } from "../logo";
import { alCambiarLogo, esDePrueba, guardarLogo, logoActual, puestoPerdido, quitarLogo } from "../logo-guardado";
import { activaVencida, alCambiarLaMarca, anotarActiva, anotarDuena, avisoDeLaMarca, conLogoALaMano, esDeOtraCuenta, guardarMarca, hayUnaAjena, leerMarca, marcaActiva, marcaGuardada, oscuroGuardadoDe, ponerAvisoDeLaMarca, renovarActiva, traerLaAjena } from "./marca";

/**
 * Poner y sacar la marca de un sorteo. Con la marca puesta, su logo es el del próximo sorteo, en el mismo lugar donde vivió siempre
 * (`logo-guardado.ts`): el sello, la espera, el show, la foto y el enlace no se enteran de que ahora viene de una marca. Sin marca no
 * hay logo puesto, y ninguna pantalla lo ofrece.
 *
 * En la demostración (`?demo=`) nunca hay marca, y acá no se toca nada: lo guardado es de los sorteos de verdad, también los de otra pestaña.
 */
const sinTocar = (): boolean => conDemo() || esDePrueba();

/** Pone el logo de la marca activa como el del próximo sorteo. Si el puesto es de la marca de otra cuenta, lo saca y lo dice. */
function ponerElLogo(): void {
  const l = marcaActiva()?.logo, leido = l ? validarLogo(l) : null;
  if (leido) {
    if (logoActual()?.huella !== huellaLogo(leido.logo)) guardarLogo(leido);
  } else if (logoActual()) {
    quitarLogo();
    if (hayUnaAjena()) ponerAvisoDeLaMarca("ajena");
  }
}
/** Usarlo acá: el logo que dejó puesto otra cuenta de este aparato va también en los sorteos de esta. */
export function usarLaMarcaDeAca(): void {
  if (!conDemo() && traerLaAjena() && !esDePrueba()) ponerElLogo();
}

/** Un logo puesto de antes, si la marca todavía no tiene uno, pasa a ser el suyo: poner la marca nunca saca un logo sin decirlo. */
function tomarElPuesto(): boolean {
  const l = sinTocar() || marcaActiva() || leerMarca()?.logo ? null : logoActual();
  if (!l || esDeOtraCuenta(l.huella)) return false;
  guardarMarca({ logo: l.logo, oscuro: null });
  return true;
}

/** Sortear ahora con mi marca. Devuelve false si todavía no hay una. */
export function sortearConMiMarca(): boolean {
  if (conDemo()) return false;
  const tomado = tomarElPuesto();
  if (!anotarActiva(true)) return false;
  ponerAvisoDeLaMarca(tomado ? "puesto" : null);
  ponerElLogo();
  return true;
}
/** Sin mi marca: el próximo sorteo es común. La marca queda guardada, y hasta el sorteo siguiente se ofrece volver atrás. */
export function sortearSinMiMarca(): void {
  if (conDemo()) return;
  const estaba = marcaActiva() !== null;
  anotarActiva(false);
  if (!esDePrueba() && logoActual()) quitarLogo();
  if (estaba) ponerAvisoDeLaMarca("sacada");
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
    ponerElLogo();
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

/** Entró otra cuenta con un sorteo sellado y sin sortear: el logo se acomoda recién cuando ese sorteo termina. */
let pendiente = false;
/** Terminó un sorteo: si mientras tanto cambió la cuenta, el próximo ya no lleva el logo de la anterior. */
export function acomodarLoPendiente(): void {
  if (!pendiente) return;
  pendiente = false;
  ponerElLogo();
}

let puesto = false;
/**
 * Al abrir la herramienta: el logo de antes pasa a Tu marca, y el de la marca puesta queda listo. Una marca que viene puesta de otro día
 * sigue puesta, y se dice: quien dejó todo listo la tarde anterior no tiene que hacer nada con la gente adelante.
 */
export function iniciarLaMarca(enCurso: () => boolean = () => false): void {
  if (!conDemo() && activaVencida() && !enCurso()) {
    renovarActiva();
    if (!avisoDeLaMarca()) ponerAvisoDeLaMarca("sigue");
  }
  guardarElDeAntes();
  if (marcaActiva() && !esDePrueba()) ponerElLogo();
  // El navegador perdió el logo que estaba puesto, y no hay una marca de donde sacarlo: el que se elija en su lugar es el de la marca.
  let perdido = !sinTocar() && !marcaActiva() && puestoPerdido();
  if (puesto) return;
  puesto = true;
  // Lo que se edita en la herramienta con la marca puesta es el logo de la marca. Quitarlo del próximo sorteo no lo borra de ella.
  alCambiarLogo(() => {
    const l = logoActual(), m = marcaActiva();
    // Lo mismo si se eligió en Tus logos sin una marca puesta: solo se llega por Para empresas.
    if (l && !m && (perdido || (!sinTocar() && conLogoALaMano()))) {
      perdido = false;
      guardarMarca({ logo: l.logo, oscuro: oscuroGuardadoDe(l.huella) });
      sortearConMiMarca();
      return;
    }
    if (l && m && !esDePrueba() && (!m.logo || huellaLogo(m.logo) !== l.huella)) guardarMarca({ logo: l.logo });
  });
  // Y al revés: lo que se cambia en Tu marca es el logo del próximo sorteo.
  alCambiarLaMarca(() => {
    if (marcaActiva() && !esDePrueba()) ponerElLogo();
  });
  const entro = (): void => {
    if (conDemo()) return;
    const c = cuentaConectada();
    if (c) anotarDuena(c);
    // Entró otra cuenta: la marca de la anterior no va en los sorteos de esta, y se dice. Si vuelve la primera, vuelve su logo.
    if (esDePrueba()) return;
    if (enCurso()) pendiente = true;
    else ponerElLogo();
  };
  document.addEventListener("tinkazo:cuenta", entro);
  // La cuenta pudo volver antes de que esto bajara.
  if (cuentaConectada()) entro();
}
