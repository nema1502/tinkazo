import { getLang, textos, type Lang } from "../idioma";
import { acortar, ponerLogoDeRuta, rutaDe } from "../enlace-corto";
import { amigoMessage, lineaDeMiFoto, mensajeDeEvento, mensajeDeSorteo, mensajeParaQuienGano, premioConArticulo, type SorteoDelMensaje } from "../modos/mensajes";
import { isSecretSanta } from "../modos/amigo";
import { isTurnOrder, ordenSinComprobante } from "../modos/turnos";
import type { Logo } from "../logo";
import { decodeProof, type Proof } from "../protocol/proof";
import { noDiceEstarGuardado } from "../sin-guardar";
import { EVENTO_PRESUPUESTO_CARACTERES, encodeEvento, eventoUrl, otrasPartesDe, partirEvento, type SorteoDelEvento } from "../protocol/evento";
import type { SorteoDeOtraParte } from "../protocol/noche";
import { nocheALaVista } from "../noche-bandera";
import { esLineaDePersona } from "../campana/forma-persona";
import { etiquetaDe, nombreDeLaLinea, paraMostrar } from "../equipos/etiquetas";
import { ES_CUENTA } from "../equipos/modelo";
import { nombresBreves } from "../foto/nombres";
import { A_LA_VISTA, type Fila } from "../foto/resultado";
import { type DatosDeFoto, type Empresa, fotoParaBajar, fotoParaHistoria, fotoParaMandar, premiosTarde, traerDibujos } from "./foto";
import { cadaUnoConLoSuyo, premioDeCadaUno } from "./cada-uno-con-lo-suyo";
import { lugaresDeMeta, premioDeLugarEn } from "./lugares-de-meta";
import { premiosEnLaFoto } from "./orden-de-premios";
import { repartir } from "../suplentes";
import { copiarYa } from "./copiar-texto";
import { esCelular, mandarTexto, type Mandado } from "./mandar";
import { abrirPantallaDeCompartir, PLAZO_DEL_VIDEO, type Canal, type Paquete, type ParaCompartir } from "./pantalla-compartir";
import { bajarElVideo, type ModuloDelVideo } from "./video/puerta";
import { withRepeatCounts } from "./repeated-names";
import type { CampanaEnLaFoto } from "./campana-en-la-foto";
import { type ConOrden, enOrdenDeSalida } from "./agrupar";
import { contar, refDe } from "../contar";
import { contar as contarPersonas, nombreDePersona, seCuentaPorPersona } from "../participaciones";
import { modesFlagOn, requestedMode } from "../modos/bandera";
import { hayModoOficial } from "../stellar/config";
import { cuantosDePrueba, deLosDosModos, eventoEsDePrueba } from "../evento-modo";
import type { Ref } from "../../workers/enlaces/src/conteo";
import { nombresActivo } from "../nombre/bandera";
import type { NombreDelEvento } from "../nombre/en-compartir";

/**
 * Lo que se comparte de un sorteo o de un evento: su mensaje (`modos/mensajes.ts`) y sus fotos, para la pantalla de compartir
 * (`pantalla-compartir.ts`).
 *
 * Al abrirse, intenta el enlace corto (`enlace-corto.ts`): el mensaje y el QR de la foto lo usan si sale, y el enlace largo si no.
 * Nunca frena compartir: si el servicio no contesta en unos segundos, sigue con el largo, y ahí la foto va sin QR, porque no se
 * leería. Un evento va entero en un solo enlace corto. Si no sale, en las partes de siempre, cada una con su enlace largo en el
 * mensaje. La foto es una sola en los dos casos.
 *
 * El mensaje invita a verlo y va solo, con su enlace: la foto dice quién ganó, y eso se descubre en el show (`soloEnlace`). Queda a la
 * vista de quien organiza, para bajarla o para la historia. Viajan con su mensaje la de un orden de turnos, que es para usarla, y la que
 * manda quien ganó desde su celular, que es la suya (`miFoto`).
 *
 * Son dos fotos con los mismos datos (`foto.ts`): la que se baja, sin QR, porque termina donde la ve cualquiera y el enlace abre la
 * lista entera, y la vertical para historias, también sin QR. La de un orden de turnos que va con el mensaje lleva el QR.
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

/** "Ana, Beto y Carla" / "Ana, Beto and Carla": con las mismas comas que el mensaje (`modos/mensajes.ts`), que se lee al lado. */
function lista(lang: Lang, nombres: string[]): string {
  return new Intl.ListFormat(lang === "es" ? "es" : "en-GB", { type: "conjunction" }).format(nombres);
}

/**
 * Hasta cuántas personas se nombran en el renglón de un sorteo de un evento: dos se leen sin coma (Ana y Beto). Con más, dice
 * cuántas ganaron.
 */
const NOMBRES_EN_UN_SORTEO_DEL_EVENTO = 2;
/** A cuántas personas de un mismo sorteo se dibuja en la foto de un evento: con uno de diez, que se vean también los demás. */
const DIBUJADOS_POR_SORTEO = 3;

/**
 * Un mensaje con su enlace y sin foto: la del sorteo lleva los nombres. En el celular abre el menú de compartir. En la compu abre WhatsApp con
 * el mensaje escrito, y además queda copiado para pegarlo en cualquier otro lado. Va adentro del toque, sin esperar nada antes: por eso se
 * copia primero, que con WhatsApp delante el navegador ya no deja.
 */
export async function mandarUnMensaje(mensaje: string): Promise<{ como: Mandado; copiado: boolean }> {
  const copiado = !esCelular() && copiarYa(mensaje), como = await mandarTexto(mensaje);
  return { como: como ?? (copiado ? "copy" : null), copiado: copiado || como === "copy" };
}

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
  /** La lista entera en su orden, con cada nombre como se muestra: de ahí salen los personajes de la foto. */
  gente?: readonly string[];
  /** Los lugares, desde cero, de quienes no estaban: su premio se sorteó de nuevo, así que no llevan tarjeta. */
  ausentes?: readonly number[];
}

