/**
 * Lo que solo pinta una campaña de personas en la primera parte de la página del celular: la entrada con el botón de Google del
 * sitio en la vista previa, y No soy yo con su pregunta corta en la espera. Baja con la conexión de personas
 * (`conectar-persona.ts`), que la página pide antes de montar el celular de una campaña de personas, y llega a las pantallas por
 * `deps.persona.pantallas`: una campaña de cuentas no lo baja nunca. Pinta con los textos del HTML de la página
 * (`partes-del-celular.ts`).
 */

import { boton, parrafo, type OlvidoDeLaPersona } from "./adentro";
import type { BotonDeGoogle, DepsDelCelular, SesionDelCelular } from "./celular";
import { caja } from "./piezas";
import { ponerAbrirAfuera } from "./abrir-en-app";
import { CLAVES_DE_ENTRADA } from "./previa";

/**
 * La entrada de una campaña de personas en la barra de acción de la vista previa: el botón de Google del sitio en lugar de
 * Entrar. Al entrar sigue Hola, como en las demás. Si Google no baja o no entrega nada, se dice y queda un solo botón: probar de
 * nuevo, que arma el de Google otra vez. Devuelve cómo sacar el botón que esté a la vista.
 */
export function pintarLaEntradaDePersona(
  accion: HTMLElement,
  deps: DepsDelCelular,
  google: BotonDeGoogle,
  alEntrar: (sesion: SesionDelCelular) => void,
  _programar: (f: () => void, ms: number) => number,
): () => void {
  parrafo(accion, deps.tx("cpEntrarNotaPersona"), "cmp-apoyo");
  const falla = parrafo(accion, "", "cmp-error");
  falla.hidden = true;
  const sitio = caja("cmp-google");
  accion.append(sitio);
  let sacar: () => void = () => undefined;
  const armar = (): void => {
    sacar = google.montar(sitio, alEntrar, (motivo) => {
      sacar();
      falla.textContent = deps.tx(CLAVES_DE_ENTRADA[motivo]);
      falla.hidden = false;
      boton(sitio, deps.tx("cpProbarDeNuevo"), "primary", () => {
        falla.hidden = true;
        sitio.replaceChildren();
        armar();
      });
      // Quien abrió el enlace desde una aplicación que Google no deja entrar puede abrirlo en el navegador en un toque, aunque esta
      // página no haya reconocido esa aplicación. Sin otro camino, el mismo botón copia el enlace.
      const aviso = parrafo(sitio, deps.tx("cpEnApp"), "cmp-en-app");
      aviso.setAttribute("role", "status");
      aviso.setAttribute("aria-live", "polite");
      ponerAbrirAfuera(boton(sitio, deps.tx("cpAbrirNavegador"), "cmp-de-texto", () => undefined), aviso, sitio, deps);
    }, deps.tx("cpCargando"));
  };
  armar();
  return () => sacar();
}

/**
 * No soy yo en la espera de una campaña de personas. El primer toque pide una confirmación corta: en lugar del botón van la
 * pregunta y dos acciones, sin salir de la pantalla ni usar ventanas del navegador. Es un grupo con nombre que recibe el foco al
 * aparecer: un lector de pantalla lee la pregunta ahí, y no depende de una región viva que nace con el texto puesto.
 */
export function pintarElOlvido(izq: HTMLElement, deps: DepsDelCelular, olvido: OlvidoDeLaPersona): void {
  if (!olvido.confirmando) {
    boton(izq, deps.tx("cpNoSoyYo"), "cmp-otra-cuenta cmp-olvidar", olvido.alPedir);
    return;
  }
  const pregunta = caja("cmp-olvidar-pregunta");
  pregunta.setAttribute("role", "group");
  pregunta.tabIndex = -1;
  const texto = parrafo(pregunta, deps.tx("cpOlvidarPregunta"));
  texto.id = "cmp-olvidar-texto";
  pregunta.setAttribute("aria-labelledby", texto.id);
  const acciones = caja("cmp-olvidar-pregunta-acciones");
  // Cancelar va primero: quien tocó No soy yo sin querer y toca de nuevo en el mismo lugar cae en la acción que no suelta nada.
  const no = boton(acciones, deps.tx("cpOlvidarNo"), "cmp-otra-cuenta cmp-olvidar-no", olvido.alCancelar);
  const si = boton(acciones, deps.tx("cpOtraCuenta"), "cmp-otra-cuenta cmp-olvidar-si", olvido.alConfirmar);
  si.disabled = no.disabled = olvido.ocupado === true;
  pregunta.append(acciones);
  izq.append(pregunta);
}

/** Las dos piezas, como las pide `deps.persona.pantallas`. */
export interface PantallasDePersona {
  entrada: typeof pintarLaEntradaDePersona;
  olvido: typeof pintarElOlvido;
}

export const PANTALLAS_DE_PERSONA: PantallasDePersona = { entrada: pintarLaEntradaDePersona, olvido: pintarElOlvido };
