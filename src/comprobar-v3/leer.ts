import { groupsByLine } from "../protocol/v3/participaciones";
import type { Aviso, Falta, Parte, PremioRevisado, Problema, Revision, TandaRevisada, TipoDeFalta } from "../recibo-v3/tipos";
import type { ClaveV3, Decir } from "../i18n-v3/verificar";

/**
 * Pasa el resultado de la revisión a lo que se lee en la página, en palabras de todos los días. No decide el color ni quién ganó: eso
 * viene de `src/recibo-v3`. Sin red ni pantalla.
 *
 * En la página, un sorteo es lo que la especificación llama una tanda.
 */

export type EstadoDelVeredicto = "ok" | "partial" | "bad";

export interface Titular {
  readonly estado: EstadoDelVeredicto;
  readonly kicker: "ok" | "sigue" | "ojo" | "falta" | "viejo" | "mal";
  readonly titulo: ClaveV3;
  readonly detalle: readonly string[];
}

export interface ParaLeer {
  readonly revision: Revision;
  readonly lista: readonly string[];
  /** ¿Hay otro evento con la misma lista? `null` si no se pudo mirar. */
  readonly repetida: boolean | null;
  /** El evento tiene más días de los que los nodos guardan: ya no hay dónde mirar si otro usó la lista. No es una falla ni se arregla. */
  readonly tarde: boolean;
  /** La lista se usó en más eventos de los que se averiguan: volver a mirar da lo mismo. */
  readonly demasiados?: boolean;
  readonly decir: Decir;
  /** Una hora, en segundos, escrita para quien mira. */
  readonly hora: (segundos: bigint, conSegundos?: boolean) => string;
}

/** Lo que falta porque no se pudo mirar, y no porque el enlace no lo traiga: casi siempre es la conexión. */
const SIN_MIRAR: ReadonlySet<TipoDeFalta> = new Set(["codigo-sin-mirar", "sin-sobre", "sin-hora", "sin-historial", "firma-sin-mirar", "sin-resultado", "sin-firma"]);

const deLaLista = (problemas: readonly Problema[]): boolean => problemas.every((p) => p.paso === 4);
/** Un enlace que se compartió antes de que terminara la noche: lo que trae cuadra, y le faltan cosas que la red sí tiene. */
const quedoViejo = ({ problemas }: Revision): boolean => problemas.length > 0 && problemas.every((p) => p.tipo === "mas-tandas" || p.tipo === "ya-cerro");

/** El titular de un rojo, de lo más claro a lo más general. */
function porQueNoCuadra({ problemas, tandas, sinRehacer }: Revision, decir: Decir): { titulo: ClaveV3; detalle: string } {
  const son = (...tipos: Problema["tipo"][]): boolean => problemas.every((p) => tipos.includes(p.tipo));
  const hay = (...tipos: Problema["tipo"][]): boolean => problemas.some((p) => tipos.includes(p.tipo));
  if (hay("contrato-ajeno", "codigo-ajeno")) return { titulo: "ajenoT", detalle: decir("ajenoD") };
  // El enlace que se compartió en la mitad de la noche: no miente, quedó viejo.
  const [mas] = problemas;
  if (son("mas-tandas") && mas?.detalle) return { titulo: "siguioT", detalle: decir("siguioD", { n: mas.detalle, k: tandas.length + sinRehacer.length }) };
  if (son("ya-cerro")) return { titulo: "finalT", detalle: decir("finalD") };
  if (deLaLista(problemas)) return { titulo: "listaT", detalle: decir("listaD") };
  if (son("programa")) return { titulo: "premiosT", detalle: decir("premiosD") };
  if (son("firma")) return { titulo: "numeroT", detalle: decir("numeroD") };
  return { titulo: "malT", detalle: decir("malD") };
}

