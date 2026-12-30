import { conSalida, conSusEstilos } from "../carga-con-salida";
import { cargaOpcional } from "../carga-opcional";
import { t } from "../i18n";
import { avisarQueNoCargo } from "../ui/aviso-no-cargo";

/** Se abrió la ventana Con QR (`ui/momentos/ventana-qr.ts`): el panel se trae, por si lo eligen. */
export const SE_ABRIO_CON_QR = "tinkazo:con-qr";

/** Adónde vuelve el foco: el botón, o el que abre el panel escondido donde quedó (su `aria-controls`). */
export function destinoDelFoco(boton: HTMLElement | null): HTMLElement | null {
  const escondido = boton?.closest<HTMLElement>("[hidden]");
  if (!boton || !escondido?.id) return boton;
  return document.querySelector<HTMLElement>(`[aria-controls="${escondido.id}"]`) ?? boton;
}

/**
 * La misma ventana del panel, con su título y su equis, mientras el panel baja: con la red lenta de un evento el toque no mostraba nada, y
 * el panel se abría tarde encima de otra cosa. Devuelve con qué cerrarla, que también devuelve el foco. `alCerrar`: la cerró la persona.
 */
function abrirLaEspera(alCerrar: () => void): () => void {
  const tenia = document.activeElement, capa = document.createElement("div"), caja = document.createElement("div"), arriba = document.createElement("div");
  const titulo = document.createElement("h2"), equis = document.createElement("button"), dice = document.createElement("p");
  capa.className = "ji-capa";
  capa.setAttribute("role", "dialog");
  capa.setAttribute("aria-modal", "true");
  capa.setAttribute("aria-label", t("jiT"));
  capa.setAttribute("aria-describedby", "ji-abriendo");
  caja.className = "ji-caja";
  arriba.className = "ji-arriba";
  titulo.className = "ji-t";
  titulo.textContent = t("jiT");
  equis.type = "button";
  equis.className = "ghost mini ji-panel-cerrar";
  equis.setAttribute("aria-label", t("salaCerrar"));
  equis.textContent = "✕";
  dice.id = "ji-abriendo";
  dice.className = "note ji-b";
  dice.textContent = t("jiAbriendo");
  arriba.append(titulo, equis);
  caja.append(arriba, dice);
  capa.append(caja);
  const cerrar = (): void => {
    removeEventListener("keydown", tecla);
    capa.remove();
    if (tenia instanceof HTMLElement && tenia !== document.body) destinoDelFoco(tenia)?.focus({ preventScroll: true });
  };
  const laCierran = (): void => {
    cerrar();
    alCerrar();
  };
  const tecla = (e: KeyboardEvent): void => {
    if (e.key === "Escape") laCierran();
  };
  equis.addEventListener("click", laCierran);
  addEventListener("keydown", tecla);
  document.body.append(capa);
  equis.focus({ preventScroll: true });
  return cerrar;
}

/**
 * El botón Jugar en celulares (`#btn-interactivos`). Su panel (`organizador.ts`) baja la primera vez que se lo pide, y la ventana Con QR lo
 * trae apenas se abre: casi siempre ya está. Mientras tanto se ve su ventana, que dice que está abriendo. Si la persona la cierra, o si
 * empezó otra cosa, el panel no se abre solo. Si no se pudo bajar se dice, y se puede volver a cargar.
 */
export function ponerElBotonDeLosCelulares(enPlenoSorteo: () => boolean): void {
  const boton = document.getElementById("btn-interactivos");
  if (!boton) return;
  let bajando = false, cerrarLaEspera: (() => void) | null = null;
  /** El panel bajó, o no se pudo: la espera se va. Dice si la persona todavía lo estaba esperando. */
  const loEspera = (): boolean => {
    const cerrar = cerrarLaEspera;
    bajando = false;
    cerrarLaEspera = null;
    cerrar?.();
    return cerrar !== null && !enPlenoSorteo() && document.body.dataset.stand !== "1" && document.body.dataset.ensayo !== "1";
  };
  const primera = (): void => {
    cerrarLaEspera ??= abrirLaEspera(() => (cerrarLaEspera = null));
    if (bajando) return;
    bajando = true;
    void conSalida(
      conSusEstilos(import("./organizador")),
      (m) => {
        const abre = loEspera();
        boton.removeEventListener("click", primera);
        m.initOrganizadorInteractivo();
        if (abre) boton.click();
      },
      () => {
        if (loEspera()) avisarQueNoCargo();
      },
    );
  };
  boton.addEventListener("click", primera);
  document.addEventListener(SE_ABRIO_CON_QR, () => void cargaOpcional(import("./organizador")), { once: true });
}
