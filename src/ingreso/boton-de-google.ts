/**
 * Dos cuidados con el botón que dibuja Google en la ventana de entrar (#854), sin tocar el de las campañas (`../campana/google.ts`), que viaja
 * con la página del celular.
 */
import type { GoogleId } from "../campana/google";

/**
 * El botón se pide con un ancho fijo, y Google lo dibuja cuando le llega su guion. Si para entonces la persona está en Correo o en Billetera, su
 * lugar está escondido y mide cero: se lo mide como si se viera. Se muestra y se esconde en el mismo instante, sin que llegue a pintarse.
 */
export function conSuAncho(google: GoogleId): GoogleId {
  return {
    initialize: (configuracion) => google.initialize(configuracion),
    renderButton: (lugar, opciones) => {
      const mide = lugar.clientWidth > 0 ? 0 : anchoSiSeViera(lugar);
      // Google acepta de 200 a 400 píxeles.
      google.renderButton(lugar, mide > 0 ? { ...opciones, width: Math.max(200, Math.min(400, mide)) } : opciones);
    },
  };
}

function anchoSiSeViera(lugar: HTMLElement): number {
  const tapado = lugar.closest<HTMLElement>("[hidden]");
  if (!tapado) return 0;
  tapado.hidden = false;
  const mide = lugar.clientWidth;
  tapado.hidden = true;
  return mide;
}

/** Avisa una vez, cuando en el lugar hay un botón con sus marcos ya cargados. Devuelve cómo dejar de mirar. */
export function cuandoHayBoton(lugar: HTMLElement, hay: () => void): () => void {
  const cargados = new WeakSet<Element>();
  const mirar = (): void => {
    if (!lugar.childElementCount || ![...lugar.querySelectorAll("iframe")].every((m) => cargados.has(m))) return;
    soltar();
    hay();
  };
  // La carga de un marco no sube: se oye en la captura.
  const alCargar = (e: Event): void => {
    if (e.target instanceof Element) cargados.add(e.target);
    mirar();
  };
  const vigia = new MutationObserver(mirar);
  const soltar = (): void => {
    vigia.disconnect();
    lugar.removeEventListener("load", alCargar, true);
  };
  lugar.addEventListener("load", alCargar, true);
  vigia.observe(lugar, { childList: true, subtree: true });
  return soltar;
}
