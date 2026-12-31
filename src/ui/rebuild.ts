import { esc } from "../dom";
import { t } from "../i18n";
import { canonicalList, listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import { PROOF_VERSION, proofUrl } from "../protocol/proof";
import { network } from "../stellar/config";
import { comasPorJuntar } from "../comas";
import { stripInvisiblesByLine } from "../invisibles";
import { ajustarAlTope, repartir } from "../participaciones";
import { avisarError } from "../errores/aviso";
import { ARCHIVOS_DE_LISTA, textoDelArchivo } from "./archivo-de-lista";
import { type Table, MARCA_DE_ANTES, dropListHeader, parseTable, quitarNumeracion, textoDeParticipaciones } from "./csv";
import { type Built, buildList, claveDeFila, filterChoices, fixCase, initialState, listOpts, nombreDeFila, presets, rowPasses } from "./quienes-entran";
import { abrirDialogo } from "./dialogo";
import type { Entry } from "./history";
import type { ImportState } from "./importer-estado";
import { cadaCelda, enRenglones, leerLista, paraElegir, personaPorColumna, separarPersonas, sinDibujos } from "./lista-pegada";
import { textosDeRearmar } from "./rebuild-textos";

/**
 * Rearmar el comprobante de un sorteo que este equipo no conoce.
 *
 * El historial trae de la cadena los sorteos que la cuenta ancló en otro
 * equipo, pero ahí no hay comprobante: los nombres nunca suben a la cadena,
 * solo su huella. Si la organizadora todavía tiene la lista, con pegarla
 * alcanza para volver a armarlo, porque el comprobante es la lista más lo que
 * ya está en el contrato.
 *
 * Y la huella hace de prueba: si la lista pegada no es la que se selló, no
 * coincide y no se arma nada. No se puede rearmar el comprobante de otro
 * sorteo ni con una lista parecida.
 */

export type Rearmado =
  | { ok: true; url: string }
  | { ok: false; motivo: "cantidad"; cuantos: number }
  | { ok: false; motivo: "huella" }
  /** Ninguna forma probada coincide, pero quedaron formas sin probar que podían coincidir: no se sabe si es otra lista. */
  | { ok: false; motivo: "sinComprobar" }
  /** Se cerró la ventana mientras buscaba: no hay nada que decir. */
  | { ok: false; motivo: "cancelado" };

/** Con hasta tantos renglones distintos con coma se prueba cada mezcla de sí y no. Con más, todos juntos o ninguno. */
const MEZCLAS_HASTA = 10;

/** Con hasta tantos nombres repetidos se prueba cada mezcla de numerados y no. Con más, todos numerados o ninguno. */
const REPETIDOS_HASTA = 4;

/**
 * Cada cuántos milisegundos de búsqueda se le devuelve el hilo a la página, para que no se congele con una planilla grande.
 * Por tiempo y no por formas: el navegador hace esperar unos milisegundos a cada vuelta, y ceder seguido alargaba la búsqueda.
 */
const CEDER_MS = 30;

/** Cuánto se busca como mucho. Al cortar quedaron formas sin probar, y no se puede decir que la lista sea otra. */
const TOPE_MS = 5000;

/** Cómo va la búsqueda, para no decir que la lista es otra sin haberlo probado todo. */
interface Marca {
  /** Quedaron sin probar formas que podían dar esa cantidad de nombres. */
  incompleta: boolean;
  /** Quedaron otras: importa si alguna de las probadas ya dio esa cantidad. */
  quedan: boolean;
  /** Cuántos nombres tiene la forma que más se acerca a la sellada. */
  cercana: number | null;
}
const nueva = (): Marca => ({ incompleta: false, quedan: false, cercana: null });

/** Le devuelve el hilo a la página un momento: se pinta lo que cambió y se atienden las teclas. */
const ceder = (): Promise<void> => new Promise((listo) => setTimeout(listo, 0));

/**
 * Cómo pudo quedar sellada una planilla con «Apellido, Nombre»: todos esos renglones juntados, ninguno y, si son pocos,
 * cada mezcla. Quien selló pudo decir que no a unos y después que sí a otros, y lo que se respondió va por renglón. Se
 * arman de a una, para que la búsqueda pueda ceder el hilo entre mezcla y mezcla.
 */
function* formasDeLaPlanilla(texto: string, marca: Marca): Generator<string[], void, undefined> {
  const { texto: juntado, renglones } = comasPorJuntar(texto);
  yield canonicalList(juntado);
  yield canonicalList(texto);
  const distintos = [...new Set(renglones.map((r) => r.trim()))];
  marca.quedan ||= distintos.length > MEZCLAS_HASTA;
  if (distintos.length < 2 || distintos.length > MEZCLAS_HASTA) return;
  const [tal, juntos] = [texto.split(/\r?\n/), juntado.split(/\r?\n/)];
  for (let mezcla = 1; mezcla < (1 << distintos.length) - 1; mezcla++) {
    const si = new Set(distintos.filter((_, i) => mezcla & (1 << i)));
    yield canonicalList(tal.map((r, i) => (si.has(r.trim()) ? (juntos[i] ?? r) : r)).join("\n"));
  }
}

/**
 * Lo que pudo quedar sellado de lo que llegó al cuadro de la herramienta sin la ventana de importar: el texto con sus comas
 * (`formasDeLaPlanilla`) y, si trae líneas Nombre, n, lo que deja Sí, usarlos, por las mismas funciones que usa el cuadro
 * (`ajustarAlTope` y `repartir`).
 */
function* formasDelCuadro(cuadro: string, marca: Marca): Generator<string[], void, undefined> {
  yield* formasDeLaPlanilla(cuadro, marca);
  const repartido = repartir(ajustarAlTope(cuadro));
  if (repartido !== null) yield canonicalList(repartido);
}

/**
 * Las formas que pudo sellar un texto por el mismo camino que la herramienta, tanto si se eligió el archivo (`loadFile`)
 * como si se pegó (`pegarTabla` y `limpiarPegado`): una tabla de nombre y cuántas veces va al cuadro como Ana, 3, cualquier otra
 * tabla de varias columnas entra por la ventana de importar, y una lista de una columna va directo al cuadro (sin
 * encabezado, sin invisibles, sin numeración). Se arman de a una y de la más probable a la menos: casi siempre coincide
 * una de las primeras y no hace falta armar el resto. `cuantos` es el largo de la lista sellada.
 */
function* formasDelArchivo(texto: string, cuantos: number, marca: Marca): Generator<string[], void, undefined> {
  // Los nombres en un renglón, un chat o el texto de una página (`lista-pegada.ts`): los que propone la ventana, y con los apartados.
  const leida = leerLista(texto);
  if (leida.tabla) {
    // Una planilla de nombre y cuántas veces, sin su total: va al cuadro.
    const repartidas = textoDeParticipaciones(leida.tabla);
    if (repartidas !== null) yield* formasDelCuadro(repartidas, marca);
    yield* formasDeLaTabla(leida.tabla, cuantos, marca);
    // De unos equipos se pudo elegir la gente de todos, y no los equipos.
    if (leida.tabla.equipos) yield* formasDeLaTabla(cadaCelda(leida.tabla), cuantos, marca);
    // Con el toque que suma a quien escribió y a los teléfonos, y con todo lo apartado.
    yield* formasDeLaTabla({ ...leida.tabla, aparte: new Map([...(leida.tabla.aparte ?? [])].filter(([, m]) => m !== "telefono" && m !== "autor")) }, cuantos, marca);
    yield* formasDeLaTabla({ ...leida.tabla, aparte: new Map() }, cuantos, marca);
  } else if (leida.texto !== texto) yield* formasDelTexto(leida.texto, cuantos, marca);
  // Un chat leído como planilla cuenta minutos y no personas: se prueba aparte (`formasPosibles`).
  if (leida.tabla?.suelta === "chat") return;
  // Después de los nombres: la primera forma es la que se muestra en el cuadro, y esta trae el renglón entero, con su correo y su teléfono.
  yield* formasDelTexto(texto, cuantos, marca);
  yield* conLaHoraCortada(texto, marca);
}

/** Los sorteos de antes sellaron una lista de turnos o un chat («10:30 - Ana») con la hora cortada, como si fuera el número de la lista. */
function* conLaHoraCortada(texto: string, marca: Marca): Generator<string[], void, undefined> {
  if (/^\s*[([]?\d{1,2}:\d{2}/m.test(texto)) yield* formasDelCuadro(quitarNumeracion(stripInvisiblesByLine(dropListHeader(texto).text).text, MARCA_DE_ANTES).text, marca);
}

/** Las de una tabla o las de una lista de una columna, según lo que sea ese texto. */
function* formasDelTexto(texto: string, cuantos: number, marca: Marca): Generator<string[], void, undefined> {
  const tab = parseTable(texto);
  if (tab && tab.columns.length > 1) {
    // Las que no abren la ventana van al cuadro como están: renglones con distinta cantidad de nombres, o uno solo debajo de lo que parecía un encabezado.
    if (!paraElegir(tab, texto)) yield* formasDeLoPegado(texto, marca);
    const participaciones = textoDeParticipaciones(tab);
    if (participaciones !== null) yield* formasDelCuadro(participaciones, marca);
    // Sin los modos a la vista la misma tabla abre la ventana de importar: también se prueba.
    yield* formasDeLaTabla(tab, cuantos, marca);
    // Y si se eligió que hay una persona en cada columna.
    if (!tab.headerDetected) yield* formasDeLaTabla(cadaCelda(tab), cuantos, marca);
    return;
  }
  yield* formasDeLoPegado(texto, marca);
}

/** Lo que llega al cuadro de una lista pegada, sin los dibujos de cada nombre. Hasta el 25 de diciembre de 2026 se sellaban con ellos: también se prueba. */
function* formasDeLoPegado(texto: string, marca: Marca): Generator<string[], void, undefined> {
  const conDibujos = quitarNumeracion(stripInvisiblesByLine(dropListHeader(texto).text).text).text;
  for (const cuadro of new Set([sinDibujos(conDibujos), conDibujos])) {
    yield* formasDelCuadro(cuadro, marca);
    // Con Son varias personas, cada una de un renglón con comas pasó al suyo.
    const separado = separarPersonas(cuadro);
    if (separado !== cuadro) yield canonicalList(separado);
  }
}

/** Cada grupo de `k` de esos, en orden. */
function* grupos(de: readonly number[], k: number, desde = 0): Generator<number[], void, undefined> {
  if (!k) yield [];
  else for (let i = desde; i <= de.length - k; i++) for (const mas of grupos(de, k - 1, i + 1)) yield [de[i] as number, ...mas];
}

/**
 * Lo que se tocó a mano en la ventana, sobre lo que ella propone: apartados que se marcaron y propuestos que se destildaron, cada vez uno
 * más. Con cada elección, lo que se pudo responder después: primero sí o no a todas las comas, después separarlos, usar sus números o
 * numerar a los repetidos, y al final cada mezcla. Así hasta probarlo todo o hasta que se acabe el tiempo.
 */
function* formasAMano(tab: Table, cuantos: number, marca: Marca): Generator<string[], void, undefined> {
  // Con los nombres en la columna propuesta, en las dos juntas o con una persona en cada celda.
  const como = [tab, ...(tab.unida === undefined ? [] : [{ ...tab, suggested: tab.unida }]), ...(personaPorColumna(tab) ? [cadaCelda(tab)] : [])].map((t) => aMano(t, cuantos, marca));
  for (let paso = 0; paso <= Math.max(...como.map((c) => c.filas)) + 2; paso++) for (let nivel = Math.min(2, paso); nivel >= 0; nivel--) {
    const k = paso - nivel;
    // Con tres cambios o más, solo si algo ya dio esa cantidad de nombres: si no, el aviso dice cuántos trae y no que es otra.
    for (const c of como) if (k < 3 ? c.llega : marca.cercana === cuantos) yield* c.con(k, nivel);
  }
}
/** Las de una tabla con `k` cambios a mano. */
function aMano(tab: Table, cuantos: number, marca: Marca): { filas: number; llega: boolean; con: (k: number, nivel: number) => Generator<string[], void, undefined> } {
  const s = initialState(tab, ""), filas = tab.rows.map((_, i) => i), apartados = [...(tab.aparte?.keys() ?? [])], conComas = tab.rows.some((r) => r[s.nameCol]?.includes(","));
  const de = (...motivos: string[]): number[] => apartados.filter((i) => motivos.includes(tab.aparte?.get(i) ?? ""));
  // De los apartados, cada mezcla si son pocos. Si son muchos, los toques que marcan a varios de una vez.
  const juntos = [[], ...(apartados.length > MEZCLAS_HASTA ? [de("telefono", "autor"), de("anterior"), de("telefono", "autor", "anterior"), apartados] : apartados.flatMap((_, k) => [...grupos(apartados, k + 1)]))];
  // El nombre de cada fila, con el arreglo de mayúsculas y sin él, y cómo queda si su coma va junta. Se arma una vez: son miles de listas.
  const vienen = tab.rows.map((r) => nombreDeFila(tab, (r[s.nameCol] ?? "").trim())), arreglados = vienen.map(fixCase), igual = arreglados.every((n, i) => n === vienen[i]);
  const arreglos = (s.fixCase ? [arreglados, vienen] : [vienen, arreglados]).slice(0, igual ? 1 : 2).map((nombres) => ({ nombres, claves: nombres.map((n) => (n.length > 1 ? claveDeFila(tab, n) : "")), juntados: nombres.map((n) => comasPorJuntar(n).texto) }));
  const van = (cambian: readonly number[]): boolean[] => s.picked.map((si, i) => si !== cambian.includes(i));
  const entran = (claves: readonly string[], cambian: readonly number[]): number[] => {
    const ya = new Set([""]), marcadas = van(cambian);
    return filas.filter((i) => marcadas[i] && !ya.has(claves[i] ?? "") && ya.add(claves[i] ?? ""));
  };
  const propuestos = Math.min(...arreglos.map((a) => entran(a.claves, []).length));
  return {
    filas: filas.length,
    // Sin ninguna coma, con uno o dos cambios no se llega a tres menos que los propuestos. Tampoco a más nombres que filas, salvo que quede uno solo: «Rojas y Beto y Juan» se separa.
    llega: conComas || (cuantos >= propuestos - 2 && (cuantos <= filas.length || propuestos < 4)),
    *con(k, nivel) {
      for (const { nombres, claves, juntados } of arreglos) for (const cambian of k ? grupos(filas, k) : juntos) {
        const son = entran(claves, cambian), cuadro = son.map((i) => nombres[i]).join("\n");
        if (nivel === 0) {
          yield canonicalList(cuadro);
          if (conComas) yield canonicalList(son.map((i) => juntados[i]).join("\n"));
          continue;
        }
        const picked = van(cambian), opts = { ...listOpts(s), fixCase: nombres === arreglados }, { opciones, saltadas } = numerados(tab, buildList(tab, s.nameCol, picked, opts));
        marca.quedan ||= saltadas;
        for (const distinct of [[], ...opciones]) yield* (nivel === 1 ? formasDeUnaVez : formasDelCuadro)(distinct.length ? buildList(tab, s.nameCol, picked, { ...opts, numberDupes: new Set(distinct) }).names.join("\n") : cuadro, marca);
      }
    },
  };
}
/** Lo que se responde de una vez para todo el cuadro: que las comas van juntas, que no, que son varias personas o cuántas veces participa cada una. */
function* formasDeUnaVez(cuadro: string): Generator<string[], void, undefined> {
  yield* [cuadro, comasPorJuntar(cuadro).texto, separarPersonas(cuadro), repartir(ajustarAlTope(cuadro)) ?? ""].map(canonicalList);
}

/**
 * Los repetidos que pudo numerar la ventana de importar (son personas distintas): todos y, si son pocos, cada mezcla. Cada
 * opción es la lista de nombres (por `claveDeFila`) que se numeran, como la guarda la ventana en `distinct`. `saltadas` dice si
 * quedaron mezclas sin ofrecer, por ser muchos repetidos.
 */
function numerados(tab: Table, armada: Built): { opciones: string[][]; saltadas: boolean } {
  const claves = armada.dupes.map((g) => claveDeFila(tab, armada.final[g[0] as number] ?? ""));
  if (!claves.length) return { opciones: [], saltadas: false };
  const opciones = [claves];
  if (claves.length < 2) return { opciones, saltadas: false };
  if (claves.length > REPETIDOS_HASTA) return { opciones, saltadas: true };
  for (let mezcla = 1; mezcla < (1 << claves.length) - 1; mezcla++) opciones.push(claves.filter((_, i) => mezcla & (1 << i)));
  return { opciones, saltadas: false };
}

/**
 * Lo que pudo salir de la ventana de importar. Primero lo que propone de entrada (`initialState`: en un export de Luma, solo
 * los que fueron), después cada uno de sus atajos de quiénes entran y los filtros de Otro (`filterChoices`, primero los que
 * dejan justo las filas del sorteo), en cada columna (también la que une nombre y apellido, que arma `parseTable`), con el
 * arreglo de mayúsculas prendido, como viene, o apagado, si cambiaba algún nombre, y con los repetidos numerados o no.
 * Una columna que no es la propuesta, o un filtro, que deja menos filas que nombres tiene el sorteo no puede dar la lista
 * sellada y no se arma: con una planilla ancha eso ahorra casi todo el trabajo.
 */
function* formasDeLaTabla(tab: Table, cuantos: number, marca: Marca): Generator<string[], void, undefined> {
  const atajos = presets(tab).map((atajo) => initialState(tab, "", atajo));
  const columnas = [tab.suggested, ...tab.columns.map((_, c) => c).filter((c) => c !== tab.suggested)];
  const marcadas = (s: ImportState): number => s.picked.filter(Boolean).length;
  for (const nameCol of columnas) {
    const filtros = filterChoices(tab, nameCol)
      .map((filter): ImportState => {
        const picked = tab.rows.map((r, i) => !tab.aparte?.has(i) && rowPasses(r, filter));
        return { ...initialState(tab, ""), mode: "other", filter, picked };
      })
      .filter((s) => marcadas(s) >= cuantos)
      .sort((a, b) => Number(marcadas(b) === cuantos) - Number(marcadas(a) === cuantos));
    const estados = nameCol === tab.suggested ? atajos : atajos.filter((s) => marcadas(s) >= cuantos);
    for (const estado of [...estados, ...filtros]) {
      const s: ImportState = { ...estado, nameCol, fixCase: true };
      const conArreglo = buildList(tab, nameCol, s.picked, listOpts(s));
      // Primero como lo propone la ventana: un texto entra como se escribió, con el arreglo de mayúsculas apagado.
      if (!estado.fixCase && conArreglo.cased > 0) yield canonicalList(buildList(tab, nameCol, s.picked, listOpts({ ...s, fixCase: false })).names.join("\n"));
      yield canonicalList(conArreglo.names.join("\n"));
      // Las mayúsculas no cambian cuántos nombres hay, y numerar un repetido suma los suyos: solo se arman las variantes que
      // pueden llegar justo a los nombres del sorteo.
      const clave = (g: number[]): string => claveDeFila(tab, conArreglo.final[g[0] as number] ?? "");
      const suma = (distinct: readonly string[]): number =>
        conArreglo.dupes.filter((g) => distinct.includes(clave(g))).reduce((n, g) => n + g.length - 1, 0);
      const { opciones, saltadas } = numerados(tab, conArreglo);
      const alcanzan = opciones.filter((distinct) => conArreglo.names.length + suma(distinct) === cuantos);
      // Con muchos repetidos no se prueba cada mezcla: si numerar solo algunos podía llegar justo a los nombres del sorteo,
      // que ninguna forma coincida ya no prueba que la lista sea otra.
      const faltan = cuantos - conArreglo.names.length;
      if (saltadas && faltan > 0 && faltan < suma(opciones[0] ?? [])) marca.incompleta = true;
      for (const fixCase of conArreglo.cased > 0 ? [true, false] : [true]) {
        if (!fixCase && conArreglo.names.length === cuantos) {
          yield canonicalList(buildList(tab, nameCol, s.picked, listOpts({ ...s, fixCase })).names.join("\n"));
        }
        for (const distinct of alcanzan) {
          yield canonicalList(buildList(tab, nameCol, s.picked, listOpts({ ...s, fixCase, distinct })).names.join("\n"));
        }
      }
    }
  }
}

/** Una forma de la lista, si sale del camino que sigue la herramienta con un archivo o con lo pegado, y si solo se prueba: no dice cuántos nombres tiene. */
type Forma = { nombres: string[]; delArchivo: boolean; soloPrueba: boolean };

/**
 * Cada forma en que pudo quedar sellado lo que se trae. Siempre primero el camino de la herramienta, se haya elegido el
 * archivo o pegado el texto, y después el texto tal cual, por si se escribió a mano en el cuadro.
 */
function* formasPosibles(texto: string, cuantos: number, marca: Marca): Generator<Forma, void, undefined> {
  const { tabla } = leerLista(texto), soloPrueba = tabla?.suelta === "chat";
  // Lo que se pega se acomoda en renglones antes de leerlo (`enSusRenglones`), y leerlo lo acomoda otra vez, que puede dar otra cosa: «Participantes: Ana (yo), Beto».
  const pegado = enRenglones(texto);
  for (const nombres of formasDelArchivo(texto, cuantos, marca)) yield { nombres, delArchivo: true, soloPrueba: false };
  if (pegado !== texto) for (const nombres of formasDelArchivo(pegado, cuantos, marca)) yield { nombres, delArchivo: true, soloPrueba };
  if (soloPrueba) {
    for (const nombres of conLaHoraCortada(texto, marca)) yield { nombres, delArchivo: true, soloPrueba };
    for (const nombres of formasDelTexto(texto, cuantos, nueva())) yield { nombres, delArchivo: true, soloPrueba };
  }
  for (const nombres of formasDeLaPlanilla(texto, marca)) yield { nombres, delArchivo: false, soloPrueba };
  // Al final: son muchas, y solo hacen falta si nada de lo anterior coincide. De una planilla común, si algo ya quedó cerca de esa cantidad.
  for (const cual of new Set([texto, pegado])) {
    const leida = leerLista(cual).tabla, tab = leida ?? parseTable(cual);
    if (tab && (leida || (tab.columns.length > 1 && Math.abs((marca.cercana ?? 0) - cuantos) < 3))) for (const nombres of formasAMano(tab, cuantos, marca)) yield { nombres, delArchivo: true, soloPrueba: true };
  }
}

/**
 * Los nombres que se van a probar primero, para mostrarlos en el cuadro en lugar del archivo entero: una planilla trae los
 * correos y los teléfonos de todos, y la ventana de importar los tapa a propósito.
 */
export function nombresParaMostrar(texto: string, cuantos: number): string {
  for (const nombres of formasDelArchivo(texto, cuantos, nueva())) return nombres.join("\n");
  return "";
}

/**
 * Busca la forma sellada de lo que se trae. `deArchivo` dice si el texto es un archivo elegido: solo cambia el número del
 * aviso cuando nada coincide. `alBuscar` se llama una vez, si la búsqueda tarda lo bastante como para tener que ceder el hilo.
 * `cancelada` se mira antes de cada forma: si dice que sí (se cerró la ventana), la búsqueda se corta ahí.
 */
export async function rearmar(
  entry: Entry,
  texto: string,
  base?: string,
  deArchivo = false,
  alBuscar?: () => void,
  cancelada?: () => boolean,
): Promise<Rearmado> {
  // La planilla con la que se vuelve puede traer «Apellido, Nombre», y quien selló pudo decir que iban juntos o que no: se
  // prueban las formas, y la huella dice cuál es.
  const esLaSellada = (l: string[]): boolean => l.length === entry.count && bytesToHex(listHash(l)) === entry.listHash;
  let names: string[] | null = null;
  // Si ninguna coincide, el aviso dice cuántos nombres tiene la forma que más se acerca a la sellada (`cercana`). Con un archivo, solo
  // las del camino de la herramienta: los renglones crudos de una planilla traen el encabezado y no son nombres.
  const marca = nueva(), empezo = performance.now();
  let avisado = false;
  let desde = empezo;
  for (const { nombres, delArchivo, soloPrueba } of formasPosibles(texto, entry.count, marca)) {
    if (cancelada?.()) return { ok: false, motivo: "cancelado" };
    if (esLaSellada(nombres)) {
      names = nombres;
      break;
    }
    if (performance.now() - desde >= CEDER_MS) {
      if (!avisado) alBuscar?.();
      avisado = true;
      await ceder();
      desde = performance.now();
      if (desde - empezo > TOPE_MS) {
        marca.incompleta = true;
        break;
      }
    }
    if (soloPrueba || (deArchivo && !delArchivo)) continue;
    if (marca.cercana === null || Math.abs(nombres.length - entry.count) < Math.abs(marca.cercana - entry.count)) marca.cercana = nombres.length;
  }
  if (!names) {
    const cuantos = marca.cercana ?? 0;
    if (marca.incompleta || (marca.quedan && cuantos === entry.count)) return { ok: false, motivo: "sinComprobar" };
    return cuantos === entry.count ? { ok: false, motivo: "huella" } : { ok: false, motivo: "cantidad", cuantos };
  }
  // El sello está en el contrato que lo guardó, que puede ser uno anterior: los
  // números de sorteo arrancan en 1 en cada contrato, y un comprobante con el
  // contrato vigente y el número de otro apuntaría a un sorteo ajeno. Sin la
  // dirección en la fila (se anotó antes de que se guardara), vale el vigente.
  const contract = entry.contract ?? network.contractId;
  const proof = {
    v: PROOF_VERSION,
    names,
    round: entry.round,
    prize: entry.prize,
    sealedAt: entry.sealedAt,
    ...(contract && entry.id
      ? {
          net: network.name,
          contract,
          id: entry.id,
          // Si este equipo guardó las transacciones, el comprobante rearmado las lleva (proof.ts descarta lo mal formado).
          ...(entry.sealTx ? { stx: entry.sealTx } : {}),
          ...(entry.drawTx ? { dtx: entry.drawTx } : {}),
        }
      : {}),
  };
  const url = base ? await proofUrl(proof, base) : await proofUrl(proof);
  return { ok: true, url };
}

/** El texto del error, para no repetir la traducción en la pantalla. */
export function motivoTexto(r: Rearmado, esperados: number): string {
  if (r.ok || r.motivo === "cancelado") return "";
  if (r.motivo === "cantidad") return textosDeRearmar().histRebuildCount(r.cuantos, esperados);
  return textosDeRearmar()[r.motivo === "sinComprobar" ? "histRebuildNoSe" : "histRebuildBad"];
}

/* ----------------------------------------------------------------- pantalla */

export function abrirRearmado(entry: Entry): void {
  // Cerrar la ventana, con Cancelar, la cruz o Escape, corta la búsqueda: con una planilla grande podía seguir un rato.
  let cerrada = false;
  const dlg = abrirDialogo({
    titulo: textosDeRearmar().histRebuildTitle,
    onCerrar: () => {
      cerrada = true;
    },
  });
  const card = dlg.card;
  dlg.cuerpo.innerHTML =
    `<p class="note">${esc(textosDeRearmar().histRebuildNote)}</p>` +
    `<p class="note"><b>#${esc(entry.id ?? "")}</b>, ${entry.count} ${esc(t("histPeople"))}` +
    `${entry.prize ? `, ${esc(entry.prize)}` : ""}</p>` +
    `<label for="rearmar-ta">${esc(textosDeRearmar().histRebuildLabel)}</label>` +
    `<textarea id="rearmar-ta" class="rearmar-ta" rows="7" spellcheck="false"></textarea>` +
    `<button type="button" class="mini rearmar-archivo" id="rearmar-elegir" data-ico="archivo">` +
    `${esc(textosDeRearmar().histRebuildFile)}</button>` +
    `<input type="file" class="sr-only" id="rearmar-file" accept="${ARCHIVOS_DE_LISTA}" tabindex="-1" aria-hidden="true">` +
    `<p class="rearmar-out note" id="rearmar-out" role="status" aria-live="polite" tabindex="-1"></p>` +
    `<div class="row"></div>`;
  const ta = card.querySelector<HTMLTextAreaElement>("#rearmar-ta")!;
  const salida = card.querySelector<HTMLParagraphElement>(".rearmar-out")!;
  const fila = card.querySelector<HTMLDivElement>(".row")!;
  dlg.pie.appendChild(fila);
  const elegir = card.querySelector<HTMLButtonElement>("#rearmar-elegir")!;
  const archivo = card.querySelector<HTMLInputElement>("#rearmar-file")!;

  const cerrar = (): void => {
    dlg.cerrar();
  };

  // El resultado o el error se escribe en la salida y el foco va ahí: quien usa lector de pantalla lo oye aunque el
  // rearmado haya arrancado solo al elegir el archivo. La salida queda al final del cuerpo, que se recorre: se la lleva a
  // la vista, para que en un celular o con zoom se vea el enlace o el error sin tener que buscarlo.
  const ponerSalida = (html: string): void => {
    document.getElementById("rearmar-out-detalle")?.remove();
    salida.innerHTML = html;
    salida.focus({ preventScroll: true });
    salida.scrollIntoView?.({ block: "nearest" });
  };
  const boton = document.createElement("button");
  boton.className = "mini solid";
  boton.textContent = textosDeRearmar().histRebuildGo;
  let trabajando = false;
  // El archivo elegido queda en memoria y el cuadro muestra solo los nombres: la planilla trae correos y teléfonos. Se
  // prueba el archivo hasta que la persona edite el cuadro, y desde ahí lo que escribió.
  let delArchivo: string | null = null;
  ta.addEventListener("input", () => {
    delArchivo = null;
  });
  const rearmarAhora = async (): Promise<void> => {
    if (trabajando) return;
    trabajando = true;
    // No se usa `disabled` para no perder el foco en el body: se avisa con `aria-disabled` y se frena el clic.
    boton.setAttribute("aria-disabled", "true");
    elegir.setAttribute("aria-disabled", "true");
    try {
      // Desde el primer instante, sin mover el foco ni cambiar el rol del mensaje.
      document.getElementById("rearmar-out-detalle")?.remove();
      salida.textContent = textosDeRearmar().histRebuildBuscando;
      salida.scrollIntoView?.({ block: "nearest" });
      const r = await rearmar(entry, delArchivo ?? ta.value, undefined, delArchivo !== null, undefined, () => cerrada);
      // Con la ventana cerrada no hay a quién decirle nada.
      if (cerrada) return;
      if (!r.ok) {
        ponerSalida(`<b>${esc(motivoTexto(r, entry.count))}</b>`);
        return;
      }
      // Que el comprobante abre en otra pestaña lo dice el ícono de siempre al final del enlace (iconos.css), sin flecha escrita.
      ponerSalida(
        `${esc(textosDeRearmar().histRebuildOk)} <a href="${esc(r.url)}" target="_blank" rel="noopener" data-ico-fin="afuera">` +
          `${esc(t("histProof"))}</a>`,
      );
    } catch (e) {
      // Cualquier fallo al buscar la lista o al armar el enlace es un fallo de verdad, no un límite del aparato: reintentar
      // con la misma lista da lo mismo. Se avisa a Tinkazo como error inesperado, con su causa, y debajo quedan Ver detalle
      // y Mandar a Tinkazo, como en los demás errores.
      if (cerrada) return;
      ponerSalida(`<b>${esc(textosDeRearmar().histRebuildFail)}</b>`);
      avisarError("SITIO-01", "rearmar", e, salida);
      try {
        const { lineaDelError, ponerDetalle } = await import("./detalle-error");
        ponerDetalle(salida, await lineaDelError(e, "rearmar"));
        // El detalle llega después del mensaje, debajo de él y al final del cuerpo que se recorre: se lo acerca, con Copiar y
        // Mandar a Tinkazo, sin sacarle el foco al mensaje.
        document.getElementById(`${salida.id}-detalle`)?.scrollIntoView?.({ block: "nearest" });
      } catch {
        /* sin el detalle, el mensaje ya está a la vista */
      }
    } finally {
      // Los botones se rehabilitan siempre, también si el rearmado falla, para poder reintentar o elegir otro archivo.
      trabajando = false;
      boton.removeAttribute("aria-disabled");
      elegir.removeAttribute("aria-disabled");
    }
  };
  boton.addEventListener("click", () => {
    if (trabajando) return;
    void rearmarAhora();
  });
  // El botón abre el selector de archivos del sistema, que solo existe como entrada oculta.
  elegir.addEventListener("click", () => {
    if (trabajando) return;
    archivo.click();
  });
  archivo.addEventListener("change", () => {
    void (async () => {
      const file = archivo.files?.[0];
      if (!file || trabajando) return;
      let texto: string | null;
      try {
        texto = await textoDelArchivo(new Uint8Array(await file.arrayBuffer()));
      } catch {
        // El archivo se movió o no se pudo leer: se avisa y se vuelve a poder elegir otro.
        archivo.value = "";
        ponerSalida(`<b>${esc(textosDeRearmar().histRebuildFileBad)}</b>`);
        return;
      }
      // Permite volver a elegir el mismo archivo después de corregirlo.
      archivo.value = "";
      if (texto === null) {
        ponerSalida(`<b>${esc(textosDeRearmar().histRebuildFileBad)}</b>`);
        return;
      }
      delArchivo = texto;
      ta.value = nombresParaMostrar(texto, entry.count);
      await rearmarAhora();
    })();
  });
  const cancelar = document.createElement("button");
  cancelar.className = "mini";
  cancelar.textContent = t("cancel");
  cancelar.addEventListener("click", cerrar);
  fila.append(boton, cancelar);
  ta.focus();
}