export function titularDe({ revision, repetida, tarde, demasiados, decir, hora }: ParaLeer): Titular {
  const { color, problemas, faltas, tandas, avisos } = revision;
  if (color === "rojo") {
    const { titulo, detalle } = porQueNoCuadra(revision, decir);
    const donde = [...new Set(problemas.flatMap((p) => (typeof p.parte === "number" ? [p.parte] : [])))];
    const [solo] = donde;
    // El que quedó viejo no trae nada malo: no se dice que algo no cuadra, se dice qué enlace pedir.
    return { estado: "bad", kicker: quedoViejo(revision) ? "viejo" : "mal", titulo, detalle: donde.length === 1 && solo !== undefined && !deLaLista(problemas) ? [detalle, decir("malDonde", { s: solo })] : [detalle] };
  }
  const son = (...tipos: TipoDeFalta[]): boolean => faltas.length > 0 && faltas.every((f) => tipos.includes(f.tipo));
  const hay = (tipo: TipoDeFalta): boolean => faltas.some((f) => f.tipo === tipo);
  const amarillo = (titulo: ClaveV3, detalle: string, kicker: Titular["kicker"] = "falta"): Titular => ({ estado: "partial", kicker, titulo, detalle: [detalle] });

  const espera = tandas.find((t) => faltas.some((f) => f.tipo === "esperando" && f.parte === t.tanda));
  if (espera && son("esperando", "sin-cierre")) return amarillo("esperandoT", decir("esperandoD", { s: espera.tanda, h: hora(espera.nace) }), "sigue");
  if (repetida && (color === "verde" || son("sin-cierre"))) return amarillo("otraT", decir("otraD"), "ojo");
  if (son("sin-cierre")) return avisos.some((a) => a.tipo === "sigue-abierto") ? amarillo("sigueT", decir("sigueD"), "sigue") : amarillo("sinCierreT", decir("sinCierreD"));
  if (faltas.some((f) => SIN_MIRAR.has(f.tipo)) || hay("sin-rehacer")) return amarillo("sinMirarT", decir("sinMirarD"));
  if (color === "amarillo") return amarillo("faltaT", decir("faltaD"));
  // Con la conexión cortada un verde taparía que la misma lista se usó en otro lado.
  if (repetida === null) return amarillo("sinBuscarT", decir(demasiados ? "otrosMuchos" : "sinBuscarD"));
  const dichos = avisos.filter((a) => a.tipo === "ausencia").length + new Set(avisos.flatMap((a) => (a.tipo === "retiro" ? [a.tanda] : []))).size;
  const deQuienOrganiza = dichos === 0 ? [] : [dichos === 1 ? decir("dicho1") : decir("dichoN", { n: dichos })];
  return { estado: "ok", kicker: "ok", titulo: "okT", detalle: [decir("okD"), ...(tarde ? [decir(revision.evento?.claveUnica ? "okTarde" : "okTardeComun")] : []), ...deQuienOrganiza] };
}

/** Una cantidad con su palabra: 1 sorteo, 3 sorteos. */
export const contar = (n: number, que: "sorteos" | "premios" | "personas" | "lineas", decir: Decir): string => decir(n === 1 ? `${que}1` : `${que}N`, { n });

/** De quién es cada línea. Con una lista larga la cuenta se nota, y se usa en cada sorteo y con cada letra que se busca. */
const gruposHechos = new WeakMap<readonly string[], readonly (string | null)[]>();
function gruposDe(lista: readonly string[]): readonly (string | null)[] {
  const hechos = gruposHechos.get(lista) ?? groupsByLine(lista);
  gruposHechos.set(lista, hechos);
  return hechos;
}

/** Cuántas personas hay en unas líneas: quien tiene varias participaciones cuenta una vez (§8.5). */
export function cuantasPersonas(lista: readonly string[], lineas = lista.length): number {
  const grupos = gruposDe(lista).slice(0, lineas);
  return new Set(grupos.filter((g) => g !== null)).size + grupos.filter((g) => g === null).length;
}

/**
 * Cuenta lo que se pudo rehacer, y nada de lo que solo dice el enlace. Vacío si no se rehízo ningún sorteo de los que trae, si de alguno
 * nadie de afuera confirma que pasó, o si nadie confirma el final que trae: ahí van cuántos sorteos hubo, y pudo haber más.
 */
export function resumenDe({ revision, lista, decir }: ParaLeer): string {
  const { tandas, sinRehacer, faltas } = revision;
  if (faltas.some((f) => f.parte === "cierre" && DE_LA_RED.has(f.tipo))) return "";
  if ((tandas.length === 0 && sinRehacer.length > 0) || !seSabeQueSeCerro(revision, tandas.length)) return "";
  const premios = tandas.reduce((n, t) => n + t.premios.length, 0);
  return decir("resumen", {
    sorteos: contar(tandas.length, "sorteos", decir),
    premios: contar(premios, "premios", decir),
    personas: contar(cuantasPersonas(lista, sinRehacer.length > 0 ? tandas[tandas.length - 1]?.lineas : lista.length), "personas", decir),
  });
}

