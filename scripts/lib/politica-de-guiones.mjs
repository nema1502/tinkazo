/**
 * La política de contenido del sitio (la cabecera `Content-Security-Policy`), leída de `vercel.json` como la lee el
 * navegador.
 *
 * La política dice de dónde puede venir cada cosa que carga una página: guiones, estilos, imágenes, audio, marcos,
 * trabajadores y conexiones. Dice también quién puede meter una página en un marco: solo el sitio mismo
 * (`frame-ancestors 'self'`), para que nadie ponga la página donde se entra y se firma dentro de otra. Vive en
 * `vercel.json`, en reglas que no se pisan (cada ruta cae en una sola): la general, y la de las páginas con el botón de
 * Google, que lo suma. Esa va escrita dos veces: para `/`, y para `/index.html` (la herramienta, donde quien organiza confirma
 * su cuenta al preparar su aparato) con las dos de las campañas (`/participar.html` y `/crear-campana.html`).
 *
 * Este archivo no decide nada de la política: la lee y dice si deja pasar algo. Lo usan el armado
 * (`politicaDeGuiones` en `vite.config.ts`, que frena si un guion en línea no tiene su hash), la prueba
 * (`politica-de-guiones.test.mjs`, que frena si en el código aparece un origen que la política no conoce), la
 * comprobación del sitio armado (`scripts/check-politica-de-guiones.mjs`, lo mismo con el código de las bibliotecas) y el
 * recorrido en un navegador (`scripts/audit-politica.mjs`, que sirve el armado con estas cabeceras).
 *
 * Para sumar un origen: si el sitio lo carga, va en la directiva que corresponde de la regla general de `vercel.json`
 * (y de las dos con el botón de Google, que repiten la general). Si solo es un enlace, un texto o un espacio de nombres, va en
 * `ORIGENES_QUE_NO_SE_CARGAN`, con el motivo.
 *
 * JavaScript sin dependencias, para el armado (con los tipos de `politica-de-guiones.d.mts`), Vitest y Node.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

/** El origen del sitio en producción: lo que vale `'self'` cuando la prueba mira una ruta o un enlace relativo. */
export const ORIGEN_DEL_SITIO = "https://tinkazo.app";

/** Los nombres con que se llega al sitio: un enlace a ellos es un enlace al sitio, no a otro origen. */
export const NOMBRES_DEL_SITIO = ["tinkazo.app", "www.tinkazo.app"];

/**
 * Lo que aparece escrito en el código o en las páginas pero el sitio nunca carga: enlaces que se abren aparte (en otra
 * pestaña o en la app), espacios de nombres de SVG y textos de las bibliotecas (enlaces a su documentación). Un origen
 * que el sitio carga no puede estar acá: va en la política. Cada uno lleva su motivo.
 */
