import "./pagina";
import "./version-nueva";
import "./al-imprimir";
import { $, esc } from "./dom";
import { getLang, onLangChange, texto as t, textos } from "./idioma";
import { HUELLAS_DE_EJEMPLO } from "./ejemplo";
import { esLineaDePersona } from "./campana/forma-persona";
import { esCodigo, tieneCodigos } from "./forma-de-codigo";
import { nombreDePersona } from "./participaciones";
import { prepararFirma, verifyRoundAsync } from "./protocol/firma";
import { separarShow } from "./ui/separar-show";
import { listHash } from "./protocol/canonical";
import { comprobanteDe, type Evento, decodeEvento, type SorteoDelEvento } from "./protocol/evento";
import { bytesToHex, fetchRound } from "./protocol/quicknet";
import { anclaDe, claveDeNumero, clavesDelSorteo, premioDe, type Registro, revisarComprobante, type Revision } from "./protocol/verificacion";
import { crearLectorDeHistorial } from "./stellar/historial";
import type { ContratoOficial } from "./stellar/oficiales";
import { leerRegistros } from "./stellar/registro";
import type { ChainRaffle, SelloSinNumero } from "./stellar/seals";
import { codigoDelSello, detalleDelHistorial, detalleTecnico, porQueSinHistorial, queHacer } from "./verificacion-textos";
import { fechaLarga } from "./ui/agrupar";
import { cadaUnoConLoSuyo } from "./ui/cada-uno-con-lo-suyo";
import { filaVisible } from "./ui/ganadores-de-la-verificacion";
import { premiosEnElOrdenQueSalen } from "./ui/orden-de-premios";
import { htmlDeLosPremios } from "./ui/premios-del-comprobante";
import { contarAperturaDeEvento, quitarMarca, refDe, viaDe } from "./contar";
import { ponerLogoDeRuta, rutaDe, tomarLogoEntrante } from "./enlace-corto";
import {
  esOrdenDeTurnos,
  ganadoresDelEnlaceCoinciden,
  ganadoresDelEnlaceVisibles,
  ganadoresRehechos,
  ganadorasPorLugar,
  htmlDeQuienGano,
  htmlSinDecirQuien,
  quienEnLaTarjeta,
} from "./evento-tarjeta";
import { isSecretSanta } from "./modos/amigo";
import { modesFlagOn, requestedMode } from "./modos/bandera";
import { deLosDosModos, eventoEsDePrueba, rotuloDePrueba, veredictoConModo } from "./evento-modo";
import { losShowsDelEvento, sobraLaMarca, yaSePuedeDecir } from "./evento-shows";
import { claveDelShow, loSiguioEnVivo } from "./shows-vistos";
import { repartir, type Reparto } from "./suplentes";
import { ES_CUENTA } from "./equipos/modelo";
import { PACES, type Pace } from "./state";
import { hayModoOficial, shortAddress } from "./stellar/config";
import { enlazarCompartir, enlazarCopiar } from "./evento-compartir";
import { cercanosDe, deOtraCuenta } from "./cercanos";
import { botonDelOtro, enlaceDelOtro, hastaDondeSeMiro, queSeSorteo } from "./otro-sorteo";
import { dondeMirarEnLaOtra, losDeAntes } from "./otra-red";
import { queEsSinGuardar } from "./sin-guardar";
import type { AnclaDeLaNoche, LaNoche, LineaDeLaNoche, Noche, SorteoDelEnlace } from "./noche-pagina";
import { decirQueNoHay, pintarVolverAMirar } from "./evento-de-ahora";
import { nocheALaVista } from "./noche-bandera";
import { videoDescarga } from "./flags";
import { conSalida, conTodosSusEstilos } from "./carga-con-salida";
import type { SorteoAVer } from "./ui/reproducir-show";
import { guardarElLugar } from "./ui/video/lugar";
import { sePuede, tieneVideo, yaSePuede } from "./ui/video/se-puede";
import { enlacesParaVerificar } from "./evento-verificar";
import { contarLasListasDelEvento } from "./lista-cerrada";
import { recargarSolo } from "./sin-vueltas";
import { sabeDescomprimir } from "./sabe-descomprimir";
import { recargarPagina } from "./se-va";

/**
 * La página de un evento: varios sorteos del mismo día, en un solo enlace.
 *
 * Todo pasa en el navegador de quien abre el enlace. La lista de cada sorteo
 * viaja en el fragmento, así que no sale a ningún servidor. Cada sorteo se
 * revisa igual que en `verificar.html` (`protocol/verificacion.ts`): se rehace
 * la firma de la ronda pública, el ganador y la huella de la lista, y si dice
 * estar anclado se compara con el registro de un contrato de Tinkazo. Hasta el
 * 22 de octubre de 2026 esta página no leía la cadena: con red, contrato y
 * número le alcanzaba para pintar "Anclado en Stellar" y el verde, y un ancla
 * inventada pasaba.
 *
 * Lo que la cadena no atestigua se muestra como lo que es. El nombre del evento
 * lo escribe quien arma el enlace: va aparte, sin el color del veredicto (antes
 * era el titular verde de la página). Un sorteo repetido en el enlace cuenta
 * una vez. Y los otros sellos de la misma lista que no están en el enlace se
 * avisan, como en verificar: es la defensa contra sellar varias veces y mostrar
 * solo el resultado que conviene.
 *
 * Desde el 20 de diciembre de 2026 mira también la noche entera (`noche.ts`): los
 * sellos de cada cuenta alrededor del evento, del contrato o, cuando ya
 * venció, del historial de la red. Un sorteo hecho que no está en el enlace deja
 * el veredicto en amarillo, y un sello que no se sorteó se dice sin acusar. Cada
 * sorteo dice qué tanda es y quién entró y salió desde la anterior.
 *
 * La noche se apaga con `?noche=0` en la dirección (`noche-bandera.ts`): la página no la
 * busca ni pinta Esa noche ni la tanda, el nombre del evento va como lo escribieron y los
 * enlaces de Verificarlo son los de siempre, sin las tandas hermanas. Lo que no hace es
 * salir en verde: sin mirar la noche, el veredicto lo dice (`sinLaNocheMirada`).
 *
 * Desde el 30 de diciembre de 2026 quién ganó se descubre en el show (`evento-shows.ts`): un sorteo que cuadra y que esta persona todavía no
 * vio en este aparato no dice a quién le tocó en ningún lado (`callado`), y su tarjeta ofrece verlo.
 */

type Estado = "ok" | "bad" | "sin-red";
/** Lo que dice la cadena de un sorteo. `libre`: no quedó guardado. `ejemplo`: tampoco, y es la lista de ejemplo del sitio. */
type EstadoCadena = "ok" | "mal" | "ajeno" | "falta" | "pendiente" | "sin-red" | "libre" | "ejemplo";

/**
 * Con lo que dice la cadena, se puede decir quién ganó: lo atestigua. De uno sin guardar no, que pudo armarlo cualquiera: su tarjeta lo dice
 * y no nombra a nadie (`sin-guardar.ts`). El ejemplo del sitio no es un sorteo, y su show lo dice todo el tiempo.
 */
const CON_TESTIGO: ReadonlySet<EstadoCadena> = new Set<EstadoCadena>(["ok", "pendiente", "ejemplo"]);
/** Los que no dicen estar guardados. */
const SIN_GUARDAR: ReadonlySet<EstadoCadena> = new Set<EstadoCadena>(["libre", "ejemplo"]);

interface Fila {
  lista: Estado;
  firma: Estado;
  ganador: Estado;
  cadena: EstadoCadena;
  /** Rojo: algo no coincide, el ancla no es de Tinkazo o el sorteo ya estaba más arriba en el enlace. */
  mal: boolean;
  r: Revision;
  /** Los ganadores rehechos, por nombre, si no son los que dice el enlace. */
  otrosNombres: string[] | null;
  /** Ya estaba más arriba en el enlace. */
  repetido: boolean;
  /** Otros sellos de la misma lista que no están en el enlace (aviso fuerte): de la misma cuenta, o de otra y anteriores. */
  otraVez: ChainRaffle[];
  /** Otra cuenta selló después la misma lista, fuera del enlace: se dice sin color, porque lo puede hacer cualquiera. */
  selladaDespues: boolean;
  /** El comprobante de cada uno de esos, por su número, para verlo de un toque. Va con su fila: otro contrato repite los números. */
  suEnlace: Map<string, string>;
  /** Otra cuenta, la misma cantidad de gente, casi a la misma hora, fuera del enlace (aviso débil). */
  cercanos: ChainRaffle[];
  /** El último que se cerró antes con esta misma lista en la otra red, fuera del enlace (`otra-red.ts`). En uno de Prueba le saca el verde. */
  enLaOtraRed: ChainRaffle | null;
}

let evento: Evento | null = null;
/** La clave del texto que explica por qué no hay evento que mostrar. */
let claveError: string | null = null;
/** El evento ya tiene su dirección y todavía no se sorteó nada (`evento-de-ahora.ts`). */
let sinSorteos = false;
/** Los sorteos que se muestran, en el orden del enlace. */
let entran: SorteoDelEvento[] = [];
let verificar: string[] = [];
let filas: Fila[] = [];
let revisando = true;
/**
 * La noche de cada cuenta del evento (`noche.ts`): sus sellos alrededor del evento, del contrato o del historial.
 * `null` mientras no se miró. `sinMirar`: las cuentas que no se pudieron leer.
 */