/** Varias cosas en una frase: a, b y c. Si son muchas, las primeras y cuántas más. */
export function enFila(cosas: readonly string[], decir: Decir, tope = Infinity): string {
  const ve = cosas.length > tope ? [...cosas.slice(0, tope), decir("yMas", { n: cosas.length - tope })] : cosas;
  return ve.length < 2 ? (ve[0] ?? "") : `${ve.slice(0, -1).join(", ")} ${decir("y")} ${ve[ve.length - 1]}`;
}

/** De qué partes de la noche se habla: el comienzo, los sorteos 2 y 3 y el final. */
function partesEnFila(partes: readonly Parte[], decir: Decir): string {
  const sorteos = [...new Set(partes.filter((p): p is number => typeof p === "number"))].sort((a, b) => a - b);
  const cosas = [
    ...(partes.includes("apertura") ? [decir("parteApertura")] : []),
    ...(sorteos.length === 0 ? [] : [decir(sorteos.length === 1 ? "parteSorteo" : "parteSorteos", { n: enFila(sorteos.map(String), decir) })]),
    ...(partes.includes("cierre") ? [decir("parteCierre")] : []),
  ];
  return enFila(cosas, decir);
}

/** Lo que cuenta cada titular con sus palabras: no se repite abajo como algo que falló. */
const YA_DICHO: Partial<Record<ClaveV3, readonly TipoDeFalta[]>> = { esperandoT: ["esperando", "sin-cierre"], sinCierreT: ["sin-cierre"] };

/** Lo que no se pudo comprobar, una frase por motivo. El final de una noche que sigue abierta no falta: todavía no pasó. */
export function loQueFalta(p: ParaLeer): string[] {
  const { revision, decir } = p;
  const sobra = [...(YA_DICHO[titularDe(p).titulo] ?? []), ...(revision.avisos.some((a) => a.tipo === "sigue-abierto") ? ["sin-cierre"] : [])];
  const porTipo = new Map<TipoDeFalta, Parte[]>();
  for (const { tipo, parte } of revision.faltas) if (!sobra.includes(tipo)) porTipo.set(tipo, [...(porTipo.get(tipo) ?? []), parte]);
  // La contracción va acá: ninguna de estas frases lleva el nombre de una persona.
  return [...porTipo].map(([tipo, partes]) => decir(`f-${tipo}`, { partes: partesEnFila(partes, decir) }).replace(/ de el /g, " del "));
}

/* ------------------------------------------------------ la tarjeta de un sorteo */

export interface Renglon {
  readonly texto: string;
  /** Es la palabra de quien organiza, y el renglón no lo dice solo: nadie más lo puede confirmar. */
  readonly loDijo: boolean;
}

export interface PremioALaVista {
  readonly nombre: string;
  /** Quién se lo lleva. `null` si quedó sin dueño. */
  readonly quien: string | null;
}

export interface TarjetaDeSorteo {
  readonly tanda: number;
  readonly estado: EstadoDelVeredicto;
  /** Lo mismo que dice el color, escrito. */
  readonly rotulo: ClaveV3;
  readonly sellada: bigint | null;
  /** Vacío si no se muestra a nadie: `nota` dice por qué. */
  readonly premios: readonly PremioALaVista[];
  /** El nombre de todos, del primer puesto al último, si el sorteo era para eso. Ahí no hay premios que mostrar. */
  readonly orden: readonly string[] | null;
  readonly nota: string | null;
  readonly renglones: readonly Renglon[];
  readonly pasos: readonly string[];
  readonly ronda: bigint | null;
}

export const DE_LA_RED: ReadonlySet<TipoDeFalta> = new Set(["sin-historial", "sin-sobre", "sin-hora", "por-dentro", "sin-rehacer"]);
/** Nadie de afuera confirma el sello de esa tanda, o uno de los de antes. */
const sinConfirmar = (faltas: readonly Falta[], tanda: number): boolean =>
  faltas.some(({ tipo, parte }) => DE_LA_RED.has(tipo) && parte !== "cierre" && (typeof parte !== "number" || parte <= tanda));

/**
 * ¿Alguien de afuera del enlace confirma que la lista de este sorteo se cerró? Sin eso, la hora, los pasos y quién entró son lo que quiso
 * escribir quien armó el enlace. Cuentan también la apertura y los sellos de antes, porque de ellos sale quién podía salir.
 */
