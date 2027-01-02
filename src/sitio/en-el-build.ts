/**
 * El sitio con la cara nueva, al armar (`VITE_SITIO_NUEVO=1`).
 *
 * Con la variable, cada página de `PAGINAS` sale con su cuerpo nuevo, en la misma dirección y con todo su texto escrito en el HTML.
 * La cabeza es la de siempre, la del archivo de la página: el título, la descripción, la canónica, los idiomas y los datos para los
 * buscadores no se escriben dos veces. Sin la variable, nada de esto se usa y el sitio sale igual que antes.
 *
 * Las demás páginas quedan como están. La hoja de siempre, que venía con `src/pagina.ts`, pasa a pedirla cada una de ellas, así las
 * nuevas no la bajan.
 */
import { comisionTexto, conLaComision } from "../comision-texto";
import { costoDelEnvioTexto } from "../costo-del-envio";
import { conElCostoDelRetiro, costoDelRetiroTexto } from "../costo-del-retiro";
import { conElEvento, eventoTexto } from "../evento-texto";
import { cobroEnElBuild } from "../alta-textos-con-cobro";
import { conLaCuentaDelPremio } from "../cuenta-en-terminos";
import { packsEnElArmado } from "../packs/en-el-build";
import { conPacksEnPrecios } from "../packs/panel-de-precios";
import { conLosPacks } from "../packs/terminos";
import { type MontosDeLaPagina, montosEnTuMoneda } from "../precios/en-el-build";
import { ventaAbiertaATodos } from "../stellar/venta-piloto";
import { cabecera, cabeceraSuelta, pie, type Aqui, type Textos } from "./piezas";
import { comprobar } from "./paginas/comprobar";
import { corto } from "./paginas/corto";
import { direccion } from "./paginas/direccion";
import { costos, escucha, kitDeMarca } from "./paginas/otras";
import { confirmar, equipos, noEsta } from "./paginas/desde-un-enlace";
import { crearCampana } from "./paginas/crear-campana";
import { evento } from "./paginas/evento";
import { LECTURA } from "./paginas/lectura";
import { portada } from "./paginas/portada";
import { precios } from "./paginas/precios-nueva";
import { PUERTAS } from "./paginas/puertas";
import type { Entorno } from "./prendido";
import { sinFlecha } from "./textos";

/** Lo que cada página recibe para escribirse: sus textos y lo que está prendido en este armado, con sus números ya puestos. */
export interface Contexto {
  readonly t: Textos;
  readonly comision: { readonly hay: boolean; readonly poner: (texto: string) => string };
  readonly retiro: { readonly hay: boolean; readonly poner: (texto: string) => string };
  /** Lo que cuesta mandar un premio: los mismos textos y el mismo marcador, con su costo. */
  readonly envio: { readonly poner: (texto: string) => string };
  readonly evento: { readonly hay: boolean; readonly conDolares: boolean; readonly poner: (texto: string) => string };
  /** La compra de sorteos, abierta para todos. */
  readonly conCompra: boolean;
  /** Los precios que se dicen también en la moneda de cada persona, o nada con eso apagado. */
  readonly montos?: MontosDeLaPagina | null;
  /** El cuerpo de hoy, sin tocar. */
  readonly deHoy: string;
}

export interface PaginaArmada {
  readonly aqui: Aqui;
  readonly clase: string;
  /** Lo que va adentro de `<main>`. */
  readonly main: string;
  /** Los módulos y las hojas de la página, en orden. */
  readonly guiones: readonly string[];
  readonly hojas: readonly string[];
  /** La página de hoy trae escritos los estilos de su aspecto anterior, que acá sobran. */
  readonly sinSusEstilos?: boolean;
  /** El título en los dos idiomas, si la página de hoy no lo dice. */
  readonly titulo?: string;
  /** Una mesa de trabajo, a la que nada lleva: va con su nombre arriba y nada más, sin menú ni pie. */
  readonly suelta?: boolean;
  /** Sin la sangría del archivo, que en una página larga pesa y no se ve. Cada renglón sigue siendo un renglón: ningún texto se junta. */
  readonly sinSangria?: boolean;
}
export type Pagina = (c: Contexto) => PaginaArmada;

