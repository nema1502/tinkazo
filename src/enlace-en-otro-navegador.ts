import "./enlace-en-otro-navegador.css";
import { texto as t } from "./idioma";
import { sabeDescomprimir } from "./sabe-descomprimir";
import { copiarTexto } from "./ui/mandar";

/** Si falta el formato, reenviar el mismo enlace a este navegador no ayuda. */
export function ofrecerOtroNavegador(error: HTMLElement): void {
  if (!/^#z./.test(location.hash) || sabeDescomprimir()) return;
  const enlace = error.querySelector("a");
  const detalle = error.querySelector("p");
  if (!enlace || !detalle) return;

  error.classList.add("otro-navegador");
  const cabeza = error.querySelector("h1") ?? document.createElement("h1");
  if (!cabeza.parentNode) error.prepend(cabeza);
  cabeza.dataset.i = "vNavegadorViejo";
  cabeza.textContent = t("vNavegadorViejo");
  detalle.dataset.i = "vNavegadorViejoDetail";
  detalle.textContent = t("vNavegadorViejoDetail");

  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = enlace.className;
  boton.dataset.i = "evCopiar";
  boton.textContent = t("evCopiar");
  enlace.replaceWith(boton);
  const url = location.href;
  boton.addEventListener("click", async () => {
    if (await copiarTexto(url)) {
      boton.dataset.i = "salaCopiado";
      boton.textContent = t("salaCopiado");
      return;
    }
    // Sin permiso para copiar, dejar seleccionado el enlace para copiarlo a mano.
    const campo = document.createElement("input");
    campo.readOnly = true;
    campo.value = url;
    campo.setAttribute("aria-label", t("evCopiar"));
    boton.replaceWith(campo);
    campo.select();
  });
}
