/**
 * El sello Firmado con Tinkazo (#849): su llama y cómo se manda, como imagen y como enlace, por la pantalla de compartir de siempre. Dónde va y cuándo
 * lo decide `comprobante.ts`.
 */
import "./sello.css";
import type { Ref } from "../../../workers/enlaces/src/conteo";
import { contar } from "../../contar";
import { acortar } from "../../enlace-corto";
import { getLang } from "../../idioma";
import { nombresALaVista } from "../../ui/compartir";
import { abrirPantallaDeCompartir } from "../../ui/pantalla-compartir";
import type { DatosDelSello } from "./foto";
import { ta } from "./textos";

export interface Sellado extends Omit<DatosDelSello, "lang"> {
  /** El enlace que se comprobó: el sello manda ese. */
  enlace: string;
  /** Las líneas de la lista: el enlace las abre, y se avisa cuántos nombres muestra. */
  nombres: readonly string[];
  numero: string;
  ref: Ref | undefined;
  /** Si su enlace se puede mandar. */
  seManda: boolean;
}

const LLAMA = '<svg viewBox="-1 -3 24 28" aria-hidden="true"><path d="M2 11h16v7H2zM15 3h4v10h-4zM14 0h8v4h-8zM20-2h2v3h-2zM3 18h2.5v6H3zM8 18h2.5v6H8zM12.5 18H15v6h-2.5zM16 18h2.5v6H16zM0 9h3v4H0z"/></svg>';

export function mandarElSello(d: Sellado): void {
  const lang = getLang();
  abrirPantallaDeCompartir({
    titulo: ta("mandar", lang),
    preparar: async () => {
      const [corto, { fotosDelSello }] = await Promise.all([acortar(d.enlace).catch(() => null), import("./foto")]), enlace = corto?.corto ?? d.enlace;
      const alt = [ta("firmado", lang), d.prueba ? ta("prueba", lang) : "", ta("queEs", lang).replace(/\.$/, ""), d.quien ? ta("verificada", lang).replace("{n}", () => d.quien?.nombre ?? "") : ""].filter(Boolean).join(". ");
      return { mensaje: `${ta(d.prueba ? "cierraPrueba" : "cierra", lang)}\n${enlace}`, enlace, qr: enlace, alt, archivo: `tinkazo-sello${d.numero ? `-${d.numero}` : ""}`, nombres: nombresALaVista(d.nombres), fotos: () => fotosDelSello({ ...d, lang }, enlace) };
    },
    alCompartir: (canal) => contar("share", { channel: canal }, d.ref),
  }, lang);
}

/** La llama de la marca, adentro del sello. Es adorno: el título ya lo dice. */
export function llama(): HTMLElement {
  const x = document.createElement("i");
  x.className = "firmado-llama";
  x.setAttribute("aria-hidden", "true");
  x.innerHTML = LLAMA;
  return x;
}

/** Mandar el sello: secundario, porque lo principal del comprobante sigue siendo mandar quién ganó. `ya`: el que está puesto, que se queda. */
export function botonDeMandar(d: Sellado, ya: HTMLButtonElement | null): HTMLButtonElement {
  const b = ya ?? document.createElement("button");
  b.type = "button";
  b.className = "ghost s-boton firmado-mandar";
  b.textContent = ta("mandar");
  b.onclick = (): void => mandarElSello(d);
  return b;
}