/** Las páginas que ya tienen su cara nueva, por el nombre de su archivo. */
export const PAGINAS: Readonly<Record<string, Pagina>> = { "precios.html": precios, "verificar.html": comprobar, "evento.html": evento, "c.html": corto, "n.html": direccion, "crear-campana.html": crearCampana, ...LECTURA, ...PUERTAS, "equipos.html": equipos, "confirmar.html": confirmar, "404.html": noEsta, "costos.html": costos, "marca.html": kitDeMarca, "escucha.html": escucha };

/** Si esa página ya tiene su cara nueva. La portada va aparte: comparte su página con la herramienta. */
export const tieneCaraNueva = (archivo: string): boolean => archivo === "index.html" || archivo in PAGINAS;

export function contexto(env: Entorno, textos: Readonly<Record<string, unknown>>, deHoy: string): Contexto {
  const comision = comisionTexto("es", env), retiro = costoDelRetiroTexto("es", env), envio = costoDelEnvioTexto("es", env), evento = eventoTexto("es", env);
  return {
    t: (k) => {
      const v = textos[k];
      if (typeof v !== "string") throw new Error(`El sitio nuevo pide un texto que no existe: ${k}`);
      return sinFlecha(v);
    },
    comision: { hay: comision !== null, poner: (v) => (comision ? conLaComision(v, comision) : v) },
    retiro: { hay: retiro !== null, poner: (v) => (retiro ? conElCostoDelRetiro(v, retiro) : v) },
    envio: { poner: (v) => (envio ? conElCostoDelRetiro(v, envio) : v) },
    evento: { hay: evento !== null, conDolares: evento !== null && evento.x !== null, poner: (v) => (evento ? conElEvento(v, evento) : v) },
    conCompra: cobroEnElBuild(env) && ventaAbiertaATodos(env),
    montos: montosEnTuMoneda(env),
    deHoy,
  };
}

/** Las hojas de todas las páginas nuevas, antes que la propia. */
export const HOJAS = ["/src/sitio/base.css", "/src/sitio/marco.css", "/src/sitio/piezas.css", "/src/premios-vivos/premios-vivos.css"];
/** La hoja de estilo pide el dibujo del grupo por acá: la página le pone la marca de lo que trae (`conVersion`), y la hoja sola no podría. */
export const DEL_GRUPO = `<style>:root{--grupo:url("/gente/grupo.webp")}</style>`;
export const hoja = (ruta: string): string => `<link rel="stylesheet" href="${ruta}" />`;

const HOJAS_DE_LA_PORTADA = [...HOJAS.filter((h) => !h.endsWith("/base.css")), "/src/sitio/portada.css"];

/** Sin los comentarios del archivo: explican el código a quien lo lee, y en la portada son 7 KB que nadie más usa. */
export function sinComentarios(html: string): string {
  let salida = "", desde = 0;
  for (let a = html.indexOf("<!--"); a >= 0; a = html.indexOf("<!--", desde)) {
    const b = html.indexOf("-->", a);
    if (b < 0) throw new Error("Un comentario de la página no se cierra.");
    salida += html.slice(desde, a).trimEnd();
    desde = b + 3;
  }
  return salida + html.slice(desde);
}

/** La cabeza sin los estilos que traía escritos. */
function sinEstilos(cabeza: string): string {
  const a = cabeza.indexOf("<style>"), b = cabeza.indexOf("</style>", a);
  if (a < 0 || b < 0) throw new Error("La página ya no trae sus estilos escritos.");
  return cabeza.slice(0, a).trimEnd() + cabeza.slice(b + "</style>".length);
}

/** Las que se abren desde un enlace, para anotarse o comprobar: ahí no va ninguna salida al blog. Las mismas que mira `blog` en `vite.config.ts`. */
const SE_ABRE_DESDE_UN_ENLACE = /^s-(?:comprobar|evento|equipos|confirmar|escucha)\b/;

/** La hoja esconde lo de empresas según este atributo, que el armado llena con su variable (`src/campana/bandera.ts`): la página que no lo traía lo suma. */
const diceSiHayCampanas = (cabeza: string): string => (cabeza.includes("data-campanas=") ? cabeza : cabeza.replace("<html ", '<html data-campanas="%VITE_CAMPANAS%" '));