let noche: { noches: Noche[]; sinMirar: number } | null = null;
/** Se está mirando la noche: el veredicto ya salió y la noche llega después, sin frenarlo. */
let mirandoLaNoche = false;
/** Hay al menos un sorteo atestiguado cuya noche se mira: mientras se mira, el veredicto no se pinta en verde. */
let hayNocheQueMirar = false;
/** El veredicto ya esperó a la noche lo que podía (`ESPERA_DEL_VEREDICTO_MS`): sale con lo comprobado y la noche sigue debajo. */
let esperaVencida = false;
/**
 * La noche no se miró: la dirección la apaga, o su código no bajó. El veredicto no sale en verde, porque la dirección la escribe quien
 * comparte el enlace: si apagarla devolviera el verde, a quien esconde un sorteo le alcanzaría con eso.
 */
let sinLaNocheMirada = false;
/** Lo último que se pintó en Esa noche: no se reescribe igual, así el lector de pantalla no lo repite. */
let nocheHtml = "";
/** Algún grupo de tandas pasó el tope y sus enlaces van sin hermanas (`nochesQueEntran`). */
let nocheLarga = false;
/** Una parte de un evento que no nombra a las otras: lo que faltaría se dijo sin color (`sinAcusarSinLasOtras`). */
let parteSinOtras = false;
/** Los sorteos de cada contrato que leyó `buscarOtrosSellos`, para no recorrerlo dos veces. */
const leidosDelContrato = new Map<string, { todos: ChainRaffle[]; truncated: boolean }>();
/** Cómo quedó esa lectura, si no se miró todo: hasta cuántos sorteos llegó y si se buscaron todas las listas, o que un contrato no se leyó. */
let otrosSinMirar: { tope: number; todas: boolean } | "fallo" | null = null;
/** La tanda de cada sorteo del evento y quién entró y salió desde la anterior de la misma cuenta. */
let tandas: ({ i: number; n: number; /** El sorteo de antes, por su lugar en el enlace. */ antes: number; cambios: { entraron: string[]; salieron: string[] } | null } | null)[] = [];
/** La noche completa a la vista, salvo con `?noche=0` (`noche-bandera.ts`). */
const conNoche = nocheALaVista();
/**
 * El código y los textos de la noche (`noche-pagina.ts`): bajan aparte, al empezar `main`. Con la noche apagada la página no los
 * pide. `null` mientras no llegaron, o si no se pudieron bajar: la página sigue igual que con la noche apagada.
 */
let laNoche: LaNoche | null = null;

// Por dónde llegó (el QR de la foto, el enlace corto o el largo), para el
// contador del embudo (src/contar.ts); la marca sale de la dirección enseguida.
const via = viaDe(location.search);
quitarMarca();

/** El texto que se sella cuando no se escribe premio (entre comillas: así entra en los textos de la página). */
const META_POR_DEFECTO = "defaultMeta";

/**
 * Lo que lee el historial de Stellar, para todo el evento: el mismo hash no se pide dos veces y,
 * si Horizon no contesta, no se espera de nuevo por cada sorteo.
 */
const leerHistorial = crearLectorDeHistorial();

// Cómo se reconoce un sorteo dentro del enlace: `clavesDelSorteo` (protocol/verificacion.ts). Un mismo sello
// citado de dos formas (el hash de afuera de un fee-bump y el de adentro; el estado vivo y la transacción; con
// números inventados distintos cuando lo respalda el historial) comparte alguna clave y cuenta una sola vez.

/**
 * Los registros de todos los sorteos anclados, de a una consulta por contrato.
 * Si la cadena no contesta, la promesa de ese contrato falla y cada sorteo suyo
 * queda "sin conexión", no "no cuadra".
 */
function lectorDeRegistros(sorteos: SorteoDelEvento[]): (c: ContratoOficial, id: string) => Promise<Registro> {
  const porContrato = new Map<string, { contrato: ContratoOficial; ids: string[] }>();
  for (const s of sorteos) {
    const a = anclaDe(s);
    if (a.tipo !== "oficial") continue;
    const clave = `${a.contrato.red}:${a.contrato.contractId}`;
    const g = porContrato.get(clave) ?? { contrato: a.contrato, ids: [] };
    g.ids.push(a.id);
    porContrato.set(clave, g);
  }
  const lecturas = new Map<string, Promise<Map<string, Registro>>>();
  for (const [clave, g] of porContrato) {
    const p = leerRegistros(g.contrato, g.ids);
    // Sin un `catch` acá, una lectura fallida que nadie esperó todavía avisaría como error suelto.
    p.catch(() => {});
    lecturas.set(clave, p);
  }
  return async (c, id) => {
    const p = lecturas.get(`${c.red}:${c.contractId}`);
    const r = p ? (await p).get(id) : undefined;
    if (!r) throw new Error("registro-sin-respuesta");
    return r;
  };
}

/** Rehace un sorteo y lo compara con la cadena, si está anclado. */
async function revisar(s: SorteoDelEvento, leer: (c: ContratoOficial, id: string) => Promise<Registro>): Promise<Fila> {
  const ganadoresDelEnlace = Array.isArray(s.ganadores) ? s.ganadores : [];
  const r = await revisarComprobante(
    comprobanteDe(separarShow(s).proof),
    {
      verificarFirma: verifyRoundAsync,
      traerFirma: async (round) => (await fetchRound(round, { attempts: 3, delayMs: 1500 })).signature,
      leerRegistro: leer,
      leerHistorial,
    },
    { k: ganadoresDelEnlace.length },
  );
  const tiene = (...m: Revision["motivos"]): boolean => m.some((x) => r.motivos.includes(x));
  const lista: Estado = tiene("lista-deforme", "lista-cambiada", "cantidad") ? "bad" : "ok";
  const firma: Estado =
    r.firma === null && !tiene("firma", "ronda") ? "sin-red" : r.firmaOk && !tiene("ronda", "ronda-temprana", "firma-registro") ? "ok" : "bad";
  // La semilla sale de la firma: sin firma válida, la selección no prueba nada.
  // Y el ganador que dice el enlace tiene que ser el que sale, con el nombre exacto.
  // En una lista de personas el nombre del enlace no está atado a nada sellado: no decide nada, y lo comprobado es el lugar.
  const mismosNombres = ganadoresDelEnlaceCoinciden(r.nombres, r.ganadores, ganadoresDelEnlace);
  const ganador: Estado = firma !== "ok" ? firma : !tiene("semilla", "ganadores") && mismosNombres ? "ok" : "bad";
  const cadena: EstadoCadena =
    r.ancla.tipo === "libre"
      ? queEsSinGuardar(s) === "ejemplo" ? "ejemplo" : "libre"
      : r.ancla.tipo !== "oficial" || tiene("codigo-ajeno", "contrato-retirado")
        ? "ajeno"
        : r.falta === "sin-cadena"
          ? "sin-red"
          : r.motivos.length
            ? "mal"
            : r.veredicto === "falta"
              ? "falta"
              : r.veredicto === "pendiente"
                ? "pendiente"
                : r.veredicto === "verde"
                  ? "ok"
                  : "sin-red";
  // Solo si lo único distinto es el nombre: con la lista cambiada, quien sale al rehacerlo lo pudo elegir quien la cambió.
  const otrosNombres = firma === "ok" && !mismosNombres && !r.motivos.length ? ganadoresRehechos(r.nombres, r.ganadores) : null;
  return {
    lista,
    firma,
    ganador,
    cadena,
    mal: r.veredicto === "mal" || ganador === "bad",
    r,
    otrosNombres,
    repetido: false,
    otraVez: [],
    selladaDespues: false,
    suEnlace: new Map(),
    cercanos: [],
    enLaOtraRed: null,
  };
}

/**
 * El sello que atestigua un sorteo: el del contrato o, si ya no lo guarda, el de su transacción. Ese viene sin número, y el del enlace no
 * se comprueba.
 */
function selloDe(r: Revision): (SelloSinNumero & { id?: string }) | null {
  if (r.registro?.sello) return r.registro.sello;
  if (r.fuente !== "historial" || !r.historial?.ok) return null;
  const { organizer, listHash, count, round, closedAt } = r.historial.sello;
  return { organizer, listHash, count, round, sealedAt: closedAt };
}

type Lector = typeof import("./stellar/seals");
/** Lo que lee los contratos baja una sola vez, también si se pregunta por las dos redes juntas. Si no bajó, se pide de nuevo. */
let lector: Promise<Lector> | null = null;
const elLector = (): Promise<Lector> =>
  (lector ??= import("./stellar/seals").catch((e: unknown) => {
    lector = null;
    throw e;
  }));
/** Los sorteos de cada contrato, pedidos una sola vez: el primer show pregunta antes de que se comprueben los demás. Lo que falló se pide de nuevo. */
const pedidosAlContrato = new Map<string, Promise<Awaited<ReturnType<Lector["escanearContrato"]>>>>();
function leerElContrato({ contractId, rpcUrl }: ContratoOficial): NonNullable<ReturnType<typeof pedidosAlContrato.get>> {
  const ya = pedidosAlContrato.get(contractId);
  if (ya) return ya;
  const pedido = elLector().then((m) => m.escanearContrato(contractId, rpcUrl)).catch(() => null);
  pedidosAlContrato.set(contractId, pedido);
  void pedido.then((e) => void (e ?? pedidosAlContrato.delete(contractId)));
  return pedido;
}

/** El contrato en el que se buscan los otros sellos de una lista, si la cadena atestigua el suyo. */
const dondeSeBusca = ({ r, cadena }: Fila): ContratoOficial | null => (r.ancla.tipo === "oficial" && selloDe(r) && (cadena === "ok" || cadena === "pendiente") ? r.ancla.contrato : null);
/** La lista de ejemplo la sella cualquiera que prueba: de ella no se mira ni se dice nada. */
const seBusca = (f: Fila): boolean => !HUELLAS_DE_EJEMPLO.has(selloDe(f.r)?.listHash ?? "");

