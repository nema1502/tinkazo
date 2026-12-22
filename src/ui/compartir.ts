import { esc } from "../dom";
import { getLang, textos, type Lang } from "../idioma";
import { acortar, ponerLogoDeRuta, rutaDe } from "../enlace-corto";
import { turnMessage } from "../modos/mensajes";
import { isTurnOrder, ordenSinComprobante } from "../modos/turnos";
import type { Logo } from "../logo";
import { decodeProof, esSinSello, type Proof } from "../protocol/proof";
import { EVENTO_PRESUPUESTO_CARACTERES, encodeEvento, eventoUrl, otrasPartesDe, partirEvento, type SorteoDelEvento } from "../protocol/evento";
import type { SorteoDeOtraParte } from "../protocol/noche";
import { nocheALaVista } from "../noche-bandera";
import { fotoDelJuegoEntra, fotoDelJuegoPng, fotoPng, type Foto } from "./foto";
import { fotoDelJuegoPara } from "./foto-juego-bandera";
import { withRepeatCounts } from "./repeated-names";
import { type ConOrden, enOrdenDeSalida } from "./agrupar";
import { contar, refDe } from "../contar";
import { contar as contarPersonas, nombreDePersona, seCuentaPorPersona } from "../participaciones";
import { modesFlagOn, requestedMode } from "../modos/bandera";
import { hayModoOficial } from "../stellar/config";
import { eventoEsDePrueba } from "../evento-modo";
import type { PropsDe, Ref } from "../../workers/enlaces/src/conteo";
import { esCelular } from "./mandar";

// El ayudante de mandar un texto a otra persona vive en `mandar.ts`, liviano, y se exporta también desde acá.
export { abrirWhatsapp, copiarTexto, enlaceDeWhatsapp, esCelular, mandarTexto, type Mandado } from "./mandar";

/**
 * Compartir un sorteo o un evento: la foto con quién ganó y el QR para
 * comprobarlo, y el mensaje para el grupo. Una acción principal, "Compartir por
 * WhatsApp"; a mano siempre, "Descargar la foto" y "Copiar el mensaje".
 *
 * Al abrirse, el diálogo intenta el enlace corto (`enlace-corto.ts`): el
 * mensaje y el QR de la foto lo usan si sale, y el enlace largo si no. Nunca
 * frena compartir: si el servicio no contesta en unos segundos, sigue con el
 * largo. Un evento va primero entero en un solo enlace corto, con una sola
 * foto; si no sale, en las partes de siempre, cada una con su enlace largo.
 *
 * Justo después del sorteo (`draw.ts`, con el juego que se jugó), si ese juego
 * tiene ilustración (`foto-fondos.ts`), está entre los que pasaron la mirada y
 * la bandera `VITE_FOTO_JUEGO` no la apaga (`foto-juego-bandera.ts`, prendida
 * por defecto), van dos fotos lado a lado, con cualquier cantidad de ganadores: la del juego, elegida, y la de
 * siempre. Tocar una la elige, y se comparte, se descarga o se copia solo esa. Mis sorteos, la página de
 * verificación y los eventos no saben el juego: la foto de siempre, sola.
 *
 * Lo usan el resultado del sorteo (`draw.ts`), Mis sorteos (con la lista del
 * historial) y la página de verificación (con lo que ella misma rehizo). Por
 * eso no importa `i18n.ts`: los textos salen de `textos(lang)`, el diccionario
 * de la página, y las claves que se usan acá aparecen entre comillas en este
 * archivo, para que `vite.config.ts` las incluya en las páginas de lectura.
 *
 * El mensaje repite la forma de `T.es.summary` y `summaryEvento` (los del
 * resultado y los de evento), y una prueba compara las dos cosas.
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
 * La misma lista cada vez con un nombre menos y "N más" al final ("Ana, Beto
 * y 2 más"), de la más larga a la más corta: la foto de un evento la usa si
 * no entran todos, para no cortar un nombre por la mitad.
 */
function listasCortas(lang: Lang, nombres: string[]): string[] {
  const out: string[] = [];
  for (let k = nombres.length - 1; k >= 1; k--) {
    out.push(lista(lang, [...nombres.slice(0, k), rellenar(cad(lang, "fotoMasNombres"), { n: nombres.length - k })]));
  }
  return out;
}

/* ------------------------------------------------------------------ mensajes */

export interface DatosSorteo {
  /** El enlace de verificación del sorteo: el comprobante, tal como quedó. */
  enlace: string;
  /**
   * Quienes salieron, en orden, con el nombre que se muestra: quien llama ya le quitó la marca de la línea sellada
   * si la lista se lee por persona. Acá no se vuelve a quitar: un nombre que termina en «(1/2)» la perdería dos veces.
   */
  ganadores: string[];
  /** Cuántas participaciones había en la lista (una línea cada una). */
  total: number;
  /** Cuántas personas había cuando no es una participación por persona: el mensaje y la foto dicen las dos cuentas. */
  personas?: number;
  /** El premio, o "" si no hubo. */
  premio: string;
  /** Cuándo se selló, en segundos. */
  fecha?: number;
  /** El número del sorteo en Stellar, si se ancló. */
  numero?: string;
  /** La red donde se ancló: "testnet" o "mainnet". */
  red?: string;
  /** La referencia pública del sorteo, si se ancló: solo para el contador (`src/contar.ts`). */
  ref?: Ref | undefined;
  /** Se siguió sin sello: el mensaje y la foto lo dicen, para que nadie crea que se puede comprobar. */
  sinSello?: boolean;
  /**
   * El logo de la comunidad con el que se selló (`logo.ts`): va en la foto y,
   * cifrado, en el enlace corto. No cambia el mensaje ni el comprobante.
   */
  logo?: Logo;
  /**
   * El juego que contó el resultado, solo desde la pantalla del sorteo: suma
   * la foto con su fondo, si tiene ilustración. No cambia el mensaje, la foto
   * de siempre ni el comprobante.
   */
  juego?: string;
  /**
   * La lista sellada es de equipos: el mensaje y la foto cuentan equipos y no personas. Quien llama lo sabe por la
   * lista sellada (`shareProof`). Sin este dato, o con varias participaciones por persona, se cuentan personas.
   */
  equipos?: boolean;
}