export const seSabeQueSeCerro = ({ color, faltas }: Revision, tanda: number): boolean => color !== "rojo" && !sinConfirmar(faltas, tanda);

/** ¿La lista entera del enlace es la que se cerró? Las líneas de un sorteo que no se rehízo no las comprobó nadie. */
export const esLaQueSeCerro = (revision: Revision): boolean =>
  revision.tandas.length > 0 && revision.sinRehacer.length === 0 && seSabeQueSeCerro(revision, revision.tandas.length);

/**
 * ¿Se puede decir quién ganó este sorteo? Con un rojo, a nadie: una captura de esa tarjeta sería igual a la de un sorteo de verdad. En
 * amarillo, solo si alguien de afuera del enlace confirma su sello y el que lo decide todo antes y después: si no, un enlace inventado
 * con la conexión cortada mostraría al ganador que quiso quien lo armó.
 */
export function seSabeQuienGano({ color, faltas, tandas, sinRehacer }: Revision, tanda: number): boolean {
  if (color === "rojo") return false;
  const ultima = tandas.length + sinRehacer.length;
  const pesa = ({ tipo, parte }: Falta): boolean => {
    if (tipo === "firma-sin-mirar" || tipo === "sin-firma") return typeof parte !== "number" || parte <= tanda;
    if (!DE_LA_RED.has(tipo)) return false;
    // El sello que sigue trae las ausencias de este, y el cierre, las del último.
    return typeof parte !== "number" ? parte !== "cierre" || tanda === ultima : parte <= tanda + 1;
  };
  return !faltas.some(pesa);
}

const COLOR: { readonly [c in TandaRevisada["color"]]: EstadoDelVeredicto } = { verde: "ok", amarillo: "partial", rojo: "bad" };

/**
 * Un amarillo puede ser que falte algo, que el número no haya salido, que el evento siga abierto, o una nota de quien organizó en un
 * sorteo que está comprobado. No es lo mismo, y el rótulo lo dice.
 */
function rotuloDe(revision: Revision, t: TandaRevisada): ClaveV3 {
  if (quedoViejo(revision)) return "cViejo";
  if (t.color !== "amarillo") return t.color === "verde" ? "cOk" : "cMal";
  if (!seSabeQuienGano(revision, t.tanda)) return "cFalta";
  if (t.elegidas === null) return "cEspera";
  const suyas = revision.faltas.filter((f) => f.parte === null || f.parte === t.tanda);
  if (suyas.length > 0) return "cFalta";
  return t.definitiva ? "cNota" : "cCambia";
}

/** El nombre de una línea sin la marca de cuántas participaciones tiene esa persona. */
function nombresDe(lista: readonly string[]): (linea: number) => string {
  const grupos = gruposDe(lista);
  return (linea) => grupos[linea] ?? lista[linea] ?? "";
}

export function tarjetasDe(p: ParaLeer): TarjetaDeSorteo[] {
  const { revision, lista, decir, hora } = p;
  const nombre = nombresDe(lista);
  const hechas = revision.tandas.map((t): TarjetaDeSorteo => {
    const seSabe = seSabeQuienGano(revision, t.tanda);
    const seCerro = seSabeQueSeCerro(revision, t.tanda);
    const conNombres = seSabe && t.elegidas !== null;
    const delPremio = (i: number): string => t.premios[i]?.nombre ?? decir("sinNombre", { n: i + 1 });
    const rotulo = rotuloDe(revision, t);
    const deLaTanda = revision.avisos.filter((a) => "tanda" in a && a.tanda === t.tanda);
    return {
      tanda: t.tanda,
      // Con una nota de quien organizó el sorteo está comprobado igual: lo que va en naranja es el renglón.
      estado: rotulo === "cNota" ? "ok" : rotulo === "cViejo" ? "partial" : COLOR[t.color],
      rotulo,
      sellada: seCerro || (rotulo === "cViejo" && !sinConfirmar(revision.faltas, t.tanda)) ? t.sellada : null,
      orden: (conNombres && t.ordenCompleto?.map(nombre)) || null,
      premios: !conNombres || t.ordenCompleto
        ? []
        : t.premios.map((x: PremioRevisado, i) => ({ nombre: delPremio(i), quien: x.linea === null ? null : nombre(x.linea) })),
      nota: seSabe && t.elegidas === null ? decir("saleALas", { h: hora(t.nace) }) : !conNombres ? decir(rotulo === "cViejo" ? "pediElUltimo" : "sinMostrar") : !t.definitiva && revision.color === "amarillo" ? decir("puedeCambiar") : null,
      renglones: seSabe ? [...lasQueSaco(deLaTanda, nombre, decir), ...deLaTanda.flatMap((a) => renglonDe(a, { nombre, delPremio, decir }))] : [],
      pasos: !seCerro ? [] : pasosDe(t, conNombres, p, nombre),
      ronda: t.ronda,
    };
  });
  // Está mal si el problema es del evento entero, o si cortó la noche en ese sorteo o en uno de antes. El que solo no se pudo leer no se
  // acusa por lo que le pasa a otro, ni en un enlace que quedó viejo.
  const { sinRehacer } = revision;
  const alcanza = (parte: Parte, tanda: number): boolean => parte === null || parte === "apertura" || (typeof parte === "number" && sinRehacer.includes(parte) && parte <= tanda);
  const sin = sinRehacer.map((tanda): TarjetaDeSorteo => {
    const mal = !quedoViejo(revision) && revision.problemas.some((x) => alcanza(x.parte, tanda));
    return {
      tanda,
      estado: mal ? "bad" : "partial",
      rotulo: mal ? "cMal" : "cFalta",
      sellada: null,
      premios: [],
      orden: null,
      nota: decir("sinMostrar"),
      renglones: [],
      pasos: [],
      ronda: null,
    };
  });
  return [...hechas, ...sin];
}

