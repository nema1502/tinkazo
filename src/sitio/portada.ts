/**
 * El código de la portada con la cara nueva. Va antes que el de la herramienta: suma sus textos al diccionario, así el cambio de idioma
 * los encuentra, y no toca nada más de ella. Si la dirección pide un juego, lo elige cuando la herramienta ya está armada.
 */
import { T } from "../i18n";
import { iniciarJuegoPedido } from "./juego-pedido";
import { TEXTOS_SITIO } from "./textos";
import "./llama-al-acercarse";
import "./movimiento";

for (const idioma of ["es", "en"] as const) Object.assign(T[idioma], TEXTOS_SITIO[idioma]);

/** La foto del video baja recién cuando está por verse: hoy se pedía al abrir, aunque nadie llegara hasta ahí. */
const video = document.querySelector<HTMLVideoElement>("video[data-poster]");
const ponerFoto = (): void => void (video && (video.poster = video.dataset.poster ?? ""));
if (video && typeof IntersectionObserver === "function") {
  const mira = new IntersectionObserver((vistos) => {
    if (!vistos.some((v) => v.isIntersecting)) return;
    ponerFoto();
    mira.disconnect();
  }, { rootMargin: "600px" });
  mira.observe(video);
} else ponerFoto();

iniciarJuegoPedido();
