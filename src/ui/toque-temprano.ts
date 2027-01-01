/**
 * El toque en Entrar, en Probar con un ejemplo o en Probarlo en mi stand que llegó antes que el código. El vigía de la carga
 * (`../vigia-de-carga.js`), que corre desde el primer momento, o la portada (`../portada-carga.ts`), mientras baja la herramienta, lo
 * dejan guardado en el botón (`data-tocado`), y acá se cumple con la página armada: el botón se toca
 * solo y hace lo mismo que siempre, ni más ni menos. Entrar abre la ventana de entrar, nunca la de Google, que pide un toque de verdad.
 *
 * Seguir leyendo no lo olvida: la herramienta tarda, y deslizar mientras tanto no es arrepentirse. Sí lo olvida que la persona ya esté en
 * otra cosa: tocó otro control, hay algo abierto encima, está entrando con su
 * cuenta, o llegó con un enlace que trae lo suyo. La sala de quien mira o participa y la clave de un premio las lee del fragmento lo
 * que baja aparte, después de esto, y el ejemplo cambia la dirección. El cupón ya se guardó (`iniciarCupon`, en main.ts).
 */
import { enPractica } from "../ensayo-modo";
import { estadoDeLaCuenta } from "./wallet-ui";

/** La portada sigue a la vista, sin nada encima, y nadie está entrando con su cuenta. */
const nadaCambio = (): boolean =>
  document.body.dataset.vista === "portada" && !enPractica() && estadoDeLaCuenta().estado !== "conectando" && !document.querySelector("dialog[open], .modal-back, .ent-velo");

const elEnlaceTraeLoSuyo = (): boolean => /^#(espectador|participante|juntos|cobrar)=/.test(location.hash);

/** Está en la página, aunque haya quedado más arriba o más abajo. Uno escondido no se puede haber querido tocar. */
const esta = (boton: Element): boolean => boton.getBoundingClientRect().width > 0;

/** Se llama una vez, con los botones ya escuchando. Toca como mucho una vez, y nunca en el mismo turno. */
export async function cumplirElToqueTemprano(): Promise<void> {
  const boton = document.querySelector<HTMLElement>("[data-tocado]");
  if (!boton) return;
  const conLoSuyo = elEnlaceTraeLoSuyo();
  // Lo que `main.ts` arma después del ejemplo (el stand, la red) corre en este mismo turno. La mesa por momentos puede venir en el que
  // sigue (`etapas-del-armado.ts`): se arma leyendo cómo quedó la página, así que lo que abre este toque no la necesita lista.
  await new Promise((listo) => setTimeout(listo));
  boton.removeAttribute("data-tocado");
  document.getElementById("toque-aviso")?.replaceChildren();
  if (!conLoSuyo && esta(boton) && nadaCambio()) boton.click();
}
