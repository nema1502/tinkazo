/**
 * Lo que pesa la página del celular de quien participa (participar.html), comprimido como lo recibe el navegador.
 *
 * La página la abren 150 celulares con datos, así que lo que se le suma tiene tope. Se mide sobre `dist/` con cinco números, y tres más con la cara nueva:
 *
 *  - `entrada`: el trozo de código de la página (participar-*.js), lo que baja un celular antes de mostrar nada. Trae lo de la
 *    primera pintura (la vista previa, anotarse y la espera) y lo que decide qué pantalla se pinta.
 *  - `celular`: la suma de todos los trozos que la página carga al abrir y que son solo del celular, o sea los que no
 *    traen nada de la herramienta ni de otras páginas, más el que traiga las figuras de las personas. El armado
 *    reparte los textos y el cliente de la sala en trozos propios, y sin esta suma lo que se agregue ahí no se vería en la
 *    entrada.
 *  - `despues`: el trozo de las pantallas de después del sorteo (`src/campana/despues.ts`: Ganaste, quien no ganó, la salida de
 *    la lista y la campaña terminada). El HTML no lo pide: la página lo pide sola apenas quedó pintada, así que lo baja todo
 *    celular, una vez, y tiene su propio tope. Además se comprueba que esté aparte: si un import estático lo metiera en la
 *    entrada o en lo que el HTML precarga, esta prueba falla aunque los pesos entren.
 *  - `html`: participar.html con los textos que lleva adentro, en español y en inglés.
 *  - `hoja`: la hoja de estilos de la campaña (la que trae las reglas de `.cmp-hero`), que la página pide aparte.
 *  - `comun`: solo con la cara nueva. Las demás hojas que pide el HTML, que son los cimientos de la página
 *    (`src/campana/cara/base.css`). Esa cara existe para no bajar la hoja de la herramienta, y acá se nota si vuelve.
 *  - `cara`: solo en el sitio armado con `VITE_ANOTARSE_NUEVO=1`. La gente y los premios dibujados (`src/campana/cara/cara.ts`)
 *    con todo lo que traen y no estaba ya: su código, sus figuras y sus hojas. Bajan una vez, con la página pintada y el botón ya
 *    listo. Los otros cinco números tienen el mismo tope con la cara nueva o sin ella.
 *  - `munecos`: solo con la cara nueva. Lo que hace falta para que cada persona se vea con su muñeco (`src/games/tres/gente/estudio.ts`) y
 *    no estaba ya: el 3D, los moldes y la foto de la gente de atrás. Baja al final, con la página quieta, y nadie lo espera, pero lo
 *    paga cada celular con sus datos, y es lo que más tarda en uno flojo: cuánto, lo dice `scripts/medir-munecos.mjs`.
 *
 * Lo demás que se baja con `import()` (la tarjeta de confirmar el correo, la pantalla encendida) no cuenta: se baja solo
 * cuando hace falta. Sin red ni navegador.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

/** KB como los cuenta el diseño: 1 KB son 1.024 bytes. */
const KB = 1024;