/** Si un sello de ese contrato no está en el enlace. De los sorteos que todavía no se comprobaron se sabe solo el número que dice el enlace. */
function fueraDelEnlace(contrato: ContratoOficial, esElMismoSello: Lector["esElMismoSello"]): (x: ChainRaffle) => boolean {
  const enElEnlace = new Set(entran.flatMap((s, i) => {
    const f = filas[i], a = anclaDe(s);
    return f ? clavesDelSorteo(s, f.r) : a.tipo === "oficial" ? [claveDeNumero(a.contrato, a.id)] : [];
  }));
  // Los del enlace se reconocen por su número. Por lo que dice su sello, solo los que atestigua el historial, que no traen número: si no,
  // un segundo sello igual con otro número quedaría escondido.
  const suyos = filas.flatMap((f) => {
    const s = dondeSeBusca(f)?.contractId === contrato.contractId ? selloDe(f.r) : null;
    return s !== null && s.id === undefined ? [s] : [];
  });
  return (x) => !enElEnlace.has(claveDeNumero(contrato, x.id)) && !suyos.some((s) => esElMismoSello(x, s));
}

/** Los otros sellos de la lista de `sello`, y si además otra cuenta la selló después. */
function otrosDeLaLista(sello: NonNullable<ReturnType<typeof selloDe>>, todos: readonly ChainRaffle[], fuera: (x: ChainRaffle) => boolean, esElMismoSello: Lector["esElMismoSello"]): Pick<Fila, "otraVez" | "selladaDespues"> {
  // El número del suyo, también si lo atestigua el historial y el contrato todavía lo guarda.
  const suyo = { ...sello, id: sello.id ?? todos.find((x) => esElMismoSello(x, sello))?.id }, ajenos = deOtraCuenta(suyo, todos.filter(fuera));
  return { otraVez: todos.filter((x) => x.listHash === sello.listHash && x.id !== sello.id && fuera(x) && !ajenos.despues.includes(x)), selladaDespues: ajenos.despues.length > 0 };
}

/** Lo mismo para uno solo, antes de su show: quien se va con quién ganó tiene que haberse enterado (`evento-shows.ts`). Lo dice como su tarjeta. */
async function otroSorteo(i: number): Promise<(() => string) | null> {
  const f = filas[i], contrato = f && dondeSeBusca(f), sello = f && selloDe(f.r);
  if (!contrato || !sello || !seBusca(f)) return null;
  // Las dos redes se preguntan a la vez. Que uno de Oficial se haya probado antes no hace falta saberlo para verlo: lo dice su tarjeta.
  const enOficial = contrato.red === "testnet" ? enLaOtra(f, sello, contrato) : null;
  const leido = await leerElContrato(contrato), { esElMismoSello } = await elLector();
  const [otro] = leido ? otrosDeLaLista(sello, leido.todos, fueraDelEnlace(contrato, esElMismoSello), esElMismoSello).otraVez : [];
  if (otro) return () => hayOtro(otro, otro.organizer !== sello.organizer);
  return (await enOficial)?.length ? () => t("otraRedOficial") : null;
}
/** Los que se cerraron antes con esa lista en la otra red y no están en el enlace. Vacío si no hacía falta preguntar. `null` si no contestó. */
async function enLaOtra(f: Fila, sello: NonNullable<ReturnType<typeof selloDe>>, { red }: ContratoOficial): Promise<ChainRaffle[] | null> {
  const donde = seBusca(f) ? dondeMirarEnLaOtra(red, sello) : null;
  if (!donde) return [];
  const leido = await leerElContrato(donde), { esElMismoSello } = await elLector();
  return leido && losDeAntes(sello, leido.todos.filter(fueraDelEnlace(donde, esElMismoSello)));
}
const hayOtro = (x: ChainRaffle, ajeno: boolean): string => t(ajeno ? "evSelloOtraCuenta" : "evSelloOtraVez").replace("{id}", x.id);

/** Cuánto espera el veredicto de un evento de Prueba a Oficial. Si contesta después, la página se pinta de nuevo con lo que dijo. */
const ESPERA_DE_LA_OTRA_MS = 3_000;
/** De algún sorteo de Prueba no se pudo saber si su lista ya se había cerrado en Oficial. */
let laOtraNoContesto = false;
/** Cuántas de esas preguntas siguen en camino, con el veredicto ya dicho. */
let sinContestar = 0;
/** Con la revisión en curso se pinta al terminar. */
const pintarSiYaEsta = (): void => void (revisando || pintar());
async function esperarALaOtra(todas: Promise<unknown>): Promise<void> {
  let reloj = 0;
  const llego = await Promise.race([todas.then(() => true), new Promise<boolean>((r) => (reloj = window.setTimeout(r, ESPERA_DE_LA_OTRA_MS, false)))]);
  window.clearTimeout(reloj);
  if (llego) return;
  sinContestar++;
  void todas.then(() => {
    sinContestar--;
    pintarSiYaEsta();
  });
}

/**
 * Los otros sellos de cada lista del evento, como en verificar (`renderSeals`). También de los que atestigua el historial: el contrato
 * puede guardar otro con la misma lista.
 * Se recorre una vez cada contrato. Si el RPC no contesta no se marca nada en
 * las tarjetas, y debajo de la lista se dice que no se pudo mirar.
 */
async function buscarOtrosSellos(): Promise<void> {
  const porContrato = new Map<string, { contrato: ContratoOficial; filas: Fila[] }>();
  for (const f of filas) {
    const contrato = dondeSeBusca(f);
    if (!contrato) continue;
    const g = porContrato.get(`${contrato.red}:${contrato.contractId}`) ?? { contrato, filas: [] };
    g.filas.push(f);
    porContrato.set(`${contrato.red}:${contrato.contractId}`, g);
  }
  if (!porContrato.size) return;
  const todas = [...porContrato.values()].flatMap((g) => g.filas.filter(seBusca)).length === filas.length;
  const { esElMismoSello, SCAN_MAX } = await elLector();
  for (const { contrato, filas: deEste } of porContrato.values()) {
    const hayQueMirar = deEste.some(seBusca);
    // La otra red se pregunta a la vez. Si Oficial no contesta por uno de Prueba, se dice. Al revés no hay nada que decir, ni que esperar.
    const deLaOtra = deEste.map(async (f) => {
      const sello = selloDe(f.r), antes = sello && (await enLaOtra(f, sello, contrato).catch(() => null));
      if (antes) f.enLaOtraRed = antes[0] ?? null;
      else if (contrato.red === "testnet") laOtraNoContesto = true;
    });
    const e = await leerElContrato(contrato);
    if (contrato.red === "testnet") await esperarALaOtra(Promise.all(deLaOtra));
    else void Promise.all(deLaOtra).then(pintarSiYaEsta);
    if (!e) {
      if (hayQueMirar) otrosSinMirar = "fallo";
      continue;
    }
    const { todos, truncated } = e;
    leidosDelContrato.set(contrato.contractId, { todos, truncated });
    if (truncated && hayQueMirar) otrosSinMirar ??= { tope: SCAN_MAX, todas };
    const fuera = fueraDelEnlace(contrato, esElMismoSello);
    for (const f of deEste) {
      const sello = selloDe(f.r);
      if (!sello || !seBusca(f)) continue;
      Object.assign(f, otrosDeLaLista(sello, todos, fuera, esElMismoSello));
      for (const x of f.otraVez) {
        const enlace = await enlaceDelOtro({ names: f.r.nombres, net: contrato.red, contract: contrato.contractId }, x, x.organizer !== sello.organizer);
        if (enlace) f.suEnlace.set(x.id, enlace);
      }
      f.cercanos = cercanosDe(sello, todos, fuera);
    }
  }
}

/**
 * La noche de cada cuenta del evento: los sellos de esa cuenta alrededor del evento, leídos del contrato (lo que ya leyó
 * `buscarOtrosSellos`) o, si el contrato ya no guarda los sorteos, del historial de la red. Solo de los sorteos que la
 * cadena atestiguó. Si no se pudo leer, no se afirma nada y se dice.
 */
async function buscarLaNoche(N: LaNoche): Promise<void> {
  const anclas = anclasDelEvento(N);
  if (!anclas.length) return;
  // El sorteo de un sello se ata por su número (`historial-noche.ts`): no hace falta pedir la firma de cada ronda.
  noche = await N.nochesDe(
    anclas,
    {
      delContrato: (c) => leidosDelContrato.get(c) ?? null,
      historial: async (op) => (await import("./stellar/historial-noche")).nocheDeLaCuentaEnElHistorial(op),
    },
    { ignorar: HUELLAS_DE_EJEMPLO },
  );
  // Los sorteos del enlace que no se pudieron comprobar no faltan: están acá, y su tarjeta dice qué pasó.
  const delEnlace = sorteosDelEnlace();
  noche = { ...noche, noches: noche.noches.map((n) => N.conLosDelEnlace(n, delEnlace)) };
  // Un evento largo va en varios enlaces: los sorteos de las otras partes no faltan, van en otro enlace del mismo evento.
  const otras = evento?.otras ?? [];
  if (otras.length) noche = { ...noche, noches: noche.noches.map((n) => N.conOtrasPartes(n, otras)) };
  else if (evento && N.esUnaParte(evento.titulo)) {
    // Una parte que no nombra a las otras (así son las que se armaron sin la noche a la vista): no se puede decir que
    // falta un sorteo que tal vez va en otra parte. Se dice sin color.
    const sinAcusar = noche.noches.map(N.sinAcusarSinLasOtras);
    parteSinOtras = sinAcusar.some((x) => x.movidos > 0);
    noche = { ...noche, noches: sinAcusar.map((x) => x.noche) };
  }
}