/** Una página entera con la cara nueva, o `null` si esa página todavía no la tiene. */
export function paginaNueva(archivo: string, original: string, env: Entorno, textos: Readonly<Record<string, unknown>>): string | null {
  // El bloque de los Términos que depende de su bandera va entre dos comentarios: se resuelve antes de sacarlos.
  const html = sinComentarios(conLosPacks(env, conLaCuentaDelPremio(env, original)));
  if (archivo === "index.html") {
    return portada(html, contexto(env, textos, html)).replace("</head>", () => `${HOJAS_DE_LA_PORTADA.map(hoja).join("\n")}\n${DEL_GRUPO}\n</head>`);
  }
  const armar = PAGINAS[archivo];
  if (!armar) return null;
  const cuerpo = html.indexOf("<body"), fin = html.lastIndexOf("</body>");
  if (cuerpo < 0 || fin < 0 || !html.includes("</head>")) throw new Error(`${archivo} no tiene la forma de una página: falta su cuerpo o su cabeza.`);
  const c = contexto(env, textos, html.slice(cuerpo, fin)), p = archivo === "precios.html" && packsEnElArmado(env) ? conPacksEnPrecios(armar(c), c.t) : armar(c);
  const suya = p.sinSusEstilos ? sinEstilos(html.slice(0, cuerpo)) : html.slice(0, cuerpo), conTitulo = p.titulo ? suya.replace('<html lang="es"', () => `<html lang="es" data-titulo-clave="${p.titulo ?? ""}"`) : suya;
  const cabeza = conTitulo.replace("</head>", () => `${[...HOJAS, ...p.hojas].map(hoja).join("\n")}\n${DEL_GRUPO}\n</head>`);
  // Soy una empresa va en la cabecera de todas, también adentro de Crear campaña. En el pie, donde ya iba.
  const conEmpresas = c.deHoy.includes("data-campana-enlace"), desdeUnEnlace = SE_ABRE_DESDE_UN_ENLACE.test(p.clase);
  const pagina = `<body class="sitio ${p.clase}">
${p.suelta ? cabeceraSuelta() : cabecera(c.t, p.aqui, "", { enLaFila: !desdeUnEnlace, enEmpresas: archivo === "crear-campana.html" })}
<main>${p.main}
</main>
${p.suelta ? "" : pie(c.t, p.aqui, conEmpresas, desdeUnEnlace ? false : null)}
${p.guiones.map((g) => `<script type="module" src="${g}"></script>`).join("\n")}
</body>
</html>
`;
  return (p.suelta ? cabeza : diceSiHayCampanas(cabeza)) + (p.sinSangria ? pagina.replace(/\n +/g, "\n") : pagina);
}

/**
 * Las fotos y las figuras con una marca de lo que traen adentro. Su nombre no cambia y el navegador las guarda un día: así, el día que
 * cambia un dibujo, la página pide el nuevo y no el que ya tenía.
 */
export const conVersion = (html: string, de: (ruta: string) => string): string =>
  html.replace(/("|,\s*)\/((?:mundos|gente)\/[\w-]+\.webp)(?="|\s+\d+w[,"])/g, (_, inicio: string, ruta: string) => `${inicio}/${ruta}?v=${de(ruta)}`);

/** Las que siguen como siempre y nunca tuvieron la hoja de la herramienta: su código no llega a `src/pagina.ts` y se visten solas. */
const SIN_LA_HOJA = ["escucha.html", "vivo.html"];
/**
 * Una página que sigue como siempre: pide ella misma la hoja que antes venía con el código, si la traía. Las de quien participa con su
 * cara nueva llegan marcadas con `data-cara` (`src/campana/cara/en-el-build.ts`), traen su propia hoja y no bajan la de la herramienta.
 */
export const paginaDeSiempre = (html: string, archivo = ""): string => (SIN_LA_HOJA.includes(archivo) || html.includes(' data-cara="1"') ? html : html.replace("</head>", `${hoja("/src/styles.css")}\n</head>`));
/**
 * Esa hoja, delante de las demás en la página ya armada. Pedida desde el HTML, Vite la deja al final, y así le ganaba a la hoja propia de
 * cada página, que va después y la corrige.
 */
export function laHojaPrimero(html: string): string {
  const hojas = html.match(/<link rel="stylesheet"[^>]*>/g) ?? [], suya = hojas.find((h) => /\/styles-[\w-]+\.css"/.test(h)), primera = hojas[0];
  if (!suya || !primera || suya === primera) return html;
  return html.replace(suya, "").replace(primera, () => `${suya}\n  ${primera}`);
}