/**
 * Los topes. El de la entrada es el del diseño (13,6 KB medidos en la copia de referencia, tope 15). Los otros dos son la
 * medida de hoy más lo que el diseño prevé sumar en las etapas siguientes: se suben solo con una razón escrita.
 *
 * El del código del celular pasó de 26 a 26,5 KB al sumar la pantalla del premio y el límite de ingresos: la línea del
 * límite, la lectura recordada de la cuenta y el texto de Ganaste según la cuenta se bajan con import() y no cuentan, pero
 * soltar la sesión del proveedor después de anotarse, no retomarla al recargar y los enlaces para llevar el premio a otro
 * navegador viven en la página. Se sacaron antes doce textos que ninguna pantalla usaba. La entrada sigue en 14,5 de 15 KB.
 * Lo que sume la cuenta regresiva va diferido.
 *
 * Pasó de 26,5 a 26,7 KB (27.263 bytes medidos) al corregir lo que dejó la revisión de la tarjeta de confirmar el correo: el
 * origen de cada aviso de cambio y que la tarjeta quieta no retenga la sesión del proveedor, la comparación de la sesión con la
 * cuenta al ir a recibir y la lectura de la cuenta de la página, y el interruptor de la ventana rápida. Lo que se pudo bajar a
 * pedido se bajó: el reparto del primer pedido va con la cuenta regresiva, la comparación de sesiones con lo de Ganaste y la
 * lectura de la sesión del navegador con la tarjeta. La entrada sigue en 13,8 de 15 KB.
 *
 * Pasó de 26,7 a 28,5 KB al unir la página con lo que ya estaba en producción: el formato compartido de montos y fechas
 * (src/campana/formato.ts) creció allá y solo con eso la suma medía 27.383 bytes, 43 por encima del tope anterior. El resto
 * del margen es para los arreglos de la revisión de la página: que la sesión del proveedor no se pierda por un error pasajero
 * y que la página no le vuelva a pedir nada al proveedor después de anotarse. Lo que se puede bajar a pedido se baja a pedido.
 * El tope que manda es el de la entrada, lo que baja un celular antes de mostrar nada, y ese no se mueve de 15 KB.
 *
 * Pasó de 28,5 a 29 KB (28,8 medidos en la revisión de la rama) al sumar lo que necesita quien gana en una campaña de personas:
 * su código de entrega en Ganaste y en la pantalla de entrega, el motivo de persona repetida, el texto de una campaña ya
 * terminada para quien recuerda que ganó y el aviso de demasiados intentos. Es código y textos de la página, sin nada de la
 * herramienta. La entrada sigue en 14,9 de 15 KB.
 *
 * Pasó de 29 a 29,2 KB al sumar lo que la pantalla dice cuando se guarda el perfil de quien se anota con Google: dos textos, en
 * español y en inglés, la bandera que los prende y las dos líneas de la previa que eligen entre ellos y los de siempre. Son unos
 * 160 bytes comprimidos (104 en el trozo de textos, 33 en el de la bandera y 25 en la entrada), contados sobre el código y sin
 * construir el sitio. Con los 28,8 KB medidos antes, la suma queda a la altura del tope de 29 y no se puede saber de qué lado
 * cae: por eso sube lo mínimo. La entrada suma esos 25 bytes y su tope no se mueve. El HTML con sus textos suma unos 100 bytes
 * y queda cerca de 7 KB de 8.
 *
 * El de la entrada pasó de 15 a 15,5 KB y el del código del celular de 29 a 30 KB al corregir tres defectos de la página en una
 * campaña de personas, que suman unos 0,3 KB y no se pueden bajar a pedido porque deciden qué pantalla se pinta: cada pedido a
 * la sala lleva la generación de la pantalla desde la que salió, para que una respuesta vieja no pise la pantalla nueva. La
 * consulta por la llave del celular que queda sin respuesta se repite con tope antes de pintar una pantalla final, y agotada
 * deja Probar de nuevo. Y quien miraba Ganaste conserva su código cuando la sala termina. Son los topes más altos que se
 * aceptaron para esta página: lo que se sume después se baja a pedido o reemplaza a algo que salga.
 * Los textos del perfil caben dentro de estos topes, que ya los suman.
 *
 * El de la entrada pasó de 15,5 a 16,2 KB y el del código del celular de 30 a 30,3 KB al sumar cuatro arreglos de la página en
 * una campaña de personas, que hoy no se pueden bajar a pedido porque viven en las pantallas que la entrada pinta: No soy yo
 * pide confirmar antes de soltar la cuenta, Ganaste vuelve a pedir el código de entrega que no llegó, la vista previa no se
 * repinta con una entrada con Google en curso y el premio recordado se arma en el idioma de quien mira. Medido sobre el sitio
 * construido, la entrada pasó de 15.771 a 16.516 bytes y el código del celular, que la incluye, de 30.128 a 30.973. El tope
 * del celular sube menos porque tenía más margen. La regla de arriba no cambia: lo que se sume después se baja a pedido o
 * reemplaza a algo que salga.
 *
 * El issue 403 partió la entrada y los topes bajaron. Las pantallas de después del sorteo (Ganaste, quien no ganó, la salida de
 * la lista y la campaña terminada con el resultado que recuerda el celular) bajan en su propio trozo, que la página pide sola
 * cuando quedó pintada. Lo que solo pinta una campaña de personas (el botón de Google del sitio y No soy yo) baja con su
 * conexión, y la vista para armar campañas, con su módulo. La sala que ya no existe y que el celular recuerda se sigue pintando
 * desde la entrada: quien vuelve con mala señal la ve sin otra descarga. Y si el trozo de después falla dos veces seguidas con
 * la red andando y una pantalla esperándolo, la página se pide a sí misma y, si contesta y la persona no está en medio de algo,
 * recarga una vez. Medido sobre el sitio construido, la entrada pasó de 16.541 a 16.121 bytes y el código del celular de
 * 31.020 a 30.600: los topes quedan en esa medida con el margen chico de siempre, por debajo de los de antes del issue (16,2 y
 * 30,3 KB). La comprobación antes de recargar suma unos 95 bytes a la entrada, y por ella su tope queda en 15,8 KB y no en
 * 15,7. El trozo de después pesa 1.341 bytes y tiene su propio tope, porque lo baja todo celular. Lo que se sume a esas
 * pantallas va en su trozo, y lo que se sume a la entrada se baja a pedido o reemplaza a algo que salga.
 *
 * El de la cara nueva (issue 773) nació con sus 22,0 KB medidos y un margen chico: 23 KB. Los personajes en color usaron ese margen
 * casi entero, y entran porque sus piezas bajan juntas (`trozoConNombre`, en vite.config.ts): partidas en cinco archivos se comprimían
 * peor. Casi todo son las figuras y los premios, que ya eran del sitio. Se baja después de pintar y nunca le gana al botón, pero
 * lo baja todo celular con sus datos: lo que se le sume reemplaza a algo que salga. El de las demás hojas de esa cara, 1,9 KB medidos y
 * 2,1 de tope, es para que la de la herramienta, que pesa más de 30 KB comprimida, no vuelva sin que nadie se entere.
 *
 * El de los muñecos nació con sus 207 KB medidos y un 3 % de margen. Hasta ese día no lo contaba nadie: 133 son de three.js, 29 de la foto de la
 * gente de atrás y el resto, los moldes. No frenan nada de lo que se toca, pero una pieza nueva de ropa la paga cada celular.
 *
 * El issue 1153 le hizo lugar a la entrada, que estaba a 3 bytes de su tope, sin subir ninguno. Lo que más pesaba sin que nadie lo
 * viera era la lista de nombres que el armado escribe para precargar lo que baja con cada import(): 59 nombres, y cada uno, por su huella
 * de ocho letras, son hasta 24 bytes que no se comprimen. Quedaron 16. La mitad eran de trozos que el HTML ya pidió al abrir, y
 * nombrarlos otra vez no hacía nada (`scripts/lib/lo-que-ya-baja.mjs`). Los del proveedor de cuentas estaban dos veces: los lleva
 * `src/campana/sesion.ts`, que baja con la página, y ahora la precarga de antes del toque sale de ahí, en el mismo momento que antes. Y la
 * demostración con la vista para armar campañas se piden desde `src/campana/sin-sala.ts`, que es el único lugar donde se sumó un paso: no los
 * usa quien escanea un QR. Medido sobre el sitio construido y ya con el botón Entrar de nuevo, la entrada pasó de 16.177 a 15.432 bytes con
 * la cara de siempre y de 15.969 a 15.248 con la cara nueva entera: quedan libres 747 y 931. `TOPE_DE_NOMBRES` y el aviso de los repetidos
 * frenan a esa lista si vuelve a crecer.
 */
