import { getLang, onLangChange } from "../i18n";
import { hasWebGL } from "../games/webgl";
import { app } from "../state";
import { mandarTexto } from "./mandar";
import { laSalaMira } from "./tapa-la-sala";

/**
 * Este navegador no muestra los juegos en 3D: quien organiza lo sabe al abrir la herramienta, con tiempo de cambiar de navegador, y no
 * cuando la sala ya está mirando. Baja solo en ese caso (`main.ts`), con sus textos adentro.
 *
 * Nunca con un sorteo en marcha, en la espera, con el show ni en el celular de quien participa o mira (docs/ux.md, principio 9): desde el
 * toque de Sellar no aparece, y si estaba a la vista se va. Va en el lugar de los avisos de la cuenta y les deja el paso.
 */
const TEXTOS = {
  es: {
    dice: "Este navegador no muestra los juegos en 3D. El sorteo funciona igual.",
    hacer: "Para verlos, usá Chrome actualizado o prendé la aceleración de gráficos en los ajustes.",
    mandar: "Mandar el enlace",
    listo: "Enlace copiado",
    cerrar: "Cerrar",
  },
  en: {
    dice: "This browser can't show the games in 3D. The draw works the same.",
    hacer: "To see them, use an up to date Chrome or turn on graphics acceleration in the settings.",
    mandar: "Send the link",
    listo: "Link copied",
    cerrar: "Close",
  },
} as const;

/** Cuándo se vuelve a probar antes de decir nada, en ms: la placa pudo estar ocupada un momento. */
export const OTRAS_PRUEBAS_MS = [1_500, 4_000] as const;

const ID = "sin-3d", ENCIMA = "--sin-3d";
const ESTILO = `body[data-mundo-vivo] main #sec-participants #${ID} { position: fixed; z-index: 7; top: calc(64px + var(--cinta-cabecera-alto, 0px)); left: 12px; right: 12px; margin: 0; }
#${ID}[hidden] { display: none !important; }
#${ID} p { margin: 0; flex: 1 1 100%; }
#${ID} button { min-height: 44px; }
body[data-sin-3d] main #sec-participants :is(.mu-hoja, #_#_#_) { padding-top: var(${ENCIMA}, 0px); }
body[data-sin-3d] main #sec-participants .mu-hoja > :is(.mu-tecla, .mu-cuantas, #momento-mesa#momento-mesa) { position: sticky; bottom: 0; z-index: 3; }
@media (min-width: 700px) { body[data-mundo-vivo] main #sec-participants #${ID} { top: calc(76px + var(--cinta-cabecera-alto, 0px)); left: auto; right: 22px; width: min(470px, calc(100% - 44px)); } }`;

const espera = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** `enPlenoSorteo`: desde el toque de Sellar hasta la lista siguiente. */
export async function avisarSin3D(enPlenoSorteo: () => boolean): Promise<void> {
  for (const ms of OTRAS_PRUEBAS_MS) {
    await espera(ms);
    if (hasWebGL(true)) return;
  }
  const junto = document.getElementById("pendiente"), { body } = document;
  if (!junto || document.getElementById(ID)) return;

  const estilo = document.createElement("style"), aviso = document.createElement("aside"), p = document.createElement("p"), mandar = document.createElement("button"), cerrar = document.createElement("button");
  estilo.textContent = ESTILO;
  aviso.id = ID;
  aviso.className = "again-note pendiente";
  aviso.setAttribute("role", "status");
  aviso.hidden = true;
  mandar.type = cerrar.type = "button";
  mandar.className = "mini";
  cerrar.className = "mini ghost";
  aviso.append(p, mandar, cerrar);
  const escribir = (): void => {
    const x = TEXTOS[getLang()];
    p.textContent = `${x.dice} ${x.hacer}`;
    mandar.textContent = x.mandar;
    cerrar.textContent = x.cerrar;
  };

  const fuera = new AbortController(), { signal } = fuera;
  const otros = (): boolean => ["gate", "pendiente", "grab-anterior"].some((id) => (document.getElementById(id)?.offsetHeight ?? 0) > 0);
  const va = (): boolean => body.dataset.vista === "app" && !app.frozen && !app.drawn && !enPlenoSorteo() && !laSalaMira() && !body.hasAttribute("data-stand") && !otros();
  const mirar = (): void => {
    if (signal.aborted) return;
    // Volvió la placa, o se prendió la aceleración: ya no es verdad.
    if (hasWebGL()) return irse();
    const si = va();
    if (aviso.hidden === si) aviso.hidden = !si;
    // La escena empieza debajo del aviso: no tapa el nombre del juego.
    const hoja = si ? document.querySelector(".mu-hoja") : null, alto = hoja ? Math.max(0, aviso.getBoundingClientRect().bottom - hoja.getBoundingClientRect().top) : 0;
    body.toggleAttribute("data-sin-3d", alto > 0);
    body.style.setProperty(ENCIMA, `${alto}px`);
  };
  const irse = (): void => {
    fuera.abort();
    aviso.remove();
    estilo.remove();
    body.removeAttribute("data-sin-3d");
    body.style.removeProperty(ENCIMA);
  };

  cerrar.addEventListener("click", irse);
  mandar.addEventListener("click", () => {
    // Dentro del toque: el teléfono y el navegador solo abren algo durante el gesto.
    void mandarTexto(`${location.origin}${location.pathname}`).then((como) => {
      if (como === "copy") mandar.textContent = TEXTOS[getLang()].listo;
    });
  });
  document.head.append(estilo);
  junto.after(aviso);
  escribir();
  onLangChange(() => {
    if (signal.aborted) return;
    escribir();
    mirar();
  });
  for (const e of ["tinkazo:sellado", "tinkazo:paso", "tinkazo:momento", "tinkazo:sesion"]) document.addEventListener(e, mirar, { signal });
  // El toque de Sellar no avisa: se mira en el mismo momento, antes que nada.
  document.addEventListener("click", () => queueMicrotask(mirar), { signal });
  const mo = new MutationObserver(mirar);
  mo.observe(body, { childList: true, attributeFilter: ["data-vista", "data-paso", "data-stand", "data-mundo-vivo", "data-show"] });
  signal.addEventListener("abort", () => mo.disconnect());
  if (typeof ResizeObserver === "function") {
    const ro = new ResizeObserver(mirar);
    for (const e of [aviso, junto, document.getElementById("gate")]) if (e) ro.observe(e);
    signal.addEventListener("abort", () => ro.disconnect());
  }
  mirar();
}
