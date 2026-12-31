import { esDeUnaCampana } from "./pagina-de-campana";
import { abrirDialogo, botonPrincipal } from "./dialogo";
import { hayApartadas } from "./apartadas";
import { hayUnaGuardadaDe } from "./lista-un-dia";
import { loQueSeArmaba } from "./participants";
import { tx } from "./sorteo-empezado-textos";

/**
 * Salir borra la lista que se estaba armando (#744): en una compu compartida no le queda a quien viene después. Quien la pegó con la cuenta
 * equivocada la perdería sin saberlo, así que Salir lo dice antes, con cambiar de cuenta a un toque, que la conserva. Sin una lista a medio
 * armar, Salir sale. La gente que dejó otro sorteo no cuenta: sigue en Mis sorteos. Salir en todos (`llave/salir-en-todos.ts`) lo dice en su
 * propia pregunta, que es una sola. Mirar la lista nunca deja a nadie sin poder salir.
 */
export function hayListaQueSeBorra(cuenta: string | null): boolean {
  try {
    const escrita = document.getElementById("ta") !== null && !esDeUnaCampana() && loQueSeArmaba().trim() !== "";
    return escrita || hayApartadas() || hayUnaGuardadaDe(cuenta);
  } catch (e) {
    console.warn("[tinkazo] no se pudo mirar si quedaba una lista", e);
    return false;
  }
}

/** Lo de la cuenta que hace falta acá (`wallet-ui.ts`). */
interface LaCuenta {
  cuenta: string | null;
  adentro: () => boolean;
  /** Está entrando alguien, o es el momento del sorteo: no se pregunta nada. */
  ocupada: () => boolean;
  salir: (paraCambiar?: boolean) => Promise<void>;
  entrar: (pedido: { alQuedarAfuera: () => void; motivo?: string }) => unknown;
}

/** Cómo preguntarlo, si al salir se borra una lista. Si no, null. */
export function loQuePregunta(la: LaCuenta, alSalir: () => void): (() => void) | null {
  if (!hayListaQueSeBorra(la.cuenta)) return null;
  const preguntar = (): void => preguntarAlSalir(cambiar, () => {
    alSalir();
    void la.salir();
  });
  // Se arrepintió de entrar con otra: la lista sigue a la vista, y sin nadie adentro no hay botón Salir. Se vuelve a preguntar, con la
  // ventana ya cerrada del todo.
  const alQuedarAfuera = (): void => void setTimeout(() => la.adentro() || la.ocupada() || preguntar());
  // Con su sesión de Tinkazo todavía adentro, la ventana lleva título: así se ven todas las formas.
  const cambiar = (): void => void la.salir(true).catch(() => undefined).then(() => la.entrar({ alQuedarAfuera, ...(la.adentro() ? { motivo: tx("otraCuenta") } : {}) }));
  return preguntar;
}

function preguntarAlSalir(cambiar: () => void, salir: () => void): void {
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