export const ORIGENES_QUE_NO_SE_CARGAN = new Map([
  ["http://www.w3.org", "espacio de nombres de SVG y de XLink"],
  ["http://search.yahoo.com", "espacio de nombres de las imágenes del canal del blog (RSS)"],
  ["https://pubsubhubbub.appspot.com", "el hub que nombran los canales del blog, para quien los sigue: el sitio no lo pide"],
  ["https://schema.org", "datos estructurados para buscadores (JSON-LD)"],
  ["https://github.com", "enlaces al repositorio y a sus issues"],
  ["https://tally.so", "formulario de opinión: se abre en otra pestaña"],
  ["https://wa.me", "compartir por WhatsApp: se abre la app"],
  ["https://faq.whatsapp.com", "la ayuda de WhatsApp, desde una guía del blog: otra pestaña"],
  ["https://numberphile.com", "el video de la idea de los papelitos, desde una guía del blog: otra pestaña"],
  ["https://support.microsoft.com", "la ayuda de Excel, desde una guía del blog: otra pestaña"],
  ["https://support.google.com", "la ayuda de Google Forms, desde una guía del blog: otra pestaña"],
  ["https://archivodefolkloreboliviano.org", "el libro donde está el juego que inspira Bolillas, desde su tarjeta de historia: otra pestaña"],
  ["https://www.random.org", "la manera gratis de sortear a mano, desde una guía del blog: otra pestaña"],
  ["https://wheelofnames.com", "la ayuda de otra ruleta, desde una guía del blog: otra pestaña"],
  ["https://help.instagram.com", "las reglas de Instagram, desde dos guías del blog: otra pestaña"],
  ["https://transparency.meta.com", "las reglas de Meta, desde una guía del blog: otra pestaña"],
  ["https://www.boletinoficial.gob.ar", "la página oficial de un país, desde la guía de las bases: otra pestaña"],
  ["https://www.nsw.gov.au", "la página oficial de un país, desde la guía de las bases: otra pestaña"],
  ["https://www.gov.br", "la página oficial de un país, desde la guía de las bases: otra pestaña"],
  ["https://competition-bureau.canada.ca", "la página oficial de un país, desde la guía de las bases: otra pestaña"],
  ["https://gowlingwlg.com", "lo que explican unos abogados de Canadá, desde la guía de las bases: otra pestaña"],
  ["https://www.bcn.cl", "la página oficial de un país, desde la guía de las bases: otra pestaña"],
  ["https://www.coljuegos.gov.co", "la página oficial de un país, desde la guía de las bases: otra pestaña"],
  ["https://www.ordenacionjuego.es", "la página oficial de un país, desde la guía de las bases: otra pestaña"],
  ["https://www.usa.gov", "la página oficial de un país, desde la guía de las bases: otra pestaña"],
  ["https://www.gob.mx", "la página oficial de un país, desde la guía de las bases: otra pestaña"],
  ["https://www.elperuano.pe", "la página oficial de un país, desde la guía de las bases: otra pestaña"],
  ["https://www.asa.org.uk", "la página oficial de un país, desde la guía de las bases: otra pestaña"],
  ["https://www.aj.gob.bo", "la página oficial de un país, desde la guía de las bases: otra pestaña"],
  ["https://www.irs.gov", "la página oficial de impuestos de Estados Unidos, desde la guía de premios: otra pestaña"],
  ["https://www.impuestos.gob.bo", "la página oficial de impuestos de Bolivia, desde dos guías del blog: otra pestaña"],
  ["https://jse.amstat.org", "los números de 1969, desde la guía de la tómbola: otra pestaña"],
  ["https://web.whatsapp.com", "compartir por WhatsApp en la compu: otra pestaña"],
  ["https://mail.google.com", "mandar un mensaje ya escrito por correo si no se abrió nada: otra pestaña"],
  ["https://www.instagram.com", "redes de Tinkazo y de las campañas: enlaces"],
  ["https://www.tiktok.com", "redes de las campañas: enlaces"],
  ["https://x.com", "redes de Tinkazo y de las campañas: enlaces"],
  ["https://www.linkedin.com", "la página de Tinkazo en LinkedIn: un enlace del pie"],
  ["https://www.facebook.com", "redes de las campañas: enlaces"],
  ["https://www.youtube.com", "redes de las campañas: enlaces"],
  ["https://stellar.org", "enlaces a Stellar"],
  ["https://developers.stellar.org", "enlaces a la documentación de Stellar"],
  ["https://lab.stellar.org", "enlaces al laboratorio de Stellar"],
  ["https://stellar.expert", "enlaces al explorador, para ver un sello"],
  ["https://drand.love", "enlaces a drand"],
  ["https://docs.drand.love", "enlaces a la documentación de drand"],
  ["https://varialwallet.com", "enlace para bajar la billetera Varial"],
  ["https://albedo.link", "billetera Albedo: se abre en una ventana aparte"],
  ["https://wallet.xbull.io", "billetera xBull: se abre en una ventana aparte"],
  ["https://xbull.app", "enlace para bajar la billetera xBull"],
  ["https://lobstr.co", "enlace para bajar la billetera LOBSTR"],
  ["https://rabet.io", "enlace para bajar la billetera Rabet"],
  ["https://onekey.so", "enlace para bajar la billetera OneKey"],
  ["https://www.circle.com", "enlaces de ayuda sobre los dólares digitales"],
  ["https://developers.circle.com", "enlaces de ayuda sobre los dólares digitales"],
  ["https://docs.usdt0.to", "enlaces de ayuda sobre los dólares digitales"],
  ["https://developers.uniswap.org", "enlaces de ayuda sobre los dólares digitales"],
  ["https://www.asale.org", "fuentes de las tarjetas de historia"],
  ["https://es.wikipedia.org", "fuentes de las tarjetas de historia"],
  ["https://ich.unesco.org", "fuentes de las tarjetas de historia"],
  ["https://www.inah.gob.mx", "fuentes de las tarjetas de historia"],
  ["https://www.educa.com.bo", "fuentes de las tarjetas de historia"],
  ["https://www.doppelmayr.com", "fuentes de las tarjetas de historia"],
  ["https://eldeber.com.bo", "fuentes de las tarjetas de historia"],
  ["https://eju.tv", "fuentes de los datos del viaje al juego, en comentarios"],
  ["https://www.floridamuseum.ufl.edu", "fuentes de los datos del viaje al juego, en comentarios"],
  ["https://ddd.uab.cat", "fuentes de los datos del viaje al juego, en comentarios"],
  ["https://www.opinion.com.bo", "fuentes de las tarjetas de historia"],
  ["https://www.lostiempos.com", "fuentes de las tarjetas de historia"],
  ["https://gdg.community.dev", "enlace a la comunidad del evento"],
  ["https://www.spaceappschallenge.org", "enlace a la comunidad del evento"],
  ["https://help.luma.com", "la entrada del blog sobre Luma: enlace a su ayuda, en otra pestaña"],
  ["https://creativecommons.org", "licencia de los emblemas de las personas: el crédito que va en un comentario de su hoja"],
  ["https://gsap.com", "texto de GSAP: enlace a su documentación"],
  ["http://www.pixijs.com", "texto de PixiJS: enlace a su sitio"],
  ["http://byteblacksmith.com", "texto de una biblioteca: crédito de un algoritmo"],
  ["http://json-schema.org", "texto de una biblioteca: nombre de un esquema"],
]);