export const TOPES = {
  entrada: 15.8 * KB,
  celular: 29.9 * KB,
  despues: 1.4 * KB,
  html: 8 * KB,
  hoja: 5 * KB,
  comun: 2.1 * KB,
  cara: 23 * KB,
  munecos: 213 * KB,
};

/** Cuántos nombres de trozos puede llevar escritos la entrada, para precargar lo que baja con cada import() (ver el final de la nota de arriba). */
export const TOPE_DE_NOMBRES = 18;

/** El módulo de las pantallas de después del sorteo, que baja en su propio trozo (ver `despues` arriba). */
export const MODULO_DE_DESPUES = "src/campana/despues.ts";

/** La gente y los premios dibujados de la cara nueva, que bajan con la página ya pintada (ver `cara` arriba). */
export const MODULO_DE_LA_CARA = "src/campana/cara/cara.ts";

/** Lo que dibuja a los muñecos, y la foto de los de atrás (ver `munecos` arriba). */
export const MODULO_DE_LOS_MUNECOS = "src/games/tres/gente/estudio.ts";
const FOTO_DEL_GRUPO = "/gente/grupo.webp";

/** Si la página salió con la cara nueva: el armado se lo deja escrito (`src/campana/cara/en-el-build.ts`). */
export const tieneLaCaraNueva = (html) => /<html\b[^>]*\sdata-cara="1"/u.test(html);

