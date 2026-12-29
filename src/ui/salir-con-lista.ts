import { esDeUnaCampana } from "./pagina-de-campana";
import { abrirDialogo, botonPrincipal } from "./dialogo";
import { hayApartadas } from "./apartadas";
import { hayUnaGuardadaDe } from "./lista-un-dia";
import { loQueSeArmaba } from "./participants";
import { tx } from "./sorteo-empezado-textos";

/**
 * Salir borra la lista que se estaba armando (#744): en una compu compartida no le queda a quien viene después. Quien la pegó con la cuenta
 * equivocada la perdería sin saberlo, así que Salir lo dice antes, con cambiar de cuenta a un toque, que la conserva. Sin una lista a medio
 * armar, Salir sale. La gente que dejó otro sorteo no cuenta: sigue en Mis sorteos.
 */
export function hayListaQueSeBorra(cuenta: string | null): boolean {
  const escrita = document.getElementById("ta") !== null && !esDeUnaCampana() && loQueSeArmaba().trim() !== "";
  return escrita || hayApartadas() || hayUnaGuardadaDe(cuenta);
}

/** El título de la ventana de entrar para quien cambia de cuenta con su sesión de Tinkazo todavía adentro: así ve todas las formas. */
export const TITULO_DE_OTRA_CUENTA = (): string => tx("otraCuenta");

export function preguntarAlSalir(cambiar: () => void, salir: () => void): void {
  // La ventana que tenía el botón ya se cerró: al cerrar la pregunta, el foco va a la cuenta de la cabecera.
  const alCerrar = (): void => void (document.activeElement === document.body && document.querySelector<HTMLElement>("#wallet-box .hello")?.focus({ preventScroll: true }));
  const dlg = abrirDialogo({ titulo: tx("salirTitulo"), onCerrar: alCerrar }), dice = document.createElement("p"), borrar = document.createElement("button");
  const seguir = botonPrincipal(tx("salirCambiar"));
  dice.textContent = tx("salirDice");
  borrar.type = "button";
  borrar.className = "ghost";
  borrar.textContent = tx("salirBorrar");
  seguir.dataset.cambiarDeCuenta = "";
  borrar.dataset.salirYBorrar = "";
  const luego = (hacer: () => void) => (): void => {
    dlg.cerrar();
    hacer();
  };
  seguir.addEventListener("click", luego(cambiar));
  borrar.addEventListener("click", luego(salir));
  dlg.cuerpo.append(dice);
  dlg.pie.append(seguir, borrar);
}