/**
 * Lo que la política deja pasar aunque nuestro código no lo escriba: lo piden por su cuenta los guiones de afuera que la
 * política ya deja correr (el del botón de Google). Sin esta lista, la prueba que busca entradas que ya nadie usa las
 * daría por sobrantes.
 */
export const LO_QUE_PIDEN_LOS_GUIONES_DE_AFUERA = new Map([
  ["https://accounts.google.com/gsi/style", "la hoja de estilos que agrega el botón de Google"],
  ["https://accounts.google.com/gsi/", "el marco del botón de Google y sus consultas"],
]);

/**
 * Lo que el sitio carga de una dirección que no está escrita en el código porque llega con los datos: ninguna búsqueda en
 * el código la encuentra, y sin estar acá la daría por sobrante. Si un servicio empieza a mandar una dirección nueva que el
 * sitio dibuja o pide, va acá y en la política.
 */
export const LO_QUE_LLEGA_CON_LOS_DATOS = new Map([
  ["https://lh3.googleusercontent.com", "la foto de la cuenta de Google de quien entró, en la cabecera y en el panel de la cuenta"],
]);

/** Nombres que nunca son un servicio de verdad: los de ejemplo de las pruebas y los de esta compu (`wrangler dev`). */
export function esDeMentira(host) {
  const h = host.toLowerCase();
  return (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "[::1]" ||
    h === "invalid" ||
    h.endsWith(".invalid") ||
    h.endsWith(".example") ||
    h.endsWith(".test") ||
    /(^|\.)example\.(org|com|net)$/.test(h) ||
    /(^|\.)ejemplo\.(org|com)$/.test(h)
  );
}

/** El `vercel.json` leído. */
export function leerVercel(ruta) {
  return JSON.parse(readFileSync(ruta, "utf8"));
}

const ESPECIALES = /[.*+?^${}()|[\]\\/]/g;
const escapar = (s) => s.replace(ESPECIALES, "\\$&");

/**
 * El `source` de una regla de `vercel.json` como expresión regular. Vercel lo compila con path-to-regexp 6, estricto
 * (sin barra opcional al final) y distinguiendo mayúsculas. Acá se entiende solo lo que usa este `vercel.json`: texto,
 * caracteres escapados, `:nombre` y grupos entre paréntesis (que pueden traer grupos que no capturan y miradas adelante).
 * Lo demás (`?`, `*`, `+`, llaves) lanza un error, para que nadie confíe en una regla que esta lectura no entiende.
 */
