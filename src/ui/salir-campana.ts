import { t } from "../i18n";
import { guardaCampanaDe, olvidarCampanaDe } from "../sala/campana-org";
import { abrirDialogo, botonPrincipal } from "./dialogo";

/**
 * Después de Salir, si esta compu guarda la campaña de la cuenta que salió (#845). El token de la sala sigue en el navegador y con él
 * se manejan las fases, se quita gente y se ven los códigos de entrega: en una compu prestada, quien venga después lo encuentra.
 *
 * No se borra solo: con una campaña en curso, quien organiza se quedaría sin manejarla desde acá. Se pregunta, y cerrar la pregunta la
 * deja guardada. Salir ya terminó cuando aparece, así que esperar la respuesta no frena a nadie (Dejá tu cuenta lista corta Salir a los
 * pocos segundos). Lo de otras cuentas no se toca. Sin campaña guardada no aparece nada: Salir queda como siempre.
 */

function elAlmacen(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Abre la pregunta si hace falta. Devuelve si la abrió. */
export function ofrecerBorrarLaCampana(cuenta: string, almacen: Storage | null = elAlmacen()): boolean {
  if (!guardaCampanaDe(almacen, cuenta)) return false;
  const dlg = abrirDialogo({ titulo: t("salirCampanaT") });
  dlg.card.classList.add("salir-campana");
  const texto = document.createElement("p");
  texto.textContent = t("salirCampanaTexto");
  const retomar = document.createElement("p");
  retomar.textContent = t("salirCampanaRetomar");
  dlg.cuerpo.append(texto, retomar);
  const borrar = botonPrincipal(t("salirCampanaBorrar"));
  borrar.addEventListener("click", () => {
    olvidarCampanaDe(almacen, cuenta);
    dlg.cerrar();
    const vivo = document.getElementById("cuenta-aviso");
    if (vivo) vivo.textContent = t("salirCampanaBorrada");
  });
  const dejar = document.createElement("button");
  dejar.type = "button";
  dejar.className = "mini ghost";
  dejar.textContent = t("salirCampanaDejar");
  dejar.addEventListener("click", () => dlg.cerrar());
  dlg.pie.append(borrar, dejar);
  return true;
}
