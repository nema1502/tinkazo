/**
 * Tenés premios sin mandar (issue 848). La campaña ya sorteada se aparta para que la empresa pueda hacer otro sorteo
 * (`campana/premios-aparte.ts`), y esta línea debajo de la cabecera la trae de vuelta con un toque. Va también con otra campaña en curso o
 * por activar, que mientras tanto espera entera: la misma línea lleva de vuelta a ella.
 *
 * Como toda línea de la página, en el momento del sorteo no está (`linea-fuera-del-sorteo.ts`): ni se pone, ni se queda, ni su botón hace nada.
 */
import { cuentaConectada } from "../campana/en-curso";
import { dejarLibreElLugar, faseEnCurso, laSinTerminar, lasQueEsperan, traerLaQueEspera } from "../campana/premios-aparte";
import { getLang, onLangChange } from "../i18n";
import type { Lang } from "../idioma";
import { network } from "../stellar/config";
import { ponerBajoLaCabecera } from "./bajo-la-cabecera";
import { hayBorrador } from "./campana-borrador-aqui";
import "./cupon-franja.css";
import { MIRAR_MS, alTocarSellar, enElMomento } from "./linea-fuera-del-sorteo";
import { irAPagina } from "../se-va";

export const TEXTOS_SIN_MANDAR: Record<Lang, Record<"premios" | "verPremios" | "otra" | "volver", string>> = {
  es: { premios: "Tenés premios sin mandar.", verPremios: "Ver premios", otra: "Tenés otra campaña sin terminar.", volver: "Volver" },
  en: { premios: "You still have prizes to send.", verPremios: "See prizes", otra: "You have another campaign to finish.", volver: "Go back" },
};

const ID = "premios-sin-mandar";

/** La página del panel, con los premios de esa campaña o con la que está sin terminar. Es otra dirección para que la página cargue de nuevo. */
export function direccionDelPanel(aca: string, que: "premios" | "1"): string {
  const u = new URL(aca);
  u.searchParams.set("campana", que);
  return `${u.pathname}${u.search}`;
}

export interface DepsSinMandar {
  almacen: Storage;
  ir: (direccion: string) => void;
}

/** A qué lleva la línea ahora. `id` es la sala, o `null` si es la campaña por activar. */
function aDonde(d: DepsSinMandar): { que: "premios" | "otra"; id: string | null } | undefined {
  const de = [d.almacen, network.name, Date.now(), cuentaConectada()] as const;
  const fase = faseEnCurso(...de);
  if (fase === "sellada") return undefined;
  const otra = laSinTerminar(...de);
  if (otra !== undefined) return { que: "otra", id: otra };
  // La campaña por activar es del modo oficial, y con una sala guardada el panel muestra la sala.
  if (fase === "sorteada" && network.name === "mainnet" && hayBorrador()) return { que: "otra", id: null };
  const id = lasQueEsperan(...de)[0];
  return id === undefined ? undefined : { que: "premios", id };
}

function tocar(d: DepsSinMandar): void {
  const va = enElMomento() ? undefined : aDonde(d);
  const de = [Date.now(), cuentaConectada()] as const;
  const listo = va && (va.id === null ? dejarLibreElLugar(d.almacen, network.name, ...de) : traerLaQueEspera(d.almacen, network.name, va.id, ...de));
  if (listo) d.ir(direccionDelPanel(location.href, va.que === "premios" ? "premios" : "1"));
  // En otra pestaña ya se trajo, o se dejó: la línea se pone al día.
  else pintar(d);
}

let reloj: ReturnType<typeof setInterval> | undefined;

function pintar(d: DepsSinMandar): void {
  const va = aDonde(d);
  const puesta = document.getElementById(ID);
  clearInterval(reloj);
  if (va === undefined && faseEnCurso(d.almacen, network.name, Date.now(), cuentaConectada()) !== "sellada") return puesta?.remove();
  reloj = setInterval(() => pintar(d), MIRAR_MS);
  if (va === undefined || enElMomento()) return puesta?.remove();
  const t = TEXTOS_SIN_MANDAR[getLang()];
  const [dice, hace] = va.que === "premios" ? [t.premios, t.verPremios] : [t.otra, t.volver];
  if (puesta?.textContent === dice + hace) return;
  const linea = puesta ?? document.createElement("div");
  const texto = document.createElement("p");
  texto.className = "cupon-franja-t";
  texto.textContent = dice;
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "cupon-franja-b";
  boton.textContent = hace;
  boton.addEventListener("click", () => tocar(d));
  linea.replaceChildren(texto, boton);
  if (puesta) return;
  linea.id = ID;
  linea.className = "cupon-franja";
  linea.setAttribute("role", "status");
  ponerBajoLaCabecera(linea);
}

/** Pone la línea y la mantiene al día con la cuenta que entra o sale y con el sorteo. Una sola vez por página. */
export function avisarLosQueFaltan(d: DepsSinMandar = { almacen: localStorage, ir: irAPagina }): void {
  document.addEventListener("tinkazo:sesion", () => pintar(d));
  onLangChange(() => pintar(d));
  alTocarSellar(() => pintar(d));
  pintar(d);
}