export function rutaDeVercel(source) {
  let re = "";
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    if (c === "\\") {
      re += escapar(source[i + 1] ?? "");
      i += 2;
      continue;
    }
    if (c === "(") {
      const { patron, fin } = leerGrupo(source, i);
      re += `(${patron})`;
      i = fin;
      continue;
    }
    if (c === ":") {
      const nombre = /^[A-Za-z0-9_]+/.exec(source.slice(i + 1))?.[0];
      if (!nombre) throw new Error(`vercel.json: un ":" sin nombre en ${source}`);
      i += 1 + nombre.length;
      if (source[i] === "(") {
        const { patron, fin } = leerGrupo(source, i);
        re += `(${patron})`;
        i = fin;
      } else {
        re += "([^\\/#\\?]+?)";
      }
      continue;
    }
    if ("?*+{}".includes(c)) throw new Error(`vercel.json: esta lectura no entiende "${c}" en ${source}`);
    re += escapar(c);
    i++;
  }
  return new RegExp(`^${re}$`);
}

function leerGrupo(source, desde) {
  let nivel = 1;
  let patron = "";
  let j = desde + 1;
  if (source[j] === "?") throw new Error(`vercel.json: un grupo no puede empezar con "?" en ${source}`);
  while (j < source.length) {
    if (source[j] === "\\") {
      patron += source[j] + (source[j + 1] ?? "");
      j += 2;
      continue;
    }
    if (source[j] === ")") {
      nivel--;
      if (nivel === 0) return { patron, fin: j + 1 };
    } else if (source[j] === "(") {
      nivel++;
      if (source[j + 1] !== "?") throw new Error(`vercel.json: path-to-regexp no acepta grupos que capturan adentro de otro en ${source}`);
    }
    patron += source[j];
    j++;
  }
  throw new Error(`vercel.json: un grupo sin cerrar en ${source}`);
}

/** Las cabeceras que Vercel pone en una ruta (sin la consulta), en el orden de las reglas que coinciden. */
export function cabecerasDe(vercel, ruta) {
  const salida = [];
  for (const regla of vercel.headers ?? []) {
    if (!rutaDeVercel(regla.source).test(ruta)) continue;
    for (const h of regla.headers ?? []) salida.push({ key: h.key, value: h.value, source: regla.source });
  }
  return salida;
}

/** Las políticas de contenido que llegan a una ruta. Tiene que haber exactamente una: con dos, el navegador cumple las dos. */
export function politicasDe(vercel, ruta) {
  return cabecerasDe(vercel, ruta)
    .filter((h) => h.key.toLowerCase() === "content-security-policy")
    .map((h) => h.value);
}

/** Todas las políticas de `vercel.json`, con la regla de donde salen. */
export function todasLasPoliticas(vercel) {
  const salida = [];
  for (const regla of vercel.headers ?? []) {
    for (const h of regla.headers ?? []) if (h.key.toLowerCase() === "content-security-policy") salida.push({ source: regla.source, politica: h.value });
  }
  return salida;
}

/**
 * Las directivas de una política: nombre en minúsculas y sus fuentes. Si una directiva se repite, el navegador usa la
 * primera e ignora las demás: acá también, y `repetidas` dice cuáles.
 */
export function directivas(politica) {
  const mapa = new Map();
  const repetidas = [];
  for (const parte of politica.split(";")) {
    const fichas = parte.trim().split(/\s+/).filter(Boolean);
    if (fichas.length === 0) continue;
    const nombre = fichas[0].toLowerCase();
    if (mapa.has(nombre)) {
      repetidas.push(nombre);
      continue;
    }
    mapa.set(nombre, fichas.slice(1));
  }
  return Object.assign(mapa, { repetidas });
}