/**
 * Si el sorteo del evento es un orden de turnos, cuántas personas hay en el
 * orden; si no, null. En un orden de turnos salen tantas personas como hay en
 * la lista (`isTurnOrder`). La usan el mensaje y la foto del evento, para que
 * digan lo mismo.
 */
function personasDelOrden(s: { prize?: string; ganadores: readonly string[]; names?: readonly string[] }): number | null {
  const total = s.names?.length ?? 0, premio = s.prize?.trim() ?? "";
  // Un Amigo secreto también: sus nombres en orden son quién le regala a quién.
  return isTurnOrder(total, s.ganadores.length, premio) || isSecretSanta(total, s.ganadores.length, premio) ? total : null;
}

/**
 * El sorteo de un evento solo con quienes ganaron, para la foto y el video: los suplentes los dice el texto sellado, como en un sorteo solo.
 * El enlace los lleva a todos, porque su página rehace cada lugar. Un orden de turnos o un Amigo secreto quedan enteros.
 */
const soloQuienesGanaron = (s: SorteoDelEvento): SorteoDelEvento => {
  const { ganan, suplentes } = repartir(s.prize ?? "", s.ganadores.map((_, i) => i));
  return suplentes.length && personasDelOrden(s) === null ? { ...s, ganadores: ganan.map((i) => s.ganadores[i] ?? "") } : s;
};

/** Cuántas personas hay en la lista de un sorteo del evento, sin contar dos veces a quien tiene varias participaciones. */
const cuantasSon = (s: SorteoDelEvento): number => contarPersonas(s.names, sonParticipaciones(s.names)).personas;

/** Si el evento lleva la marca de Prueba: solo con el modo Oficial a la vista (sin él, todo es de Prueba y no hay qué distinguir). */
const marcaDePrueba = (sorteos: readonly { net?: string | undefined }[]): boolean => hayModoOficial && eventoEsDePrueba(sorteos);

/** Cuántos de estos sorteos no quedaron guardados. */
const cuantosSinGuardar = (sorteos: readonly SorteoDelEvento[]): number => sorteos.filter(noDiceEstarGuardado).length;

/* --------------------------------------------------------------------- la foto */

