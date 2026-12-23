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

/**
 * El kit de marca: arriba, para qué es, la descarga que más piden y el índice. Lo demás va entero y en su orden, con sus mismas marcas:
 * `src/marca.ts` cambia los archivos con el idioma y copia los textos, y `src/marca.css` pone cada pieza en su lugar.
 */
export const kitDeMarca: Pagina = ({ t, deHoy }) => {
  const main = entre(deHoy, '<main class="marca">', "</main>"), fin = main.indexOf("</section>") + "</section>".length, entrada = main.slice(0, fin);
  const acciones = entre(entrada, '<div class="marca-hero-acciones">', "</div>").replaceAll('class="mini solid marca-zip-btn"', 'class="s-tecla"').replaceAll('class="mini"', 'class="s-boton"');
  const indice = entre(entrada, '<nav class="marca-ir"', "</nav>"), foto = entre(entrada, '<div class="marca-hero-img">', "</div>");
  return {
    aqui: "marca",
    clase: "s-lectura s-kit",
    main: `
  <section class="s-esc s-entrada s-kit-entrada">${mundoAtras("race")}
    <div class="s-dentro">
      <div class="s-dice">${tx(t, "p", claveDe(entrada, 'class="sticker"'), "s-rotulo")}${tx(t, "h1", claveDe(entrada, "<h1"), "s-titulo")}${tx(t, "p", claveDe(entrada, 'class="lead"'), "lead s-bajada")}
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
