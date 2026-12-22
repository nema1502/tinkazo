import { getLang, textos, type Lang } from "../idioma";
import { acortar, ponerLogoDeRuta, rutaDe } from "../enlace-corto";
import { mensajeDeEvento, mensajeDeSorteo, premioConArticulo, type SorteoDelMensaje } from "../modos/mensajes";
import { isTurnOrder, ordenSinComprobante } from "../modos/turnos";
import type { Logo } from "../logo";
import { decodeProof, esSinSello, type Proof } from "../protocol/proof";
import { EVENTO_PRESUPUESTO_CARACTERES, encodeEvento, eventoUrl, otrasPartesDe, partirEvento, type SorteoDelEvento } from "../protocol/evento";
import { OTRAS_PARTES_MAX, type SorteoDeOtraParte } from "../protocol/noche";
import { nocheALaVista } from "../noche-bandera";
import { esLineaDePersona } from "../campana/forma-persona";
import { ES_CUENTA } from "../equipos/modelo";
import { nombresBreves } from "../foto/nombres";
import type { Fila } from "../foto/resultado";
import { type DatosDeFoto, type Empresa, fotoParaBajar, fotoParaHistoria, fotoParaMandar } from "./foto";
import { lugaresDeMeta, premioDeLugarEn } from "./lugares-de-meta";
import { abrirPantallaDeCompartir, type Canal, type ParaCompartir } from "./pantalla-compartir";
import { withRepeatCounts } from "./repeated-names";
import type { CampanaEnLaFoto } from "./campana-en-la-foto";
import { type ConOrden, enOrdenDeSalida } from "./agrupar";
import { contar, refDe } from "../contar";
import { contar as contarPersonas, nombreDePersona, seCuentaPorPersona } from "../participaciones";
import { modesFlagOn, requestedMode } from "../modos/bandera";
import { hayModoOficial } from "../stellar/config";
import { cuantosDePrueba, deLosDosModos, eventoEsDePrueba } from "../evento-modo";
import type { Ref } from "../../workers/enlaces/src/conteo";

/**
 * Lo que se comparte de un sorteo o de un evento: su mensaje (`modos/mensajes.ts`) y sus fotos, para la pantalla de compartir
 * (`pantalla-compartir.ts`).
 *
 * Al abrirse, intenta el enlace corto (`enlace-corto.ts`): el mensaje y el QR de la foto lo usan si sale, y el enlace largo si no.
 * Nunca frena compartir: si el servicio no contesta en unos segundos, sigue con el largo, y ahí la foto va sin QR, porque no se
 * leería. Un evento va entero en un solo enlace corto. Si no sale, en las partes de siempre, cada una con su enlace largo en el
 * mensaje. La foto es una sola en los dos casos.
 *
 * Son tres fotos con los mismos datos (`foto.ts`): la que se manda, con el QR; la que se baja, sin QR, porque termina donde la ve
 * cualquiera y el enlace abre la lista entera; y la vertical para historias, también sin QR.
 *
 * Lo usan el resultado del sorteo (`draw.ts`), Mis sorteos (con la lista del historial) y la página de verificación (con lo que
 * ella misma rehizo). Por eso no importa `i18n.ts`: los textos salen de `textos(lang)`, el diccionario de la página, y las claves
 * que se usan acá aparecen entre comillas en este archivo, para que `vite.config.ts` las incluya en las páginas de lectura.
 */

/** El texto de una clave en el idioma pedido. Si falta, la clave misma. */
function cad(lang: Lang, clave: string): string {
  const v = textos(lang)[clave];
  return typeof v === "string" ? v : clave;
}

/** Reemplaza las marcas {así} en una sola pasada: lo que se pone no se vuelve a mirar. */
function rellenar(plantilla: string, datos: Record<string, string | number>): string {
  return plantilla.replace(/\{(\w+)\}/g, (marca, clave: string) => (clave in datos ? String(datos[clave]) : marca));
}

/** "Ana, Beto y Carla" / "Ana, Beto and Carla". */
function lista(lang: Lang, nombres: string[]): string {
  return new Intl.ListFormat(lang === "es" ? "es" : "en", { type: "conjunction" }).format(nombres);
}

/**
 * Hasta cuántas personas se nombran en el renglón de un sorteo de un evento: dos se leen sin coma (Ana y Beto). Con más, dice
 * cuántas ganaron.
 */
const NOMBRES_EN_UN_SORTEO_DEL_EVENTO = 2;

