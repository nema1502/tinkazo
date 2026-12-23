/** Lo que abre menos gente: cuánto costó cada sorteo, el kit de marca y la mesa donde se elige la música. Su contenido es el de su archivo. */
import type { Pagina } from "../en-el-build";
import { mundoAtras, tx } from "../piezas";
import { sinFlecha } from "../textos";
import { claveDe, entre, lectura, quien } from "./lectura";

const costosDeLectura = lectura("costos", { aqui: "", fondo: mundoAtras("trompo"), figura: quien("Beto Rojas", "usdc"), guiones: ["/src/costos.ts", "/src/sitio/movimiento.ts"] });
export const costos: Pagina = (c) => {
  const p = costosDeLectura(c);
  return { ...p, hojas: [...p.hojas, "/src/sitio/costos.css"] };
};

/** Saca un pedazo, desde una marca hasta la otra sin incluirla. Si el archivo cambió de forma, el armado se frena. */
function sin(html: string, desde: string, hasta: string, queda = ""): string {
  const a = html.indexOf(desde), b = html.indexOf(hasta, a + desde.length);
  if (a < 0 || b < 0) throw new Error(`El kit de marca ya no trae ${desde}`);
  return html.slice(0, a) + queda + html.slice(b);
}

/**
 * Lo que ya pasó o tiene fotos de juegos que no están más: las tarjetas del DevFest y de Space Apps, las imágenes y los textos que lo anunciaban, el ZIP que
 * los trae, y el roll-up con su banner. Un enlace directo a esas partes sigue llevando a su lugar. Los archivos quedan donde estaban.
 */
function sinLoQuePaso(main: string, t: Parameters<Pagina>[0]["t"]): string {
  let h = sin(main, '<a class="mini solid marca-zip-btn" href="/marca/tinkazo-kit-sponsor.zip"', '<a class="mini" href="/marca/tinkazo-logos.zip"');
  h = sin(h, '<a href="#impresos"', '<a href="#departamentos"');
  h = sin(h, '<div class="marca-ev-cab">', '<h2 id="ev-titulo"', '<div class="marca-ev-cab">\n      <span id="devfest"></span><span id="space-apps"></span>\n      ');
  h = sin(h, '<p data-i="maEvB">', "</section>", `${tx(t, "p", "sMarcaEventoB")}\n    </div>\n    ${tx(t, "a", "ctaGo", "mini solid", ' href="/#sortear"')}\n  `);
  h = sin(h, '<p data-i="maSpB">', '<div class="marca-sp-inicio">', `${tx(t, "p", "sMarcaSponsorB")}\n      `);
  h = sin(h, '<div class="marca-sp-zip">', '<dl class="marca-sp-datos">');
  h = sin(h, '<h4 data-i="maSpPostT">', '<h4 data-i="maSpPregT">');
  return sin(h, '<div class="marca-imp" id="impresos">', "\n  </section>", '<span id="impresos"></span>');
}

/**
 * El kit de marca: arriba, para qué es, la descarga que más piden y el índice. Lo demás va en su orden, con sus mismas marcas:
 * `src/marca.ts` cambia los archivos con el idioma y copia los textos, y `src/marca.css` pone cada pieza en su lugar.
 */
export const kitDeMarca: Pagina = ({ t, deHoy }) => {
  const main = sinLoQuePaso(entre(deHoy, '<main class="marca">', "</main>"), t), fin = main.indexOf("</section>") + "</section>".length, entrada = main.slice(0, fin);
  const acciones = entre(entrada, '<div class="marca-hero-acciones">', "</div>").replace('class="mini"', 'class="s-tecla"').replaceAll('class="mini"', 'class="s-boton"');
  const indice = entre(entrada, '<nav class="marca-ir"', "</nav>"), foto = entre(entrada, '<div class="marca-hero-img">', "</div>");
  return {
    aqui: "marca",
    clase: "s-lectura s-kit",
    main: `
  <section class="s-esc s-entrada s-kit-entrada">${mundoAtras("race")}
    <div class="s-dentro">
      <div class="s-dice">${tx(t, "p", claveDe(entrada, 'class="sticker"'), "s-rotulo")}${tx(t, "h1", claveDe(entrada, "<h1"), "s-titulo")}${tx(t, "p", "sMarcaB", "lead s-bajada")}
        <div class="s-acciones">${acciones}</div>
      </div>
      <div class="s-lamina">${foto}</div>
    </div>
  </section>
  <nav class="s-indice"${indice}</nav>
  <div class="marca">${sinFlecha(main.slice(fin))}</div>`,
    guiones: ["/src/marca.ts", "/src/sitio/movimiento.ts"],
    hojas: ["/src/sitio/lectura.css", "/src/sitio/kit-de-marca.css"],
  };
};

/** La mesa de la música. La arma su código entera. Nada lleva a ella y no lleva a ningún lado, salvo a la portada. */
export const escucha: Pagina = ({ deHoy }) => ({
  aqui: "",
  clase: "s-escucha",
  main: entre(deHoy, "<main>", "</main>"),
  guiones: ["/src/ui/escucha.ts"],
  hojas: ["/src/sitio/escucha.css"],
  suelta: true,
  sinSusEstilos: true,
});