/** Qué directiva manda para cada clase de carga cuando falta la propia (CSP nivel 3). */
const RESPALDOS = {
  "script-src-elem": ["script-src-elem", "script-src", "default-src"],
  "script-src-attr": ["script-src-attr", "script-src", "default-src"],
  "script-src": ["script-src", "default-src"],
  "style-src-elem": ["style-src-elem", "style-src", "default-src"],
  "style-src-attr": ["style-src-attr", "style-src", "default-src"],
  "style-src": ["style-src", "default-src"],
  "worker-src": ["worker-src", "child-src", "script-src", "default-src"],
  "frame-src": ["frame-src", "child-src", "default-src"],
  "child-src": ["child-src", "default-src"],
  "connect-src": ["connect-src", "default-src"],
  "img-src": ["img-src", "default-src"],
  "media-src": ["media-src", "default-src"],
  "font-src": ["font-src", "default-src"],
  "manifest-src": ["manifest-src", "default-src"],
  "object-src": ["object-src", "default-src"],
};

/** Las directivas que dicen de dónde se carga algo: las que mira la prueba para saber si un origen está permitido. */
export const DIRECTIVAS_DE_CARGA = ["script-src-elem", "style-src-elem", "img-src", "media-src", "font-src", "connect-src", "frame-src", "worker-src", "manifest-src"];

/** Las fuentes que mandan para una clase de carga, o `null` si la política no dice nada (entonces no frena). */
export function fuentesPara(dirs, directiva) {
  const cadena = RESPALDOS[directiva] ?? [directiva];
  for (const d of cadena) if (dirs.has(d)) return dirs.get(d);
  return null;
}

const PUERTO_POR_DEFECTO = { http: "80", https: "443", ws: "80", wss: "443" };

/** Si el esquema de una fuente alcanza al de la dirección (CSP nivel 3: http alcanza a https, ws a wss y a los dos http, wss a https). */
function esquemaAlcanza(fuente, url) {
  const a = fuente.toLowerCase();
  const b = url.toLowerCase();
  if (a === b) return true;
  if (a === "http" && b === "https") return true;
  if (a === "ws" && (b === "wss" || b === "http" || b === "https")) return true;
  if (a === "wss" && b === "https") return true;
  return false;
}

/** Si una fuente de una lista (que no sea palabra clave, hash ni nonce) deja pasar la dirección. */
function fuenteDejaPasar(fuente, url, pagina) {
  const f = fuente;
  const esquemaUrl = url.protocol.slice(0, -1);
  if (f === "*") return !["data", "blob", "filesystem"].includes(esquemaUrl);
  if (f.toLowerCase() === "'self'") {
    if (url.origin === pagina.origin) return true;
    // `'self'` alcanza también al WebSocket del mismo sitio (ws y wss), con el mismo puerto.
    return (esquemaUrl === "wss" || esquemaUrl === "ws") && url.host === pagina.host;
  }
  if (f.startsWith("'")) return false;
  const esquemaSolo = /^([a-z][a-z0-9+.-]*):$/i.exec(f);
  if (esquemaSolo) return esquemaAlcanza(esquemaSolo[1], esquemaUrl);
  const m = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*\.|)([a-z0-9.-]+|\*)(?::(\d+|\*))?(\/.*)?$/i.exec(f);
  if (!m) return false;
  const [, esquema, comodin, host, puerto, ruta] = m;
  if (esquema) {
    if (!esquemaAlcanza(esquema, esquemaUrl)) return false;
  } else {
    const esquemaPagina = pagina.protocol.slice(0, -1);
    if (!(esquemaUrl === esquemaPagina || (esquemaPagina === "http" && esquemaUrl === "https"))) return false;
  }
  const hostUrl = url.hostname.toLowerCase();
  if (host === "*") {
    // Solo un comodín: cualquier nombre.
  } else if (comodin) {
    if (!hostUrl.endsWith(`.${host.toLowerCase()}`)) return false;
  } else if (hostUrl !== host.toLowerCase()) return false;
  const puertoUrl = url.port || PUERTO_POR_DEFECTO[esquemaUrl] || "";
  if (puerto !== "*") {
    const puertoFuente = puerto || PUERTO_POR_DEFECTO[esquema?.toLowerCase() ?? esquemaUrl] || "";
    const subeDeHttp = puertoFuente === "80" && puertoUrl === "443";
    if (puertoUrl !== puertoFuente && !subeDeHttp) return false;
  }
  if (ruta && ruta !== "/") {
    let rutaUrl = url.pathname;
    try {
      rutaUrl = decodeURIComponent(url.pathname);
    } catch {
      /* una ruta mal escrita se compara tal cual */
    }
    if (ruta.endsWith("/") ? !rutaUrl.startsWith(ruta) : rutaUrl !== ruta) return false;
  }
  return true;
}