/* ------------------------------------------------------------------- los datos */

/** Lo que se sabe de un sorteo: lo del mensaje, y lo que suma la foto. */
export interface DatosSorteo extends SorteoDelMensaje {
  /** El número del sorteo en Stellar, si se ancló. */
  numero?: string;
  /** La referencia pública del sorteo, si se ancló: solo para el contador (`src/contar.ts`). */
  ref?: Ref | undefined;
  /**
   * El logo de la comunidad con el que se selló (`logo.ts`): va en la foto y,
   * cifrado, en el enlace corto. No cambia el mensaje ni el comprobante.
   */
  logo?: Logo;
  /** La empresa que sorteó, si es el sorteo de su campaña: el mensaje la nombra y la foto va con su marca y su color. */
  empresa?: Empresa;
}

/** Lo que hace falta de un sorteo del evento para saber si se hizo sin sello (`esSinSello`). */
type ConMarca = Parameters<typeof esSinSello>[0];

/**
 * Si el sorteo del evento es un orden de turnos, cuántas personas hay en el
 * orden; si no, null. En un orden de turnos salen tantas personas como hay en
 * la lista (`isTurnOrder`). La usan el mensaje y la foto del evento, para que
 * digan lo mismo.
 */
function personasDelOrden(s: { prize?: string; ganadores: readonly string[]; names?: readonly string[] }): number | null {
  return s.names && isTurnOrder(s.names.length, s.ganadores.length, s.prize?.trim() ?? "") ? s.names.length : null;
}

/** Si el evento lleva la marca de Prueba: solo con el modo Oficial a la vista (sin él, todo es de Prueba y no hay qué distinguir). */
const marcaDePrueba = (sorteos: readonly { net?: string | undefined }[]): boolean => hayModoOficial && eventoEsDePrueba(sorteos);

/** Cuántos de estos sorteos se hicieron sin sello. */
const cuantosSinSello = (sorteos: readonly ConMarca[]): number => sorteos.filter((s) => esSinSello(s)).length;

/* --------------------------------------------------------------------- la foto */

