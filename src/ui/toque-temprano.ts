/**
 * El toque en Probar con un ejemplo que llegó antes que el código. El vigía de la carga (`../vigia-de-carga.js`), que corre desde
 * el primer momento, lo deja guardado en el botón con `aria-busy`, y acá se cumple: el ejemplo se abre solo.
 *
 * Se espera a que la página termine de armarse, y a que vuelva la cuenta guardada si la hay, con el botón marcado todo ese rato.
 * Si mientras tanto la persona hizo otra cosa, si está entrando con su cuenta o si la página ya la llevó a otro lado, se olvida.
 * Lo demás lo vuelve a mirar `abrir` (`entrarAlEnsayo`), como con cualquier toque: la lista sellada, la campaña viva y `?demo=`.
 */
import { enPractica } from "../ensayo-modo";
import { estadoDeLaCuenta, trasLaRetoma } from "./wallet-ui";

/** La portada sigue a la vista, sin nada encima, y nadie está entrando con su cuenta. */
const nadaCambio = (): boolean =>
  document.body.dataset.vista === "portada" && !enPractica() && estadoDeLaCuenta().estado !== "conectando" && !document.querySelector("dialog[open], .modal-back, .ent-velo");

/** Se llama una vez, con los botones ya escuchando. `abrir` corre como mucho una vez, y nunca en el mismo turno. */
export async function cumplirElToqueTemprano(abrir: () => void): Promise<void> {
  const boton = document.querySelector('[data-entrar-ensayo][aria-busy="true"]');
  if (!boton) return;
  const soltar = (): void => boton.removeAttribute("aria-busy");
  // También con un segundo toque en el mismo botón: ese ya lo atiende el botón, en el acto.
  const tocar = (e: Event): void => {
    if (e.target instanceof Element && e.target.closest("a, button, summary")) soltar();
  };
  document.addEventListener("click", tocar, true);
  addEventListener("hashchange", soltar);
  // Lo que `main.ts` arma después del ejemplo (el stand, la red, la mesa por momentos) corre en este mismo turno.
  await new Promise((listo) => setTimeout(listo));
  await trasLaRetoma();
  document.removeEventListener("click", tocar, true);
  removeEventListener("hashchange", soltar);
  const sigue = boton.getAttribute("aria-busy") === "true";
  soltar();
  if (sigue && nadaCambio()) abrir();
}
