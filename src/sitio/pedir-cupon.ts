/**
 * El botón Pedir un cupón de Precios. En el celular abre el correo del teléfono, que es lo que ya trae el enlace. En una compu casi nunca
 * hay un programa de correo puesto: ahí abre el correo en el navegador, en otra pestaña. Y en los dos, después del toque, un renglón dice
 * la dirección para quien no vio abrirse nada.
 */
import { correoEnElNavegador } from "../correo-en-el-navegador";
import { esCelular } from "../ui/mandar";

const boton = document.querySelector<HTMLAnchorElement>("[data-cupon]");
boton?.addEventListener("click", () => {
  if (!esCelular()) {
    boton.href = correoEnElNavegador();
    boton.target = "_blank";
    boton.rel = "noopener noreferrer";
  }
  const renglon = document.querySelector<HTMLElement>("[data-cupon-direccion]");
  if (renglon) renglon.hidden = false;
});