function pasosDe(t: TandaRevisada, conNombres: boolean, { lista, decir, hora }: ParaLeer, nombre: (linea: number) => string): string[] {
  const personas = contar(cuantasPersonas(lista, t.lineas), "personas", decir);
  const pasos = [decir(t.entraban === t.lineas ? "paso1Todos" : "paso1", { h: hora(t.sellada, true), personas, n: t.entraban })];
  if (t.elegidas === null) return pasos;
  pasos.push(decir("paso2", { h: hora(t.nace, true), s: String(t.nace - t.sellada) }));
  if (conNombres) pasos.push(decir("paso3", { quienes: enFila(t.elegidas.map(nombre), decir, 12) }));
  return pasos;
}

/** Las personas que quien organiza sacó antes de un sorteo, todas en un renglón. */
function lasQueSaco(avisos: readonly Aviso[], nombre: (linea: number) => string, decir: Decir): Renglon[] {
  const quienes = [...new Set(avisos.flatMap((a) => (a.tipo === "retiro" ? [nombre(a.linea)] : [])))];
  return quienes.length === 0 ? [] : [{ texto: decir("retiro", { quienes: enFila(quienes, decir, 5) }), loDijo: false }];
}

function renglonDe(a: Aviso, { nombre, delPremio, decir }: { nombre: (linea: number) => string; delPremio: (i: number) => string; decir: Decir }): Renglon[] {
  const dicho = (texto: string): Renglon[] => [{ texto, loDijo: true }];
  const visto = (texto: string): Renglon[] => [{ texto, loDijo: false }];
  switch (a.tipo) {
    case "ausencia": {
      // Una sola frase para las dos: si es otra línea de alguien que no estaba, tampoco es que faltó otra persona.
      const [con, sin]: [ClaveV3, ClaveV3] = a.motivo === "otro-premio" ? ["yaTenia", "yaTeniaNadie"] : ["noEstaba", "noEstabaNadie"];
      return dicho(a.para === null ? decir(sin, { a: nombre(a.linea) }) : decir(con, { a: nombre(a.linea), b: nombre(a.para) }));
    }
    case "ya-tenia-otro":
      return visto(a.para === null ? decir("yaTeniaNadie", { a: nombre(a.linea) }) : decir("yaTenia", { a: nombre(a.linea), b: nombre(a.para) }));
    case "falta-anotar":
      return visto(a.para === null ? decir("faltaAnotarNadie", { a: nombre(a.linea) }) : decir("faltaAnotar", { a: nombre(a.linea), b: nombre(a.para) }));
    case "otra-vuelta":
      return visto(decir("otraVuelta"));
    case "premio-con-dueno":
      return visto(decir("conDueno", { p: delPremio(a.premio) }));
    case "premio-muchas-veces":
      return visto(decir("muchasVeces", { p: delPremio(a.premio) }));
    case "premio-con-otro-nombre":
      return visto(decir("otroNombre", { p: delPremio(a.premio) }));
    case "premio-sin-numero":
      return visto(decir("sinNumero", { p: delPremio(a.premio) }));
    default:
      return [];
  }
}

