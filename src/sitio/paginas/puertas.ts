/**
 * Las puertas de entrada: las páginas que abre alguien que buscó un sorteo para su evento, para su clase o para su meetup, una ruleta de
 * nombres o un sorteo que se pueda comprobar. Arriba va lo que vino a buscar, su botón y el juego que mejor lo cuenta. Lo demás es el
 * contenido de su archivo, palabra por palabra y en su orden, con las piezas nuevas.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Dibujo } from "../../premios-vivos/dibujos";
import type { Pagina } from "../en-el-build";
import { conPremio, deVinilo, fotoDelMundo, mundoAtras, premio, tx, type Aqui, type IconoDeVinilo, type Textos } from "../piezas";
import { claveDe, contenido } from "./lectura";

interface Puerta {
  readonly aqui: Aqui;
  /** El juego de la foto. */
  readonly juego: string;
  /** Con qué juego abre la herramienta. Sin él, lo elige ella según cuánta gente haya. */
  readonly elegido?: string;
  /** De qué página viene quien sortea: una palabra de la lista cerrada que se cuenta (`ORIGENES`, en `workers/enlaces/src/conteo.ts`). */
  readonly origen?: string;
  /** Lo que dice la foto a quien no la ve. */
  readonly alt: string;
  /** Lo que dice la foto a todos, si la página de hoy decía algo ahí. */
  readonly rotulo?: string;
  readonly quien: readonly [nombre: string, cosa: Dibujo];
  readonly segundo: readonly [clave: string, adonde: string | (() => string)];
  /** El dibujo de cada tarjeta de la primera fila. */
  readonly dibujos?: readonly (Dibujo | `:${IconoDeVinilo}`)[];
  readonly arreglo?: (html: string, t: Textos) => string;
  /** Lo que se hace ahí mismo, en lugar del botón de sortear: ese queda al final de la página. */
  readonly accion?: (t: Textos) => string;
  /** Su hoja propia, además de las de todas las puertas. */
  readonly hoja?: string;
}

/** El sorteo de verdad que muestra la portada: su enlace vive en un solo lugar. */
export function sorteoReal(portada = readFileSync(resolve(import.meta.dirname, "../../../index.html"), "utf8")): string {
  const real = /<a class="sec-link" href="([^"]+)" data-i="confReal"/.exec(portada)?.[1];
  if (!real) throw new Error("La portada de hoy ya no trae el sorteo real.");
  return real;
}

const dibujo = (cual: Dibujo | `:${IconoDeVinilo}`, i: number): string => (cual.startsWith(":") ? deVinilo(cual.slice(1) as IconoDeVinilo) : premio(cual as Dibujo, "", `--pv-pausa:-${i}s`));

/** Las tarjetas de la primera fila, cada una con su dibujo. */
function conDibujos(html: string, dibujos: readonly (Dibujo | `:${IconoDeVinilo}`)[]): string {
  let n = 0;
  const salida = html.replace(/<div class="cards3">[^]*?<\/div>/, (fila) =>
    fila.replace('class="cards3"', () => `class="s-cartas" data-n="${dibujos.length}"`).replace(/<article>|<a class="ir-a-turnos" href="[^"]+">/g, (inicio) => {
      const carta = inicio === "<article>" ? '<article class="s-panel s-carta">' : inicio.replace('class="', 'class="s-panel s-carta ');
      return carta + dibujo(dibujos[n] ?? "sorpresa", n++);
    }),
  );
  if (n !== dibujos.length) throw new Error(`La página trae ${n} tarjetas y hay ${dibujos.length} dibujos.`);
  return salida;
}

/** Saca la foto del medio, que ahora va arriba, y el último renglón, que volvía a la portada: ahí va el botón de sortear. */
function sinLoQueVaArriba(html: string): string {
  const foto = html.replace(/\s*<section class="juegos">[^]*?<\/section>/, ""), ultima = foto.lastIndexOf("<section");
  if (ultima < 0 || !foto.slice(ultima).includes('data-i="backHome"')) throw new Error("La página ya no termina con su vuelta a la portada.");
  return foto.slice(0, ultima);
}

/** Un cambio que tiene que hacerse: si la página ya no trae lo que se busca, el armado se frena. */
function cambiar(html: string, de: string, a: string): string {
  if (!html.includes(de)) throw new Error(`La página ya no trae ${de}`);
  return html.replace(de, () => a);
}

/** Al lado de la guía del evento, el camino a las demás: el blog tiene una dirección por idioma y se ve el de la página. */
function conLasGuias(html: string, t: Textos): string {
  const donde = /<a [^>]*data-i="sorEvGuia"[^>]*>[^<]*<\/a>/;
  if (!donde.test(html)) throw new Error("La página de los eventos ya no lleva a su guía.");
  return html.replace(donde, (guia) => guia + ([["/blog", "es"], ["/en/blog", "en"]] as const).map(([href, l]) => tx(t, "a", "sMasGuias", "mini", ` href="${href}" hreflang="${l}"`)).join(""));
}

/** El botón de sortear, con el juego de la página y de dónde viene quien lo toca. */
function tecla(t: Textos, { elegido, origen }: Puerta): string {
  const lleva = [elegido ? `juego=${elegido}` : "", origen ? `o=${origen}` : ""].filter(Boolean).join("&amp;");
  return tx(t, "a", "pgCta", "s-tecla", ` href="/${lleva ? `?${lleva}` : ""}#sortear"`);
}

