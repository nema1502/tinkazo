/** Precios: tres personas sobre su podio y, abajo, lo que nunca se cobra ni se vende. Los números y las palabras son los de siempre. */
import type { Dibujo } from "../../premios-vivos/dibujos";
import type { Pagina } from "../en-el-build";
import { conPremio, mundoAtras, premio, tx } from "../piezas";

export const precios: Pagina = ({ t, comision, retiro, envio, evento, conCompra }) => {
  /** Un texto de un bloque con números: ya escritos en el HTML, y con su clave para que el código los rehaga al cambiar de idioma. */
  const con = (poner: (texto: string) => string) => (k: string, etiqueta = "p", clase = "precios-texto", mas = ""): string => tx((c) => poner(t(c)), etiqueta, k, clase, mas);
  const conComision = con((v) => evento.poner(comision.poner(v))), conRetiro = con(retiro.poner), conEnvio = con(envio.poner), conEvento = con(evento.poner);
  const linea = evento.conDolares ? "prCardCompanyLineEvento" : "prCardCompanyLine", detalle = evento.conDolares ? "prComisionEvento" : "prComision";
  const podio = (clase: string, figura: string, texto: string, mas = ""): string => `<article class="s-podio ${clase}"${mas}><div class="s-encima">${figura}</div><div class="s-base">${texto}</div></article>`;
  const panel = (texto: string, mas = ""): string => `<section class="s-panel precios-seccion"${mas}>${texto}</section>`;
  const nunca = (dibujo: Dibujo, k: string, i: number): string => `<li class="s-panel s-asoma" style="--i:${i}">${premio(dibujo, "", `--pv-pausa:-${i}s`)}${tx(t, "span", k)}</li>`;
  /** Más eventos, mientras se pidan con un cupón: abre el correo de la persona y, después del toque, dice la dirección (`../pedir-cupon.ts`). El renglón está desde el principio, vacío, así un lector de pantalla lo anuncia. */
  const cupon = conCompra ? "" : tx(t, "a", "prCardCupon", "s-boton", ' href="mailto:hola@tinkazo.app" data-cupon') + `<p class="s-linea" role="status">${tx(t, "span", "prCardCuponDireccion", "", " data-cupon-direccion hidden")}</p>`;
  const paneles = [
    evento.hay && panel(conEvento("prEventoT", "h2", "") + conEvento(evento.conDolares ? "prEventoDolares" : "prEvento", "p", "precios-texto", ' data-i-con-evento="prEventoDolares"'), " data-evento"),
    conCompra && `<section id="paquetes" class="s-panel precios-seccion">${tx(t, "h2", "prPaqT")}${tx(t, "p", "prPaqAyuda", "precios-texto")}<ul class="notas precios-paquetes" data-paquetes></ul><p class="precios-texto" data-paquetes-nota hidden></p>${tx(t, "a", "prPaqTerminos", "s-boton", ' href="/terminos.html#compras"')}</section>`,
    comision.hay && panel(conComision("prComisionT", "h2", "") + conComision(detalle, "p", "precios-texto", ' data-i-con-evento="prComisionEvento"'), " data-comision"),
    retiro.hay && panel(conRetiro("prRetiroT", "h2", "") + conRetiro("prRetiro"), " data-retiro"),
    retiro.hay && panel(conEnvio("prEnvioT", "h2", "") + conEnvio("prEnvio"), " data-retiro"),
  ].filter(Boolean);
  return {
    aqui: "precios",
    clase: "s-precios",
    main: `
  <section class="s-esc s-pr">${mundoAtras("pinata")}
    <div class="s-dentro">
      ${tx(t, "h1", "prTitle", "s-titulo")}
      <div class="s-podios precios-tarjetas">
        ${podio("s-centro", conPremio("Lucía Paredes", "sorpresa", { muestra: "a la vista" }), `${tx(t, "h2", "prCardOrganize")}${tx(t, "p", "prCardOrganizeFree", "s-numero")}${tx(t, "p", "prCardOrganizeLine", "s-linea")}${tx(t, "a", "ctaGo", "s-tecla", ' href="/#sortear"')}${cupon}`)}
        ${podio("s-izq", conPremio("Hugo Choque", "entrada", { muestra: "a la vista" }), `${tx(t, "h2", "prCardParticipate")}${tx(t, "p", "prCardFree", "s-numero")}${tx(t, "p", "prCardParticipateLine", "s-linea")}${tx(t, "a", "sComprobar", "s-boton", ' href="/sorteo-verificable.html"')}`)}
        ${comision.hay ? podio("s-der", conPremio("Rosa Poma", "bolsa", { muestra: "a la vista" }), `${tx(t, "h2", "prCardCompany")}${conComision("prCardPercentage", "p", "s-numero")}${conComision(linea, "p", "s-linea", ' data-i-con-evento="prCardCompanyLineEvento"')}${tx(t, "a", "sArmarCampana", "s-boton", ' href="/crear-campana.html"')}`, " data-comision") : ""}
      </div>
      ${tx(t, "p", comision.hay ? "prNoteComision" : "prNote", "lead s-bajada", ' data-i-con-comision="prNoteComision"')}
    </div>
  </section>
  <section class="s-seccion s-nunca">
    ${tx(t, "h2", "prNeverTitle", "s-titulo")}
    <ul>${nunca("entrada", "prNever1", 0)}${nunca("torta", "prNever2", 1)}${nunca("celular", "prNever3", 2)}${nunca("libreta", "prNever4", 3)}</ul>
    ${tx(t, "p", "prSponsorNota", "s-nota")}
  </section>
  ${paneles.length ? `<div class="s-seccion s-paneles">${paneles.join("\n    ")}</div>` : ""}
  <section class="s-seccion s-detalle">
    <details class="tecnico s-panel">${tx(t, "summary", "detalleT")}
      ${tx(t, "p", "nextBody", "precios-texto")}
      ${tx(t, "p", "prLogoNota", "precios-texto")}
      ${tx(t, "a", "sQueQueda", "s-boton", ' href="/como-funciona.html#que-queda"')}
    </details>
  </section>`,
    guiones: ["/src/sitio/lectura.ts", "/src/evento-en-las-paginas.ts", ...(cupon ? ["/src/sitio/pedir-cupon.ts"] : [])],
    hojas: ["/src/sitio/precios.css"],
  };
};
