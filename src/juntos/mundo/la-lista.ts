import { repetidos } from "../../buscar";
import { etiquetaDe } from "../../equipos/etiquetas";
import { t } from "../../i18n";
import { modesVisible } from "../../modos/bandera";
import { contar, cuentaParaMostrar, seCuentaPorPersona } from "../../participaciones";
import { listHash } from "../../protocol/canonical";
import { previewUrl } from "../../protocol/proof";
import { bytesToHex } from "../../protocol/quicknet";
import { app } from "../../state";
import { nodo } from "../../ui/mundo/piezas";
import { parseNames } from "../../ui/participants";
import { encajar, enUnTelefono, pasarPorTramos } from "../../ui/sala";
import { claveDelSello, sinSelloAhora } from "../../ui/sin-sello-textos";

/**
 * La lista a la vista de la sala, en la pantalla grande del mundo (#773): cada nombre numerado, los repetidos marcados y el principio
 * de la huella, para que cualquiera la compare después. Dice lo mismo que la de siempre (`ui/sala.ts`), también si se siguió sin
 * sello y no se puede comprobar.
 */
const premioDelCuadro = (): string => (document.getElementById("prize") as HTMLInputElement | null)?.value.trim() ?? "";

export interface LaLista {
  el: HTMLElement;
  /** El título de la pantalla. */
  titulo: () => string;
  /** La vuelve a leer: el cuadro cambió, se selló, o cambió el idioma. */
  poner: () => void;
  /** Cambió el tamaño: la letra más grande con la que entran todos. */
  medir: () => void;
}

export function crearLaLista(signal: AbortSignal): LaLista {
  const el = nodo("div", "vp-lista"), cuenta = nodo("p", "vp-cuenta"), huella = nodo("p", "vp-huella"), nombres = nodo("ol", "vp-nombres"), pie = nodo("p", "vp-pie");
  // Con muchos nombres se puede recorrer con las flechas.
  nombres.tabIndex = 0;
  el.append(cuenta, huella, nombres, pie);
  let puesta = "";
  const medir = (): void => {
    // En un celular nadie proyecta: se lee cómoda y se recorre con el dedo. Con el zoom muy alto la lista no tiene alto propio y
    // baja la página entera (pantalla.css): ahí cualquier letra "entraba" y salía enorme.
    const corre = enUnTelefono() || getComputedStyle(nombres).overflowY === "visible";
    nombres.toggleAttribute("data-corre", corre);
    if (corre) {
      nombres.removeAttribute("data-tramos");
      nombres.style.fontSize = "19px";
    } else encajar(nombres);
  };
  // El título en dos renglones o un aviso le cambian el lugar.
  const mirador = typeof ResizeObserver === "function" ? new ResizeObserver(medir) : null;
  mirador?.observe(nombres);
  const parar = pasarPorTramos(nombres);
  signal.addEventListener("abort", () => {
    mirador?.disconnect();
    parar();
  });
  return {
    el,
    titulo: () => t(app.frozen ? claveDelSello("tituloDeLaSala", sinSelloAhora(app.frozen)) : "salaT"),
    medir,
    poner() {
      const f = app.frozen, renglones = f ? f.names : parseNames(), sin = sinSelloAhora(f), modos = modesVisible();
      const { personas, participaciones } = f ? contar(renglones, seCuentaPorPersona(renglones, modos)) : cuentaParaMostrar(renglones, modos);
      cuenta.textContent = personas === participaciones
        ? t("salaN").replace("{n}", String(participaciones))
        : t("salaPart").replace("{n}", String(personas)).replace("{k}", String(participaciones));
      pie.textContent = t(f ? claveDelSello("pieDeLaSala", sin) : "salaPie");
      pie.toggleAttribute("data-sin-sello", sin);
      huella.replaceChildren(`${t("salaHuella")} `, nodo("b", "", (f ? f.listHash : bytesToHex(listHash(renglones))).slice(0, 12)));
      nombres.setAttribute("aria-label", cuenta.textContent);
      const que = JSON.stringify([renglones, t("salaRep")]);
      if (que === puesta) return;
      puesta = que;
      const rep = repetidos(renglones);
      nombres.replaceChildren(
        ...renglones.map((n, i) => {
          const li = nodo("li", "", etiquetaDe(n));
          if (rep.has(i)) li.append(" ", nodo("em", "", t("salaRep")));
          return li;
        }),
      );
      medir();
    },
  };
}

/** El enlace para buscarse en la lista, armado acá: los nombres van en el fragmento, y no hace falta internet. */
export async function enlaceDeLaLista(): Promise<string> {
  const f = app.frozen, renglones = f ? f.names : parseNames(), u = new URL(await previewUrl(renglones, f ? f.prize : premioDelCuadro()));
  if (app.game === "teleferico") u.searchParams.set("juego", "teleferico");
  if (f) u.searchParams.set("sellada", sinSelloAhora(f) ? "sin" : "1");
  if (modesVisible() && seCuentaPorPersona(renglones, true)) u.searchParams.set("modo", "varias");
  return u.toString();
}
