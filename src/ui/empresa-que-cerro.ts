/**
 * En el comprobante de un sorteo de empresa cerrado con su cuenta de Tinkazo: quién cerró la lista, en una línea debajo de ella. El nombre lo
 * dice la sala, que sabe de qué campaña es ese sello, y no el enlace, que lo escribe cualquiera. Nunca dice que la empresa está verificada:
 * nadie comprobó que esa persona sea de esa empresa.
 *
 * Si la sala no contesta o no es de una campaña así, no aparece nada. Baja solo con `VITE_EMPRESA_PROPIA`.
 */
import { getLang, type Lang } from "../idioma";
import type { Revision } from "../protocol/verificacion";
import { SERVICIO } from "../sala/cliente";
import { senalConPlazo } from "../senal-con-plazo";

export const LINEA_DE_LA_EMPRESA: Readonly<Record<Lang, string>> = {
  es: "{empresa} cerró esta lista desde su cuenta de Tinkazo.",
  en: "{empresa} closed this list from its Tinkazo account.",
};
const PLAZO_MS = 4_000;
const yaPreguntado = new Map<string, Promise<string | null>>();

/** El nombre de la empresa de ese sorteo, o null. Nunca lanza. */
export async function empresaDelSorteo(red: string, sorteo: string, f: typeof fetch = fetch): Promise<string | null> {
  try {
    const r = await f(`${SERVICIO}/v1/campana/de-quien?${new URLSearchParams({ red, sorteo }).toString()}`, { signal: senalConPlazo(PLAZO_MS) });
    const x = r.ok ? ((await r.json()) as { empresa?: unknown } | null) : null;
    return typeof x?.empresa === "string" && x.empresa.trim() !== "" && x.empresa.length <= 80 ? x.empresa.trim() : null;
  } catch {
    return null;
  }
}

/** Solo un sorteo que cuadra y está en la red: de los demás no se dice quién cerró nada. */
export async function decirQueEmpresaCerro(r: Revision, debajoDe: HTMLElement, f?: typeof fetch): Promise<void> {
  const sello = r.registro?.sello;
  if (r.veredicto !== "verde" || r.ancla.tipo !== "oficial" || !sello?.organizer.startsWith("C")) return;
  const clave = `${r.ancla.contrato.red} ${sello.id}`;
  const pregunta = yaPreguntado.get(clave) ?? empresaDelSorteo(r.ancla.contrato.red, String(sello.id), f);
  yaPreguntado.set(clave, pregunta);
  const empresa = await pregunta;
  document.getElementById("v-empresa")?.remove();
  if (empresa === null) return;
  const p = document.createElement("p");
  p.className = "note";
  p.id = "v-empresa";
  p.textContent = LINEA_DE_LA_EMPRESA[getLang()].replace("{empresa}", () => empresa);
  debajoDe.after(p);
}
