/**
 * El toque en Entrar o en Probar con un ejemplo que llegó antes que el código. El vigía de la carga (`../vigia-de-carga.js`), que
 * corre desde el primer momento, lo deja guardado en el botón (`data-tocado`), y acá se cumple con la página armada: el botón se toca
 * solo y hace lo mismo que siempre, ni más ni menos. Entrar abre la ventana de entrar, nunca la de Google, que pide un toque de verdad.
 *
 * Se olvida si la persona ya está en otra cosa: siguió leyendo y el botón no se ve, hay algo abierto encima, está entrando con su
 * cuenta, o llegó con un enlace que trae lo suyo. La sala de quien mira o participa y la clave de un premio las lee del fragmento lo
 * que baja aparte, después de esto, y el ejemplo cambia la dirección. El cupón ya se guardó (`iniciarCupon`, en main.ts).
 */
import { enPractica } from "../ensayo-modo";
import { estadoDeLaCuenta } from "./wallet-ui";

/** La portada sigue a la vista, sin nada encima, y nadie está entrando con su cuenta. */
const nadaCambio = (): boolean =>
  document.body.dataset.vista === "portada" && !enPractica() && estadoDeLaCuenta().estado !== "conectando" && !document.querySelector("dialog[open], .modal-back, .ent-velo");

const elEnlaceTraeLoSuyo = (): boolean => /^#(espectador|participante|juntos|cobrar)=/.test(location.hash);

const seVe = (boton: Element): boolean => {
  const { width, top, bottom } = boton.getBoundingClientRect();
  return width > 0 && bottom > 0 && top < innerHeight;
};

/** Se llama una vez, con los botones ya escuchando. Toca como mucho una vez, y nunca en el mismo turno. */
export async function cumplirElToqueTemprano(): Promise<void> {
  const boton = document.querySelector<HTMLElement>("[data-tocado]");
  if (!boton) return;
  const conLoSuyo = elEnlaceTraeLoSuyo();
  // Lo que `main.ts` arma después del ejemplo (el stand, la red, la mesa por momentos) corre en este mismo turno.
  await new Promise((listo) => setTimeout(listo));
  boton.removeAttribute("data-tocado");
  document.getElementById("toque-aviso")?.replaceChildren();
  if (!conLoSuyo && seVe(boton) && nadaCambio()) boton.click();
}