/**
 * El mensaje de un sorteo: quién ganó, entre cuántos, el enlace y el pie. Sin
 * sello no promete lo que no se puede comprobar: dice "Sin sello: no se puede
 * comprobar." y ofrece el enlace para ver la lista y la cuenta, sin "nadie eligió"
 * ni "verificarlo". Palabra por palabra igual a `T.summary` (una prueba lo compara).
 */
export function mensajeDeSorteo(lang: Lang, d: DatosSorteo): string {
  // Con varias participaciones por persona, el mensaje dice las dos cuentas y junta a quien se repite. Los nombres
  // ya llegan sin la marca de la línea sellada (`DatosSorteo.ganadores`).
  const part = d.personas !== undefined && d.personas !== d.total;
  // Con una lista de equipos la cuenta es de equipos (las claves con sufijo Equipos, citadas enteras para que el build las incluya).
  const eq = !!d.equipos && !part;
  const porPersona = d.ganadores;
  // Un orden de turnos dice el orden, no quién ganó (src/modos/mensajes.ts): ahí no se junta a nadie.
  if (isTurnOrder(d.total, porPersona.length, d.premio)) return turnMessage(lang, { orden: porPersona, enlace: d.enlace, ...(d.sinSello ? { sinSello: true } : {}) });
  // Quien salió más de una vez va una sola vez, con su cuenta: no «Ana y Ana».
  const ganadores = part ? withRepeatCounts(lang, porPersona) : porPersona;
  // Singular o plural según los nombres que nombra la frase, ya juntos: «Ganó Ana (2 veces)», como la tarjeta del evento.
  const varios = ganadores.length > 1;
  const w = lista(lang, ganadores);
  const cabeza = d.premio
    ? rellenar(
        cad(
          lang,
          varios
            ? part ? "cmpCabPremioVariosPart" : eq ? "cmpCabPremioVariosEquipos" : "cmpCabPremioVarios"
            : part ? "cmpCabPremioUnoPart" : eq ? "cmpCabPremioUnoEquipos" : "cmpCabPremioUno",
        ),
        { premio: d.premio, w, n: d.total, ...(part ? { k: d.personas } : {}) },
      )
    : rellenar(cad(lang, varios ? (part ? "cmpCabVariosPart" : eq ? "cmpCabVariosEquipos" : "cmpCabVarios") : part ? "cmpCabUnoPart" : eq ? "cmpCabUnoEquipos" : "cmpCabUno"), {
        w,
        n: d.total,
        ...(part ? { k: d.personas } : {}),
      });
  return [
    cabeza,
    ...(d.sinSello
      ? [cad(lang, "redSinSelloEtiqueta"), rellenar(cad(lang, "cmpVerSinSello"), { enlace: d.enlace })]
      : [cad(lang, varios ? "cmpNadieVarios" : "cmpNadieUno"), rellenar(cad(lang, "cmpVerificarUno"), { enlace: d.enlace })]),
    "",
    cad(lang, "cmpPie"),
  ].join("\n");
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

/**
 * Un renglón por sorteo del evento: el premio (o "Sorteo") y quién ganó.
 * "Polera: Gabriela Flores". En el orden en que salieron (`enOrdenDeSalida`).
 * Un sorteo hecho sin sello lo dice en su renglón: "Polera: Gabriela Flores.
 * Sin sello: no se puede comprobar."
 * Un orden de turnos no lista a nadie: dice cuántas personas hay en el orden
 * ("Turnos de limpieza: 3 personas"), como la tarjeta de la página del evento.
 */
export function lineasDeEvento(lang: Lang, sorteos: Array<{ prize?: string; ganadores: string[]; names?: readonly string[] } & ConOrden & ConMarca>): string[] {
  return enOrdenDeSalida(sorteos).map((s) => {
    const personas = personasDelOrden(s);
    // La tarjeta del evento nombra a la persona, sin la marca de la línea sellada, solo cuando la lista se cuenta por persona.
    const porPersona = !!(s.names && seCuentaPorPersona(s.names, requestedMode() === "varias" || modesFlagOn()));
    const ganadores = porPersona ? s.ganadores.map(nombreDePersona) : s.ganadores;
    // Quien salió más de una vez en este sorteo va una sola vez, con su cuenta (en un orden de turnos no se lista a nadie).
    const quien = personas !== null ? rellenar(cad(lang, "evPersonas"), { n: personas }) : lista(lang, porPersona ? withRepeatCounts(lang, ganadores) : ganadores);
    const linea = `${s.prize?.trim() || cad(lang, "histDraw")}: ${quien}`;
    return esSinSello(s) ? `${linea}. ${cad(lang, "redSinSelloEtiqueta")}` : linea;
  });
}

/**
 * El mensaje de un evento: cuántos sorteos hay, quién ganó qué, el o los
 * enlaces y el pie. `titulo` es el nombre, o la fecha por defecto. `sinSello`:
 * cuántos de esos sorteos se hicieron sin sello. Con alguno, el mensaje no dice
 * "verificable" ni "verificarlos" de ninguno (el renglón de cada uno ya dice cuál
 * no se puede comprobar) y el enlace se ofrece para ver cada sorteo.
 */
export function mensajeDeEvento(
  lang: Lang,
  d: { titulo: string; sorteos: number; enlaces: string; lineas?: string[]; sinSello?: number; prueba?: boolean },
): string {
  const uno = d.sorteos === 1;
  const sin = d.sinSello ?? 0;
  const cabeza =
    sin > 0
      ? rellenar(cad(lang, uno ? "cmpEvUnoSin" : "cmpEvMezcla"), { t: d.titulo, n: d.sorteos, s: sin })
      : rellenar(cad(lang, uno ? "cmpEvUno" : "cmpEvVarios"), { t: d.titulo, n: d.sorteos });
  const ver = sin > 0 ? (uno ? "cmpVerEvUnoSin" : "cmpVerEvSin") : uno ? "cmpVerificarEvUno" : "cmpVerificarEv";
  // Con los dos modos a la vista, un evento de Prueba lo dice: esos sorteos se borran y quien lo recibe tiene que saberlo.
  const prueba = d.prueba ? [cad(lang, "cmpEvPrueba")] : [];
  return [cabeza, ...(d.lineas ?? []), ...prueba, rellenar(cad(lang, ver), { enlace: d.enlaces }), "", cad(lang, "cmpPie")].join("\n");
}

/** Si el evento lleva la marca de Prueba: solo con el modo Oficial a la vista (sin él, todo es de Prueba y no hay qué distinguir). */
const marcaDePrueba = (sorteos: readonly { net?: string | undefined }[]): boolean => hayModoOficial && eventoEsDePrueba(sorteos);

/** Cuántos de estos sorteos se hicieron sin sello. */
const cuantosSinSello = (sorteos: readonly ConMarca[]): number => sorteos.filter((s) => esSinSello(s)).length;

/* --------------------------------------------------------------------- la foto */

/** "21 de octubre de 2026" / "October 21, 2026". */
function fechaLarga(lang: Lang, segundos?: number): string {
  if (!segundos) return "";
  return new Intl.DateTimeFormat(lang === "es" ? "es-BO" : "en-US", { day: "numeric", month: "long", year: "numeric" }).format(
    new Date(segundos * 1000),
  );
}

/** El rótulo de arriba: "Sorteo #278, red de prueba, 21 de octubre de 2026", o "Resultado del sorteo" si no se ancló. */
function rotuloDeSorteo(lang: Lang, d: DatosSorteo): string {
  return [
    d.numero ? rellenar(cad(lang, "fotoNumero"), { n: d.numero }) : cad(lang, "imgKicker"),
    // La marca de prueba no depende del número: un sorteo comprobado con el historial de Stellar
    // (el contrato ya no lo guarda) no trae número, y sigue siendo de la red de prueba.
    d.red === "testnet" ? cad(lang, "fotoPrueba") : "",
    fechaLarga(lang, d.fecha),
  ]
    .filter(Boolean)
    .join(", ");
}

/** Los números de premio de una persona, en orden: «#1 #3». Con más de tres, los tres primeros y «…». */
function numerosDePremio(ganadores: readonly string[], persona: string): string {
  const numeros = ganadores.flatMap((g, i) => (g === persona ? [`#${i + 1}`] : []));
  return numeros.length > 3 ? `${numeros.slice(0, 3).join(" ")} …` : numeros.join(" ");
}

/**
 * Dónde está la lista completa, para la foto del juego cuando no se ven todos los nombres: el QR (`qr`) o el mensaje
 * (`mensaje`), y «orden» en lugar de «lista» en un orden de turnos. El QR lleva la lista entera solo si el sorteo está
 * anclado: sin sello (modo libre, demo, un sorteo que siguió sin sello), el comprobante rehace un solo ganador, y la frase
 * del QR sería falsa. Ahí dice que está en el mensaje, que nombra a todos.
 */
function completaDe(lang: Lang, turnos: boolean, anclado: boolean): { qr: string; mensaje: string } {
  const mensaje = cad(lang, turnos ? "fotoOrdenEnMensaje" : "fotoListaEnMensaje");
  return { qr: anclado ? cad(lang, turnos ? "fotoOrdenEnQr" : "fotoListaEnQr") : mensaje, mensaje };
}

/** Lo que va en la foto de un sorteo, con el enlace que toca (el corto si salió). */
export function fotoDeSorteo(lang: Lang, d: DatosSorteo, enlace: string): Foto {
  // Los nombres ya llegan sin la marca de la línea sellada cuando la lista se lee por persona (`DatosSorteo.ganadores`).
  const parte = d.personas !== undefined && d.personas !== d.total;
  const ganadores = d.ganadores;
  // Un orden de turnos: «Orden de turnos» arriba, las personas en el orden del sorteo (la foto muestra las primeras y «N más»)
  // y debajo cuántas son, sin «Premio:» ni «Entre N personas».
  const turnos = isTurnOrder(d.total, ganadores.length, d.premio);
  // Un orden de turnos sin sello no tiene comprobante: la foto no lleva QR y dice por qué.
  const sinComprobante = ordenSinComprobante(d.total, ganadores.length, d.premio, !!d.sinSello);
  // Las dos cuentas cuando no es una participación por persona.
  const part = !turnos && parte;
  // Quien salió más de una vez va en un solo renglón: «Ganó» o «Ganaron» según las personas que quedan, como el mensaje.
  const caras = part ? [...new Set(ganadores)] : null;
  const varios = (caras ?? ganadores).length > 1;
  return {
    // El logo, y el "Hecho con Tinkazo" que va siempre a su lado. Sin logo, la foto es la de siempre, píxel por píxel.
    ...(d.logo ? { logo: d.logo, hecho: cad(lang, "logoHecho") } : {}),
    rotulo: rotuloDeSorteo(lang, d),
    titulo: cad(lang, turnos ? "turnsOption" : varios ? "imgGanaron" : "imgGano"),
    // Quien salió más de una vez va en un solo renglón, con su cuenta; su cara sale del nombre limpio (`caras`).
    // En un orden de turnos no se junta a nadie: cada turno es su renglón.
    // Cada renglón lleva los números de sus premios («#1 #3»), los mismos de la herramienta y la verificación.
    personas: part ? withRepeatCounts(lang, ganadores) : ganadores,
    ...(caras ? { caras, numeros: caras.map((p) => numerosDePremio(ganadores, p)) } : {}),
    lineas: turnos
      ? [
          // El nombre que le puso quien organiza, si es más que la palabra «Turnos».
          /^\s*(turnos|turns)\s*$/i.test(d.premio) ? "" : d.premio,
          // Con varias participaciones por persona hay más turnos que personas: las dos cuentas, como las bases.
          d.personas !== undefined && d.personas !== d.total
            ? rellenar(cad(lang, "turnsFotoLineaPart"), { n: d.total, k: d.personas })
            : rellenar(cad(lang, "turnsFotoLinea"), { n: d.total }),
          d.sinSello ? cad(lang, "redSinSelloEtiqueta") : "",
        ].filter(Boolean)
      : [
          d.premio ? `${cad(lang, varios ? "imgPremio" : "winsPrize")} ${d.premio}` : "",
          // Con varias participaciones por persona, la foto dice las dos cuentas.
          rellenar(
            cad(
              lang,
              varios
                ? part ? "fotoEntreVariosPart" : d.equipos ? "fotoEntreVariosEquipos" : "fotoEntreVarios"
                : part ? "fotoEntreUnoPart" : d.equipos ? "fotoEntreUnoEquipos" : "fotoEntreUno",
            ),
            { n: d.total, ...(part ? { k: d.personas } : {}) },
          ),
          d.sinSello ? cad(lang, "redSinSelloEtiqueta") : "",
        ].filter(Boolean),
    mas: cad(lang, "fotoMas"),
    completa: completaDe(lang, turnos, !d.sinSello && d.numero !== undefined),
    enlace: sinComprobante ? "" : enlace,
    // Sin sello, junto al QR no dice "comprobarlo": lo que el QR muestra es la lista y la cuenta.
    escanear: cad(lang, d.sinSello ? "fotoEscanearSinSello" : "fotoEscanear"),
    sinQr: cad(lang, sinComprobante ? "turnsSinComprobante" : d.sinSello ? "fotoSinQrSinSello" : "fotoSinQr"),
  };
}

/**
 * Lo que va en la foto de un evento: su nombre, un renglón por sorteo (en el
 * orden en que salieron) y el QR. El sorteo hecho sin sello lleva en su renglón
 * "Sin sello: no se puede comprobar."; con alguno, junto al QR tampoco dice
 * "comprobarlo" (el QR abre la página del evento, que dice cuál es cuál).
 */
export function fotoDeEvento(lang: Lang, titulo: string, sorteos: SorteoDelEvento[], enlace: string, logo?: Logo | null, prueba = false): Foto {
  const n = sorteos.length;
  const enOrden = enOrdenDeSalida(sorteos);
  const fecha = enOrden.map((s) => s.sealedAt ?? 0).find((x) => x > 0);
  const hayUnoSinSello = cuantosSinSello(sorteos) > 0;
  return {
    ...(logo ? { logo, hecho: cad(lang, "logoHecho") } : {}),
    // Igual que la foto de un sorteo suelto: si es de Prueba, el rótulo lo dice.
    rotulo: [cad(lang, "fotoEvento"), prueba ? cad(lang, "fotoPrueba") : "", fechaLarga(lang, fecha)].filter(Boolean).join(", "),
    titulo,
    sub: rellenar(cad(lang, n === 1 ? "evUnSorteo" : "evNSorteos"), { n }),
    filas: enOrden.map((s) => {
      // Un orden de turnos no lista a nadie: dice cuántas personas hay, como el mensaje del evento.
      const personas = personasDelOrden(s);
      const porPersona = !!(s.names && seCuentaPorPersona(s.names, requestedMode() === "varias" || modesFlagOn()));
      const ganadores = porPersona ? s.ganadores.map(nombreDePersona) : s.ganadores;
      // Quien salió más de una vez va una sola vez, con su cuenta, como en el mensaje del evento.
      const mostrados = porPersona && personas === null ? withRepeatCounts(lang, ganadores) : ganadores;
      return {
        premio: s.prize?.trim() || cad(lang, "histDraw"),
        ganadores: personas !== null ? rellenar(cad(lang, "evPersonas"), { n: personas }) : lista(lang, mostrados),
        cortos: personas !== null ? [] : listasCortas(lang, mostrados),
        ...(esSinSello(s) ? { nota: cad(lang, "redSinSelloEtiqueta") } : {}),
      };
    }),
    lineas: [],
    mas: cad(lang, "fotoMas"),
    enlace,
    escanear: cad(lang, hayUnoSinSello ? "fotoEscanearSinSello" : "fotoEscanear"),
    sinQr: cad(lang, hayUnoSinSello ? "fotoSinQrSinSello" : "fotoSinQr"),
  };
}

/* -------------------------------------------------------------------- diálogo */

/** Lo que se comparte, ya con el enlace que toca. */
export interface Listo {
  mensaje: string;
  /** Una foto por enlace: una sola, o una por parte del evento. */
  fotos: Foto[];
  /**
   * La foto con el fondo del juego, para elegir entre ella (primero, elegida) y
   * la de siempre. Si el juego no tiene ilustración, no se ofrece.
   */
  juego?: Foto;
  /** Una nota arriba, por ejemplo que el evento va en varios enlaces. */
  nota?: string;
  /** El nombre de los archivos, sin la extensión. */
  archivo: string;
  /** Si salió el enlace corto: el diálogo lo cuenta en su nota de privacidad. */
  corto: boolean;
}

export interface Paquete {
  titulo: string;
  /** Arma lo que se comparte: intenta el enlace corto y, si no sale, usa el largo. No falla. */
  preparar: () => Promise<Listo>;
  /**
   * Lo que sabe el contador (`src/contar.ts`) de lo que se comparte: un evento
   * (sin referencia) o el sorteo anclado, con su referencia pública.
   */
  medir?: { evento?: boolean; ref?: Ref | undefined };
}

type Canal = PropsDe<"share">["channel"];

/** Se compartió, por `canal`: un evento cuenta como `event`, sea por donde sea. */
function contarCompartido(p: Paquete, canal: Canal): void {
  if (p.medir?.evento) contar("share", { channel: "event" });
  else contar("share", { channel: canal }, p.medir?.ref);
}

let abierto: HTMLDialogElement | null = null;

/** Baja un archivo, como enlace temporal. */
function descargar(f: File): void {
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(f);
  enlace.download = f.name;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 30_000);
}