/**
 * Cómo nombra el enlace a cada uno de sus sorteos, se haya podido comprobar o no: la huella de su lista con su ronda, y
 * su número y la transacción de su sello si los trae.
 */
function sorteosDelEnlace(): SorteoDelEnlace[] {
  return filas.map((f, i) => {
    const stx = entran[i]?.stx;
    const a = f.r.ancla;
    return {
      listHash: f.r.huella,
      round: f.r.ronda,
      ...(f.mal ? { mal: true } : {}),
      ...(a.tipo === "oficial" ? { id: a.id, contract: a.contrato.contractId } : {}),
      ...(stx ? { stx: stx.toLowerCase() } : {}),
    };
  });
}

/** Los sorteos del evento que la cadena atestiguó, como anclas de la noche. */
function anclasDelEvento(N: LaNoche): AnclaDeLaNoche[] {
  return filas
    .map((f) => (f.mal || (f.cadena !== "ok" && f.cadena !== "pendiente") ? null : N.anclaDeLaNoche(f.r)))
    .filter((a): a is AnclaDeLaNoche => a !== null);
}

/** La tanda de cada sorteo, por cuenta y por la hora del sello, y quién entró y salió desde la anterior. */
function calcularTandas(N: LaNoche): void {
  const sellos = filas.map((f) => {
    const s = f.mal ? null : f.r.registro?.sello ?? null;
    const h = !f.mal && f.r.historial?.ok ? f.r.historial.sello : null;
    return { organizer: s?.organizer ?? h?.organizer, sealedAt: s?.sealedAt ?? h?.closedAt };
  });
  // Con un sorteo fuera de la cuenta (no cuadra o no se pudo comprobar) no se puede decir Tanda i de n de este evento.
  const falta = sellos.some((s) => !s.organizer || s.sealedAt === undefined);
  const numeros = falta ? sellos.map(() => null) : N.tandasDelEvento(sellos);
  tandas = numeros.map((x, i) => {
    if (!x) return null;
    // La anterior de la misma cuenta: la que tiene el número de antes.
    const j = numeros.findIndex((y, k) => !!y && y.i === x.i - 1 && sellos[k]?.organizer === sellos[i]?.organizer);
    const antes = j >= 0 ? entran[j] : undefined;
    const ahora = entran[i];
    return { ...x, antes: j, cambios: antes && ahora ? cambiosDeNombres(N, antes.names, ahora.names) : null };
  });
}

/**
 * Quién entró y quién salió entre dos listas, para escribirlo. Con líneas de persona (quienes entraron con su cuenta) no
 * hay nombres que decir: esas líneas son códigos y no se muestran, así que no se dice nada de los cambios. Con una lista con
 * códigos tampoco: son otros en cada sorteo, y la misma gente se vería como si hubieran salido todos.
 */
function cambiosDeNombres(N: LaNoche, antes: readonly string[], ahora: readonly string[]) {
  if ([...antes, ...ahora].some((l) => esCodigo(l) || esLineaDePersona(nombreDePersona(l)))) return null;
  // Por persona y sin repetidos: quien sigue con otra cantidad de participaciones no salió ni entró.
  const personas = (lista: readonly string[]): string[] => [...new Set(lista.map(nombreDePersona))];
  const van = ({ entraron, salieron }: { entraron: string[]; salieron: string[] }): number => entraron.length + salieron.length;
  const cambios = N.cambiosEntreTandas(personas(antes), personas(ahora));
  // Las mismas personas con otra cantidad de participaciones: la lista no es la misma, así que no se dice que lo sea.
  return van(cambios) === 0 && van(N.cambiosEntreTandas(antes, ahora)) > 0 ? null : cambios;
}

/** El bloque de la noche, debajo de los sorteos: lo que se vio de cada cuenta y lo que no se pudo mirar. Con la noche apagada, nada. */
function pintarNoche(): void {
  const N = laNoche;
  if (!N) return;
  const caja = document.getElementById("ev-noche");
  if (!caja) return;
  const lineas: LineaDeLaNoche[] = noche
    ? noche.noches.flatMap((n) => N.lineasDeLaNoche(n, { conEvento: true, hora: N.horaDeLaNoche(n, getLang(), t), t }))
    : mirandoLaNoche
      ? [{ tipo: "neutral", texto: t("nocheMirando") }]
      : [];
  if (noche?.sinMirar) lineas.push({ tipo: "neutral", texto: t("nocheSinMirar") });
  if (nocheLarga) lineas.push({ tipo: "neutral", texto: t("nocheLarga") });
  if (parteSinOtras) lineas.push({ tipo: "neutral", texto: t("nocheParteSinOtras") });
  const html = N.htmlDeLaNoche(lineas, t("nocheTitulo"), t("nocheOjo"));
  if (html === nocheHtml) return;
  nocheHtml = html;
  caja.innerHTML = html;
}

/** Una línea de "Lo que se comprobó" dentro de un sorteo. */
function fila(etiqueta: string, e: Estado | undefined, detalle: string, mono = false): string {
  const clase = e === "ok" ? "ok" : e === "bad" ? "bad" : e === "sin-red" ? "pending" : "working";
  return `<li class="check ${clase}"><b>${esc(etiqueta)}</b><span${mono ? ' class="mono"' : ""}>${esc(detalle)}</span></li>`;
}

/**
 * La fila de la cadena: su estado en la lista de comprobaciones y lo que dice. `sinHistorial`: el contrato ya
 * no guarda el sorteo y el historial no pudo confirmarlo; no es falta de conexión sin más, y el porqué va en la nota.
 */
function filaCadena(c: EstadoCadena, delHistorial = false, sinHistorial = false): string {
  const estado: Estado | undefined = c === "ok" ? "ok" : c === "mal" || c === "ajeno" || c === "falta" ? "bad" : "sin-red";
  const texto =
    c === "ok"
      ? t(delHistorial ? "evCadenaHistorial" : "evCadenaOk")
      : c === "ajeno"
        ? t("evCadenaAjena")
        : c === "mal"
          ? t("evCadenaMal")
          : c === "falta"
            ? t("evCadenaFalta")
            : c === "pendiente"
              ? t("evCadenaPendiente")
              : t(sinHistorial ? "evCadenaSinHistorial" : "evSinRedCorto");
  return fila(t("evChkCadena"), estado, texto);
}

const esDePrueba = ({ r }: Fila): boolean => r.ancla.tipo === "oficial" && r.ancla.contrato.red === "testnet";
/** Si se puede decir quién ganó: el sorteo cuadra, se pudo rehacer y nada lo desmiente. */
const seSabe = (f: Fila): boolean => f.r.veredicto !== "mal" && f.ganador === "ok" && CON_TESTIGO.has(f.cadena);

/** Quiénes ganaron y quiénes quedaron de suplentes, por su lugar en la lista. Lo decide lo sellado, nunca el enlace, como en Comprobar. */
const repartoDe = ({ registro, historial, ganadores }: Revision): Reparto => repartir(registro?.sello?.meta ?? (historial?.ok ? historial.sello.meta : ""), ganadores);

/** El premio de un sorteo, del sello si se leyó: el del enlace se puede cambiar a mano. Sin la regla de los suplentes, que se dice con sus nombres. */
function elPremio(f: Fila | undefined, s: SorteoDelEvento): string {
  const reparto = f && repartoDe(f.r);
  if (reparto?.suplentes.length) return reparto.que;
  const porDefecto = (["es", "en"] as const).map((l) => textos(l)[META_POR_DEFECTO]).filter((x): x is string => typeof x === "string");
  return f ? premioDe(f.r, s.prize, porDefecto) : (s.prize ?? "");
}

/** Si ya se puede decir quién ganó ese sorteo: su show se vio en este aparato (`shows-vistos.ts`). Va por lo que se rehízo, nunca por lo que dice el enlace. */
const seVio = (f: Fila): boolean => yaSePuedeDecir(claveDelShow(f.r)) || seVioEnVivo(f);
/** Lo siguió en vivo o en la sala, con este aparato. Solo por el número que atestigua el contrato: el del enlace lo escribe quien quiera. */
function seVioEnVivo({ r }: Fila): boolean {
  const id = r.registro?.sello?.id;
  return r.ancla.tipo === "oficial" && id !== undefined && loSiguioEnVivo({ red: r.ancla.contrato.red, contrato: r.ancla.contrato.contractId, id }, repartoDe(r).ganan.length);
}

/** Un orden de turnos y un Amigo secreto no tienen show, como en la herramienta. */
const esDeShow = (s: SorteoDelEvento, k: number, premio: string): boolean => !esOrdenDeTurnos(s.names, k, premio) && !isSecretSanta(s.names.length, k, premio);
/** Quién ganó se sabe y se descubre en un show. */
function tieneShow(i: number): boolean {
  const f = filas[i], s = entran[i];
  return !!f && !!s && seSabe(f) && esDeShow(s, repartoDe(f.r).ganan.length, elPremio(f, s));
}
/** Esta persona todavía no vio su show: la página no dice quién ganó en ningún lado. */
const callado = (i: number): boolean => tieneShow(i) && !seVio(filas[i] as Fila);
/** Se puede escribir a quién le tocó, también lo que lo cuenta de costado: a quién se le pagó, a quién nombra el enlace o quién salió de la lista. */
const seDice = (i: number): boolean => !!filas[i] && filas[i].cadena !== "libre" && (seVio(filas[i]) || (seSabe(filas[i]) && !callado(i)));
/** Los que tienen su show por delante. El que está dos veces en el enlace se ve en su primera tarjeta. */
const porVer = (): number[] => filas.flatMap((f, i) => (!f.repetido && callado(i) ? [i] : []));