/** "16 dic 2026" / "Dec 16, 2026". Con el año: una foto reenviada dentro de un mes tiene que decir de cuándo es. */
function fechaCorta(lang: Lang, segundos?: number): string {
  if (!segundos) return "";
  const en = (o: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat(lang === "es" ? "es" : "en-US", o).format(new Date(segundos * 1000));
  if (lang === "en") return en({ day: "numeric", month: "short", year: "numeric" });
  // Tres letras siempre: hay navegadores que escriben "sept" o "dic.".
  return `${en({ day: "numeric" })} ${en({ month: "long" }).slice(0, 3)} ${en({ year: "numeric" })}`;
}

/** En inglés, un premio que empieza con un artículo o un número entra en la frase: Won a backpack. */
const conArticuloEnIngles = (premio: string): string => (/^(?:an?|the|one|two|three|\d+)\s/i.test(premio) ? premio.charAt(0).toLowerCase() + premio.slice(1) : premio);

/** "Ganó una mochila" / "Won a backpack". Un premio que no empieza con un artículo o un número va como se escribió, para no romper una marca. */
const ganoSuPremio = (lang: Lang, premio: string): string =>
  rellenar(cad(lang, "fotoGanoPremio"), { premio: lang === "es" ? (premioConArticulo(premio) ?? premio) : conArticuloEnIngles(premio) });

/** Si el premio son dólares digitales: la noche de la foto es un cielo con estrellas. */
const esPlataDigital = (premio: string): boolean => /\busdc\b|d[oó]lares digitales|digital dollars/i.test(premio);

/** De qué texto sale el dibujo del premio: los dólares digitales son siempre la misma moneda, se los nombre como se los nombre. */
const paraDibujar = (premio: string): string => (esPlataDigital(premio) ? "USDC" : premio);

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
 * La lista tal como se leyó en el juego, de donde sale quién es cada uno en la foto. En una campaña de personas lo sellado son líneas y con
 * equipos son cuentas, y se vio a cada quien con su nombre: si esta pestaña los conoce, va con ellos, igual que su tarjeta en Mis sorteos.
 * Con varias participaciones (`porPersona`), cada una es la persona, sin su número: nadie está dos veces en el público.
 */
function comoSeLeyo(names: readonly string[], porPersona: boolean): readonly string[] {
  if (porPersona) return names.map(nombreDePersona);
  return names.some((l) => nombreDeLaLinea(l) !== undefined) ? paraMostrar(names) : names;
}

/** Si la lista de un sorteo del evento se lee por persona, con la regla de todos (`seCuentaPorPersona`). */
const sonParticipaciones = (names: readonly string[]): boolean => seCuentaPorPersona(names, requestedMode() === "varias" || modesFlagOn());

/** La persona de una fila, para dibujarla: con su premio, si ganó algo, y la lista de donde sale su personaje. */
const dibujada = (fila: Fila, nombre: string, premio: string, gente?: readonly string[]): Fila => ({ ...fila, quienes: [{ nombre: etiquetaDe(nombre), ...(premio ? { premio: paraDibujar(premio) } : {}), ...(gente ? { gente } : {}) }] });

/**
 * Quién ganó y qué se lleva cada uno:
 *
 * - una persona: el premio en la frase, Ganó una mochila. Si el sorteo tenía un premio por lugar, los suyos;
 * - varias con un premio distinto por lugar: el de cada una con su nombre;
 * - varias con el mismo premio en cada lugar: una vez, para cada uno;
 * - varias y un solo texto que no dice de quién es: los nombres con su número de lugar y el texto como se escribió. En el sorteo de
 *   una empresa sí se sabe: todos los premios son iguales.
 */
function quienYQue(lang: Lang, d: DatosSorteo, juntar: boolean): Pick<DatosDeFoto, "filas" | "premio" | "numeradas"> {
  const personas = juntar ? [...new Set(d.ganadores)] : d.ganadores;
  const conDibujo = (filas: Fila[], suyo: (i: number) => string, de: readonly string[] = personas): Fila[] => filas.map((fila, i) => dibujada(fila, de[i] ?? fila.nombre, suyo(i), d.gente));
  const filas = filasDe(lang, d.ganadores, juntar, !d.equipos);
  const lugares = lugaresDeMeta(d.premio);
  const deLugar = lugares ? d.ganadores.map((_, i) => premioDeLugarEn(d.premio, i + 1) ?? "") : null;
  if (filas.length === 1) {
    const suyos = deLugar ? [...new Set(deLugar.filter(Boolean))] : [d.premio];
    return { filas: conDibujo(filas, () => suyos[0] ?? ""), premio: deLugar ? premiosALaVista(lang, suyos) : d.premio };
  }
  if (!d.premio) return { filas: conDibujo(filas, () => "") };
  if (!deLugar) {
    if (d.empresa) return { filas: conDibujo(filas, () => d.premio), premio: paraCadaUno(lang, d.premio) };
    return { filas: conDibujo(filasDe(lang, d.ganadores, false, !d.equipos), () => d.premio, d.ganadores), premio: d.premio, numeradas: true };
  }
  const [primero = ""] = deLugar;
  if (primero && deLugar.every((p) => p === primero)) return { filas: conDibujo(filas, () => primero), premio: paraCadaUno(lang, primero) };
  const deCada = personas.map((nombre, i) => (juntar ? deLugar.filter((p, k) => p && d.ganadores[k] === nombre) : [deLugar[i] ?? ""].filter(Boolean)));
  return {
    filas: conDibujo(filas, (i) => deCada[i]?.[0] ?? "").map((fila, i) => {
      const premio = premiosALaVista(lang, deCada[i] ?? []);
      return premio ? { ...fila, premio } : fila;
    }),
  };
}

/** Lo que va en la foto de un sorteo. */
export function fotoDeSorteo(lang: Lang, d: DatosSorteo): DatosDeFoto {
  // Los nombres ya llegan sin la marca de la línea sellada cuando la lista se lee por persona (`DatosSorteo.ganadores`).
  const personas = d.personas ?? d.total, evento = d.empresa ? "" : (d.evento ?? "").trim().replace(/\s+/g, " ");
  const comun = {
    mas: cad(lang, "fotoMas"),
    fecha: fechaCorta(lang, d.fecha),
    ...(evento ? { evento } : {}),
    ...(d.sinSello ? { etiqueta: cad(lang, "fotoSinSello") } : d.red === "testnet" ? { etiqueta: cad(lang, "fotoPrueba") } : {}),
    ...(d.empresa ? { empresa: d.empresa } : d.logo ? { logo: d.logo } : {}),
    idioma: lang,
  };
  if (isSecretSanta(d.total, d.ganadores.length, d.premio)) {
    // El orden en que salieron es quién le regala a quién: van por abecedario, sin número, y la foto no lo cuenta.
    const nombres = [...new Set(d.ganadores)].sort((a, b) => a.localeCompare(b, "es"));
    return {
      ...comun,
      titulo: d.premio.normalize("NFKC").trim().replace(/\s+/g, " "),
      filas: filasDe(lang, nombres, false, true).map((fila, i) => dibujada(fila, nombres[i] ?? "", cad(lang, "amigoPrize"), d.gente)),
      enCrema: true,
      entre: rellenar(cad(lang, "evPersonas"), { n: personas }),
    };
  }
  if (isTurnOrder(d.total, d.ganadores.length, d.premio)) {
    return {
      ...comun,
      // El nombre que le puso quien organiza, si es más que la palabra Turnos: ya empieza con ella.
      titulo: /^\s*(?:turnos|turns)\s*$/i.test(d.premio) ? cad(lang, "turnsOption") : d.premio.trim(),
      // Cada turno es su renglón, también si una persona tiene varios.
      filas: filasDe(lang, d.ganadores, false, !d.equipos).map((fila, i) => dibujada(fila, d.ganadores[i] ?? "", "", d.gente)),
      numeradas: true,
      turnos: true,
      enCrema: true,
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
  const titulo = veces > 1 ? rellenar(cad(lang, veces === 2 ? "fotoGanoDos" : "fotoGanoVeces"), { n: veces }) : cad(lang, cuantos > 1 ? "imgGanaron" : "imgGano");
  const [suya] = quien.filas;
  return {
    ...comun,
    ...quien,
    ...(veces > 1 && suya ? { filas: filasDe(lang, d.ganadores.slice(0, 1), false, false).map((fila) => ({ ...suya, ...fila })) } : {}),
    titulo,
    ...(cuantos === 1 && quien.premio ? { frase: veces > 1 ? `${titulo}: ${quien.premio}` : ganoSuPremio(lang, quien.premio) } : {}),
    ...(d.gente ? { gente: d.gente } : {}),
    ...(esPlataDigital(d.premio) ? { cielo: true } : {}),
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
 * De un sorteo que no quedó guardado no se nombra a nadie, como en la página del evento: dice entre cuántas personas fue, con la etiqueta Sin
 * guardar adelante de su premio. Si ninguno quedó guardado, arriba de todo dice que no se puede comprobar. Con De prueba (`prueba`), si el
 * evento junta los dos modos, la etiqueta la lleva cada sorteo de Prueba y no el rótulo.
 *
 * Un sorteo con una o dos personas las nombra. Con más dice cuántas fueron, debajo de Ganaron: una ristra de nombres con comas no
 * se lee en chiquito, y achica a todos los renglones. Los sorteos que no entran se cuentan al pie como sorteos: y 6 sorteos más.
 *
 * Con un premio distinto por lugar, cada persona tiene su renglón con lo suyo, en el orden en que salieron, mientras entren todos los
 * del evento: así se sabe quién ganó qué. Si no entran, un renglón por sorteo, y en el dibujo cada una igual levanta lo suyo.
 * Con hasta diez renglones, si se ven todos depende de los nombres y de la forma de la foto: lo sabe quien la arma, y por eso la foto
 * lleva también los de un renglón por sorteo (`porSorteo`, que sale de llamarla sin `cadaUna`).
 */
export function fotoDeEvento(lang: Lang, titulo: string, sorteos: SorteoDelEvento[], logo?: Logo | null, prueba = false, cadaUna = true): DatosDeFoto {
  const n = sorteos.length;
  const enOrden = enOrdenDeSalida(sorteos).map(soloQuienesGanaron);
  const ningunoGuardado = n > 0 && cuantosSinGuardar(sorteos) === n;
  const mezcla = prueba && deLosDosModos(sorteos);
  /** Cuántas personas hay, en un sorteo del que no se nombra a nadie. En los demás, null. */
  const sinNombrar = (s: SorteoDelEvento): number | null => personasDelOrden(s) ?? (noDiceEstarGuardado(s) ? cuantasSon(s) : null);
  const deTurnos = enOrden.map((s) => sinNombrar(s) !== null);
  // Ganó solo si hay un sorteo y salió una sola persona. Con alguno que no es un orden de turnos, Ganaron.
  const solo = n === 1 && !deTurnos[0] && new Set(enOrden[0]?.ganadores ?? []).size === 1;
  const rotulo = deTurnos.every(Boolean) ? "" : cad(lang, solo ? "imgGano" : "imgGanaron");
  const suyosDe = (s: SorteoDelEvento): ReturnType<typeof cadaUnoConLoSuyo> => (sinNombrar(s) === null ? cadaUnoConLoSuyo(s.prize ?? "", s.ganadores.length) : null);
  const entranTodos = cadaUna && enOrden.reduce((van, s) => van + (suyosDe(s)?.length ?? 1), 0) <= A_LA_VISTA;
  /** Quienes ganaron un sorteo, como se nombran: la persona, sin el número de su participación, si la lista se lee así. */
  const quienesDe = (s: SorteoDelEvento): string[] => (s.names && sonParticipaciones(s.names) ? s.ganadores.map(nombreDePersona) : [...s.ganadores]);
  // La forma breve sale de mirar a todos los del evento juntos: dos personas distintas nunca quedan escritas igual.
  const deTodos = enOrden.filter((s) => sinNombrar(s) === null).flatMap(quienesDe), cortos = nombresBreves(deTodos), brevesDe = new Map(deTodos.map((nombre, i) => [nombre, cortos[i] ?? nombre]));
  return {
    titulo,
    ...(rotulo ? { rotulo } : {}),
    ...(ningunoGuardado ? { etiqueta: cad(lang, "fotoSinSello") } : prueba && !mezcla ? { etiqueta: cad(lang, "fotoPrueba") } : {}),
    ...(logo ? { logo } : {}),
    filas: enOrden.flatMap((s) => {
      // Un orden de turnos no lista a nadie: dice cuántas personas hay, como el mensaje del evento. Uno sin guardar, tampoco.
      const personas = sinNombrar(s);
      const porPersona = !!(s.names && sonParticipaciones(s.names));
      const ganadores = quienesDe(s);
      const gente = s.names && comoSeLeyo(s.names, porPersona);
      // Con un premio por lugar, los nombres van en el mismo orden que los premios: leídos de a pares, a cada quien le toca el suyo.
      const suyos = suyosDe(s), comoSalen = suyos ? suyos.map(({ lugar }) => ganadores[lugar] ?? "") : ganadores;
      // Quien salió más de una vez va una sola vez, con su cuenta, como en el mensaje del evento.
      const mostrados = porPersona && personas === null ? withRepeatCounts(lang, comoSalen) : comoSalen;
      const cuantas = mostrados.length;
      // Y con alguien que ganó dos premios, los nombres y los premios ya no van de a pares: también se dice cuántas personas son.
      const muchas = personas === null && (cuantas > NOMBRES_EN_UN_SORTEO_DEL_EVENTO || (suyos !== null && cuantas > 1 && cuantas < comoSalen.length));
      // Debajo de Ganaron, cuántas personas: 10 personas.
      const cuantasPersonas = (k: number): string => rellenar(cad(lang, "evPersonas"), { n: k });
      const nombre = personas !== null ? cuantasPersonas(personas) : muchas ? cuantasPersonas(cuantas) : lista(lang, mostrados);
      const premio = premiosEnLaFoto(s.prize?.trim() ?? "", lang) || cad(lang, "histDraw");
      const etiqueta = noDiceEstarGuardado(s) && !ningunoGuardado ? { etiqueta: cad(lang, "fotoSinGuardar") } : mezcla && s.net === "testnet" ? { etiqueta: cad(lang, "fotoPrueba") } : {};
      if (entranTodos && suyos) return suyos.map(({ lugar, premio: suyo }) => {
        const nombre = ganadores[lugar] ?? "", breve = brevesDe.get(nombre) ?? nombre;
        // A cada persona se la dibuja una vez: si ganó dos premios, levanta el de su lugar más alto.
        const mayor = suyos.find((x) => x.lugar === ganadores.indexOf(nombre))?.premio ?? suyo;
        return { ...dibujada({ nombre, breves: breve === nombre ? [] : [breve] }, nombre, mayor, gente), premio: suyo, ...(mayor === suyo ? {} : { icono: paraDibujar(suyo) }), ...etiqueta };
      });
      // Si no entran enteros: el primer nombre y el primer apellido de cada uno, y si tampoco, cuántas ganaron.
      // Una sola persona va siempre con el nombre como se anotó.
      // Se dibuja a quien ganó. En un orden de turnos nadie ganó, y en un Amigo secreto el orden no se cuenta.
      const cosas = premioDeCadaUno(s.prize?.trim() || premio, ganadores.length);
      // Se dibuja a quienes tienen los primeros lugares, parados en el orden del renglón.
      const dibujados = new Set([...new Set(ganadores)].slice(0, DIBUJADOS_POR_SORTEO));
      // Si ninguno quedó guardado, saluda la gente de la lista: la foto no queda vacía, y no parece que alguien haya ganado.
      const saludan = ningunoGuardado && s === enOrden[0] && gente ? [...new Set(gente)].slice(0, DIBUJADOS_POR_SORTEO).map((n) => ({ nombre: etiquetaDe(n), gente })) : [];
      const quienes = personas !== null ? saludan : [...new Set(comoSalen)].filter((n) => dibujados.has(n)).map((n) => ({ nombre: etiquetaDe(n), premio: paraDibujar(cosas[ganadores.indexOf(n)] ?? premio), ...(gente ? { gente } : {}) }));
      // La forma breve es la del evento entero, como en un renglón por persona, y la cuenta de quien se repite queda.
      const cadaQuien = mostrados === comoSalen ? comoSalen : [...new Set(comoSalen)];
      const enBreve = mostrados.map((visto, i) => { const n = cadaQuien[i] ?? visto; return `${brevesDe.get(n) ?? n}${visto.slice(n.length)}`; });
      const breves = personas !== null || muchas || cuantas < 2 ? [] : [lista(lang, enBreve), cuantasPersonas(cuantas)];
      return {
        nombre,
        breves: breves.filter((b, i) => b !== nombre && breves.indexOf(b) === i),
        premio,
        ...(quienes.length ? { quienes } : {}),
        ...etiqueta,
      };
    }),
    ...(entranTodos && enOrden.some((s) => suyosDe(s)) ? { porSorteo: fotoDeEvento(lang, titulo, sorteos, null, prueba, false).filas } : {}),
    mas: cad(lang, "fotoEvMas"),
    masDeUno: cad(lang, "fotoEvMasUno"),
    idioma: lang,
    ...(deTurnos.every(Boolean) ? { enCrema: true } : {}),
    // Con un solo sorteo, su gente es el público. Con varios, no hay lugar.
    ...(solo && enOrden[0]?.names ? { gente: comoSeLeyo(enOrden[0].names, sonParticipaciones(enOrden[0].names)) } : {}),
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
  /** El mensaje va solo, sin la foto: la de un sorteo o un evento dice quién ganó. */
  soloEnlace?: true;
  /** No hay enlace y el mensaje solo no lleva a ningún lado: sin la foto no se manda nada. */
  soloFoto?: true;
  /** Si ese enlace se puede poner en un QR, en el video o en la foto que va con el mensaje: el de un sorteo sin sello, no. */
  conQr: boolean;
  /** Cuántos nombres de personas muestra la lista que abre el enlace. */
  nombres: number;
  /** El nombre de los archivos, sin la extensión. */
  archivo: string;
  /** Lo que hace falta para ponerle un nombre al enlace de un evento (`nombre/`), si lo creó este navegador. */
  nombre?: NombreDelEvento;
  /** Se está mandando el enlace: si el evento creció, su nombre pasa a abrir el de ahora. */
  alMandar?: () => void;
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

/** Lo que dice y lo que muestra la foto, para quien no la ve: quién ganó qué, cuándo, entre cuántos y si es de prueba, y el dibujo. */
export function altDeLaFoto(lang: Lang, f: DatosDeFoto): string {
  const vistas = f.filas.slice(0, A_LA_VISTA), resto = f.filas.length - vistas.length;
  const unoSolo = f.filas.length === 1, evento = f.rotulo ? [f.titulo] : f.evento ? [f.evento] : [];
  const nombres = vistas.map((x) => (x.premio && !f.frase ? `${x.nombre} (${x.premio})` : x.nombre));
  const gano = `${f.frase ?? f.rotulo ?? (resto ? (f.tituloDeMuchos ?? f.titulo) : f.titulo)}: ${nombres.join(", ")}${resto ? ` ${resto === 1 && f.masDeUno ? f.masDeUno : rellenar(f.mas, { n: resto })}` : ""}`;
  const m = [...(f.empresa ? [f.empresa.nombre] : []), ...evento, gano, ...(f.premio && !f.frase ? [f.premio] : []), [f.fecha, f.entre].filter(Boolean).join(", "), f.etiqueta ?? ""].filter(Boolean).join(". ");
  const conPremio = f.filas.some((x) => x.quienes?.some((q) => q.premio));
  return rellenar(cad(lang, conPremio ? (unoSolo ? "cmpFotoAltGana" : "cmpFotoAltGanan") : "cmpFotoAltSaluda"), { m });
}

/** Lo que se comparte, para la pantalla: su mensaje, su enlace y sus tres fotos. */
function aLaPantalla(l: Listo, lang: Lang): ParaCompartir {
  return {
    mensaje: l.mensaje,
    enlace: l.enlaces ?? l.enlace,
    archivo: l.archivo,
    nombres: l.nombres,
    ...(l.soloEnlace ? { soloEnlace: true } : {}),
    ...(l.soloFoto ? { soloFoto: true } : {}),
    qr: l.conQr ? l.enlace : "",
    ...(l.nombre ? { nombre: l.nombre, corto: l.enlace } : {}),
    ...(l.alMandar ? { alMandar: l.alMandar } : {}),
    alt: altDeLaFoto(lang, l.foto),
    // De a una, y cada una se entrega apenas está: Mandar no espera a las que no manda.
    fotos: () => {
      // La que no va con el mensaje es la que se baja: la misma a la vista y en la carpeta.
      const mandar = l.soloEnlace ? fotoParaBajar(l.foto) : fotoParaMandar(l.foto, l.conQr ? l.enlace : "");
      const bajar = l.soloEnlace ? mandar : mandar.then(() => fotoParaBajar(l.foto));
      return { mandar, bajar, historia: bajar.then(() => fotoParaHistoria(l.foto)) };
    },
    tarde: (lugar) => premiosTarde(l.foto, lugar),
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
  /** Los videos que se pueden pedir de este sorteo (#748), con el módulo ya bajado. */
  video?: (m: ModuloDelVideo) => VideosPosibles;
  /** Se abre directo en el video. */
  alAbrir?: "video";
  /** La manda quien ganó, desde su celular: su foto, con una línea suya. */
  miFoto?: true;
  alMostrar?: Paquete["alMostrar"];
}

type VideosPosibles = Parameters<ModuloDelVideo["paraLaPantalla"]>[0];
/** Foto o Video para la pantalla de compartir. Null si el video no va en este armado. */
const conVideo = (posibles: ((m: ModuloDelVideo) => VideosPosibles) | undefined, alAbrir?: "video"): Paquete["video"] => {
  const va = posibles ? (bajarElVideo()?.then((m) => m.paraLaPantalla(posibles(m))) ?? null) : null;
  // Tocaron Ver el video y no hay: se dice, y queda la foto. Esos textos ya bajaron con el botón.
  if (!va || !alAbrir) return va;
  // También si tarda: la foto sale igual, y el video que llega después no cambia la pantalla debajo del dedo.
  return Promise.race([va.catch(() => null), new Promise<null>((r) => setTimeout(r, PLAZO_DEL_VIDEO, null))]).then(async (montar) => {
    if (montar) return montar;
    const { tv } = await import("./video/textos");
    return (p) => {
      p.sinVideo();
      p.decir(tv("vaLaFoto"));
    };
  });
};

/** Lo que se comparte de un sorteo: intenta el enlace corto y, si no sale, usa el largo. */
export const prepararSorteo = async (d: DatosSorteo, lang: Lang = getLang(), op: OpcionesDelSorteo = {}): Promise<Listo> => (await armarSorteo(d, lang, op)).listo;

/** Lo mismo, con los datos de los que salió la foto: los del sorteo y encima los de su campaña, que trae el premio como se lee. */
async function armarSorteo(d: DatosSorteo, lang: Lang, op: OpcionesDelSorteo): Promise<{ listo: Listo; datos: DatosSorteo }> {
  // El logo va dentro del enlace corto, cifrado; el largo y el comprobante no lo llevan.
  // Sin logo también: uno que se quitó después de sellar no puede seguir viajando en el corto.
  ponerLogoDeRuta(rutaDe(d.enlace), d.logo);
  // Los personajes y las imágenes de los premios empiezan a bajar mientras se arma el enlace.
  void traerDibujos(fotoDeSorteo(lang, d));
  // Un orden de turnos sin sello no tiene enlace que acortar.
  const amigo = isSecretSanta(d.total, d.ganadores.length, d.premio);
  // El de un Amigo secreto abre el reparto entero: no va nunca, ni en el mensaje ni en la foto.
  const sinComprobante = amigo || ordenSinComprobante(d.total, d.ganadores.length, d.premio, !!d.sinSello);
  // En un orden de turnos la lista es lo que se quiere mandar: no hay nada que avisar.
  const deTurnos = isTurnOrder(d.total, d.ganadores.length, d.premio);
  const [c, campana, nombres] = await Promise.all([
    op.corto === false || sinComprobante ? null : acortar(d.enlace),
    op.campana?.().catch(() => null) ?? null,
    deTurnos || amigo ? 0 : nombresDelEnlace(d.enlace),
  ]);
  const enlace = sinComprobante ? "" : (c?.corto ?? d.enlace);
  const datos = { ...d, ...campana, enlace };
  // Sin el modo Oficial todo es de Prueba y no hay qué distinguir: como en el evento, las bases y la verificación, no se marca.
  if (!hayModoOficial) delete datos.red;
  const mensaje = op.miFoto ? lineaDeMiFoto(lang, datos) : amigo ? amigoMessage(lang, { prize: d.premio }) : mensajeDeSorteo(lang, datos);
  // Sin un enlace no hay nada para ver: lo que se manda es la foto.
  const que = deTurnos || amigo ? {} : enlace ? { soloEnlace: true as const } : { soloFoto: true as const };
  return { listo: { mensaje, foto: fotoDeSorteo(lang, datos), enlace, conQr: !d.sinSello && !amigo, ...que, nombres, archivo: archivoDe(d.numero, d.fecha) }, datos };
}

/**
 * Una tarjeta por lugar: la foto de cada quien, para bajarla o para su historia, y su invitación, con el mismo enlace del grupo. La foto no
 * va con el mensaje: dice que ganó y qué, y se enteraría en la notificación, sin ver el show. Solo si ganaron dos o más y lo sellado
 * dice qué le tocó a cada lugar: con una sola persona la foto del resultado ya es la suya, y de un premio escrito para todos no se sabe
 * qué se lleva cada una.
 */
function conTarjetas(sellado: string, grupo: Listo, d: DatosSorteo, lang: Lang): ParaCompartir {
  const pantalla = aLaPantalla(grupo, lang);
  if (!grupo.soloEnlace || new Set(d.ganadores).size < 2 || !lugaresDeMeta(sellado)) return pantalla;
  const premios = premioDeCadaUno(d.premio, d.ganadores.length), hechas = new Set<string>();
  pantalla.tarjetas = d.ganadores.flatMap((nombre, i) => {
    const premio = premios[i]?.trim();
    // Un lugar que quedó sin premio no tiene tarjeta, también si la campaña escribe el premio de otra forma. Quien no estaba, tampoco.
    if (!premio || !nombre || d.ausentes?.includes(i) || !premioDeLugarEn(sellado, i + 1)) return [];
    // Sin el número del lugar: con premios distintos se sella al revés de como salen, y la sala vio el otro.
    const rotulo = `${premio}, ${nombre}`;
    // El mismo premio con el mismo nombre es la misma tarjeta: va una vez.
    if (hechas.has(rotulo)) return [];
    hechas.add(rotulo);
    return [{
      rotulo,
      preparar: () => {
        const suyo = { ...d, ganadores: [nombre], premio };
        const foto = fotoDeSorteo(lang, suyo);
        // Conserva el personaje de quien ganó, sin dibujar al resto como público.
        delete foto.gente;
        return aLaPantalla({ ...grupo, mensaje: mensajeParaQuienGano(lang, suyo), foto, archivo: `${grupo.archivo}-${i + 1}` }, lang);
      },
    }];
  });
  return pantalla;
}

/** Compartir un sorteo con lo que ya se sabe de él. */
export function abrirSorteo(d: DatosSorteo, lang: Lang = getLang(), op: OpcionesDelSorteo = {}): void {
  abrirPantallaDeCompartir(
    {
      titulo: cad(lang, "cmpSorteo"),
      video: conVideo(op.video, op.alAbrir),
      ...(op.alAbrir ? { alAbrir: op.alAbrir } : {}),
      preparar: async () => {
        const { listo, datos } = await armarSorteo(d, lang, op);
        return conTarjetas(d.premio, listo, datos, lang);
      },
      alCompartir: (canal: Canal) => contar("share", { channel: canal }, d.ref),
      alMostrar: op.alMostrar,
    },
    lang,
  );
}

/**
 * Lo que se sabe de un sorteo por su comprobante: el número de personas, el premio,
 * la fecha, el número del sorteo y, si no dice estar guardado, que no quedó
 * guardado (el mensaje y la foto lo dicen, y no prometen que se pueda comprobar).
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
    gente: comoSeLeyo(comprobante.names, porPersona),
    ...(comprobante.sealedAt ? { fecha: comprobante.sealedAt } : {}),
    ...(comprobante.id ? { numero: comprobante.id } : {}),
    ...(comprobante.net ? { red: comprobante.net } : {}),
    ...(noDiceEstarGuardado(comprobante) ? { sinSello: true } : {}),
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

/** Desde Mis sorteos y la verificación: el comprobante trae el número de personas, el premio, la fecha y el número del sorteo. */
export async function compartirSorteo(enlace: string, ganadores: string[], lang: Lang = getLang(), logo?: Logo | null, op: { alAbrir?: "video" | undefined; evento?: string | undefined; empresa?: Empresa; ausentes?: readonly number[] | undefined } = {}): Promise<void> {
  const comprobante = await decodeProof(enlace.slice(enlace.indexOf("#")));
  const datos = datosDeComprobante(comprobante, enlace, ganadores);
  abrirSorteo({ ...datos, ...(logo ? { logo } : {}), ...(op.empresa ? { empresa: op.empresa } : {}), ...(op.ausentes ? { ausentes: op.ausentes } : {}) }, lang, {
    video: (m) => m.conLaMarca(m.videosDelComprobante(comprobante, ganadores, { evento: op.evento ?? "", ...comoSeLee(comprobante.names, modoVariasDelEnlace(enlace)) }), op.empresa ? op.empresa.logo && { t: op.empresa.logo.tipo, b: op.empresa.logo.datos } : logo),
    ...(op.alAbrir ? { alAbrir: op.alAbrir } : {}),
  });
}

/** Cómo se lee cada línea de una lista y cuántas personas son, con la regla de todos. */
function comoSeLee(names: readonly string[], conModo: boolean): { mostrar: (linea: string) => string; personas: number } {
  const porPersona = seCuentaPorPersona(names, conModo);
  return { mostrar: (linea) => (porPersona ? nombreDePersona(linea) : linea), personas: contarPersonas(names, porPersona).personas };
}

/* -------------------------------------------------------------------- evento */

/**
 * El evento en sus partes de siempre, para cuando no sale el enlace corto: sus
 * enlaces largos, uno por parte (con los sorteos de cada una), y el mensaje que
 * los trae. Con más de una parte, cada enlace dice cuál es. Null si no hay
 * sorteos. `base` se pasa en las pruebas; en la página es el origen. `noche`:
 * la noche completa a la vista (`noche-bandera.ts`), que hace que cada parte
 * nombre los sorteos de las otras. Apagada con `?noche=0`, los enlaces de siempre.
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
  // Con qué juego se vio cada uno (`show`) es solo presentación: no decide en cuántas partes va el evento. Se parte sin eso, y cada parte
  // lo lleva si le entra.
  const conSuShow = new Map<SorteoDelEvento, SorteoDelEvento>();
  const sinShow = sorteos.map((s: SorteoDelEvento & { show?: unknown }) => {
    const { show, ...resto } = s;
    if (show === undefined) return s;
    conSuShow.set(resto, s);
    return resto;
  });
  const { grupos, otras, sinOtras } = noche
    ? await partirConLasOtras(titulo, sinShow, tituloDeParte)
    : { grupos: await partirEvento(titulo, sinShow), otras: [], sinOtras: false };
  const n = grupos.length;
  const parte = (i: number): string => rellenar(cad(lang, "evParte"), { i, n });
  const partes = await Promise.all(
    grupos.map(async (g, i) => {
      const tt = tituloDeParte(i, n);
      if (g.some((s) => conSuShow.has(s))) {
        const conShow = g.map((s) => conSuShow.get(s) ?? s), enlace = await eventoUrl(tt, conShow, base, otras[i]);
        if (enlace.length <= EVENTO_PRESUPUESTO_CARACTERES) return { titulo: tt, enlace, sorteos: conShow };
      }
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

const mensajeDelEvento = (lang: Lang, titulo: string, sorteos: SorteoDelEvento[], enlaces: string): string =>
  mensajeDeEvento(lang, {
    titulo,
    sorteos: sorteos.length,
    enlaces,
    sinSello: cuantosSinGuardar(sorteos),
    prueba: marcaDePrueba(sorteos),
    ...(marcaDePrueba(sorteos) && deLosDosModos(sorteos) ? { algunosDePrueba: cuantosDePrueba(sorteos) } : {}),
  });

/** Desde la página de un evento: el enlace con que se abrió, si alcanza, y los sorteos que van en las otras partes. */
interface DondeSeAbrio {
  enlace?: string | undefined;
  otras?: readonly SorteoDeOtraParte[] | undefined;
  /** Lo abrió cualquiera con el enlace: ponerle un nombre es de quien organiza, y no se ofrece. */
  sinNombre?: boolean | undefined;
  /** De cuál de Mis sorteos es, para que la dirección sea la suya (`../nombre/de-evento.ts`). */
  de?: string | undefined;
}

/**
 * Lo que se comparte de un evento, con una sola foto: primero entero, en un solo
 * enlace corto; si el corto no sale, en las partes de siempre. `base` se pasa
 * en las pruebas.
 */
export async function prepararEvento(
  titulo: string,
  sorteos: SorteoDelEvento[],
  lang: Lang = getLang(),
  op: { corto?: boolean; base?: string; logo?: Logo | null | undefined } & DondeSeAbrio = {},
): Promise<Listo> {
  sorteos = enOrdenDeSalida(sorteos);
  const comun = {
    soloEnlace: true as const,
    foto: fotoDeEvento(lang, titulo, sorteos, op.logo, marcaDePrueba(sorteos)),
    nombres: nombresALaVista([...new Set(sorteos.flatMap((s) => s.names))]),
    archivo: archivoDe(undefined, sorteos.map((s) => s.sealedAt ?? 0).find((x) => x > 0)),
  };
  // Lo que se dibuja en la foto baja mientras se arma el enlace, como en un sorteo.
  void traerDibujos(comun.foto);
  const conQr = cuantosSinGuardar(sorteos) < sorteos.length;
  // Una página de evento ya abierta es un solo enlace, y si es una parte, nombra los sorteos de las otras: no se vuelve a partir.
  const abierto = op.enlace ?? (op.otras?.length ? await eventoUrl(titulo, sorteos, op.base, op.otras) : "");
  if (op.corto !== false) {
    const largo = abierto || (await eventoUrl(titulo, sorteos, op.base));
    // El logo del evento (el de todos sus sorteos, si es el mismo) va solo dentro del enlace corto.
    ponerLogoDeRuta(rutaDe(largo), op.logo);
    const c = await acortar(largo);
    const clave = c?.corto.split("#")[1] ?? "";
    if (c?.borrar && !op.sinNombre && nombresActivo()) {
      // Con un nombre, el mensaje y Copiar llevan la dirección que se puede leer en voz alta, si ya lleva a este enlace. El QR sigue con el
      // enlace, que abre en el acto.
      const m = await import("../nombre/en-compartir").catch(() => null);
      const sinNada = { ...comun, mensaje: mensajeDelEvento(lang, titulo, sorteos, c.corto), enlace: c.corto, conQr };
      if (!m) return sinNada;
      const nombre: NombreDelEvento = { de: op.de ?? `evento:${titulo}`, sugerido: titulo, enlace: { id: c.id, clave, permiso: c.borrar, sorteos: sorteos.map(m.cualEs) } };
      m.heredar(nombre);
      const dir = m.direccionDelEvento(nombre);
      return { ...sinNada, ...(dir ? { mensaje: mensajeDelEvento(lang, titulo, sorteos, dir), enlaces: dir } : {}), nombre, alMandar: () => m.alMandarElEvento(nombre) };
    }
    if (c) return { ...comun, mensaje: mensajeDelEvento(lang, titulo, sorteos, c.corto), enlace: c.corto, conQr };
  }
  if (abierto) return { ...comun, mensaje: mensajeDelEvento(lang, titulo, sorteos, abierto), enlace: abierto, conQr };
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
export async function compartirEvento(titulo: string, sorteos: SorteoDelEvento[], lang: Lang = getLang(), logo?: Logo | null, alAbrir?: "video", abierto: DondeSeAbrio = {}): Promise<void> {
  if (!sorteos.length) return;
  abrirPantallaDeCompartir(
    {
      titulo: cad(lang, "histGrupoCompartir"),
      ...(alAbrir ? { alAbrir } : {}),
      video: conVideo((m) => m.conLaMarca(m.videosDelEvento(titulo, enOrdenDeSalida(sorteos).map(soloQuienesGanaron), (s) => comoSeLee(s.names, requestedMode() === "varias" || modesFlagOn())), logo), alAbrir),
      preparar: async () => aLaPantalla(await prepararEvento(titulo, sorteos, lang, { logo, ...abierto }), lang),
      alCompartir: () => contar("share", { channel: "event" }),
    },
    lang,
  );
}