/** Lo que se le dice a quien comparte, abajo del botón. */
type Aviso = (texto: string) => void;

/**
 * "Compartir por WhatsApp". En el celular, si el teléfono puede compartir
 * archivos, su hoja con la foto y el mensaje: WhatsApp recibe las dos cosas.
 * En la compu va directo a WhatsApp Web (docs/ux.md, principio 10): la hoja de
 * Windows o macOS muchas veces no trae WhatsApp. Ahí, y en el celular que no
 * puede, la foto va al portapapeles (o se baja, si no se puede) y se abre
 * WhatsApp con el mensaje escrito, avisando que hay que pegar la foto.
 */
async function compartirPorWhatsapp(archivos: File[], mensaje: string, avisar: Aviso, lang: Lang): Promise<"native" | "whatsapp" | null> {
  const celular = esCelular();
  const datos: ShareData = archivos.length ? { files: archivos, text: mensaje } : { text: mensaje };
  if (celular && typeof navigator.canShare === "function" && navigator.canShare(datos)) {
    try {
      await navigator.share(datos);
      avisar("");
      return "native";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return null;
      // Si el teléfono no deja (por ejemplo, porque se venció el toque), sigue con WhatsApp.
    }
  }
  let copiada = false;
  const primera = archivos[0];
  if (archivos.length === 1 && primera && !celular && typeof ClipboardItem === "function" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": primera })]);
      copiada = true;
    } catch {
      /* sin permiso para la imagen: se baja */
    }
  }
  if (!copiada) archivos.forEach(descargar);
  const texto = encodeURIComponent(mensaje);
  window.open(celular ? `https://wa.me/?text=${texto}` : `https://web.whatsapp.com/send?text=${texto}`, "_blank", "noopener");
  if (copiada) avisar(cad(lang, "cmpPegaLaFoto"));
  else if (archivos.length) avisar(cad(lang, archivos.length > 1 ? "cmpAdjuntaLasFotos" : "cmpAdjuntaLaFoto"));
  else avisar("");
  return "whatsapp";
}