/**
 * Si una lista de fuentes deja cargar una dirección, como lo decide el navegador. `fuentes` en `null` es una directiva
 * que falta del todo: no frena nada. La dirección relativa se resuelve contra `pagina`.
 */
export function permite(fuentes, direccion, pagina = ORIGEN_DEL_SITIO) {
  if (fuentes === null) return true;
  const base = new URL(pagina);
  let url;
  try {
    url = new URL(direccion, base);
  } catch {
    return false;
  }
  return fuentes.some((f) => fuenteDejaPasar(f, url, base));
}

/** El hash con que la política deja correr un guion en línea: `'sha256-…'` del texto tal cual, en UTF-8. */
export function hashDeGuion(texto) {
  return `'sha256-${createHash("sha256").update(texto, "utf8").digest("base64")}'`;
}

const TIPOS_QUE_CORREN = new Set([
  "",
  "module",
  "importmap",
  "speculationrules",
  "text/javascript",
  "application/javascript",
  "application/ecmascript",
  "text/ecmascript",
  "application/x-javascript",
  "text/jscript",
]);

/** Los atributos de lo que va adentro de una etiqueta: nombre en minúsculas y valor (vacío si no trae). */
function atributosDe(texto) {
  const mapa = new Map();
  for (const m of texto.matchAll(/([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    const nombre = m[1].toLowerCase();
    if (!mapa.has(nombre)) mapa.set(nombre, m[2] ?? m[3] ?? m[4] ?? "");
  }
  return mapa;
}

/** Un atributo de una etiqueta, o `null` si no está. */
function atributo(attrs, nombre) {
  return attrs.has(nombre) ? attrs.get(nombre) : null;
}

/** Una etiqueta de apertura con sus atributos (los valores entre comillas pueden traer `>`, como un ícono en `data:`). */
const ETIQUETA = /<([a-z][a-z0-9-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/gi;

/** El HTML sin comentarios: lo que va adentro de uno no es parte de la página. */
const sinComentarios = (html) => html.replace(/<!--[\s\S]*?-->/g, "");

/** Los guiones de una página: los que traen `src` y los que van en línea, con su tipo y si el navegador los corre. */
export function guionesDe(html) {
  const salida = [];
  const limpio = sinComentarios(html);
  const apertura = new RegExp(ETIQUETA.source, "gi");
  for (let m = apertura.exec(limpio); m; m = apertura.exec(limpio)) {
    if (m[1].toLowerCase() !== "script") continue;
    const fin = limpio.toLowerCase().indexOf("</script", apertura.lastIndex);
    const texto = fin < 0 ? "" : limpio.slice(apertura.lastIndex, fin);
    const attrs = atributosDe(m[2] ?? "");
    const tipo = (atributo(attrs, "type") ?? "").trim().toLowerCase();
    salida.push({ tipo, src: atributo(attrs, "src"), texto, corre: TIPOS_QUE_CORREN.has(tipo) });
    if (fin >= 0) apertura.lastIndex = fin;
  }
  return salida;
}

/** Las etiquetas de apertura de una página con sus atributos, sin comentarios y sin lo de adentro de los guiones. */
function etiquetasDe(html) {
  const limpio = sinComentarios(html).replace(/(<script\b(?:[^>"']|"[^"]*"|'[^']*')*>)[\s\S]*?(<\/script\s*>)/gi, "$1$2");
  const salida = [];
  for (const m of limpio.matchAll(new RegExp(ETIQUETA.source, "gi"))) salida.push({ etiqueta: m[1].toLowerCase(), attrs: atributosDe(m[2] ?? "") });
  return salida;
}

/** Los guiones en línea que el navegador corre (un bloque de datos, como el JSON-LD o los textos, no corre y no cuenta). */
export function guionesEnLinea(html) {
  return guionesDe(html).filter((g) => g.src === null && g.corre);
}

/**
 * Cada dirección absoluta (http, https, ws o wss) que aparece en un texto, hasta la ruta: sin consulta ni fragmento.
 * Una dirección armada con una variable (`https://${host}`) no es una dirección y no aparece.
 */
export function direccionesEnTexto(texto) {
  const salida = [];
  for (const m of texto.matchAll(/\b(https?|wss?):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+|localhost|\[::1\])(?::(\d+))?(\/[A-Za-z0-9._~%/-]*)?/gi)) {
    const esquema = m[1].toLowerCase();
    const host = m[2].toLowerCase().replace(/\.+$/, "");
    const puerto = m[3] ? `:${m[3]}` : "";
    const ruta = (m[4] ?? "").replace(/\.+$/, "");
    salida.push({ origen: `${esquema}://${host}${puerto}`, host, direccion: `${esquema}://${host}${puerto}${ruta}`, indice: m.index ?? 0 });
  }
  return salida;
}

/** El número de renglón (desde 1) de una posición de un texto. */
export function renglonDe(texto, indice) {
  let n = 1;
  for (let i = 0; i < indice && i < texto.length; i++) if (texto.charCodeAt(i) === 10) n++;
  return n;
}

/** Las directivas de cada política de un `vercel.json`, leídas una sola vez. */
const leidas = new WeakMap();

/** Si alguna política de `vercel.json` deja cargar la dirección por alguna de las directivas de carga. */
export function algunaPoliticaLaDejaCargar(vercel, direccion) {
  if (!leidas.has(vercel)) leidas.set(vercel, todasLasPoliticas(vercel).map(({ politica }) => directivas(politica)));
  for (const dirs of leidas.get(vercel)) {
    for (const d of DIRECTIVAS_DE_CARGA) if (permite(fuentesPara(dirs, d), direccion)) return true;
  }
  return false;
}

/**
 * Qué es una dirección para la política: `sitio` (un enlace al sitio mismo), `de-mentira` (ejemplos y esta compu),
 * `no-se-carga` (está en `ORIGENES_QUE_NO_SE_CARGAN`), `permitida` (alguna política la deja cargar) o `nueva`: nadie la
 * clasificó, y hay que sumarla a la política o a la lista de las que no se cargan.
 */
export function clasificar(vercel, { origen, host, direccion }) {
  if (NOMBRES_DEL_SITIO.includes(host)) return "sitio";
  if (esDeMentira(host)) return "de-mentira";
  if (ORIGENES_QUE_NO_SE_CARGAN.has(origen)) return "no-se-carga";
  if (algunaPoliticaLaDejaCargar(vercel, direccion)) return "permitida";
  return "nueva";
}

/** Las fuentes de una política que nombran un lugar (ni palabras clave, ni hashes, ni esquemas solos). */
export function fuentesConNombre(politica) {
  const salida = new Set();
  for (const fuentes of directivas(politica).values()) {
    for (const f of fuentes) if (!f.startsWith("'") && !/^[a-z][a-z0-9+.-]*:$/i.test(f) && f !== "*") salida.add(f);
  }
  return [...salida];
}

/**
 * Las variables del armado que traen la dirección de un servicio: el código las usa tal cual para conectarse, así que una
 * dirección nueva en el entorno de una publicación pasaría la prueba (que mira el código) y quedaría frenada en el sitio.
 */
export const VARIABLES_CON_DIRECCION = ["VITE_PATROCINIO_URL", "VITE_PATROCINIO_URL_TESTNET", "VITE_PATROCINIO_URL_MAINNET", "VITE_CUENTA_URL", "VITE_ENLACES"];

/**
 * Las variables del entorno de un armado cuya dirección la política general no deja conectar, con su nombre y nunca con su
 * valor. Las de esta compu y las de ejemplo no cuentan (`wrangler dev`).
 */
export function variablesQueLaPoliticaNoDeja(vercel, entorno) {
  const politica = politicasDe(vercel, "/")[0];
  if (!politica) return ["vercel.json no tiene una política para la portada"];
  const conexiones = fuentesPara(directivas(politica), "connect-src");
  const problemas = [];
  for (const nombre of VARIABLES_CON_DIRECCION) {
    const valor = String(entorno[nombre] ?? "").trim();
    if (!valor) continue;
    let url;
    try {
      url = new URL(valor);
    } catch {
      continue;
    }
    if (esDeMentira(url.hostname)) continue;
    if (!permite(conexiones, url.href)) problemas.push(`${nombre} apunta a un servicio que connect-src de vercel.json no deja usar: sumalo a todas las políticas o cambiá la variable`);
  }
  return problemas;
}

/** Qué directiva mira el navegador para cada recurso que una página pide desde su HTML. */
function recursosDelHtml(html) {
  const salida = [];
  for (const { etiqueta, attrs } of etiquetasDe(html)) {
    const poner = (directiva, valor) => {
      if (valor !== null && valor.trim() !== "") salida.push({ etiqueta, directiva, direccion: valor.trim() });
    };
    const conjunto = (valor) => (valor ?? "").split(",").map((p) => p.trim().split(/\s+/)[0] ?? "").filter(Boolean);
    if (etiqueta === "script") poner("script-src-elem", atributo(attrs, "src"));
    else if (etiqueta === "link") {
      const rel = (atributo(attrs, "rel") ?? "").toLowerCase().split(/\s+/);
      const href = atributo(attrs, "href");
      if (rel.includes("stylesheet")) poner("style-src-elem", href);
      else if (rel.includes("modulepreload")) poner("script-src-elem", href);
      else if (rel.includes("icon") || rel.includes("apple-touch-icon")) poner("img-src", href);
      else if (rel.includes("manifest")) poner("manifest-src", href);
    } else if (etiqueta === "img") {
      poner("img-src", atributo(attrs, "src"));
      for (const d of conjunto(atributo(attrs, "srcset"))) poner("img-src", d);
    } else if (etiqueta === "source") {
      for (const d of conjunto(atributo(attrs, "srcset"))) poner("img-src", d);
      poner("media-src", atributo(attrs, "src"));
    } else if (etiqueta === "video" || etiqueta === "audio") {
      poner("media-src", atributo(attrs, "src"));
      poner("img-src", atributo(attrs, "poster"));
    } else if (etiqueta === "track") poner("media-src", atributo(attrs, "src"));
    else if (etiqueta === "iframe") poner("frame-src", atributo(attrs, "src"));
    else if (etiqueta === "object" || etiqueta === "embed") poner("object-src", atributo(attrs, "data") ?? atributo(attrs, "src"));
  }
  return salida;
}

/**
 * Lo que la política de una ruta no le deja hacer a su HTML: ninguna o más de una política, un guion en línea sin su
 * hash, un manejador en línea (`onclick=`), un enlace `javascript:` o un recurso de un origen que su directiva no deja
 * cargar. Para la portada (`/index.html`) mira también `/`, que es por donde se llega.
 */
export function problemasDeLaPagina(vercel, ruta, html) {
  const problemas = [];
  const rutas = ruta.endsWith("/index.html") ? [ruta, ruta.slice(0, -"index.html".length)] : [ruta];
  for (const r of rutas) {
    const politicas = politicasDe(vercel, r);
    if (politicas.length !== 1) {
      problemas.push(`${r}: le llegan ${politicas.length} políticas de contenido y tiene que llegarle una sola`);
      continue;
    }
    const dirs = directivas(politicas[0]);
    const guiones = fuentesPara(dirs, "script-src-elem") ?? [];
    for (const g of guionesEnLinea(html)) {
      const hash = hashDeGuion(g.texto);
      if (!guiones.includes(hash)) problemas.push(`${r}: el guion en línea${g.tipo ? ` de tipo ${g.tipo}` : ""} necesita ${hash} en script-src`);
    }
    for (const { etiqueta, attrs } of etiquetasDe(html)) {
      for (const [nombre, valor] of attrs) {
        if (/^on[a-z]+$/.test(nombre)) problemas.push(`${r}: <${etiqueta} ${nombre}=…>: un manejador en línea no corre con la política, va en el código`);
        if (["href", "src", "action", "formaction"].includes(nombre) && /^\s*javascript:/i.test(valor)) problemas.push(`${r}: <${etiqueta} ${nombre}="javascript:…">: no corre con la política`);
      }
    }
    for (const { etiqueta, directiva, direccion } of recursosDelHtml(html)) {
      if (!permite(fuentesPara(dirs, directiva), direccion)) problemas.push(`${r}: <${etiqueta}> pide ${direccion.slice(0, 80)} y ${directiva} no lo deja cargar`);
    }
  }
  return problemas;
}