/** Lo que cuenta como código del celular: sus carpetas, el cliente de la sala de campañas y la prueba del navegador viejo, que baja con ellas. */
const ES_DEL_CELULAR = /^(?:src\/campana\/|src\/participar\.ts$|src\/sala\/campana\.ts$|src\/metodos-que-faltan\.ts$)/u;

/**
 * Las figuras de las personas, que no entran en esta página: pesan unos 11 KB y la página está en su tope. Son de todo el sitio,
 * pero un trozo que las trae cuenta entero como del celular aunque venga mezclado con otra cosa. Sin esto, la página podría
 * pedirlas en un trozo compartido y ninguna suma lo mostraría.
 */
const ES_UNA_FIGURA = /^src\/personajes\//u;

/** Los premios dibujados, por la misma razón: pesan más de 6 KB y tampoco entran en esta página. */
const ES_UN_PREMIO = /^src\/premios-vivos\//u;

/** Lo que pesa un archivo comprimido con gzip al máximo. */
export const comprimido = (contenido) => gzipSync(contenido, { level: 9 }).length;

/** Los trozos de código y las hojas de estilo que el HTML pide al abrir: el script de entrada y lo que precarga. */
export function trozosDelHtml(html) {
  const entradas = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+\.js)"/gu)].map((m) => m[1]);
  const precargas = [...html.matchAll(/<link\b[^>]*\brel="modulepreload"[^>]*\bhref="([^"]+\.js)"/gu)].map((m) => m[1]);
  return { entrada: entradas[0] ?? null, js: [...new Set([...entradas, ...precargas])] };
}

/** La ruta de un archivo como la deja el mapa (con ../ delante), sin eso y con barras comunes. */
const rutaLimpia = (f) => String(f).replace(/\\/gu, "/").replace(/^(?:\.\.\/)+/u, "");