/** Abre el diálogo de compartir y prepara la foto y el mensaje. Reemplaza al que estuviera abierto. */
export function abrirCompartir(p: Paquete, lang: Lang = getLang()): void {
  abierto?.close();
  const dlg = document.createElement("dialog");
  dlg.className = "cmp-dlg";
  dlg.setAttribute("aria-labelledby", "cmp-t");
  dlg.innerHTML =
    `<div class="cmp-cuerpo">` +
    `<div class="cmp-top"><h2 id="cmp-t">${esc(p.titulo)}</h2>` +
    `<button class="ghost" type="button" data-cerrar>${esc(cad(lang, "salaCerrar"))}</button></div>` +
    `<div class="cmp-main">` +
    `<div class="cmp-fotos" aria-busy="true"><div class="cmp-espera"><div class="cortina-puntos" aria-hidden="true"><i></i><i></i><i></i></div>` +
    `<p>${esc(cad(lang, "cmpPreparando"))}</p></div></div>` +
    `<div class="cmp-lado">` +
    `<p class="note cmp-nota" style="display:none"></p>` +
    `<button class="primary cmp-wa" type="button" data-whatsapp disabled>${esc(cad(lang, "cmpPreparando"))}</button>` +
    `<div class="cmp-mas">` +
    `<button class="ghost cmp-fb" type="button" data-facebook disabled hidden>${esc(cad(lang, "cmpFb"))}</button>` +
    `<button class="ghost cmp-ig" type="button" data-instagram disabled hidden>${esc(cad(lang, "cmpIg"))}</button>` +
    `</div>` +
    `<p class="cmp-aviso" role="status" aria-live="polite"></p>` +
    `<div class="cmp-acc">` +
    `<button class="ghost" type="button" data-bajar disabled>${esc(cad(lang, "cmpBajarFoto"))}</button>` +
    `<button class="ghost" type="button" data-copiar disabled>${esc(cad(lang, "copySummary"))}</button>` +
    `</div>` +
    `<label class="kicker" for="cmp-txt">${esc(cad(lang, "cmpMensaje"))}</label>` +
    `<textarea id="cmp-txt" class="cmp-txt" readonly></textarea>` +
    `<p class="note cmp-priv"></p>` +
    `</div></div></div>`;

  const q = <T extends HTMLElement>(sel: string): T => dlg.querySelector(sel) as T;
  const fotos = q<HTMLElement>(".cmp-fotos");
  const wa = q<HTMLButtonElement>("[data-whatsapp]");
  const fb = q<HTMLButtonElement>("[data-facebook]");
  const ig = q<HTMLButtonElement>("[data-instagram]");
  const bajar = q<HTMLButtonElement>("[data-bajar]");
  const copiar = q<HTMLButtonElement>("[data-copiar]");
  const txt = q<HTMLTextAreaElement>("#cmp-txt");
  const aviso = q<HTMLElement>(".cmp-aviso");
  const priv = q<HTMLElement>(".cmp-priv");
  const nota = q<HTMLElement>(".cmp-nota");
  const urls: string[] = [];
  let archivos: File[] = [];
  let mensaje = "";
  /** El enlace que se publica en Facebook: el del comprobante (el corto si salió). Sin comprobante, no hay. */
  let enlaceParaPublicar = "";
  /** Dos fotos para elegir (la del juego y la de siempre): se comparte solo la elegida. */
  let elegir = false;
  let elegida = 0;
  /** Lo que se comparte, se descarga o se copia: la elegida, o todas si no hay que elegir. */
  const elegidos = (): File[] => (elegir ? archivos.slice(elegida, elegida + 1) : archivos);

  const avisar: Aviso = (texto) => {
    aviso.textContent = texto;
  };

  void (async () => {
    let listo: Listo;
    try {
      listo = await p.preparar();
    } catch {
      // `preparar` no falla; si igual pasa, no hay nada que compartir y se dice.
      if (dlg.isConnected) fotos.innerHTML = `<p class="note">${esc(cad(lang, "cmpSinFoto"))}</p>`;
      return;
    }
    const [pngs, delJuego] = await Promise.all([
      Promise.all(listo.fotos.map((f) => fotoPng(f))),
      listo.juego ? fotoDelJuegoPng(listo.juego) : Promise.resolve(null),
    ]);
    // Si se cerró mientras tanto, no hay nada que pintar.
    if (!dlg.isConnected) return;
    mensaje = listo.mensaje;
    txt.value = mensaje;
    enlaceParaPublicar = listo.fotos.find((f) => f.enlace)?.enlace ?? "";
    const ext = listo.fotos.length > 1;
    archivos = pngs.flatMap((png, i) =>
      png ? [new File([png], `${listo.archivo}${ext ? `-${i + 1}` : ""}.png`, { type: "image/png" })] : [],
    );
    // La del juego y la de siempre, para elegir: solo con una foto de siempre (un sorteo, nunca las partes de un evento).
    elegir = !!delJuego && archivos.length === 1;
    if (delJuego && elegir) archivos = [new File([delJuego], `${listo.archivo}-juego.png`, { type: "image/png" }), ...archivos];
    elegida = 0;
    fotos.innerHTML = "";
    fotos.removeAttribute("aria-busy");
    fotos.classList.toggle("varias", archivos.length > 1);
    const opciones: HTMLButtonElement[] = [];
    archivos.forEach((f, i) => {
      const url = URL.createObjectURL(f);
      urls.push(url);
      const img = document.createElement("img");
      img.src = url;
      img.alt = cad(lang, "cmpFotoAlt");
      img.className = "cmp-png";
      if (!elegir) {
        fotos.appendChild(img);
        return;
      }
      // Cada foto es un botón: se elige con un toque, con Enter o con espacio, y dice cuál está elegida.
      const op = document.createElement("button");
      op.type = "button";
      op.className = "cmp-elegir";
      op.setAttribute("aria-label", cad(lang, i === 0 ? "cmpFotoJuego" : "cmpFotoClasica"));
      op.setAttribute("aria-pressed", String(i === elegida));
      img.alt = "";
      op.appendChild(img);
      op.addEventListener("click", () => {
        elegida = i;
        opciones.forEach((o, k) => o.setAttribute("aria-pressed", String(k === elegida)));
        avisar("");
      });
      opciones.push(op);
      fotos.appendChild(op);
    });
    if (!archivos.length) fotos.innerHTML = `<p class="note">${esc(cad(lang, "cmpSinFoto"))}</p>`;
    if (listo.nota) {
      nota.textContent = listo.nota;
      nota.style.display = "";
    }
    // Lo que se comparte, dicho: la foto y el enlace abren la lista entera; el
    // corto deja guardada una copia que no vence, y si hace falta borrarla se
    // pide a Tinkazo (la interfaz no la borra: cortaría la verificación de todos).
    priv.textContent = [
      cad(lang, "cmpPrivLista"),
      listo.corto ? cad(lang, "cmpPrivCorto") : "",
      listo.corto ? cad(lang, "cmpPrivBorrar") : "",
    ]
      .filter(Boolean)
      .join(" ");
    wa.textContent = cad(lang, "cmpWa");
    wa.disabled = false;
    // Facebook siempre puede (abre el publicador con el enlace); Instagram solo
    // en móvil, donde su app toma la foto: en computadora no hay camino y no se muestra.
    // El publicador de Facebook recibe un enlace, no un mensaje: sin enlace (un sorteo sin sello) no se ofrece.
    fb.disabled = !enlaceParaPublicar;
    fb.hidden = !enlaceParaPublicar;
    const celular = esCelular();
    ig.disabled = !celular || !archivos.length;
    ig.hidden = !celular;
    bajar.disabled = !archivos.length;
    bajar.textContent = cad(lang, elegidos().length > 1 ? "cmpBajarFotos" : "cmpBajarFoto");
    copiar.disabled = false;
    // Si nadie movió el foco, va a la acción principal.
    const a = document.activeElement;
    if (a === dlg || a === q("[data-cerrar]") || a === document.body) wa.focus({ preventScroll: true });
  })();

  // Un segundo toque mientras la hoja del sistema está abierta haría fallar al
  // primero y abriría WhatsApp Web encima: se espera a que termine.
  let compartiendo = false;
  // Facebook: el publicador de la web con el enlace del sorteo (la foto va aparte, copiada o bajada).
  fb.addEventListener("click", () => {
    if (!enlaceParaPublicar) return;
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(enlaceParaPublicar)}`, "_blank", "noopener,width=640,height=560");
    contarCompartido(p, "copy");
  });
  // Instagram: en móvil, la foto elegida va por la hoja del teléfono, donde está Instagram. Si el teléfono no puede
  // compartir archivos, se baja y se abre Instagram, donde se sube, en el mismo toque. Si la hoja no se abrió por otra
  // cosa que no sea la persona cerrándola, el toque ya pasó y el navegador bloquearía la pestaña: la foto se baja y el
  // aviso dice que se sube desde Instagram.
  ig.addEventListener("click", () => {
    const primera = elegidos()[0];
    const datos: ShareData | null = primera ? { files: [primera] } : null;
    if (datos && typeof navigator.canShare === "function" && navigator.canShare(datos)) {
      void navigator.share(datos).then(
        () => {
          avisar("");
          contarCompartido(p, "native");
        },
        (e: unknown) => {
          if (!(e instanceof DOMException && e.name === "AbortError")) instagramAMano(primera, false);
        },
      );
      return;
    }
    instagramAMano(primera, true);
  });
  const instagramAMano = (primera: File | undefined, abrir: boolean): void => {
    if (primera) descargar(primera);
    if (abrir) window.open("https://www.instagram.com/", "_blank", "noopener");
    avisar(cad(lang, "cmpIgAviso"));
    contarCompartido(p, "copy");
  };
  wa.addEventListener("click", () => {
    if (compartiendo) return;
    compartiendo = true;
    void compartirPorWhatsapp(elegidos(), mensaje, avisar, lang)
      .then((canal) => {
        if (canal) contarCompartido(p, canal);
      })
      .finally(() => {
        compartiendo = false;
      });
  });
  bajar.addEventListener("click", () => {
    elegidos().forEach(descargar);
    avisar("");
  });
  copiar.addEventListener("click", async () => {
    const orig = copiar.textContent;
    try {
      await navigator.clipboard.writeText(mensaje);
      copiar.textContent = cad(lang, "copied");
      contarCompartido(p, "copy");
    } catch {
      // Sin portapapeles: el mensaje queda seleccionado para copiarlo a mano.
      txt.select();
    }
    setTimeout(() => (copiar.textContent = orig), 1600);
  });
  q<HTMLButtonElement>("[data-cerrar]").addEventListener("click", () => dlg.close());
  // Un clic en el fondo, fuera del cuerpo, cierra.
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) dlg.close();
  });
  dlg.addEventListener("close", () => {
    dlg.remove();
    urls.forEach((u) => URL.revokeObjectURL(u));
    if (abierto === dlg) abierto = null;
  });
  document.body.appendChild(dlg);
  abierto = dlg;
  dlg.showModal();
}

/* --------------------------------------------------------------------- sorteo */

/** El nombre de los archivos de la foto: "tinkazo-sorteo-278" o "tinkazo-2026-10-21". */
function archivoDe(numero?: string, fecha?: number): string {
  if (numero) return `tinkazo-sorteo-${numero}`;
  return `tinkazo-${new Date((fecha ?? Date.now() / 1000) * 1000).toISOString().slice(0, 10)}`;
}

/**
 * Compartir un sorteo con lo que ya se sabe de él. `corto: false` comparte el
 * enlace largo sin intentar el corto (la demo no guarda nada en ningún lado).
 */
export function abrirSorteo(d: DatosSorteo, lang: Lang = getLang(), op: { corto?: boolean } = {}): void {
  abrirCompartir(
    {
      titulo: cad(lang, "cmpSorteo"),
      preparar: async () => {
        // El logo va dentro del enlace corto, cifrado; el largo y el comprobante no lo llevan.
        // Sin logo también: uno que se quitó después de sellar no puede seguir viajando en el corto.
        ponerLogoDeRuta(rutaDe(d.enlace), d.logo);
        // Un orden de turnos sin sello no tiene enlace que acortar.
        const c = op.corto === false || ordenSinComprobante(d.total, d.ganadores.length, d.premio, !!d.sinSello) ? null : await acortar(d.enlace);
        const enlace = c?.corto ?? d.enlace;
        const foto = fotoDeSorteo(lang, d, enlace);
        return {
          mensaje: mensajeDeSorteo(lang, { ...d, enlace }),
          fotos: [foto],
          // La misma foto sobre el fondo del juego que se jugó: con la bandera prendida, si el juego está en la lista y tiene
          // ilustración, con cualquier cantidad de ganadores.
          ...(d.juego && fotoDelJuegoPara(d.juego) && fotoDelJuegoEntra(foto) ? { juego: { ...foto, fondo: d.juego } } : {}),
          archivo: archivoDe(d.numero, d.fecha),
          corto: !!c,
        };
      },
      medir: { ref: d.ref },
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
): Promise<{ partes: Array<{ titulo: string; enlace: string; sorteos: SorteoDelEvento[] }>; mensaje: string; sinOtras?: true } | null> {
  if (!sorteos.length) return null;
  // En el orden en que salieron: el enlace, sus partes y la página de evento cuentan lo mismo que el mensaje.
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
  return {
    partes,
    ...(sinOtras && n > 1 ? { sinOtras: true as const } : {}),
    mensaje: mensajeDeEvento(lang, {
      titulo,
      sorteos: sorteos.length,
      enlaces,
      lineas: lineasDeEvento(lang, sorteos),
      sinSello: cuantosSinSello(sorteos),
      prueba: marcaDePrueba(sorteos),
    }),
  };
}

/** Lo que se le dice a quien comparte un evento en partes. Si las partes no pudieron nombrarse entre sí, también eso. */
function notaDePartes(lang: Lang, n: number, sinOtras: boolean): string {
  const partes = rellenar(cad(lang, "evAvisoPartes"), { n });
  return sinOtras ? `${partes} ${cad(lang, "evAvisoPartesSinOtras")}` : partes;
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
 * van sin nombrarse, como sin la bandera, y `sinOtras` lo dice para avisarle a quien comparte. Su página no pone
 * amarillo por un sorteo que puede estar en otra parte (`evento.ts`, `sinAcusarSinLasOtras`).
 */
async function partirConLasOtras(
  titulo: string,
  sorteos: SorteoDelEvento[],
  tituloDeParte: (i: number, n: number) => string,
): Promise<{ grupos: SorteoDelEvento[][]; otras: SorteoDeOtraParte[][]; sinOtras: boolean }> {
  // El tope de lo que lee la página baja con la noche, que es la única que parte con las otras: la herramienta no lo trae.
  // Si no baja, las partes van sin nombrarse y se le avisa a quien comparte: compartir no depende de ese archivo.
  const tope = await import("../protocol/noche").catch(() => null);
  if (!tope) return { grupos: await partirEvento(titulo, sorteos), otras: [], sinOtras: true };
  const { OTRAS_PARTES_MAX } = tope;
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

/**
 * Lo que se comparte de un evento: primero entero, en un solo enlace corto y
 * una sola foto; si el corto no sale, en las partes de siempre. `base` se pasa
 * en las pruebas.
 */
export async function prepararEvento(
  titulo: string,
  sorteos: SorteoDelEvento[],
  lang: Lang = getLang(),
  op: { corto?: boolean; base?: string; logo?: Logo | null } = {},
): Promise<Listo> {
  sorteos = enOrdenDeSalida(sorteos);
  const lineas = lineasDeEvento(lang, sorteos);
  const sinSello = cuantosSinSello(sorteos);
  const prueba = marcaDePrueba(sorteos);
  const fecha = sorteos.map((s) => s.sealedAt ?? 0).find((x) => x > 0);
  const archivo = archivoDe(undefined, fecha);
  if (op.corto !== false) {
    const largo = await eventoUrl(titulo, sorteos, op.base);
    // El logo del evento (el de todos sus sorteos, si es el mismo) va solo dentro del enlace corto.
    ponerLogoDeRuta(rutaDe(largo), op.logo);
    const c = await acortar(largo);
    if (c) {
      return {
        mensaje: mensajeDeEvento(lang, { titulo, sorteos: sorteos.length, enlaces: c.corto, lineas, sinSello, prueba }),
        fotos: [fotoDeEvento(lang, titulo, sorteos, c.corto, op.logo, prueba)],
        archivo,
        corto: true,
      };
    }
  }
  const r = await paqueteDeEvento(titulo, sorteos, lang, op.base);
  const partes = r?.partes ?? [];
  return {
    mensaje: r?.mensaje ?? "",
    fotos: partes.map((p) => fotoDeEvento(lang, p.titulo, p.sorteos, p.enlace, op.logo, marcaDePrueba(p.sorteos))),
    ...(partes.length > 1 ? { nota: notaDePartes(lang, partes.length, r?.sinOtras === true) } : {}),
    archivo,
    corto: false,
  };
}

/** Compartir un evento: la foto (o una por parte) y el mensaje con quién ganó qué. */
export async function compartirEvento(titulo: string, sorteos: SorteoDelEvento[], lang: Lang = getLang(), logo?: Logo | null): Promise<void> {
  if (!sorteos.length) return;
  abrirCompartir({ titulo: cad(lang, "histGrupoCompartir"), preparar: () => prepararEvento(titulo, sorteos, lang, { logo }), medir: { evento: true } }, lang);
}
