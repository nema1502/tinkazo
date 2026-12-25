/**
 * Precios, de una mirada: para tu gente y para tu empresa, qué trae cada uno y las siete reglas. Sale solo con `VITE_PRECIO_EMPRESA`: sin
 * sus textos (`../precios-nueva-textos.ts`), la página es la de siempre (`precios.ts`).
 *
 * Una frase que hoy no es verdad no tiene texto, y acá no se muestra: por eso cada parte pregunta si el suyo está. Elegir entre un
 * evento y los que se compran juntos no necesita código: son dos opciones de las de siempre, y la hoja muestra la elegida.
 */
import type { Dibujo } from "../../premios-vivos/dibujos";
import type { Pagina } from "../en-el-build";
import { conPremio, icono, mundoAtras, tx, type Textos } from "../piezas";
import { precios as deSiempre } from "./precios";

/** Si ese texto está en este armado. */
function hay(t: Textos, k: string): boolean {
  try {
    return t(k) !== "";
  } catch {
    return false;
  }
}

export const precios: Pagina = (c) => (hay(c.t, "pnEmpresaT") ? nueva(c) : deSiempre(c));

const nueva: Pagina = ({ t, conCompra, montos }) => {
  const si = (k: string, etiqueta = "p", clase = "", mas = ""): string => (hay(t, k) ? tx(t, etiqueta, k, clase, mas) : "");
  /** El precio se lee entero, y el dibujo va partido: los centavos, chicos. */
  const monto = (k: string): string =>
    `<span class="px-monto">${tx(t, "span", k, "sr-only")}<span aria-hidden="true"><i>US$</i>${tx(t, "b", `${k}Entero`)}${tx(t, "small", `${k}Centavos`)}</span></span>`;
  /** El lugar de ese precio en la moneda de cada persona: lo escribe el navegador (`precios/linea.ts`). Apagado, nada. */
  const local = (usd: bigint | null | undefined): string => (usd ? `<p class="px-local" data-usd="${usd}"></p>` : "");
  const juntos = hay(t, "pnModoJuntos");
  /** Cada precio dice de cuál es. Se ve solo en un navegador que no sabe esconder el que no se eligió: ahí van los dos, uno debajo del otro. */
  const rotulo = (k: string): string => (juntos ? tx(t, "span", k, "px-rotulo") : "");
  const plan = (cual: string, quien: string, premio: Dibujo, clave: string, elegir: string, precio: string, resto: string): string => `<article class="px-plan px-${cual}">
          ${tx(t, "h2", `${clave}T`)}${elegir}
          <div class="px-arriba"><div>${tx(t, "p", `${clave}Q`, "px-para")}${precio}</div><div class="px-quien">${conPremio(quien, premio, { muestra: "a la vista" })}</div></div>
          ${resto}
        </article>`;
  /** Lo que cambia al elegir: un evento, o los que se compran juntos. Se elige antes de leer el precio, así lo que cambia viene después. */
  const deUno = (que: string): string => `<div class="px-de-uno">${que}</div>`, deJuntos = (que: string): string => (juntos ? `<div class="px-de-juntos">${que}</div>` : "");
  const modo = juntos
    ? `<fieldset class="px-modo">${tx(t, "legend", "pnModoL", "sr-only")}<input class="sr-only" type="radio" name="px-modo" id="px-uno" checked />${tx(t, "label", "pnModoUno", "", ' for="px-uno"')}<input class="sr-only" type="radio" name="px-modo" id="px-juntos" />${tx(t, "label", "pnModoJuntos", "", ' for="px-juntos"')}</fieldset>`
    : "";
  const antes = ["pnConQue", "pnCargar", "pnFactura", "pnDia", "pnQr", "pnBilletera"].filter((k) => hay(t, k));

  /** Una casilla: su texto, o sí o no con su dibujo. En una pantalla muy angosta dice además de quién es. */
  const casilla = (dice: string | boolean, cual: "Gente" | "Empresa"): string =>
    `<td role="cell" class="px-${cual.toLowerCase()}"><span class="px-de" aria-hidden="true" data-i="pnCol${cual}">${t(`pnCol${cual}`)}</span>${
      typeof dice === "string" ? tx(t, "span", dice) : `<i class="${dice ? "px-si" : "px-no"}" aria-hidden="true">${dice ? icono("listo") : ""}</i>${tx(t, "span", dice ? "pnSi" : "pnNo", "sr-only")}`
    }</td>`;
  const FILAS: readonly (readonly [string, string | boolean, string | boolean])[] = [
    ["pnFilaJuegos", true, true],
    ["pnFilaComprobar", true, true],
    ["pnFilaFoto", true, "pnFilaFotoB"],
    ["pnFilaLogo", true, true],
    ["pnFilaMarca", false, true],
    ["pnFilaEntrar", "pnFilaEntrarA", "pnFilaEntrarB"],
    ["pnFilaUnaVez", false, true],
    ["pnFilaCuanta", "pnFilaCuantaA", "pnFilaCuantaB"],
    ["pnFilaSorteos", "pnFilaSorteosA", "pnFilaSorteosB"],
    ["pnFilaPremios", "pnFilaPremiosA", "pnFilaPremiosB"],
  ];
  const filas = FILAS.filter(([k]) => hay(t, k)).map(([k, gente, empresa]) => `<tr role="row">${tx(t, "th", k, "", ' scope="row" role="rowheader"')}${casilla(gente, "Gente")}${casilla(empresa, "Empresa")}</tr>`);

  return {
    aqui: "precios",
    clase: "s-precios",
    main: `
  <section class="s-esc px">${mundoAtras("pinata")}
    <div class="s-dentro">
      ${tx(t, "h1", "prTitle", "s-titulo")}
      <div class="px-planes">
        ${plan("p-gente", "Hugo Choque", "entrada", "pnGente", "", tx(t, "p", "pnGenteGratis", "px-gratis"), `<p class="px-debajo">${tx(t, "b", "pnGenteCuantos")} ${tx(t, "span", "pnGenteMas")}</p>${hay(t, "pnSumar") ? local(montos?.suelto) : ""}
          ${tx(t, "a", "pnGenteBoton", "s-tecla", ' href="/#sortear"')}
          ${si("pnGenteJuntos", "p", "px-chico")}${hay(t, "pnGenteJuntos") ? local(montos?.gente) : ""}
          ${conCompra ? si("pnSumar", "a", "s-boton px-sumar", ' id="paquetes" href="/?sumar=1#sortear"') : ""}`)}
        ${plan("p-empresa", "Rosa Poma", "bolsa", "pnEmpresa", modo, `<div class="px-precio">${deUno(rotulo("pnModoUno") + monto("pnSueltoMonto") + local(montos?.evento))}${deJuntos(juntos ? rotulo("pnModoJuntos") + monto("pnJuntosMonto") + local(montos?.juntos) : "")}</div>`, `${deUno(`<p class="px-debajo">${tx(t, "b", "pnSueltoCuantos")} ${tx(t, "span", "pnSueltoPersonas")}</p>`)}
          ${deJuntos(juntos ? `<p class="px-debajo">${tx(t, "b", "pnJuntosCuantos")} ${tx(t, "span", "pnJuntosPersonas")}</p>${si("pnJuntosRazon", "p", "px-debajo")}` : "")}
          ${tx(t, "a", "pnEmpresaBoton", "px-negro", ' href="/crear-campana.html" data-campana-enlace')}
          ${tx(t, "p", "pnPremiosAparte", "px-chico")}`)}
      </div>${montos ? '\n      <div class="px-moneda" data-otra-moneda></div>' : ""}
      <div class="px-antes s-panel">${tx(t, "h2", "pnAntesT")}<ul>${antes.map((k) => tx(t, "li", k)).join("")}</ul></div>
    </div>
  </section>
  <section class="s-seccion px-que">
    ${tx(t, "h2", "pnTablaT", "s-titulo", ' id="que-trae"')}
    <table role="table" aria-labelledby="que-trae" class="s-panel">
      <thead role="rowgroup"><tr role="row">${tx(t, "th", "pnColQue", "", ' scope="col" role="columnheader"')}${tx(t, "th", "pnColGente", "", ' scope="col" role="columnheader"')}${tx(t, "th", "pnColEmpresa", "px-empresa", ' scope="col" role="columnheader"')}</tr></thead>
      <tbody role="rowgroup">
        ${filas.join("\n        ")}
      </tbody>
    </table>
  </section>
  <section class="s-seccion px-reglas">
    ${tx(t, "h2", "pnReglasT", "s-titulo")}
    <ol class="s-panel">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<li>${tx(t, "b", `pnRegla${n}T`)} ${tx(t, "span", `pnRegla${n}`)}</li>`).join("")}</ol>
    <p class="px-nunca">${tx(t, "span", "prNever4")} ${tx(t, "span", "prSponsorNota")}</p>
    ${conCompra ? tx(t, "a", "prPaqTerminos", "s-boton", ' href="/terminos.html#compras"') : ""}
  </section>`,
    guiones: ["/src/sitio/lectura.ts", ...(montos ? ["/src/precios/en-la-pagina.ts"] : [])],
    hojas: ["/src/sitio/precios-nueva.css", ...(montos ? ["/src/precios/en-tu-moneda.css"] : [])],
  };
};
