import { t } from "../i18n";
import { getLang } from "../idioma";
import { musicaPorAhora } from "../music";
import { silenciarPorAhora } from "../sound";
import { ritmoConEstilo, RITMOS_ESCUCHA, texto } from "../ui/escucha-textos";
import { prepararRitmo, ritmoPedido } from "./eleccion";
import { estiloDeLaDireccion } from "./estilo";
import { sonarAunEnSilencio } from "./silencio";
import "./en-el-juego.css";

/**
 * Lo que le falta al ejemplo para escuchar un ritmo en él (`?demo=race&ritmo=caporal`): un toque antes de empezar y cómo volver a votar.
 * Baja solo con un ritmo en la dirección. Con `&estilo=8bits` o `&estilo=mezcla` baja también ese estilo, y el ejemplo suena así.
 *
 * El ejemplo se sella solo, y un iPhone no deja sonar nada hasta que se toca la página: sin este toque corría mudo. Va antes de sellar,
 * así el sorteo no se interrumpe.
 */
export async function esperarElToque(): Promise<void> {
  const ritmo = ritmoPedido("");
  if (!ritmo) return;
  const lang = getLang(), estilo = estiloDeLaDireccion(), otro = estilo !== "tambores";

  // El estilo baja mientras la ventana espera el toque. Se dice cuál suena, y se vuelve a votar en ese, recién cuando ya está: si no baja,
  // el ejemplo suena con los tambores y no dice otra cosa.
  const baja = otro ? import("./estilos").catch(() => null) : null;

  // Al terminar, el botón del ejemplo lleva de vuelta a ese ritmo, y no a entrar.
  const vuelta = (conEstilo: boolean): string => `/escucha.html?escucha=1${lang === "en" ? "&lang=en" : ""}${conEstilo ? `&estilo=${estilo}` : ""}#ritmo-${ritmo}`;
  const entrar = document.querySelector<HTMLAnchorElement>(".demo-fin .cta");
  if (entrar) {
    const volver = entrar.cloneNode(true) as HTMLAnchorElement, dice = volver.querySelector<HTMLElement>(".cta-t") ?? volver;
    for (const a of ["data-cta-entrar", "data-cta-corto", "aria-busy", "style"]) volver.removeAttribute(a);
    volver.href = vuelta(false);
    void baja?.then((m) => m && (volver.href = vuelta(true)));
    dice.removeAttribute("data-i");
    dice.textContent = texto(lang, "ritmoVolver");
    entrar.replaceWith(volver);
    document.querySelector(".demo-fin .hero-terminos")?.remove();
    const titulo = document.querySelector<HTMLElement>(".demo-fin h3");
    titulo?.removeAttribute("data-i");
    if (titulo) titulo.textContent = texto(lang, "ritmoFin");
  }

  const ventana = document.createElement("dialog"), nombre = document.createElement("h2"), boton = document.createElement("button");
  ventana.className = "ritmo-toque";
  nombre.id = "ritmo-toque-nombre";
  nombre.textContent = RITMOS_ESCUCHA[ritmo].nombre;
  void baja?.then((m) => m && (nombre.textContent = ritmoConEstilo(lang, ritmo, estilo)));
  ventana.setAttribute("aria-labelledby", nombre.id);
  boton.type = "button";
  boton.className = "primary";
  boton.textContent = texto(lang, "ritmoTocar");
  ventana.append(nombre, boton);
  document.body.append(ventana);
  await new Promise<void>((sigue) => {
    boton.addEventListener("click", () => {
      // Quien toca quiere oírlo, aunque tenga apagado el sonido o la música. Vale para este ejemplo, y en el mismo toque: después un iPhone no deja.
      sonarAunEnSilencio();
      musicaPorAhora();
      silenciarPorAhora(false);
      const musica = document.getElementById("btn-music");
      if (musica) musica.textContent = t("musicYes");
      sigue();
    });
    ventana.addEventListener("close", () => sigue());
    if (typeof ventana.showModal === "function") ventana.showModal();
    else ventana.setAttribute("open", "");
  });
  ventana.remove();
  // Que ya esté: si llega tarde, ese juego suena con la música de siempre.
  await prepararRitmo("race");
  (await baja)?.ponerEstilo(estilo);
}