/** Las hojas de estilo que el HTML pide al abrir. */
export function hojasDelHtml(html) {
  return [...new Set([...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+\.css)"/gu)].map((m) => m[1]))];
}

/** Si un trozo cuenta como del celular: todo su código propio lo es, o trae las figuras o los premios. Sin mapa o sin código propio, no cuenta. */
export function esSoloDelCelular(fuentes) {
  const propias = fuentes.map(rutaLimpia).filter((f) => !f.includes("node_modules"));
  return propias.length > 0 && (propias.every((f) => ES_DEL_CELULAR.test(f)) || propias.some((f) => ES_UNA_FIGURA.test(f) || ES_UN_PREMIO.test(f)));
}

/** Los archivos propios que trae un trozo, leídos de su mapa. Sin mapa, lista vacía. */
function fuentesDelTrozo(dist, ruta) {
  const mapa = join(dist, `${ruta}.map`);
  if (!existsSync(mapa)) return [];
  try {
    return JSON.parse(readFileSync(mapa, "utf8")).sources ?? [];
  } catch {
    return [];
  }
}

/**
 * Los trozos del sitio construido que traen un archivo fuente, según sus mapas, con su ruta como la pide el HTML. Un mapa que no
 * nombra el archivo ni en su texto se descarta sin leerlo entero.
 */
export function trozosQueTraen(dist, fuente) {
  const carpeta = join(dist, "assets");
  if (!existsSync(carpeta)) return [];
  const nombre = fuente.split("/").pop();
  return readdirSync(carpeta)
    .filter((f) => f.endsWith(".js") && existsSync(join(carpeta, `${f}.map`)))
    .filter((f) => readFileSync(join(carpeta, `${f}.map`), "utf8").includes(nombre))
    .filter((f) => fuentesDelTrozo(dist, `assets/${f}`).map(rutaLimpia).includes(fuente))
    .map((f) => `/assets/${f}`);
}

/**
 * El trozo de las pantallas de después: tiene que haber uno solo, aparte, que el HTML no pida ni precargue. Devuelve su ruta y su
 * peso, o los problemas que encontró.
 */
function trozoDeDespues(dist, delHtml) {
  const trozos = trozosQueTraen(dist, MODULO_DE_DESPUES);
  if (trozos.length === 0) {
    return { ruta: null, peso: 0, problemas: [`Ningún trozo trae ${MODULO_DE_DESPUES}: las pantallas de después del sorteo ya no bajan aparte (o el sitio se construyó sin mapas).`] };
  }
  if (trozos.length > 1) return { ruta: null, peso: 0, problemas: [`${MODULO_DE_DESPUES} está en más de un trozo: ${trozos.join(", ")}.`] };
  const ruta = trozos[0];
  if (delHtml.includes(ruta)) {
    return {
      ruta,
      peso: 0,
      problemas: [`participar.html baja ${ruta} al abrir: las pantallas de después del sorteo tienen que bajar aparte, con import(). Un import estático de ${MODULO_DE_DESPUES} las volvió a meter en la entrada o en lo que precarga.`],
    };
  }
  return { ruta, peso: comprimido(readFileSync(join(dist, ruta.replace(/^\//u, "")))), problemas: [] };
}

/** Los nombres que un trozo lleva escritos para precargar lo que baja con cada import(), como los deja el armado. */
export const nombresDeLaEntrada = (codigo) => JSON.parse(/m\.f=(\[[^\]]*\])/u.exec(codigo)?.[1] ?? "[]");

/** Los archivos que el navegador baja con un import() del trozo `codigo`, como los deja escritos el armado, o null si no está. */
export function loQueBajaCon(codigo, ruta) {
  const pedido = codigo.indexOf(`./${ruta.split("/").pop()}`);
  const lista = /m\.f=(\[[^\]]*\])/u.exec(codigo)?.[1];
  const cuales = pedido < 0 ? null : /__vite__mapDeps\((\[[\d,]*\])\)/u.exec(codigo.slice(pedido))?.[1];
  if (!lista || !cuales) return null;
  const archivos = JSON.parse(lista);
  return JSON.parse(cuales).map((i) => `/${archivos[i]}`);
}

/** Lo que suma la cara nueva después de pintar: su trozo y todo lo que baja con él y el HTML no había pedido, hojas incluidas. */
function loDeLaCara(dist, html, js) {
  const falla = (problema) => ({ cara: 0, trozosDeLaCara: [], problemas: [problema] });
  const trozos = trozosQueTraen(dist, MODULO_DE_LA_CARA);
  if (trozos.length !== 1) return falla(`${MODULO_DE_LA_CARA} tiene que estar en un solo trozo y está en ${trozos.length}.`);
  const ya = new Set([...js, ...hojasDelHtml(html)]);
  if (ya.has(trozos[0])) return falla(`participar.html baja ${trozos[0]} al abrir: la gente y los premios tienen que bajar después de pintar, con import().`);
  const leer = (ruta) => readFileSync(join(dist, ruta.replace(/^\//u, "")));
  const lista = js.map((ruta) => loQueBajaCon(leer(ruta).toString("utf8"), trozos[0])).find((l) => l !== null);
  if (!lista) return falla(`No se pudo leer qué baja con ${trozos[0]}: el armado cambió la forma de escribirlo.`);
  const trozosDeLaCara = [...new Set([trozos[0], ...lista])].filter((ruta) => !ya.has(ruta)).map((ruta) => ({ ruta, comprimido: comprimido(leer(ruta)) }));
  return { cara: trozosDeLaCara.reduce((suma, t) => suma + t.comprimido, 0), trozosDeLaCara, problemas: [] };
}

/** Lo que cada celular baja al final para ver a la gente con su muñeco: el trozo que los dibuja, todo lo que trae, y la foto del grupo. `ya`, lo que la página bajó antes. */
function loDeLosMunecos(dist, ya) {
  const trozos = trozosQueTraen(dist, MODULO_DE_LOS_MUNECOS);
  if (trozos.length !== 1) return { munecos: 0, trozosDeLosMunecos: [], problemas: [`${MODULO_DE_LOS_MUNECOS} tiene que estar en un solo trozo y está en ${trozos.length}.`] };
  const van = [trozos[0]], leer = (ruta) => readFileSync(join(dist, ruta.replace(/^\//u, "")));
  // Los que trae con un import de los de siempre. Lo que baja con `import()` es lo hecho a medida de unas pocas personas.
  for (const ruta of van) for (const [, otro] of leer(ruta).toString("utf8").matchAll(/(?:from|import)\s*["'`]\.\/([^"'`]+\.js)["'`]/gu)) if (!van.includes(`/assets/${otro}`)) van.push(`/assets/${otro}`);
  const foto = existsSync(join(dist, FOTO_DEL_GRUPO.slice(1))) ? [FOTO_DEL_GRUPO] : [];
  const trozosDeLosMunecos = [...van.filter((ruta) => !ya.has(ruta)), ...foto].map((ruta) => ({ ruta, comprimido: ruta.endsWith(".js") ? comprimido(leer(ruta)) : leer(ruta).length }));
  return { munecos: trozosDeLosMunecos.reduce((suma, t) => suma + t.comprimido, 0), trozosDeLosMunecos, problemas: [] };
}

/** El SDK de Stellar en las rutas de un mapa: casi 700 KB sin comprimir, que ninguna página baja al abrir. */
const ES_DEL_SDK = /node_modules\/@stellar\/stellar-(?:sdk|base)\//u;

/**
 * Las páginas que traen el SDK de Stellar en lo que bajan al abrir (el script de entrada y lo que precargan), según los mapas. Va
 * siempre a pedido: un import estático en un módulo de la entrada lo mete en la página entera. Una página que no está en `dist`
 * se saltea.
 */
function sdkAlAbrir(dist) {
  return ["index.html", "participar.html"].flatMap((pagina) => {
    const archivo = join(dist, pagina);
    if (!existsSync(archivo)) return [];
    return trozosDelHtml(readFileSync(archivo, "utf8"))
      .js.filter((ruta) => fuentesDelTrozo(dist, ruta.replace(/^\//u, "")).some((f) => ES_DEL_SDK.test(rutaLimpia(f))))
      .map((ruta) => `${pagina} baja el SDK de Stellar al abrir (${ruta}): tiene que bajar a pedido, con import().`);
  });
}

/**
 * Mide `dist/participar.html`. Devuelve los números en bytes, el detalle de cada trozo del celular, el trozo de después y los
 * problemas del armado que no son de peso. Con `conLaCara`, que el sitio no haya salido con la cara nueva es un problema: sin eso
 * se mediría dos veces la de siempre.
 */
export function medir(dist, { conLaCara = false } = {}) {
  const archivo = join(dist, "participar.html");
  if (!existsSync(archivo)) throw new Error(`No hay ${archivo}. Construí el sitio primero (pnpm exec vite build).`);
  const html = readFileSync(archivo);
  const { entrada, js } = trozosDelHtml(html.toString("utf8"));
  if (!entrada) throw new Error("participar.html no pide ningún trozo de código: el armado cambió.");
  const detalle = [];
  for (const ruta of js) {
    const local = join(dist, ruta.replace(/^\//u, ""));
    if (!existsSync(local)) throw new Error(`participar.html pide ${ruta} y no está en ${dist}.`);
    const contenido = readFileSync(local);
    const delCelular = ruta === entrada || esSoloDelCelular(fuentesDelTrozo(dist, ruta.replace(/^\//u, "")));
    detalle.push({ ruta, crudo: contenido.length, comprimido: comprimido(contenido), delCelular });
  }
  const propios = detalle.filter((d) => d.delCelular);
  const nombres = nombresDeLaEntrada(readFileSync(join(dist, entrada.replace(/^\//u, "")), "utf8"));
  const deMas = nombres.filter((n) => js.includes(`/${n}`)), problemasDeNombres = [];
  if (nombres.length > TOPE_DE_NOMBRES) problemasDeNombres.push(`la entrada lleva ${nombres.length} nombres de trozos y el tope es ${TOPE_DE_NOMBRES}. Cada uno pesa hasta 24 bytes que no se comprimen: lo que usa poca gente se pide desde un módulo chico, que lleva su propia lista (src/campana/sin-sala.ts). Son: ${nombres.join(", ")}.`);
  if (deMas.length) problemasDeNombres.push(`la entrada nombra trozos que participar.html ya pidió al abrir: ${deMas.join(", ")}. Los saca loQueYaBajoElCelular, en vite.config.ts.`);
  const despues = trozoDeDespues(dist, js);
  const conCara = tieneLaCaraNueva(html.toString("utf8"));
  // La hoja de la campaña es la que trae `.cmp-hero` (el bloque de color de sus pantallas): las demás son de todo el sitio.
  // Con la cara nueva también se miden, porque la página no comparte ninguna con la herramienta.
  let hoja = 0, comun = 0;
  for (const ruta of hojasDelHtml(html.toString("utf8"))) {
    const local = join(dist, ruta.replace(/^\//u, ""));
    if (!existsSync(local)) continue;
    const contenido = readFileSync(local);
    if (/\.cmp-hero/u.test(contenido.toString("utf8"))) hoja += comprimido(contenido);
    else if (conCara) comun += comprimido(contenido);
  }
  const laCara = conCara ? loDeLaCara(dist, html.toString("utf8"), js) : { cara: 0, trozosDeLaCara: [], problemas: [] };
  if (conLaCara && !conCara) laCara.problemas.push("participar.html salió sin la cara nueva: se arma con VITE_ANOTARSE_NUEVO=1.");
  const deLosMunecos = conCara && laCara.trozosDeLaCara.length ? loDeLosMunecos(dist, new Set([...js, ...laCara.trozosDeLaCara.map((t) => t.ruta)])) : { munecos: 0, trozosDeLosMunecos: [], problemas: [] };
  return {
    entrada: propios.find((d) => d.ruta === entrada)?.comprimido ?? 0,
    celular: propios.reduce((suma, d) => suma + d.comprimido, 0),
    despues: despues.peso,
    nombres: nombres.length,
    html: comprimido(html),
    hoja,
    comun,
    detalle: propios,
    trozoDeDespues: despues.ruta,
    conCara,
    cara: laCara.cara,
    trozosDeLaCara: laCara.trozosDeLaCara,
    munecos: deLosMunecos.munecos,
    trozosDeLosMunecos: deLosMunecos.trozosDeLosMunecos,
    problemas: [...despues.problemas, ...problemasDeNombres, ...laCara.problemas, ...deLosMunecos.problemas, ...sdkAlAbrir(dist)],
  };
}

/** Qué números pasan de su tope. Lista vacía si todo entra. */
export function excesos(medida, topes = TOPES) {
  return ["entrada", "celular", "despues", "html", "hoja", "comun", "cara", "munecos"]
    .filter((nombre) => medida[nombre] > topes[nombre])
    .map((nombre) => ({ nombre, medida: medida[nombre], tope: topes[nombre] }));
}

const enKb = (bytes) => `${(bytes / KB).toFixed(1).replace(".", ",")} KB`;

/** El informe en renglones, listo para imprimir. */
export function informe(medida, topes = TOPES) {
  const renglones = [
    `Entrada (participar-*.js): ${enKb(medida.entrada)} de ${enKb(topes.entrada)}`,
    `Código solo del celular, en todos sus trozos: ${enKb(medida.celular)} de ${enKb(topes.celular)}`,
    `Pantallas de después del sorteo (${medida.trozoDeDespues ?? "sin trozo"}), que la página pide sola al pintar: ${enKb(medida.despues)} de ${enKb(topes.despues)}`,
    `participar.html con sus textos: ${enKb(medida.html)} de ${enKb(topes.html)}`,
    `Hoja de estilos de la campaña: ${enKb(medida.hoja)} de ${enKb(topes.hoja)}`,
    ...(medida.conCara ? [`Las demás hojas que pide el HTML: ${enKb(medida.comun)} de ${enKb(topes.comun)}`] : []),
    ...(medida.conCara ? [`La gente y los premios dibujados, que bajan después de pintar: ${enKb(medida.cara)} de ${enKb(topes.cara)}`, `Los muñecos, que bajan al final: ${enKb(medida.munecos)} de ${enKb(topes.munecos)}`] : []),
    `Nombres de trozos que la entrada lleva escritos: ${medida.nombres} de ${TOPE_DE_NOMBRES}`,
    "",
    "Trozos del celular:",
    ...medida.detalle.map((d) => `  ${d.ruta}  ${enKb(d.comprimido)}  (${enKb(d.crudo)} sin comprimir)`),
    ...(medida.conCara ? ["Después de pintar:", ...medida.trozosDeLaCara.map((d) => `  ${d.ruta}  ${enKb(d.comprimido)}`), "Al final, los muñecos:", ...medida.trozosDeLosMunecos.map((d) => `  ${d.ruta}  ${enKb(d.comprimido)}`)] : []),
  ];
  for (const e of excesos(medida, topes)) renglones.push("", `PASA EL TOPE: ${e.nombre} pesa ${enKb(e.medida)} y el tope es ${enKb(e.tope)} (${e.medida} bytes contra ${Math.round(e.tope)}).`);
  for (const p of medida.problemas ?? []) renglones.push("", `EL ARMADO CAMBIÓ: ${p}`);
  return renglones.join("\n");
}