/** "Tanda 2 de 6 de este evento. Desde la tanda anterior entraron 2: Ana, Beto." */
function lineaDeTanda(N: LaNoche, x: NonNullable<(typeof tandas)[number]>): string {
  // Un evento en partes cuenta acá solo las tandas de esta parte: Comprobar cuenta las del evento entero.
  const tanda = N.textoDeTanda(x.i, x.n, t, !!evento && ((evento.otras?.length ?? 0) > 0 || N.esUnaParte(evento.titulo)));
  // Quien salió de la lista casi siempre es quien ganó el sorteo de antes. Si ese no se vio, o no se pudo saber quién ganó, no se dice.
  return x.cambios && seDice(x.antes) ? `${tanda}. ${N.textoEntreTandas(x.cambios, t)}` : tanda;
}

/** Su comprobante no dice estar guardado, y no es la lista de ejemplo. Se sabe antes de comprobar nada. */
const estaSinGuardar = (s: SorteoDelEvento): boolean => anclaDe(s).tipo === "libre" && queEsSinGuardar(s) !== "ejemplo";

function tarjeta(s: SorteoDelEvento, i: number): string {
  const f = filas[i], cerrado = callado(i);
  const sello = f?.r.registro?.sello ?? null;
  // El sello de la transacción, si es el testigo porque el contrato ya no guarda el sorteo.
  const delHistorial = f?.r.fuente === "historial" && f.r.historial?.ok ? f.r.historial.sello : null;
  // El premio y la fecha, del sello si se leyó: los del enlace se pueden cambiar a mano.
  // De uno sin guardar, el premio es un texto que escribió quien armó el enlace, y en un título puede decir que ganó alguien.
  const premioCadena = estaSinGuardar(s) ? "" : elPremio(f, s);
  const premio = premioCadena.trim() ? premioCadena : t("evSinPremio");
  // La fecha del enlace solo mientras se revisa uno que dice estar guardado. Si no lo está, o la cadena no lo atestiguó, sería una fecha que
  // nadie respalda.
  const fecha = sello?.sealedAt ?? delHistorial?.closedAt ?? (!f && anclaDe(s).tipo !== "libre" ? s.sealedAt : undefined);
  // El número del sorteo, solo si la cadena lo atestiguó: es el que la sala anotó durante la espera.
  const numero = sello && f && (f.cadena === "ok" || f.cadena === "pendiente") ? `, #${sello.id}` : "";
  // Con el sello del historial el número no se comprueba: el sorteo se reconoce por la fecha en que cerró
  // y por el código de la transacción del sello. El número del enlace va aparte, en lo técnico.
  const codigo = delHistorial && f && f.cadena === "ok" ? `, ${t("evSelloCodigo").replace("{c}", codigoDelSello(delHistorial))}` : "";
  const cuando = (fecha ? t("evSellado").replace("{f}", fechaLarga(fecha, getLang())) : "") + numero + codigo;
  const estado = (e: Estado | undefined): string => (e === "ok" ? t("evOk") : e === "bad" ? t("evMalo") : e === "sin-red" ? t("evSinRedCorto") : "");
  // Un orden de turnos se muestra como orden, como en el resultado y en la verificación: nunca como «Ganaron». Una lista de personas
  // nunca es un orden, también como en la verificación.
  // Lo decide el premio sellado: con el del enlace, quien lo manda podría borrar quién ganó qué, o al revés.
  const { suplentes } = f ? repartoDe(f.r) : { suplentes: [] }, ganan = s.ganadores.slice(0, s.ganadores.length - suplentes.length);
  const turnos = esOrdenDeTurnos(s.names, ganan.length, premioCadena);
  const filasHtml = [
    fila(t("evChkLista"), f?.lista, f ? (f.lista === "ok" ? `${f.r.huella.slice(0, 16)}…` : t("evListaMal")) : "", true),
    fila(t("evChkFirma"), f?.firma, estado(f?.firma)),
    // De uno sin guardar no hay un resultado que rehacer: lo que falta es su registro.
    ...(f?.cadena === "libre" ? [fila(t("evChkCadena"), "sin-red", t("vSinGuardar"))] : [fila(t(turnos ? "evChkOrden" : "evChkGanador"), f?.ganador, estado(f?.ganador))]),
    ...(f && !SIN_GUARDAR.has(f.cadena) ? [filaCadena(f.cadena, !!delHistorial, f.r.falta === "sin-historial")] : []),
  ];
  const nota = !f
    ? ""
    : f.cadena === "ejemplo"
      ? t("demoBanner")
      : f.cadena === "ok"
        ? t(delHistorial ? "evAncladoHistorial" : "evAnclado")
        : f.r.falta === "sin-historial"
          ? t(porQueSinHistorial(f.r))
          : "";
  // Los avisos: el repetido, en rojo; otro sorteo con la misma lista, con lo que se sorteó ahí, y lo parecido, en gris.
  const avisos = f
    ? [
        ...(f.repetido ? [`<p class="note" style="font-weight:800;color:var(--magenta-ink)">⚠ ${esc(t("evRepetido"))}</p>`] : []),
        ...f.otraVez.map(
          (x) => {
            const enlace = f.suEnlace.get(x.id), ajeno = x.organizer !== (sello ?? delHistorial)?.organizer;
            return (
              `<p class="note" style="font-weight:800">${esc(hayOtro(x, ajeno))} ${esc(queSeSorteo(x, t, getLang(), ajeno))}</p>` +
              (enlace ? `<p class="ev-otro">${botonDelOtro(enlace, t("otroVer").replace("{id}", x.id)).outerHTML}</p>` : "")
            );
          },
        ),
        // De la otra red, cuándo fue y para cuántos: sin su premio ni un botón, que es de otra cuenta. Haberla probado antes es normal.
        ...(f.enLaOtraRed
          ? [
              esDePrueba(f)
                ? `<p class="note" style="font-weight:800">${esc(t("otraRedOficial"))} ${esc(queSeSorteo(f.enLaOtraRed, t, getLang(), true))}</p>`
                : `<p class="note">${esc(t("otraRedPrueba"))}</p>`,
            ]
          : []),
        ...(f.selladaDespues ? [`<p class="note">${esc(t("otroDespues"))}</p>`] : []),
        ...f.cercanos.map((x) => `<p class="note">${esc(t("evSelloCercano").replace("{id}", x.id))}</p>`),
      ].join("")
    : "";
  // Lo técnico, plegado y en el idioma de ahora: de quién y dónde, y lo que falló.
  const lineas = f ? detalleTecnico(f.r, comprobanteDe(s)) : [];
  // Igual que arriba: de un sorteo que la cadena no atestigua no se dice quién sale, porque la lista y el número los puso el enlace.
  // Y de uno que esta persona no vio tampoco: arriba ya dice que no cuadra.
  if (f?.otrosNombres && CON_TESTIGO.has(f.cadena) && seDice(i)) {
    // Lo que dice el enlace lo escribió quien compartió: una línea de persona no se muestra ni acá.
    const enlace = ganadoresDelEnlaceVisibles(s.ganadores, s.names);
    const resultado = f.otrosNombres.join(", ") || "—";
    lineas.push(t("evTechNombres").replace(/\{[ab]\}/g, marca => marca === "{a}" ? enlace : resultado));
  }
  if (sello && f?.r.ancla.tipo === "oficial") {
    lineas.unshift(`${f.r.ancla.contrato.red}, ${f.r.ancla.contrato.contractId}, #${sello.id}, ${sello.organizer}`);
  }
  // Lo técnico del verde que salió del historial: la transacción, el ledger y lo que ese camino no revisa.
  if (f?.r.veredicto === "verde") lineas.push(...detalleDelHistorial(f.r, comprobanteDe(s)));
  const tecnico = lineas.length
    ? `<details class="tecnico"><summary>${esc(t("tecnicoT"))}</summary><p class="entity">${lineas.map(esc).join("<br>")}</p></details>`
    : "";
  // La cuenta de la lista: las dos cuando no es una participación por persona, con la regla de todos
  // (`seCuentaPorPersona`). El enlace del evento junta sorteos distintos y hoy no lleva el modo de cada uno:
  // sin `?modo=varias` en la dirección ni la bandera de construcción, agrupa solo un reparto entero.
  // Quien ganó, por persona solo cuando la cuenta también es por persona: la marca (k/m) es interna, la tarjeta nombra.
  // Quien salió más de una vez va una sola vez, con su cuenta; en un orden de turnos no se junta a nadie.
  // Con un premio distinto por lugar tampoco: cada lugar dice el suyo.
  const sueltos = turnos || cadaUnoConLoSuyo(premio, ganan.length) !== null, modos = requestedMode() === "varias" || modesFlagOn();
  const { personas, participaciones, ganadores } = quienEnLaTarjeta(getLang(), { names: s.names, ganadores: ganan }, modos, sueltos);
  // Quienes quedaron de suplentes no ganaron: van aparte, con los nombres que salen de rehacer el sorteo.
  const deSuplentes = quienEnLaTarjeta(getLang(), { names: s.names, ganadores: suplentes.map((i) => filaVisible(f?.r.nombres[i] ?? "", i)) }, modos, true).ganadores;
  // Con una lista de personas, lo comprobado es el lugar de cada ganadora en la lista sellada, y solo con el ganador en verde.
  // El nombre que trae el enlace va al lado, como dato de quien compartió.
  const porLugar = ganadorasPorLugar(f?.r.nombres.length ? f.r.nombres : s.names, f?.ganador === "ok" ? f.r.ganadores.slice(0, ganan.length) : null, ganan);
  const cuantas = porLugar ? ganan.length : ganadores.length;
  const cuenta =
    personas === participaciones
      ? t("evPersonas").replace("{n}", String(personas))
      : t("evPersonasPart").replace("{n}", String(personas)).replace("{k}", String(participaciones));
  // Con su show por delante la tarjeta ofrece solo eso, y mientras se mira no se sabe si lo tiene. Los demás llevan siempre su comprobante:
  // sin show acá es el único camino a quién ganó, y Comprobar también lo muestra antes de nombrar a nadie.
  const comprobante = cerrado || !f ? "" : `<div class="row"><a class="ghost" href="${esc(verificar[i] ?? "/verificar.html")}" target="_blank" rel="noopener">${esc(t("evVerificar"))} ↗</a></div>`;
  // La que todavía no dice quién ganó muestra lo que se llevaba, esperando. Con un premio por persona, los tres primeros lugares.
  const esperan = cerrado ? (cadaUnoConLoSuyo(premio, ganan.length)?.map((x) => x.premio).slice(-3) ?? [premio]) : [];
  return (
    `<section class="block ev-sorteo"${cerrado ? ` data-por-ver="${esc(JSON.stringify(esperan))}"${premioCadena.trim() ? "" : " data-sin-premio"}` : ""}>` +
    `<div class="head"><h2>${esc(premiosEnElOrdenQueSalen(premio, getLang()))}</h2><span class="kicker">${esc(cuando)}</span></div>` +
    `<div class="body">` +
    // Quién ganó se dice recién con el sorteo rehecho, sin nada que lo desmienta y con la cadena de testigo, como en Comprobar: los datos del
    // enlace cierran solos, y con un número inventado harían ganar a cualquiera. De uno sin guardar se dice eso, y no se nombra a nadie.
    // Un sorteo repetido en el enlace sí cuadra: lo dice su aviso.
    (cerrado
      ? ""
      : !f
      ? htmlSinDecirQuien(t("evMirandoQuien"), s.ganadores.length)
      : f.r.veredicto === "mal" || f.ganador === "bad"
        ? htmlSinDecirQuien(t("evSinQuienMal"))
        : f.cadena === "libre"
        ? htmlSinDecirQuien(t("evSinAnclar"))
        : f.cadena === "falta"
          ? htmlSinDecirQuien(t("evSinQuienFalta"))
          : f.ganador === "sin-red" || !CON_TESTIGO.has(f.cadena)
            ? htmlSinDecirQuien(t("evSinQuienRed"))
            : htmlDeQuienGano(t(turnos ? "turnsResultTitle" : cuantas > 1 ? "evGanaron" : "evGano"), ganadores, porLugar, turnos ? "" : premio, { rotulo: t(deSuplentes.length === 1 ? "vSuplente" : "vSuplentes"), quienes: deSuplentes })) +
    `<p class="note">${esc(cuenta)}</p>` +
    (tandas[i] && laNoche ? `<p class="note ev-tanda">${esc(lineaDeTanda(laNoche, tandas[i]))}</p>` : "") +
    // Con sorteos de los dos modos en el evento, cada uno de Prueba lo dice. Si son todos, alcanza con el rótulo de arriba.
    (hayModoOficial && s.net === "testnet" && deLosDosModos(entran) ? `<p><span class="kicker marca-prueba">${esc(t("msgPrueba"))}</span></p>` : "") +
    avisos +
    `<ul class="checks">${filasHtml.join("")}</ul>` +
    tecnico +
    (nota ? `<p class="note">${esc(nota)}</p>` : "") +
    // Los premios de una campaña, tal como los guardó su contrato: el depósito, las bases y el pago de cada
    // premio. Un sorteo sin premio no los tiene y el espacio queda vacío (nada que mostrar).
    (f && seDice(i) ? htmlDeLosPremios(f.r, getLang()) : "") +
    // El último renglón queda a la vista: el comprobante o, si todavía no se vio, solo su show.
    comprobante +
    (cerrado && !f?.repetido ? `<div class="row">${shows.boton(i)}</div>` : "") +
    `</div></section>`
  );
}

