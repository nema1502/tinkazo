/**
 * Tenés premios sin mandar (issue 848). La campaña ya sorteada se aparta para que la empresa pueda hacer otro sorteo
 * (`campana/premios-aparte.ts`), y esta línea debajo de la cabecera la trae de vuelta con un toque.
 *
 * Como toda línea de la página, no se pone en el momento del sorteo, y no va con una campaña a la vista: ahí manda esa.
 */
import { cuentaConectada } from "../campana/en-curso";
import { hayUnaEnCurso, lasQueEsperan, traerLaQueEspera } from "../campana/premios-aparte";
import { getLang, onLangChange } from "../i18n";
import type { Lang } from "../idioma";
import { network } from "../stellar/config";
import { ponerBajoLaCabecera } from "./bajo-la-cabecera";
import { nadaSeAbreSolo } from "./cuenta-lista-flujo";
import "./cupon-franja.css";
import { seEstaSellando } from "./modo-ui";

export const TEXTOS_SIN_MANDAR: Record<Lang, { linea: string; boton: string }> = {
  es: { linea: "Tenés premios sin mandar.", boton: "Ver premios" },
  en: { linea: "You still have prizes to send.", boton: "See prizes" },
};

const ID = "premios-sin-mandar";

/** La página del panel, con esa campaña. Es otra dirección para que la página cargue de nuevo, ya con ella. */
export function direccionDeLosPremios(aca: string): string {
  const u = new URL(aca);
  u.searchParams.set("campana", "premios");
  return `${u.pathname}${u.search}`;
}

export interface DepsSinMandar {
  almacen: Storage;
  ir: (direccion: string) => void;
}

function cual(d: DepsSinMandar): string | undefined {
  const [red, ahora, cuenta] = [network.name, Date.now(), cuentaConectada()];
  return hayUnaEnCurso(d.almacen, red, ahora, cuenta) ? undefined : lasQueEsperan(d.almacen, red, ahora, cuenta)[0];
}

function pintar(d: DepsSinMandar): void {
  const puesta = document.getElementById(ID);
  if (cual(d) === undefined) return puesta?.remove();
  if (!puesta && (seEstaSellando() || nadaSeAbreSolo())) return;
  const t = TEXTOS_SIN_MANDAR[getLang()];
  const linea = puesta ?? document.createElement("div");
  const texto = document.createElement("p");
  texto.className = "cupon-franja-t";
  texto.textContent = t.linea;
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "cupon-franja-b";
  boton.textContent = t.boton;
  boton.addEventListener("click", () => {
    const id = cual(d);
    if (id !== undefined && traerLaQueEspera(d.almacen, network.name, id, Date.now(), cuentaConectada())) d.ir(direccionDeLosPremios(location.href));
    // En otra pestaña ya se trajo, o se dejó: la línea se va.
    else pintar(d);
  });
  linea.replaceChildren(texto, boton);
  if (puesta) return;
  linea.id = ID;
  linea.className = "cupon-franja";
  linea.setAttribute("role", "status");
  ponerBajoLaCabecera(linea);
}

/** Pone la línea y la mantiene al día con la cuenta que entra o sale. Una sola vez por página. */
export function avisarLosQueFaltan(d: DepsSinMandar = { almacen: localStorage, ir: (x) => location.assign(x) }): void {
  document.addEventListener("tinkazo:sesion", () => pintar(d));
  onLangChange(() => pintar(d));
  pintar(d);
}