/**
 * Comprobar ahí mismo: se pega el enlace del sorteo y se abre su comprobante (`src/pegar-comprobante.ts`). El campo es de texto y no de
 * dirección, porque vale pegar el mensaje entero. La tecla nace apagada y la prende su guion: tocada antes, el navegador mandaba el
 * formulario, la página volvía a cargar y lo pegado se perdía.
 */
const pegar = (t: Textos): string => `<form class="s-pegar" id="comprobar" novalidate>
          ${tx(t, "label", "sPegaL", "", ' for="s-pega"')}
          <input id="s-pega" autocomplete="off" placeholder="tinkazo.app/c/" />
          ${tx(t, "button", "sPegaIr", "s-tecla", ' type="submit" disabled')}
        </form>`;

const puerta = (nombre: string, p: Puerta): Pagina => ({ t, deHoy, ...c }) => {
  const [quien, cosa] = p.quien, [segundo, adonde] = p.segundo;
  const foto = fotoDelMundo(p.juego, { alt: t(p.alt), primero: true }).replace(" alt=", () => ` data-i-alt="${p.alt}" alt=`);
  const abajo = (p.arreglo ?? ((v) => v))(sinLoQueVaArriba(contenido({ t, deHoy, ...c })), t);
  return {
    aqui: p.aqui,
    clase: `s-lectura s-${nombre}`,
    main: `
  <section class="s-esc s-entrada s-puerta">${mundoAtras(p.juego, { soloAncho: true })}
    <div class="s-dentro">
      <div class="s-dice">
        ${tx(t, "p", claveDe(deHoy, 'class="sticker"'), "s-rotulo")}
        ${tx(t, "h1", claveDe(deHoy, "<h1"), "s-titulo")}
        ${tx(t, "p", claveDe(deHoy, 'class="lead"'), "lead s-bajada")}
        <div class="s-ir">${p.accion ? p.accion(t) : tecla(t, p)}${tx(t, "a", segundo, "s-boton", ` href="${typeof adonde === "string" ? adonde : adonde()}"`)}</div>
      </div>
      <figure class="s-ventana"><div class="s-cuadro">${foto}<div class="s-encima">${conPremio(quien, cosa, { muestra: "a la vista" })}</div></div>${p.rotulo ? tx(t, "figcaption", p.rotulo) : ""}</figure>
    </div>
  </section>
  <div class="s-contenido">${p.dibujos ? conDibujos(abajo, p.dibujos) : abajo}<section class="portada-fin s-fin">
      <div class="s-tres" aria-hidden="true">${premio("polera")}${premio("torta", "", "--pv-pausa:-1s")}${premio("termo", "", "--pv-pausa:-2s")}</div>
      ${tx(t, "h2", "sFinT")}
      <div class="hero-ctas">${tecla(t, p)}</div>
    </section></div>`,
    guiones: [nombre === "meetup" ? "/src/kit-organizador.ts" : nombre === "verificable" ? "/src/sorteo-verificable.ts" : "/src/pagina.ts", "/src/sitio/movimiento.ts"],
    hojas: ["/src/sitio/lectura.css", "/src/sitio/puertas.css", ...(p.hoja ? [p.hoja] : [])],
  };
};

export const PUERTAS: Readonly<Record<string, Pagina>> = {
  "sorteo-para-eventos.html": puerta("eventos", {
    aqui: "eventos", juego: "race", origen: "eventos", alt: "sAltCarrera", rotulo: "sPieCarrera", quien: ["Hugo Choque", "credencial"], segundo: ["ctaDemo", "/?demo=race"], dibujos: ["tele", "libreta", "celular", "stickers"],
    arreglo: conLasGuias,
  }),
  // La ruleta: los nombres de la clase se leen en la foto, y con ella abre la herramienta.
  "sorteo-en-clase.html": puerta("clase", {
    aqui: "clase", juego: "wheel", elegido: "wheel", origen: "aula", alt: "rulImgAlt", quien: ["Elena Condori", "libro"], segundo: ["rulDemo", "/?demo=wheel"], dibujos: ["parlante", "colores", "lapicera"],
  }),
  "sorteo-para-meetup.html": puerta("meetup", {
    aqui: "meetup", juego: "toborochi", elegido: "toborochi", origen: "meetup", alt: "sAltToborochi", quien: ["Lucía Paredes", "laptop"], segundo: ["sGuia", "#guia"],
    arreglo: (html) => cambiar(html, '<section class="kit-guide"', '<section class="kit-guide" id="guia"'),
  }),
  "ruleta-de-nombres.html": puerta("ruleta", {
    aqui: "ruleta", juego: "wheel", elegido: "wheel", origen: "ruleta", alt: "rulImgAlt", rotulo: "rulImgCap", quien: ["Carla Vargas", "sorpresa"], segundo: ["rulDemo", "/?demo=wheel"], dibujos: [":estrella", ":candado", ":celular"],
  }),
  "sorteo-verificable.html": puerta("verificable", {
    aqui: "verificable", juego: "guajojo", alt: "sAltGuajojo", quien: ["Nora Salazar", "celular"], segundo: ["sSorteoReal", sorteoReal], accion: pegar, hoja: "/src/sitio/pegar.css",
  }),
};