/**
 * El logo que trajo el enlace corto del evento, si trajo uno (`c.ts` lo dejó para esta ruta). Sale debajo
 * del veredicto, solo en verde o amarillo, y nunca decide nada (src/ui/logo-franja.ts).
 */
const logoDelEnlace = tomarLogoEntrante(location.pathname + location.hash);
// El corto con el que se llegó quedó guardado con su logo: sin decirlo acá, Mandar no lo encontraba y armaba otro sin la marca.
if (logoDelEnlace) ponerLogoDeRuta(rutaDe(location.href), logoDelEnlace);
/** El último veredicto: la franja se pinta con este aunque su trozo llegue tarde. */
let estadoDelLogo: "ok" | "partial" | "bad" | "working" = "working";
/** La franja baja aparte y solo si el enlace trajo un logo: un evento sin logo no carga su código. */
function franjaDelLogo(): void {
  if (!logoDelEnlace) return;
  void import("./ui/logo-franja").then((m) => m.pintarFranja(logoDelEnlace, estadoDelLogo)).catch(() => undefined);
}

/**
 * Los veredictos en los que faltó leer algo de la red: llevan adentro el botón que lo vuelve a intentar. Quien abre el enlace desde un
 * chat no siempre tiene a mano cómo recargar la página.
 */
const seReintenta = (titulo: string): boolean =>
  titulo === "evTituloSinRed" || titulo === "evTituloNocheSinMirar" || (titulo === "evTituloSinNoche" && conNoche);

/** El veredicto de arriba: el color, el rótulo chico, el titular y lo que sigue. */
function veredicto(estado: "ok" | "partial" | "bad" | "working", kicker: string, titulo: string, detalle: string, aviso = ""): void {
  estadoDelLogo = estado;
  franjaDelLogo();
  $("ev-veredicto").className = `verdict ${estado}`;
  // Un evento de Prueba lo dice arriba y en cualquier color (con los dos modos a la vista, como la verificación de un sorteo).
  const modo = veredictoConModo({ estado, kicker: t(kicker), detalle, prueba: hayModoOficial && eventoEsDePrueba(entran) ? rotuloDePrueba(entran, t(kicker), t) : "" }, t);
  $("ev-kicker").textContent = modo.kicker;
  $("ev-kicker").classList.toggle("marca-prueba", modo.marca);
  $("ev-veredicto-t").textContent = t(titulo);
  $("ev-detalle").textContent = modo.detalle;
  const caja = $("ev-aviso");
  caja.textContent = aviso;
  caja.style.display = aviso ? "" : "none";
  $("ev-otra-vez").hidden = !seReintenta(titulo);
}

/**
 * Qué hacer con un evento en rojo, como en Comprobar. Si todo lo que falla es del enlace (llegó cambiado, repite un sorteo o nombra a otra
 * persona), se pide de nuevo. Con uno que falla por lo que quedó sellado, otro enlace da el mismo rojo: se pregunta qué pasó.
 */
const queHacerConElEvento = (): string =>
  t(filas.filter((f) => f.mal).every((f) => !f.r.motivos.length || queHacer(f.r) === "vQueHacer") ? "vQueHacer" : "vQuePaso");