/** Los renglones que son del evento entero y no de un sorteo. */
export function renglonesDelEvento({ revision, decir }: ParaLeer, cierreHallado: boolean, otraApertura: boolean): string[] {
  if (revision.color === "rojo") return [];
  const sala = revision.evento?.sala;
  const deLaRevision = revision.avisos.flatMap((a) => {
    if (a.tipo === "sala-sin-probar") return [decir("salaSinProbar", { n: String(sala ?? "") })];
    if (a.tipo === "grupo-grande") return [decir("grupoGrande", { a: a.persona, n: a.lineas })];
    return a.tipo === "campo-de-mas" ? [decir("campoDeMas")] : [];
  });
  const otra = otraApertura || revision.avisos.some((a) => a.tipo === "otra-apertura");
  return [...(cierreHallado ? [decir("cierreHallado")] : []), ...deLaRevision, ...(otra ? [decir("otraApertura")] : [])];
}

/** Lo que un verde no prueba. Lo que la página sí miró no se repite como si faltara. */
export const limitesDe = ({ revision, decir }: ParaLeer): string[] => revision.limites.map((l) => decir(`l-${l}`));

/* ------------------------------------------------------------------ buscarse */

/** Hasta cuántas personas se contestan. Con más, se pide escribir un poco más. */
const PERSONAS_A_LA_VEZ = 5;

/** Qué le pasó a cada persona que coincide. `lineas` son las que encontró la búsqueda, desde cero. */
export function dondeEntro(lineas: readonly number[], { revision, lista, decir }: ParaLeer): string[] {
  const nombre = nombresDe(lista);
  // Quien tiene varias participaciones es una sola respuesta, con todas sus líneas.
  const personas = new Map<string, number[]>();
  for (const l of lineas) personas.set(nombre(l), [...(personas.get(nombre(l)) ?? []), l]);
  if (personas.size > PERSONAS_A_LA_VEZ) return [decir("buscaMuchos", { n: personas.size })];
  return [...personas].map(([a, suyas]) => {
    // Con una lista que no es la que se cerró, o sin nadie de afuera que lo confirme, lo único cierto es que está en el enlace.
    const cerradas = revision.tandas.filter((t) => seSabeQueSeCerro(revision, t.tanda));
    if (cerradas.length === 0) return decir("estaEnLaLista", { a, p: (suyas[0] ?? 0) + 1 });
    const entro = cerradas.filter((t) => suyas.some((l) => l < t.lineas && !t.afuera.includes(l))).map((t) => t.tanda);
    // Pudo llegar para un sorteo que no se pudo comprobar.
    if (entro.length === 0) return decir(cerradas.length === revision.tandas.length + revision.sinRehacer.length ? "noEntro" : "noSeSabe", { a });
    const frases = [decir("entroEn", { a, partes: partesEnFila(entro, decir) })];
    const seSabe = revision.tandas.filter((t) => seSabeQuienGano(revision, t.tanda) && t.elegidas !== null);
    for (const t of seSabe) {
      if (t.ordenCompleto) {
        const puestos = t.ordenCompleto.flatMap((linea, i) => (suyas.includes(linea) ? [String(i + 1)] : []));
        if (puestos.length > 0) frases.push(decir("puesto", { p: enFila(puestos, decir), s: t.tanda }));
        continue;
      }
      const premio = t.premios.findIndex((x) => x.linea !== null && suyas.includes(x.linea));
      if (premio >= 0) frases.push(decir("gano", { premio: t.premios[premio]?.nombre ?? decir("sinNombre", { n: premio + 1 }), s: t.tanda }), ...(t.definitiva ? [] : [decir("puedeCambiar")]));
      else if (t.premios.some((x) => suyas.includes(x.salio))) frases.push(decir("ganoYPaso", { s: t.tanda }));
    }
    // Que no se llevó nada se afirma recién con la noche entera y terminada: antes, un premio le puede pasar por una ausencia, y puede
    // haber otro sorteo. La última tanda es definitiva solo con el cierre.
    if (frases.length === 1 && seSabe.length === revision.tandas.length && revision.sinRehacer.length === 0) frases.push(decir(revision.tandas.every((t) => t.definitiva) ? "noGano" : "porAhoraNo"));
    return frases.join(" ");
  });
}
