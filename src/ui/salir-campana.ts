import { t } from "../i18n";
import { direccionDelPanel } from "../campana/direccion-del-panel";
import { accesosQueVuelven, borrarLasCampanas, borrarLosViejos, lasCampanasAlSalir } from "../sala/campana-al-salir";
import { AVISO_BORRADA, ponerAlFrente, salaDevuelveCampanas } from "../sala/campana-org";
import { sacarDelCuadro } from "./cuadro-al-salir";
import { abrirDialogo, botonPrincipal } from "./dialogo";
import type { ComoSeSale } from "./salir-campana-carga";

/**
 * Después de Salir, si este navegador guarda una campaña viva de quien salió (#845): la que se puede retomar con la cuenta se ofrece
 * borrar, y la que no, queda y se dice, con un botón para ir a ella. Qué es cada cosa lo decide `sala/campana-al-salir.ts`.
 *
 * Antes de ofrecerlo se le pregunta a la sala si la devuelve: sin un sí claro, la campaña queda y se dice.
 *
 * No se borra sola: con una campaña en curso, quien organiza se quedaría sin manejarla acá. Cerrar la pregunta es dejarla. Salir ya
 * terminó cuando aparece, así que esperar la respuesta no frena a nadie.
 */

function elAlmacen(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** `vuelven`: si la sala devuelve hoy las campañas de una cuenta. Solo `true` es un sí. */
export async function mirarLaCampanaAlSalir(cuentas: readonly string[], como: ComoSeSale, vuelven: () => Promise<boolean | null> = () => salaDevuelveCampanas()): Promise<void> {
  const almacen = elAlmacen();
  /** Dice lo que queda, con el botón que lleva a su panel, en el modo de esa campaña. `borrada`: recién se borró otra. */
  const decirQueQueda = (borrada = false): void => {
    const { seRetoman, quedan } = lasCampanasAlSalir(almacen, cuentas, Date.now());
    const una = [...quedan, ...seRetoman][0];
    if (!una) return borrada ? como.decir(t("salirCampanaBorrada"), { bien: true, rotulo: t("salirCampanaTus"), direccion: direccionDelPanel(location.search) }) : undefined;
    como.decir(borrada ? `${t("salirCampanaBorrada")} ${t("salirCampanaOtra")}` : t("salirCampanaQueda"), {
      rotulo: t("salirCampanaVer"),
      direccion: direccionDelPanel(location.search, una.sala.red === "testnet"),
      // Sin cuenta el panel abre la del lugar principal, que puede ser de otra persona.
      antes: () => ponerAlFrente(almacen, una.sala.id, Date.now()),
    });
  };
  // Otra pestaña está sorteando con esa cuenta: necesita todo lo guardado. Acá solo se dice que la campaña queda.
  if (como.ocupada()) return como.cuandoSePueda(() => decirQueQueda());
  borrarLosViejos(almacen, cuentas, Date.now());
  const seRetoman = (): boolean => lasCampanasAlSalir(almacen, cuentas, Date.now()).seRetoman.length > 0;
  const algoVuelve = seRetoman() || accesosQueVuelven(almacen, cuentas, Date.now());
  const vuelve = algoVuelve && (await vuelven().catch(() => null)) === true;
  if (vuelve && !como.ocupada()) accesosQueVuelven(almacen, cuentas, Date.now(), true);
  como.cuandoSePueda(() => (vuelve && !como.ocupada() && seRetoman() ? preguntar() : decirQueQueda()));

  function preguntar(): void {
    const dlg = abrirDialogo({ titulo: t("salirCampanaT"), onCerrar: () => document.removeEventListener("tinkazo:sesion", alEntrarAlguien) });
    // Entró alguien con la pregunta abierta: ya no es para esa persona.
    function alEntrarAlguien(e: Event): void {
      if ((e as CustomEvent<string | null>).detail) dlg.cerrar();
    }
    document.addEventListener("tinkazo:sesion", alEntrarAlguien);
    dlg.card.classList.add("salir-campana");
    const texto = document.createElement("p");
    texto.id = "salir-campana-texto";
    texto.textContent = t("salirCampanaTexto");
    dlg.card.setAttribute("aria-describedby", texto.id);
    dlg.cuerpo.append(texto);
    const dejar = botonPrincipal(t("salirCampanaDejar"));
    dejar.addEventListener("click", () => dlg.cerrar());
    const borrar = document.createElement("button");
    borrar.type = "button";
    borrar.className = "mini ghost";
    borrar.textContent = t("salirCampanaBorrar");
    borrar.addEventListener("click", () => {
      dlg.cerrar();
      // Mientras se preguntaba, otra pestaña pudo sellar la lista o empezar a sortear: entonces ya no se puede retomar, y queda.
      if (como.ocupada() || !seRetoman()) return decirQueQueda();
      borrarLasCampanas(almacen, cuentas, Date.now(), (huellas) => {
        sacarDelCuadro(huellas);
        document.dispatchEvent(new Event(AVISO_BORRADA));
      });
      decirQueQueda(true);
    });
    dlg.pie.append(dejar, borrar);
  }
}