function pintarVeredicto(): void {
  // El titular de la página es el veredicto, siempre. El nombre del evento va en
  // la lista, aparte (`pintarLista`): con el título como titular, un enlace con
  // "✅ Todo cuadra" de título se leía verde aunque la caja dijera que no.
  if (sinSorteos) {
    veredicto("working", "evKickerRevisando", "evTituloRevisando", "");
    return decirQueNoHay($("ev-kicker"), $("ev-veredicto-t"), $("ev-detalle"));
  }
  // Un enlace que llegó cortado no es una trampa: le falta una parte, y se dice qué hacer. Sin ninguno, no se cortó nada.
  if (claveError === "vSinEnlace") return veredicto("partial", "evKickerSinRed", "vSinEnlace", t("vSinEnlaceDetail"));
  if (claveError === "vNoProof") return veredicto("partial", "evKickerSinRed", "vNoProof", t("vNoProofDetail"));
  if (claveError === "vNavegadorViejo") return veredicto("partial", "evKickerSinRed", "vNavegadorViejo", t("vNavegadorViejoDetail"));
  if (claveError) return veredicto("partial", "evKickerError", "evTituloError", t(claveError));
  if (revisando) {
    const hechos = filas.length;
    return veredicto("working", "evKickerRevisando", "evTituloRevisando", t("evProgreso").replace("{i}", String(hechos)).replace("{n}", String(entran.length)));
  }
  // Varias cuentas en un mismo evento no es un error, pero se dice: el nombre
  // del evento no lo atestigua nadie.
  const cuentas = new Set(filas.map((f) => f.r.registro?.sello?.organizer).filter((x): x is string => !!x));
  const aviso = cuentas.size > 1 ? t("evVariasCuentas").replace("{n}", String(cuentas.size)) : "";
  // El verde exige que cada sorteo esté anclado en un contrato de Tinkazo y
  // coincida con su registro. Lo que no se pudo leer o no está en la cadena es
  // amarillo; lo que no coincide, o dice estar anclado donde no es, rojo.
  if (filas.some((f) => f.mal)) return veredicto("bad", "evKickerMal", "evTituloMal", `${t("evDetalleMal")} ${queHacerConElEvento()}`, aviso);
  // Uno sin guardar no entra acá: que no se puede comprobar no lo cambia ninguna conexión.
  if (filas.some((f) => f.cadena !== "libre" && (f.firma === "sin-red" || f.ganador === "sin-red" || f.cadena === "sin-red"))) {
    return veredicto("partial", "evKickerSinRed", "evTituloSinRed", t("evDetalleSinRed"), aviso);
  }
  if (filas.some((f) => f.cadena === "libre")) return veredicto("partial", "vSinGuardar", "evTituloParcial", t("evDetalleParcial"), aviso);
  if (filas.length > 0 && filas.every((f) => f.cadena === "ejemplo")) return veredicto("partial", "etqEjemplo", "demoBanner", "", aviso);
  if (filas.some((f) => f.cadena !== "ok")) return veredicto("partial", "evKickerParcial", "evTituloFalta", t("evDetalleFalta"), aviso);
  // La misma lista sellada otra vez, y ese sello no está acá: es la forma de
  // quedarse con el resultado que conviene. El verde no puede quedar como si nada.
  if (filas.some((f) => f.otraVez.length || (f.enLaOtraRed && esDePrueba(f)))) return veredicto("partial", "evKickerParcial", "evTituloSellos", t("evDetalleSellos"), aviso);
  // Todo cuadra, pero la noche todavía no se miró: el verde espera un rato, así nadie se queda con un Todo cuadra que
  // enseguida baja. Pasado ese rato sale con lo comprobado, y Esa noche sigue diciendo que mira.
  if (mirandoLaNoche && hayNocheQueMirar && !esperaVencida) return veredicto("working", "evKickerRevisando", "evTituloMirandoNoche", t("nocheMirando"), aviso);
  // La misma cuenta hizo otro sorteo esa noche y no está en el evento: la forma barata de quedarse con el que conviene.
  if (noche && laNoche?.veredictoDeLaNoche(noche.noches, { sinMirar: noche.sinMirar }) === "falta") {
    const detalle = laNoche?.faltanSoloDespues(noche.noches) ? "evDetalleNocheDespues" : "evDetalleNoche";
    return veredicto("partial", "evKickerParcial", "evTituloNoche", t(detalle), aviso);
  }
  // Una parte que no nombra a las otras no puede decir que la noche cuadra: lo que faltaría se dijo sin acusar, pero tampoco
  // se da por visto. Quien escribe el nombre de la parte no puede, con eso, quedarse con el verde.
  if (parteSinOtras) return veredicto("partial", "evKickerParcial", "evTituloParteSola", t("evDetalleParteSola"), aviso);
  // Lo mismo si el enlace nombra el sorteo como de otra parte: también lo escribe quien arma el enlace, y desde esta parte
  // no se ve si existe. Nombrarlo saca el amarillo de acusar, pero no da la noche por vista.
  if (noche?.noches.some((n) => (n.enOtraParte?.length ?? 0) > 0)) {
    return veredicto("partial", "evKickerParcial", "evTituloParteSola", t("evDetalleOtrasPartes"), aviso);
  }
  // La noche se terminó de mirar y no se pudo leer: sin la lectura no hay verde que afirme que no hay otro sorteo.
  if (sinLaNocheMirada) return veredicto("partial", "evKickerParcial", "evTituloSinNoche", t("evDetalleSinNoche"), aviso);
  if (hayNocheQueMirar && !mirandoLaNoche && (!noche || laNoche?.veredictoDeLaNoche(noche.noches, { sinMirar: noche.sinMirar }) === "sin-mirar")) {
    return veredicto("partial", "evKickerParcial", "evTituloNocheSinMirar", t("evDetalleNocheSinMirar"), aviso);
  }
  const testnet = filas.some((f) => f.r.ancla.tipo === "oficial" && f.r.ancla.contrato.red === "testnet");
  const detalle = hayModoOficial && deLosDosModos(entran) ? `${t("evDetalleOk")} ${t("evDetalleOkMezcla")}` : t(testnet ? "evDetalleOkTest" : "evDetalleOk");
  veredicto("ok", "evKickerOk", "evTituloOk", detalle, aviso);
}

/**
 * Hasta dónde se miraron los otros sorteos del contrato: una línea sin color para toda la página. Si alguna lista se repite, lo dice su
 * tarjeta. Que ninguna se repite se dice solo si se buscaron todas y ninguna tiene un sello posterior de otra cuenta: si no, dice nada más
 * entre cuáles se buscó. Un sello posterior no calla la línea, porque lo puede poner cualquiera. Con códigos tampoco se dice que ninguna
 * se repite: son otros en cada sorteo (`conCodigos`).
 */
function hastaDondeSeMiraron(conCodigos: boolean): string {
  const una = entran.length === 1;
  if (otrosSinMirar === "fallo" || laOtraNoContesto || sinContestar) return t(una ? "otroSinMirar" : "otroSinMirarVarios");
  if (!otrosSinMirar || filas.some((f) => f.otraVez.length || (f.enLaOtraRed && esDePrueba(f)))) return "";
  return hastaDondeSeMiro(!otrosSinMirar.todas || conCodigos || filas.some((f) => f.selladaDespues) ? "otroMiradosAlgunas" : una ? "otroMirados" : "otroMiradosVarios", otrosSinMirar.tope, t, getLang());
}

/** La lista de sorteos, con su estado. Antes de revisar, cada uno dice que se está mirando. */
function pintarLista(): void {
  const caja = $("ev-lista-box");
  if (!evento) {
    caja.style.display = "none";
    return;
  }
  // El nombre lo escribió quien armó el enlace: se muestra como eso, no como un titular.
  // Con la noche a la vista, sin signos de visto ni las palabras del veredicto: un nombre no puede leerse como lo que dijo la página.
  const nombre = laNoche ? laNoche.limpiarNombreDelEvento(evento.titulo) : evento.titulo.trim();
  $("ev-titulo").textContent = nombre;
  $("ev-nombre-box").style.display = nombre ? "" : "none";
  // Con alguno sin guardar, el título de la pestaña no repite ese nombre: puede decir que ganó alguien.
  document.title = nombre && !entran.some(estaSinGuardar) ? t("evTituloCon").replace("{n}", () => nombre) : "Tinkazo";
  $("ev-count").textContent = entran.length === 1 ? t("evUnSorteo") : t("evNSorteos").replace("{n}", String(entran.length));
  contarLasListasDelEvento(entran.map((s) => s.names));
  const volverElFoco = shows.guardarElFoco();
  $("ev-lista").innerHTML = entran.length ? entran.map((s, i) => tarjeta(s, i)).join("") : "";
  shows.acomodar();
  volverElFoco();
  // Que con códigos no se puede saber si la misma gente estuvo en otro sorteo se dice a la vista, igual que en Comprobar.
  const conCodigos = entran.some((s) => tieneCodigos(s.names));
  const otros = [hastaDondeSeMiraron(conCodigos), conCodigos ? t(entran.length === 1 ? "otroConCodigos" : "otroConCodigosVarios") : ""].filter(Boolean).join(" ");
  $("ev-otros").textContent = otros;
  $("ev-otros").hidden = !otros;
  // Sin sorteos todavía, de la lista queda solo cómo se llama el evento.
  if (sinSorteos) for (const x of caja.children) (x as HTMLElement).hidden = x.id !== "ev-nombre-box";
  pintarNoche();
}

function pintar(): void {
  pintarLista();
  pintarVeredicto();
  if (evento) pintarVolverAMirar(sinSorteos);
  ofrecerElVideo();
  ofrecerLosShows();
}

/**
 * Lo que arma y muestra un show baja aparte, mientras se comprueba. `undefined` mientras baja, y `null` si no hay ningún sorteo o no bajó.
 */
let volverAVer: typeof import("./ui/ofrecer-repeticion") | null | undefined = null;
let bajando: Promise<void> | null = null;
function traerVolverAVer(): Promise<void> {
  if (volverAVer) return Promise.resolve();
  volverAVer = undefined;
  const sigue = (m: typeof import("./ui/ofrecer-repeticion") | null): void => {
    volverAVer = m;
    if (!m) bajando = null;
    ofrecerElVideo();
    ofrecerLosShows();
  };
  return (bajando ??= conSalida(conTodosSusEstilos(import("./ui/ofrecer-repeticion")), sigue, () => sigue(null)));
}

/** En el juego, a quien no se le puede leer el nombre se lo llama por su lugar en la lista, y a una cuenta, corta. */
const comoSeVe = (nombre: string, lugar: number): string => (ES_CUENTA.test(nombre) ? shortAddress(nombre) : filaVisible(nombre, lugar));

/** El show del sorteo `i`, con la marca que trae el enlace. */
function showDelSorteo(i: number): SorteoAVer | null {
  const show = showSinMarca(i);
  return show && logoDelEnlace ? { ...show, logo: logoDelEnlace } : show;
}

/** El show del sorteo `i`, si cerró: con los juegos que dice el enlace y, si no dice ninguno que sirva, con uno de la casa. */
function showSinMarca(i: number): SorteoAVer | null {
  const f = filas[i], s = entran[i];
  if (!volverAVer || !s || !f || f.repetido || !seSabe(f)) return null;
  const { ganan, suplentes } = repartoDe(f.r), r = { ...f.r, ganadores: ganan, nombres: f.r.nombres.map(comoSeVe) }, premio = elPremio(f, s);
  const { show: suShow, ritmo: elDelEnlace } = separarShow(s), show = volverAVer.elShowDe(r, suShow, premio, true) ?? volverAVer.elShowDeLaCasa(r, premio);
  // Dura lo mismo que en la sala: con otro ritmo se sabría quién ganó antes que ella.
  const ritmo = Object.keys(PACES).find((p) => p === elDelEnlace) as Pace | undefined;
  return show && { ...show, ...(suplentes.length ? { suplentes } : {}), ...(ritmo ? { ritmo } : {}) };
}