/** "16 dic 2026" / "Dec 16, 2026". Con el año: una foto reenviada dentro de un mes tiene que decir de cuándo es. */
function fechaCorta(lang: Lang, segundos?: number): string {
  if (!segundos) return "";
  const en = (o: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat(lang === "es" ? "es" : "en-US", o).format(new Date(segundos * 1000));
  if (lang === "en") return en({ day: "numeric", month: "short", year: "numeric" });
  // Tres letras siempre: hay navegadores que escriben "sept" o "dic.".
  return `${en({ day: "numeric" })} ${en({ month: "long" }).slice(0, 3)} ${en({ year: "numeric" })}`;
}

/** "Se lleva una mochila": solo en español y si el premio empieza con un artículo o un número. Si no, como se escribió, para no romper una marca. */
function seLleva(lang: Lang, premio: string): string {
  const enLaFrase = lang === "es" ? premioConArticulo(premio) : null;
  return enLaFrase ? rellenar(cad(lang, "fotoSeLleva"), { premio: enLaFrase }) : premio;
}

/** "Una mochila para cada uno", salvo que quien organiza ya lo haya escrito. */
const paraCadaUno = (lang: Lang, premio: string): string => (/(?:para cada un[oa]|\beach)\s*$/i.test(premio) ? premio : rellenar(cad(lang, "fotoParaCadaUno"), { premio }));

/** Cuántos premios de una misma persona se nombran en la foto. Con más, los primeros y cuántos más: una lista larga tapaba el nombre. */
const PREMIOS_A_LA_VISTA = 3;

/** "Bici, Termo y Libro", o "Bici, Termo, Libro y 9 más". */
function premiosALaVista(lang: Lang, premios: readonly string[]): string {
  if (premios.length <= PREMIOS_A_LA_VISTA) return lista(lang, [...premios]);
  return `${premios.slice(0, PREMIOS_A_LA_VISTA).join(", ")} ${rellenar(cad(lang, "fotoMas"), { n: premios.length - PREMIOS_A_LA_VISTA })}`;
}

/** Cada persona en su renglón, con la cuenta de las veces que salió («Ana (2 veces)») y su forma breve para cuando no entra. */
function filasDe(lang: Lang, ganadores: readonly string[], juntar: boolean, cortar: boolean): Fila[] {
  const limpios = juntar ? [...new Set(ganadores)] : [...ganadores];
  const breves = cortar ? nombresBreves(limpios) : limpios;
  const conCuenta = juntar ? withRepeatCounts(lang, ganadores) : limpios;
  return limpios.map((nombre, i) => {
    const visto = conCuenta[i] ?? nombre;
    const cuenta = visto.startsWith(nombre) ? visto.slice(nombre.length) : "";
    const breve = `${breves[i] ?? nombre}${cuenta}`;
    return { nombre: visto, breves: breve === visto ? [] : [breve] };
  });
}

/**
 * Quién ganó y qué se lleva cada uno:
 *
 * - una persona: el premio al pie. Si el sorteo tenía un premio por lugar, los suyos;
 * - varias con un premio distinto por lugar: el de cada una debajo de su nombre;
 * - varias con el mismo premio en cada lugar: una vez, para cada uno;
 * - varias y un solo texto que no dice de quién es: los nombres con su número de lugar y el texto como se escribió. En el sorteo de
 *   una empresa sí se sabe: todos los premios son iguales.
 */
function quienYQue(lang: Lang, d: DatosSorteo, juntar: boolean): Pick<DatosDeFoto, "filas" | "premio" | "numeradas"> {
  const filas = filasDe(lang, d.ganadores, juntar, !d.equipos);
  const lugares = lugaresDeMeta(d.premio);
  const deLugar = lugares ? d.ganadores.map((_, i) => premioDeLugarEn(d.premio, i + 1) ?? "") : null;
  if (filas.length === 1) return { filas, premio: seLleva(lang, deLugar ? premiosALaVista(lang, [...new Set(deLugar.filter(Boolean))]) : d.premio) };
  if (!d.premio) return { filas };
  if (!deLugar) {
    if (d.empresa) return { filas, premio: paraCadaUno(lang, d.premio) };
    return { filas: filasDe(lang, d.ganadores, false, !d.equipos), premio: d.premio, numeradas: true };
  }
  const [primero = ""] = deLugar;
  if (primero && deLugar.every((p) => p === primero)) return { filas, premio: paraCadaUno(lang, primero) };
  const personas = juntar ? [...new Set(d.ganadores)] : null;
  return {
    filas: filas.map((fila, i) => {
      const suyos = personas ? deLugar.filter((p, k) => p && d.ganadores[k] === personas[i]) : [deLugar[i] ?? ""];
      const premio = premiosALaVista(lang, suyos.filter(Boolean));
      return premio ? { ...fila, premio } : fila;
    }),
  };
}

/** Lo que va en la foto de un sorteo. */
export function fotoDeSorteo(lang: Lang, d: DatosSorteo): DatosDeFoto {
  // Los nombres ya llegan sin la marca de la línea sellada cuando la lista se lee por persona (`DatosSorteo.ganadores`).
  const personas = d.personas ?? d.total;
  const comun = {
    mas: cad(lang, "fotoMas"),
    fecha: fechaCorta(lang, d.fecha),
    ...(d.sinSello ? { etiqueta: cad(lang, "fotoSinSello") } : d.red === "testnet" ? { etiqueta: cad(lang, "fotoPrueba") } : {}),
    ...(d.empresa ? { empresa: d.empresa } : d.logo ? { logo: d.logo } : {}),
  };
  if (isTurnOrder(d.total, d.ganadores.length, d.premio)) {
    return {
      ...comun,
      // El nombre que le puso quien organiza, si es más que la palabra Turnos: ya empieza con ella.
      titulo: /^\s*(?:turnos|turns)\s*$/i.test(d.premio) ? cad(lang, "turnsOption") : d.premio.trim(),
      // Cada turno es su renglón, también si una persona tiene varios.
      filas: filasDe(lang, d.ganadores, false, !d.equipos),
      numeradas: true,
      turnos: true,
      entre: rellenar(cad(lang, "evPersonas"), { n: personas }),
    };
  }
  const juntar = personas !== d.total;
  // Con varias participaciones por persona se cuentan personas. Con una lista de equipos, equipos.
  const equipos = !!d.equipos && !juntar;
  const quien = quienYQue(lang, d, juntar);
  const cuantos = juntar ? new Set(d.ganadores).size : d.ganadores.length;
  // Una sola persona que salió varias veces: la cuenta va en el rótulo (Ganó 2 veces) y el nombre queda limpio, en grande.
  const veces = cuantos === 1 ? d.ganadores.length : 1;
  return {
    ...comun,
    ...quien,
    ...(veces > 1 ? { filas: filasDe(lang, d.ganadores.slice(0, 1), false, false) } : {}),
    titulo: veces > 1 ? rellenar(cad(lang, veces === 2 ? "fotoGanoDos" : "fotoGanoVeces"), { n: veces }) : cad(lang, cuantos > 1 ? "imgGanaron" : "imgGano"),
    ...(cuantos > 1 ? { tituloDeMuchos: rellenar(cad(lang, equipos ? "fotoGanaronEquipos" : "fotoGanaron"), { n: cuantos }) } : {}),
    entre: rellenar(cad(lang, equipos ? "fotoEntreEquipos" : "fotoEntre"), { n: personas }),
  };
}

/**
 * Lo que va en la foto de un evento: su nombre, el rótulo Ganaron (o Ganó, si es una sola persona) y un renglón por sorteo, en el
 * orden en que salieron: quién ganó y debajo qué. Con el rótulo la foto dice que son quienes ganaron aunque llegue sola, sin el
 * mensaje: sin él, el nombre de un evento y una lista de nombres se leen como un programa. Un evento que es solo órdenes de turnos
 * no lo lleva, porque ahí nadie ganó.
 *
 * El sorteo hecho sin sello lleva la etiqueta Sin sello adelante de su premio, como la foto de un sorteo solo. Si todos se hicieron
 * sin sello, la lleva el rótulo. Lo mismo con De prueba (`prueba`): si el evento junta los dos modos, la lleva cada sorteo de
 * Prueba y no el rótulo.
 *
 * Un sorteo con una o dos personas las nombra. Con más dice cuántas fueron, debajo de Ganaron: una ristra de nombres con comas no
 * se lee en chiquito, y achica a todos los renglones. Los sorteos que no entran se cuentan al pie como sorteos: y 6 sorteos más.
 */
export function fotoDeEvento(lang: Lang, titulo: string, sorteos: SorteoDelEvento[], logo?: Logo | null, prueba = false): DatosDeFoto {
  const n = sorteos.length;
  const enOrden = enOrdenDeSalida(sorteos);
  const ningunoSellado = n > 0 && cuantosSinSello(sorteos) === n;
  const mezcla = prueba && deLosDosModos(sorteos);
  const deTurnos = enOrden.map((s) => personasDelOrden(s) !== null);
  // Ganó solo si hay un sorteo y salió una sola persona. Con alguno que no es un orden de turnos, Ganaron.
  const solo = n === 1 && !deTurnos[0] && new Set(enOrden[0]?.ganadores ?? []).size === 1;
  const rotulo = deTurnos.every(Boolean) ? "" : cad(lang, solo ? "imgGano" : "imgGanaron");
  return {
    titulo,
    ...(rotulo ? { rotulo } : {}),
    ...(ningunoSellado ? { etiqueta: cad(lang, "fotoSinSello") } : prueba && !mezcla ? { etiqueta: cad(lang, "fotoPrueba") } : {}),
    ...(logo ? { logo } : {}),
    filas: enOrden.map((s) => {
      // Un orden de turnos no lista a nadie: dice cuántas personas hay, como el mensaje del evento.
      const personas = personasDelOrden(s);
      const porPersona = !!(s.names && seCuentaPorPersona(s.names, requestedMode() === "varias" || modesFlagOn()));
      const ganadores = porPersona ? s.ganadores.map(nombreDePersona) : s.ganadores;
      // Quien salió más de una vez va una sola vez, con su cuenta, como en el mensaje del evento.
      const mostrados = porPersona && personas === null ? withRepeatCounts(lang, ganadores) : ganadores;
      const cuantas = mostrados.length;
      const muchas = personas === null && cuantas > NOMBRES_EN_UN_SORTEO_DEL_EVENTO;
      // Debajo de Ganaron, cuántas personas: 10 personas.
      const cuantasPersonas = (k: number): string => rellenar(cad(lang, "evPersonas"), { n: k });
      const nombre = personas !== null ? cuantasPersonas(personas) : muchas ? cuantasPersonas(cuantas) : lista(lang, mostrados);
      const premio = s.prize?.trim() || cad(lang, "histDraw");
      // Si no entran enteros: el primer nombre y el primer apellido de cada uno, y si tampoco, cuántas ganaron.
      // Una sola persona va siempre con el nombre como se anotó.
      const breves = personas !== null || muchas || cuantas < 2 ? [] : [lista(lang, nombresBreves(mostrados)), cuantasPersonas(cuantas)];
      return {
        nombre,
        breves: breves.filter((b, i) => b !== nombre && breves.indexOf(b) === i),
        premio,
        ...(esSinSello(s) && !ningunoSellado ? { etiqueta: cad(lang, "fotoSinSello") } : mezcla && s.net === "testnet" ? { etiqueta: cad(lang, "fotoPrueba") } : {}),
      };
    }),
    mas: cad(lang, "fotoEvMas"),
    masDeUno: cad(lang, "fotoEvMasUno"),
    fecha: fechaCorta(lang, enOrden.map((s) => s.sealedAt ?? 0).find((x) => x > 0)),
    entre: rellenar(cad(lang, n === 1 ? "evUnSorteo" : "evNSorteos"), { n }),
  };
}

/* ----------------------------------------------------------------- a la pantalla */

/** Lo que se comparte, ya con el enlace que toca. */
export interface Listo {
  mensaje: string;
  foto: DatosDeFoto;
  /** El enlace del comprobante, el corto si salió. Vacío si no hay qué comprobar. */
  enlace: string;
  /** Lo que copia Copiar enlace, si no es ese: los de todas las partes de un evento. */
  enlaces?: string;
  /** Si la foto que se manda lleva el QR de ese enlace: la de un sorteo sin sello, no. */
  conQr: boolean;
  /** Cuántos nombres de personas muestra la lista que abre el enlace. */
  nombres: number;
  /** El nombre de los archivos, sin la extensión. */
  archivo: string;
}

/**
 * Cuántas personas nombra una lista sellada a quien la abre. En una campaña cada línea es una cuenta o un código que no dice quién
 * es: ahí no hay ningún nombre que avisar. Con varias participaciones por persona se cuenta a cada persona una vez, con la regla
 * de todos (`seCuentaPorPersona`).
 */
export const nombresALaVista = (lineas: readonly string[]): number => {
  const conNombre = lineas.filter((l) => !esLineaDePersona(l) && !ES_CUENTA.test(l));
  return contarPersonas(conNombre, seCuentaPorPersona(conNombre, true)).personas;
};

/** Las tres fotos de lo que se comparte. */
function aLaPantalla(l: Listo): ParaCompartir {
  return {
    mensaje: l.mensaje,
    enlace: l.enlaces ?? l.enlace,
    archivo: l.archivo,
    nombres: l.nombres,
    // De a una: cada foto se arma en la página, y entre una y otra la espera de la pantalla sigue moviéndose.
    fotos: async () => {
      const mandar = await fotoParaMandar(l.foto, l.conQr ? l.enlace : "");
      const bajar = await fotoParaBajar(l.foto);
      return { mandar, bajar, historia: await fotoParaHistoria(l.foto) };
    },
  };
}

/* --------------------------------------------------------------------- sorteo */

/** El nombre de los archivos de la foto: "tinkazo-sorteo-278" o "tinkazo-2026-10-21". */
function archivoDe(numero?: string, fecha?: number): string {
  if (numero) return `tinkazo-sorteo-${numero}`;
  return `tinkazo-${new Date((fecha ?? Date.now() / 1000) * 1000).toISOString().slice(0, 10)}`;
}

/** Los nombres que abre el enlace de un sorteo. Uno que no trae comprobante (el de la ronda) no abre ninguna lista. */
async function nombresDelEnlace(enlace: string): Promise<number> {
  const comprobante = await decodeProof(enlace.slice(enlace.indexOf("#"))).catch(() => null);
  return comprobante ? nombresALaVista(comprobante.names) : 0;
}

/** Cómo se comparte un sorteo, además de sus datos. */
interface OpcionesDelSorteo {
  /** `false` comparte el enlace largo sin intentar el corto: la demo no guarda nada en ningún lado. */
  corto?: boolean;
  /** Busca la marca de la empresa, si el sorteo es de su campaña. Si no sale, el mensaje y la foto van sin ella. */
  campana?: () => Promise<CampanaEnLaFoto | null>;
}

/** Lo que se comparte de un sorteo: intenta el enlace corto y, si no sale, usa el largo. */
export async function prepararSorteo(d: DatosSorteo, lang: Lang = getLang(), op: OpcionesDelSorteo = {}): Promise<Listo> {
  // El logo va dentro del enlace corto, cifrado; el largo y el comprobante no lo llevan.
  // Sin logo también: uno que se quitó después de sellar no puede seguir viajando en el corto.
  ponerLogoDeRuta(rutaDe(d.enlace), d.logo);
  // Un orden de turnos sin sello no tiene enlace que acortar.
  const sinComprobante = ordenSinComprobante(d.total, d.ganadores.length, d.premio, !!d.sinSello);
  // En un orden de turnos la lista es lo que se quiere mandar: no hay nada que avisar.
  const deTurnos = isTurnOrder(d.total, d.ganadores.length, d.premio);
  const [c, campana, nombres] = await Promise.all([
    op.corto === false || sinComprobante ? null : acortar(d.enlace),
    op.campana?.().catch(() => null) ?? null,
    deTurnos ? 0 : nombresDelEnlace(d.enlace),
  ]);
  const enlace = sinComprobante ? "" : (c?.corto ?? d.enlace);
  const datos = { ...d, ...campana, enlace };
  // Sin el modo Oficial todo es de Prueba y no hay qué distinguir: como en el evento, las bases y la verificación, no se marca.
  if (!hayModoOficial) delete datos.red;
  return { mensaje: mensajeDeSorteo(lang, datos), foto: fotoDeSorteo(lang, datos), enlace, conQr: !d.sinSello, nombres, archivo: archivoDe(d.numero, d.fecha) };
}

/** Compartir un sorteo con lo que ya se sabe de él. */
export function abrirSorteo(d: DatosSorteo, lang: Lang = getLang(), op: OpcionesDelSorteo = {}): void {
  abrirPantallaDeCompartir(
    {
      titulo: cad(lang, "cmpSorteo"),
      preparar: async () => aLaPantalla(await prepararSorteo(d, lang, op)),
      alCompartir: (canal: Canal) => contar("share", { channel: canal }, d.ref),
    },
    lang,
  );
}

/**
 * Lo que se sabe de un sorteo por su comprobante: el número de personas, el premio,
 * la fecha, el número del sorteo y, si el comprobante lleva la marca, que se hizo
 * sin sello (el mensaje y la foto lo dicen, y no prometen que se pueda comprobar).
 */
export function datosDeComprobante(comprobante: Proof, enlace: string, ganadores: string[]): DatosSorteo {
  // La regla de todos (`seCuentaPorPersona`) con el modo que trae el enlace del comprobante: lo mismo que cuenta la
  // verificación al abrirlo. Decide las dos cuentas y si se nombra a la persona, sin la marca de la línea sellada.
  const porPersona = seCuentaPorPersona(comprobante.names, modoVariasDelEnlace(enlace));
  return {
    enlace,
    ganadores: porPersona ? ganadores.map(nombreDePersona) : ganadores,
    total: comprobante.names.length,
    personas: contarPersonas(comprobante.names, porPersona).personas,
    premio: comprobante.prize ?? "",
    ...(comprobante.sealedAt ? { fecha: comprobante.sealedAt } : {}),
    ...(comprobante.id ? { numero: comprobante.id } : {}),
    ...(comprobante.net ? { red: comprobante.net } : {}),
    ...(esSinSello(comprobante) ? { sinSello: true } : {}),
    // Para el contador (`src/contar.ts`): la referencia, solo si el comprobante la trae entera.
    ref: refDe(comprobante),
  };
}

/**
 * ¿El enlace del comprobante trae un modo (o el sitio se construyó con la bandera)? Cualquier modo, como en la
 * verificación: un orden con varias participaciones lleva solo `?modo=turnos`, porque el enlace guarda uno.
 */
function modoVariasDelEnlace(enlace: string): boolean {
  if (modesFlagOn()) return true;
  try {
    return requestedMode(new URL(enlace, "https://tinkazo.app").search) !== null;
  } catch {
    return false;
  }
}

/** Desde Mis sorteos: el comprobante trae el número de personas, el premio, la fecha y el número del sorteo. */
export async function compartirSorteo(enlace: string, ganadores: string[], lang: Lang = getLang(), logo?: Logo | null): Promise<void> {
  const comprobante = await decodeProof(enlace.slice(enlace.indexOf("#")));
  abrirSorteo({ ...datosDeComprobante(comprobante, enlace, ganadores), ...(logo ? { logo } : {}) }, lang);
}

/* -------------------------------------------------------------------- evento */

/**
 * El evento en sus partes de siempre, para cuando no sale el enlace corto: sus
 * enlaces largos, uno por parte (con los sorteos de cada una), y el mensaje que
 * los trae. Con más de una parte, cada enlace dice cuál es. Null si no hay
 * sorteos. `base` se pasa en las pruebas; en la página es el origen. `noche`:
 * la noche completa a la vista (`?noche=1`, `noche-bandera.ts`), que hace que
 * cada parte nombre los sorteos de las otras. Sin ella, los enlaces de siempre.
 */
export async function paqueteDeEvento(
  titulo: string,
  sorteos: SorteoDelEvento[],
  lang: Lang = getLang(),
  base?: string,
  noche: boolean = nocheALaVista(),
): Promise<{ partes: Array<{ titulo: string; enlace: string; sorteos: SorteoDelEvento[] }>; enlaces: string; mensaje: string; sinOtras?: true } | null> {
  if (!sorteos.length) return null;
  // En el orden en que salieron: el enlace, sus partes y la página de evento cuentan lo mismo que la foto.
  sorteos = enOrdenDeSalida(sorteos);
  // Con la noche a la vista, cada parte nombra los sorteos de las otras: así su página no los marca como escondidos de
  // esa noche. Se cuentan al partir, para que ninguna parte pase el tamaño de un enlace. Sin la bandera, ninguna nombra
  // nada y los enlaces son los de siempre.
  const tituloDeParte = (i: number, de: number): string => (de > 1 ? `${titulo}: ${rellenar(cad(lang, "evParte"), { i: i + 1, n: de })}` : titulo);
  const { grupos, otras, sinOtras } = noche
    ? await partirConLasOtras(titulo, sorteos, tituloDeParte)
    : { grupos: await partirEvento(titulo, sorteos), otras: [], sinOtras: false };
  const n = grupos.length;
  const parte = (i: number): string => rellenar(cad(lang, "evParte"), { i, n });
  const partes = await Promise.all(
    grupos.map(async (g, i) => {
      const tt = tituloDeParte(i, n);
      return { titulo: tt, enlace: await eventoUrl(tt, g, base, otras[i]), sorteos: g };
    }),
  );
  const enlaces = n > 1 ? partes.map((p, i) => `${parte(i + 1)}: ${p.enlace}`).join("\n") : (partes[0]?.enlace ?? "");
  return { partes, enlaces, ...(sinOtras && n > 1 ? { sinOtras: true as const } : {}), mensaje: mensajeDelEvento(lang, titulo, sorteos, enlaces) };
}

/** Cuántas veces se vuelve a partir un evento si alguna parte, con los sorteos de las otras, pasa el tamaño de un enlace. */
const VUELTAS_PARA_PARTIR = 6;

/**
 * Parte el evento contando lo que pesan los sorteos de las otras partes en cada enlace (`otras`), para que ninguna parte
 * pase `EVENTO_PRESUPUESTO_CARACTERES` (más largo, algunos chats cortan el texto). Se reserva lo que pesarían todos los
 * sorteos anclados del evento, y cada parte se mide como viaja: con su nombre (`tituloDeParte`, "Parte 2 de 3") y con
 * los sorteos de las otras. Si una de varios sorteos se pasa, se vuelve a partir con menos.
 *
 * Si los sorteos anclados pasan `OTRAS_PARTES_MAX` (la lectura los descartaría enteros), si nombrarlos se come la mitad
 * del enlace, o si una parte de un solo sorteo se pasa por nombrar a las otras (partir de nuevo no la achica), las partes
 * van sin nombrarse, como sin la bandera, y `sinOtras` lo dice. El mensaje y Copiar enlace llevan siempre todas las partes
 * juntas, así que a quien comparte no hay nada que avisarle. Su página no pone
 * amarillo por un sorteo que puede estar en otra parte (`evento.ts`, `sinAcusarSinLasOtras`).
 */
async function partirConLasOtras(
  titulo: string,
  sorteos: SorteoDelEvento[],
  tituloDeParte: (i: number, n: number) => string,
): Promise<{ grupos: SorteoDelEvento[][]; otras: SorteoDeOtraParte[][]; sinOtras: boolean }> {
  // Todos los sorteos anclados del evento: los que nombra una parte son siempre menos.
  const todas = otrasPartesDe([sorteos, []])[1] ?? [];
  const margen = todas.length ? (await encodeEvento("", [], todas)).length - (await encodeEvento("", [])).length : 0;
  // Un evento que entra entero en un enlace no tiene otras partes que nombrar: se parte como siempre.
  const deSiempre = await partirEvento(titulo, sorteos);
  if (deSiempre.length < 2) return { grupos: deSiempre, otras: [], sinOtras: false };
  if (todas.length > OTRAS_PARTES_MAX || margen > EVENTO_PRESUPUESTO_CARACTERES / 2) return { grupos: deSiempre, otras: [], sinOtras: true };
  let presupuesto = EVENTO_PRESUPUESTO_CARACTERES - margen;
  for (let vuelta = 0; vuelta < VUELTAS_PARA_PARTIR; vuelta++) {
    const grupos = await partirEvento(titulo, sorteos, presupuesto);
    const otras = otrasPartesDe(grupos);
    let sobra = 0;
    for (const [i, g] of grupos.entries()) {
      const pasa = (await encodeEvento(tituloDeParte(i, grupos.length), g, otras[i])).length - EVENTO_PRESUPUESTO_CARACTERES;
      // Un sorteo solo no se puede partir: si no entra nombrando a las otras, ninguna las nombra.
      if (pasa > 0 && g.length < 2) return { grupos: deSiempre, otras: [], sinOtras: true };
      sobra = Math.max(sobra, pasa);
    }
    if (sobra <= 0) return { grupos, otras, sinOtras: false };
    presupuesto -= sobra;
  }
  return { grupos: deSiempre, otras: [], sinOtras: true };
}

const mensajeDelEvento = (lang: Lang, titulo: string, sorteos: SorteoDelEvento[], enlaces: string): string =>
  mensajeDeEvento(lang, {
    titulo,
    sorteos: sorteos.length,
    enlaces,
    sinSello: cuantosSinSello(sorteos),
    prueba: marcaDePrueba(sorteos),
    ...(marcaDePrueba(sorteos) && deLosDosModos(sorteos) ? { algunosDePrueba: cuantosDePrueba(sorteos) } : {}),
  });

/**
 * Lo que se comparte de un evento, con una sola foto: primero entero, en un solo
 * enlace corto; si el corto no sale, en las partes de siempre. `base` se pasa
 * en las pruebas.
 */
export async function prepararEvento(
  titulo: string,
  sorteos: SorteoDelEvento[],
  lang: Lang = getLang(),
  op: { corto?: boolean; base?: string; logo?: Logo | null } = {},
): Promise<Listo> {
  sorteos = enOrdenDeSalida(sorteos);
  const comun = {
    foto: fotoDeEvento(lang, titulo, sorteos, op.logo, marcaDePrueba(sorteos)),
    nombres: nombresALaVista([...new Set(sorteos.flatMap((s) => s.names))]),
    archivo: archivoDe(undefined, sorteos.map((s) => s.sealedAt ?? 0).find((x) => x > 0)),
  };
  const conQr = cuantosSinSello(sorteos) < sorteos.length;
  if (op.corto !== false) {
    const largo = await eventoUrl(titulo, sorteos, op.base);
    // El logo del evento (el de todos sus sorteos, si es el mismo) va solo dentro del enlace corto.
    ponerLogoDeRuta(rutaDe(largo), op.logo);
    const c = await acortar(largo);
    if (c) return { ...comun, mensaje: mensajeDelEvento(lang, titulo, sorteos, c.corto), enlace: c.corto, conQr };
  }
  const r = await paqueteDeEvento(titulo, sorteos, lang, op.base);
  const partes = r?.partes ?? [];
  return {
    ...comun,
    mensaje: r?.mensaje ?? "",
    enlace: partes[0]?.enlace ?? "",
    ...(partes.length > 1 ? { enlaces: r?.enlaces ?? "" } : {}),
    // El QR abre un solo enlace: con el evento en partes mostraría algunos sorteos y no todos.
    conQr: conQr && partes.length === 1,
  };
}

/** Compartir un evento: la foto con quién ganó qué, y su mensaje. Cuenta como evento, sea por donde sea. */
export async function compartirEvento(titulo: string, sorteos: SorteoDelEvento[], lang: Lang = getLang(), logo?: Logo | null): Promise<void> {
  if (!sorteos.length) return;
  abrirPantallaDeCompartir(
    {
      titulo: cad(lang, "histGrupoCompartir"),
      preparar: async () => aLaPantalla(await prepararEvento(titulo, sorteos, lang, { logo })),
      alCompartir: () => contar("share", { channel: "event" }),
    },
    lang,
  );
}