const shows = losShowsDelEvento(
  {
    porVer,
    vioAlguno: () => filas.some((f, i) => !f.repetido && tieneShow(i) && !callado(i)),
    clave: (i) => claveDelShow((filas[i] as Fila).r),
    show: async (i) => (await traerVolverAVer(), showDelSorteo(i)),
    otroSorteo,
    tarjeta: (i) => $("ev-lista").querySelectorAll<HTMLElement>(":scope > .ev-sorteo")[i] ?? null,
    pintar,
  },
  $("ev-lista"),
  $<HTMLButtonElement>("ev-seguir"),
);

/** Ver el show ya está en el veredicto, con todos los sorteos uno tras otro. */
let showArriba = false;
/**
 * Si no va arriba, cada sorteo que ya se vio tiene el suyo adentro de Lo que se comprobó, para verlo de nuevo. Las tarjetas se escriben de
 * nuevo cada vez que termina uno. Si esto baja después del último, la cara nueva ya las vistió y lo de adentro está en su plegado
 * (`sitio/evento.ts`).
 */
function ofrecerLosShows(): void {
  $("ev-lista").querySelectorAll<HTMLElement>(".ev-sorteo").forEach((tarjeta, i) => {
    const show = showArriba || callado(i) ? null : showDelSorteo(i), caja = tarjeta.querySelector<HTMLElement>(".body");
    if (!show || !caja || caja.querySelector("[data-repeticion]")) return;
    const comprobante = caja.querySelector(":scope > .row:last-child");
    volverAVer?.ponerVerElShow(guardarElLugar(caja), [show]);
    // El renglón con el comprobante, si sigue adentro, queda último: la cara nueva lo reconoce por ese lugar para dejarlo a la vista.
    if (comprobante) caja.append(comprobante);
  });
}

/** Si esta página ofrece el video. Con la variable en `0`, el armado saca lo que sigue. */
const conVideo = (): boolean => import.meta.env.VITE_VIDEO_DESCARGA !== "0" && videoDescarga();
let videoOfrecido = false;
/**
 * Ver el video de la noche (#748), adentro del veredicto, si todos los sorteos del enlace cerraron. Uno que no cierra no se festeja. Su
 * lugar se guarda en este mismo paso, con el veredicto: el botón baja después, y lo de abajo no se corre.
 */
function ofrecerElVideo(): void {
  if (import.meta.env.VITE_VIDEO_DESCARGA === "0" || revisando || videoOfrecido || volverAVer === undefined || !conVideo() || !yaSePuede() || !entran.every(tieneVideo)) return;
  // El video dice quién ganó cada uno: espera a que se hayan visto todos.
  if (porVer().length) return;
  if (!filas.length || !filas.every((f) => !f.mal && f.firma === "ok" && f.ganador === "ok" && f.cadena === "ok")) return;
  videoOfrecido = true;
  const vistos = filas.map(({ r }, i) => ({ s: entran[i] as SorteoDelEvento, r }));
  // Con todos vistos, ese lugar es de Ver el show, que los pasa uno tras otro, y el video va aparte, después de los sorteos.
  const juntos = entran.map((_, i) => showDelSorteo(i)).flatMap((x) => x ?? []);
  if (volverAVer && !showArriba && juntos.length === entran.length) {
    showArriba = true;
    volverAVer.ponerVerElShow(guardarElLugar($("ev-veredicto")), juntos);
    for (const b of $("ev-lista").querySelectorAll("[data-repeticion]")) b.parentElement?.remove();
  }
  // Si no bajó, se prueba de nuevo la próxima vez que se pinta.
  const lugar = guardarElLugar(showArriba && volverAVer ? volverAVer.renglonAparte($("ev-lista")) : $("ev-veredicto"));
  void conTodosSusEstilos(import("./ui/video/en-las-paginas")).then((m) => m.ofrecerEnElEvento($("ev-compartir"), lugar, vistos, () => $("ev-titulo").textContent ?? "", { logo: logoDelEnlace, otras: evento?.otras })).catch(() => (videoOfrecido = false));
}

async function main(): Promise<void> {
  if (sobraLaMarca()) {
    quitarMarca("instant");
    // Se lee al cargar: la página arranca de nuevo, ya sin eso.
    return recargarSolo();
  }
  // El código y los textos de la noche bajan antes de pintar nada. Si no se pudieron bajar, como con la noche apagada.
  if (conNoche) laNoche = await import("./noche-pagina").catch(() => null);
  let ev: Evento;
  try {
    ev = await decodeEvento(location.hash, laNoche !== null);
  } catch (e) {
    // Un navegador que no sabe abrirlo no dice nada del enlace: está entero, y se copia para abrirlo en otro. Pegarlo de nuevo acá da lo mismo.
    const viejo = /^#z/.test(location.hash) && !sabeDescomprimir();
    claveError = viejo ? "vNavegadorViejo" : e instanceof Error && e.message === "evento-version" ? "evVersion" : location.hash.length < 2 ? "vSinEnlace" : "vNoProof";
    $("ev-veredicto").toggleAttribute("data-otro-navegador", viejo);
    if (viejo) $("ev-copiar").hidden = false;
    revisando = false;
    pintar();
    return;
  }
  evento = ev;
  entran = ev.sorteos;
  if (entran.length === 0) {
    sinSorteos = true;
    revisando = false;
    pintar();
    return;
  }
  // Con un evento que se pudo leer, Compartir manda el enlace de esta página, y Copiar enlace lo copia.
  $("ev-compartir").hidden = false;
  $("ev-copiar").hidden = false;
  // Esa noche aparece vacía antes de que llegue lo que dice: así el lector de pantalla la anuncia cuando cambia.
  if (laNoche) $("ev-noche").hidden = false;
  // Si el fragmento cambia con la página abierta, lo que se ve ya no es lo del enlace.
  window.addEventListener("hashchange", recargarSolo);
  // La firma de la ronda se verifica en un worker: se levanta ya, mientras se
  // leen los registros y se arman los enlaces de cada sorteo.
  prepararFirma();
  void traerVolverAVer();
  // Si el aparato puede armar el video se pregunta ahora: para cuando salga el veredicto ya se sabe, y no hay nada que esperar.
  if (conVideo()) void sePuede().then(ofrecerElVideo);
  const leer = lectorDeRegistros(entran);
  // Con la noche a la vista, cada comprobante lleva sus tandas hermanas, fuera de lo que se comprueba: Comprobar dice qué tanda
  // es. Una noche de más tandas de las que Comprobar lee no viaja: se dice en la página. Con la noche apagada, los de siempre.
  const enlaces = await enlacesParaVerificar(entran, laNoche !== null, undefined, ev.otras);
  // Si viajan las otras tandas, Comprobar cuenta el evento entero. Si no, el rótulo solo describe esta parte.
  const parte = !ev.otras?.length && laNoche?.esUnaParte(ev.titulo);
  verificar = parte ? enlaces.enlaces.map((enlace) => {
    const url = new URL(enlace, location.href);
    url.searchParams.set("parte", "1");
    return url.href;
  }) : enlaces.enlaces;
  nocheLarga = enlaces.largas;
  // Un evento con al menos un sorteo anclado: se abrió. Va sin referencia (son
  // varios sorteos); la del primero solo evita contarlo dos veces en la pestaña.
  const primero = entran.map((s) => refDe(s)).find((r) => r !== undefined);
  if (primero) contarAperturaDeEvento(via, `${primero.net}:${primero.contract}:${primero.id}`);
  pintar();
  // Con lo que dice el enlace alcanza para ir bajando el show: qué se sorteó de verdad se sabe recién al comprobarlo.
  const claveDe = (s: SorteoDelEvento): string => claveDelShow({ ronda: s.round, huella: bytesToHex(listHash(s.names)), k: s.ganadores.length });
  const primeroSinVer = entran.find((s) => anclaDe(s).tipo === "oficial" && !yaSePuedeDecir(claveDe(s)));
  if (primeroSinVer) shows.adelantar(claveDe(primeroSinVer), primeroSinVer.names);
  const vistos = new Set<string>();
  for (const s of entran) {
    const f = await revisar(s, leer);
    // El mismo sorteo dos veces no son dos sorteos: "3 premios" con uno solo repetido. Se reconoce por
    // cualquiera de sus claves, así que citarlo de otra forma (otro hash del mismo fee-bump, otro número) no lo disimula.
    const claves = clavesDelSorteo(s, f.r);
    if (claves.some((c) => vistos.has(c))) {
      f.repetido = true;
      f.mal = true;
    }
    for (const c of claves) vistos.add(c);
    filas.push(f);
    pintar();
    // El primero que falta ver no espera a que se comprueben los demás.
    shows.arrancar();
  }
  await buscarOtrosSellos();
  // Sin la noche a la vista no se lee nada más de la red, y el veredicto de un evento sellado dice que esa noche no se miró.
  const N = laNoche;
  if (!N) {
    sinLaNocheMirada = filas.some((f) => f.r.ancla.tipo === "oficial");
    revisando = false;
    pintar();
    return;
  }
  calcularTandas(N);
  hayNocheQueMirar = anclasDelEvento(N).length > 0;
  // El veredicto de los sorteos sale ya. La noche (del contrato o del historial, que puede tardar) llega después.
  revisando = false;
  await N.laNocheDespues({
    mostrar: pintar,
    buscar: () => buscarLaNoche(N),
    mirando: (si) => (mirandoLaNoche = si),
    tope: { ms: N.ESPERA_DEL_VEREDICTO_MS, vencio: () => (esperaVencida = true) },
  });
}

onLangChange(pintar);
$("ev-otra-vez").addEventListener("click", recargarPagina);
enlazarCompartir($<HTMLButtonElement>("ev-compartir"), () => evento?.titulo ?? "", () => ({ de: entran.length, sin: entran.filter(estaSinGuardar).length }));
enlazarCopiar($<HTMLButtonElement>("ev-copiar"));
void main();
