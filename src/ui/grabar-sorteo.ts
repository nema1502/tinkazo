import { arranqueDelShow, msHasta } from "../arranque-del-show";
import { anotarSelladoConLlave, esCuentaDeContrato, seSelloConLaLlave as anotadoConLaLlave } from "../llave/sin-resolver";
import { horaDeLaRonda } from "../reloj-de-la-ronda";
import { drawOnChain, existenciaDelSorteo, readDraw, type AnchorStep } from "./anchor";
import { unaGrabacionALaVez, yaNoEsperaGuardarse } from "./grabacion-en-curso";
import { fichaDelIntento, pudoQuedarEnElAire, type FichaDelIntento } from "./marca-del-camino";
// Estático, como en los demás que lo leen: detrás del literal de la bandera el armado lo borra. Bajado con `import()`, quedaba como un
// trozo propio también sin la bandera, y la herramienta lo precargaba.
import { conLaSesionPropiaSinBilletera } from "./sesion-sin-billetera";
import { ElSorteoEsDeUnEvento } from "../sorteo-clave";

/**
 * Grabar el sorteo en la cadena, aparte del show.
 *
 * El juego arranca con el resultado calculado en el navegador (`sorteo-local.ts`) y el sorteo se graba mientras
 * tanto, cuando la cadena lo acepta (`MARGEN_DE_LA_CADENA_S`), con los mismos reintentos de siempre
 * (`sorteo-seguro.ts`). El contrato no pide autorización para grabar: lo puede mandar cualquiera, cuando sea, y acepta
 * uno solo por sello. El ganador no depende de quién lo manda ni de cuándo.
 *
 * Cuando el contrato devuelve los ganadores, se comparan con los calculados. Si no coinciden, es un error grave del
 * programa, y quien llama lo tiene que mostrar: nunca se calla.
 */

export type FinDeLaGrabacion =
  | { estado: "guardado"; txHash?: string; yaEstaba: boolean }
  | { estado: "no-coincide"; esperados: number[]; grabados: number[] }
  | { estado: "fallo"; error: unknown };

export interface PedidoDeGrabacion {
  raffleId: bigint;
  /** La ronda sellada. */
  round: number;
  /** La firma de la ronda, comprimida, en hex, ya verificada. */
  signature: string;
  /** Los ganadores que calculó el navegador y que la sala ya vio. */
  esperados: readonly number[];
  pagarConMiCuenta?: boolean;
  alPaso?: (step: AnchorStep, detail?: string) => void;
  alReintentar?: (proximo: number, total: number, e: unknown) => void;
  ahora?: () => number;
  dormir?: (ms: number) => Promise<void>;
  /**
   * Si se puede seguir: se mira antes de pedirle el sorteo al servicio, al empezar cada intento de mandarlo y, dentro del
   * intento, justo antes de pedir la firma (`antesDeFirmar`, en `anchor.ts`). Si dice que no, el intento termina ahí sin
   * mandar nada, con `SeFrenoPorOtroSorteo`. Lo usa el aviso del sorteo de antes (`draw.ts`): lo que pidió no se cruza con
   * el momento de otro sorteo (docs/ux.md, principio 9). Una firma ya pedida no se retira, y un envío que ya salió no se
   * corta.
   */
  seguir?: () => boolean;
}

/** El intento se frenó antes de mandar nada, porque `seguir` dijo que no (arrancó otro sorteo). No se vuelve a probar solo. */
export class SeFrenoPorOtroSorteo extends Error {
  constructor() {
    super("frenado-por-otro-sorteo");
    this.name = "SeFrenoPorOtroSorteo";
  }
}

/** Los mismos puestos y en el mismo orden: el orden es el de los premios. */
export function mismosGanadores(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/**
 * Si el error es el tope de sorteos del mes que el servicio de comisiones le puso a la cuenta (`cupo-cuenta` de los
 * sorteos). Por el nombre y la forma, como `esErrorDelPortero`: el módulo del portero se baja aparte.
 */
function esTopeDeSorteos(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const x = e as { name?: unknown; motivo?: unknown; que?: unknown };
  return x.name === "ErrorPortero" && x.motivo === "cupo-cuenta" && x.que === "sorteos";
}

/**
 * La puerta del premio frenó la firma (`PremioGuardado` en `usdc-cuenta.ts`), por cualquiera de sus dos motivos. Corta justo
 * antes de firmar: ese intento no mandó nada. Por el nombre, como `esTopeDeSorteos`.
 */
function esDeLaPuertaDelPremio(e: unknown): boolean {
  return !!e && typeof e === "object" && (e as { name?: unknown }).name === "PremioGuardado";
}

/**
 * La puerta del premio dijo que la cuenta ya puede guardar dinero (`premioGuardado`): no firma este sorteo ni ahora ni
 * después. La que no pudo mirar la cuenta (`premioSinSaber`) no cuenta: esa se arregla con otra lectura.
 */
function esPuertaCerrada(e: unknown): boolean {
  return esDeLaPuertaDelPremio(e) && (e as { que?: unknown }).que === "puede-guardar";
}

/** El final del servicio sin confirmar (`sin-confirmar`): el sorteo pudo haber salido y no se sabe cómo terminó. */
function esSinConfirmar(e: unknown): boolean {
  return e instanceof Error && e.message === "sin-confirmar";
}

const dormirDeVerdad = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const ahoraDeLaRondaMs = (): number => horaDeLaRonda() * 1000;

/** Lo que guarda Mis sorteos de un sorteo jugado y sin guardar: alcanza para rehacerlo y grabarlo (`history.ts`). */
export interface SorteoSinGuardar {
  id: string;
  round: number;
  listHash: string;
  count: number;
  numWinners: number;
}

/**
 * Termina de guardar, más tarde, un sorteo que la sala ya vio (se cerró la pestaña durante la grabación, o falló). Pide
 * el número de la ronda, lo comprueba, rehace el resultado con lo sellado y lo graba como siempre, comparando. `o`, lo
 * mismo que el sorteo: pagar con la cuenta propia y los pasos de la grabación (con la billetera propia, la aprobación).
 *
 * Pasa por la misma guarda que el show desde el primer paso (`grabacion-en-curso.ts`): si ese sorteo ya se está
 * grabando, espera esa grabación y dice cómo terminó, sin mandar otra. Si queda resuelto, el sorteo deja de esperar guardarse
 * también para el show que no había podido: la cuenta de quien salió en otra pestaña no se queda por él (#718).
 */
export function terminarDeGrabar(e: SorteoSinGuardar, o: Pick<PedidoDeGrabacion, "pagarConMiCuenta" | "alPaso"> = {}): Promise<FinDeLaGrabacion> {
  return unaGrabacionALaVez<FinDeLaGrabacion>(e.id, async () => {
    const [{ fetchRound, bytesToHex, randomnessOf }, { verifyRoundAsync }, { conPlazo, PLAZO_DEL_RELAY_MS }, { resultadoDelSello }] = await Promise.all([
      import("../protocol/quicknet"),
      import("../protocol/firma"),
      import("../pedido-con-plazo"),
      import("../sorteo-local"),
    ]);
    const { signature } = await fetchRound(e.round, { fetchFn: conPlazo(fetch, PLAZO_DEL_RELAY_MS) });
    if (!(await verifyRoundAsync(e.round, signature))) return { estado: "fallo", error: new Error("bad-signature") };
    const esperados = resultadoDelSello({ listHash: e.listHash, count: e.count, numWinners: e.numWinners }, { randomness: bytesToHex(randomnessOf(signature)) });
    return grabar({ raffleId: BigInt(e.id), round: e.round, signature, esperados, ...o });
  }).then((fin) => {
    if (fin.estado === "guardado" || fin.estado === "no-coincide") yaNoEsperaGuardarse(e.id);
    return fin;
  });
}

/**
 * Graba el sorteo y compara. Uno a la vez por sorteo, también entre el show y Mis sorteos (`grabacion-en-curso.ts`): si
 * ya se está grabando, devuelve esa misma grabación en vez de mandar otra.
 */
export function grabarElSorteo(p: PedidoDeGrabacion): Promise<FinDeLaGrabacion> {
  return unaGrabacionALaVez(p.raffleId, () => grabar(p));
}

/**
 * Si se sabe que el sorteo se selló con la llave de quien organiza (detrás de `VITE_LLAVE`), sin bajar nada suyo: lo dice la lista
 * sellada de esta página, lo que la llave anotó en este navegador al sellar o su fila de Mis sorteos. El estado y la red son de la página, que ya los tiene:
 * con `import()` solo para que este archivo se pueda usar sin una página. Nunca lanza.
 */
async function seSelloConLaLlave(raffleId: bigint): Promise<boolean> {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también esta lectura.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  try {
    const [{ app }, { network }] = await Promise.all([import("../state"), import("../stellar/config")]);
    if (app.frozen?.raffleId === raffleId && app.frozen.selladaConLlave === true) return true;
    return anotadoConLaLlave(network.name === "mainnet" ? "mainnet" : "testnet", network.contractId ?? "", String(raffleId), Date.now(), localStorage);
  } catch {
    return false;
  }
}

/**
 * Si antes de pedirle una firma a la cuenta del proveedor hay que preguntarle a la cadena quién selló este sorteo (detrás de
 * `VITE_LLAVE`). Solo con esa cuenta en la red principal, que es donde la firma cuesta y no sirve para un sorteo de la llave, y solo si
 * no se sabe: el que se selló recién en esta página por el camino de siempre se sabe que no es de la llave. Nunca lanza.
 */
async function faltaSaberQuienSello(raffleId: bigint): Promise<boolean> {
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  try {
    const [{ app }, { redPrincipalConPollar }] = await Promise.all([import("../state"), import("../stellar/cobro-oficial")]);
    // Con el ingreso propio (#557), la sesión propia tampoco puede firmar: si no se sabe quién selló, se le pregunta a la cadena.
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conLaSesionPropiaSinBilletera()) return !(app.frozen?.raffleId === raffleId && !app.frozen.retomada);
    return redPrincipalConPollar() && !(app.frozen?.raffleId === raffleId && !app.frozen.retomada);
  } catch {
    return true;
  }
}

/** Deja anotado que el sorteo es de la llave: en la lista sellada de la página y en este navegador. Nunca lanza. */
async function anotarQueEsDeLaLlave(raffleId: bigint): Promise<void> {
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return;
  try {
    const [{ app }, { network }] = await Promise.all([import("../state"), import("../stellar/config")]);
    if (app.frozen?.raffleId === raffleId) app.frozen.selladaConLlave = true;
    anotarSelladoConLlave(network.name === "mainnet" ? "mainnet" : "testnet", network.contractId ?? "", String(raffleId), Date.now(), localStorage);
  } catch {
    /* sin almacén: la lista sellada de la página ya lo sabe */
  }
}

/** Las preguntas a la cadena en camino, por sorteo: la que arrancó al retomarlo le sirve al toque de sortear. */
let preguntando: Map<bigint, Promise<boolean>> | null = null;

/**
 * Le pregunta a la cadena quién selló el sorteo `raffleId`, con la llave de quien organiza detrás de `VITE_LLAVE`: si quien organiza es
 * una cuenta de contrato, se selló con la llave, y queda anotado. Es una lectura con lo mismo que baja el camino de siempre, sin firma
 * ni costo, y sin bajar nada de la llave. Lanza si la red no contesta (también a los `TOPE_DE_LO_QUE_YA_QUEDO_MS`): quien pregunta no
 * supone que no. Un sorteo que la red no encuentra tampoco es un no: un servidor atrasado todavía no lo ve. Es como que no contestó,
 * salvo que el contador del contrato diga que ese número nunca se asignó, y entonces es que no está (`existenciaDelSorteo`).
 */
export function esDeLaLlaveSegunLaRed(raffleId: bigint): Promise<boolean> {
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return Promise.resolve(false);
  preguntando ??= new Map();
  const enCamino = preguntando.get(raffleId);
  if (enCamino) return enCamino;
  const leer = async (): Promise<boolean> => {
    const { getClient } = await import("../stellar/contract");
    const guardado: unknown = (await (await getClient()).get_raffle({ raffle_id: raffleId })).result;
    const quien: unknown = guardado && typeof guardado === "object" ? (guardado as { organizer?: unknown }).organizer : undefined;
    if (typeof quien !== "string") throw new Error((await existenciaDelSorteo(raffleId)) === "ausente" ? "Error(Contract, #1)" : "rpc-sin-respuesta");
    const si = esCuentaDeContrato(quien);
    if (si) await anotarQueEsDeLaLlave(raffleId);
    return si;
  };
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<never>((_, no) => {
    reloj = setTimeout(() => no(new Error("rpc-sin-respuesta")), TOPE_DE_LO_QUE_YA_QUEDO_MS);
  });
  const pregunta = Promise.race([leer(), tope]).finally(() => clearTimeout(reloj));
  preguntando.set(raffleId, pregunta);
  void pregunta.catch(() => undefined).then(() => preguntando?.delete(raffleId));
  return pregunta;
}

/** El no del portero a un sorteo de la llave que le llegó por el camino de siempre (`solo-por-servicio`). Por la forma, como los demás. */
function esSoloPorServicio(e: unknown): boolean {
  return !!e && typeof e === "object" && (e as { name?: unknown }).name === "ErrorPortero" && (e as { motivo?: unknown }).motivo === "solo-por-servicio";
}

/**
 * El no del portero a un sorteo firmado que el servicio sí puede hacer, porque arma la transacción él: `recursos` (lo que declara no cuadra
 * con la simulación) o `muchos-fallos` (ese sorteo ya falló demasiadas veces en la red). Por la forma, como los demás.
 */
function mejorPorElServicio(e: unknown): "recursos" | "muchos-fallos" | null {
  const x = e as { name?: unknown; motivo?: unknown } | null;
  return !!x && typeof x === "object" && x.name === "ErrorPortero" && (x.motivo === "recursos" || x.motivo === "muchos-fallos") ? x.motivo : null;
}

async function grabar(p: PedidoDeGrabacion): Promise<FinDeLaGrabacion> {
  const dormir = p.dormir ?? dormirDeVerdad;
  // La cadena acepta el sorteo unos segundos después de nacer el número: hasta entonces, nada que mandar. Con el reloj de
  // la ronda (`reloj-de-la-ronda.ts`), el mismo de la puerta de la grabación: sin medir, es el de la compu.
  const falta = msHasta(arranqueDelShow(p.round).grabable, (p.ahora ?? ahoraDeLaRondaMs)());
  if (falta > 0) await dormir(falta);
  const [{ decompressG1 }, { sortearConReintentos, sorteoReintentable }] = await Promise.all([import("../protocol/drand"), import("./sorteo-seguro")]);
  if (p.seguir && !p.seguir()) return { estado: "fallo", error: new SeFrenoPorOtroSorteo() };
  // La llave de quien organiza (detrás de VITE_LLAVE, apagada: el armado borra este bloque). Una lista sellada con la llave la graba
  // solo el servicio cuando grabaría la cuenta del proveedor: nunca el camino de siempre, que le contestaría que no y gastaría una
  // firma (`llave-grabar.ts`). Si lo de la llave no baja, una lista suya no se graba por el camino de siempre: se dice como
  // cualquier falla y Reintentar lo vuelve a bajar. Una lista que no se selló con la llave no baja nada ni depende de eso.
  // Y si nada en este navegador dice quién la selló (se borraron los datos, o se selló con otro aparato), se lo pregunta a la cadena
  // justo antes de pedirle la firma al proveedor, en cada intento hasta saberlo (`intentar`, más abajo).
  let quienSello: "se-sabe" | "falta" | "la-llave" = "se-sabe";
  if (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") {
    if (await seSelloConLaLlave(p.raffleId)) {
      const conLlave = await grabarPorLaLlave(p, decompressG1, sorteoReintentable, dormir);
      if (conLlave) return conLlave;
    } else if (await faltaSaberQuienSello(p.raffleId)) quienSello = "falta";
  }
  // Apagado en el build, la condición es una constante falsa y todo este bloque desaparece: el camino de siempre, sin
  // cargar nada de más. Prendido, el servicio de comisiones manda el sorteo de una cuenta de Google en la red principal
  // (`sorteo-del-servicio.ts`) y, si asegura que no lo manda, sigue el camino de abajo. Lo que se esperó al servicio se
  // descuenta de los reintentos de ese camino, con un mínimo (`sorteo-seguro.ts`): la etapa del servicio tiene sus propios
  // topes y la sala puede esperar ese tiempo de más antes de que arranque el camino de siempre, pero nunca se queda sin
  // reintentos. Si ni siquiera se puede preparar el servicio (un módulo que no baja, una configuración que no se lee),
  // todavía no se pidió nada y se sigue por el camino de siempre. El sorteo se marca apenas un intento de ese camino pudo dejar
  // algo en el aire, y si el camino no termina bien, al final se decide si se le vuelve a pedir al servicio (estaba ocupado y
  // la puerta del premio frenó la firma).
  let yaGastadoMs: number | undefined;
  let reservaPosible = false;
  /** El módulo del servicio, si se pudo cargar: con él se mira la reserva y se marca el sorteo. */
  let modulo: typeof import("./sorteo-del-servicio") | null = null;
  /** El mismo módulo, solo si este sorteo se le pidió al servicio. */
  let servicio: typeof import("./sorteo-del-servicio") | null = null;
  /** La entrada del pedido al servicio, si contestó que estaba con otro sorteo: para pedirle otra vez dentro de su minuto. */
  let ocupadoDesde: number | undefined;
  if (import.meta.env.VITE_SORTEO_SERVIDOR === "1") {
    try {
      const [{ sorteoPorServidor }, m] = await Promise.all([import("../stellar/alta-config"), import("./sorteo-del-servicio")]);
      modulo = m;
      if (sorteoPorServidor() && m.loTomaElServicio(p.raffleId, !!p.pagarConMiCuenta, p.ahora)) servicio = m;
    } catch {
      servicio = null;
    }
    if (servicio) {
      const ahora = p.ahora ?? Date.now;
      const desde = ahora();
      const r = await servicio.sortearPorElServicio({
        raffleId: p.raffleId,
        firma96: decompressG1(p.signature),
        ...(p.alPaso ? { alPaso: p.alPaso } : {}),
        ...(p.ahora ? { ahora: p.ahora } : {}),
        dormir,
      });
      if (r.estado === "listo") return comparar(p.esperados, r.valor, r.yaEstaba);
      if (r.estado === "error") return { estado: "fallo", error: r.error };
      if (r.ocupado) ocupadoDesde = desde;
      yaGastadoMs = Math.max(0, ahora() - desde);
    }
    // La reserva se mira siempre que el módulo se pudo cargar, también si esta vez ya no se le pidió al servicio: un sorteo que
    // quedó por el camino de siempre (marcado) y se vuelve a guardar en la misma pestaña conserva la reserva de su pedido
    // anterior, y un tope de sorteos que aparece ahora puede ser de ella. Sin pedido anterior no hay reserva y es falso.
    if (modulo) reservaPosible = modulo.reservaDelServicioViva(p.raffleId, p.ahora);
  }
  // Si el servicio pudo dejar reservado este sorteo en el cupo de la cuenta sin que se sepa cómo terminó (se cierra solo en
  // unos catorce minutos), un tope de sorteos del mes que aparece ahora puede ser de esa reserva: el sorteo quizás ya está o
  // está por entrar. No se da por definitivo ni se firma de nuevo: se sigue mirando la red con las esperas de siempre.
  let esperandoAlServicio: unknown = null;
  /**
   * La ficha de cada intento del camino de siempre (`marca-del-camino.ts`, que se importa de forma estática: no depende de que
   * el módulo del servicio se haya podido bajar). Se pone en cuanto el envío puede haber salido (el paso `sending`, que el
   * envío emite justo antes de mandar), sin esperar el resultado: en esta pestaña y en el navegador, así una recarga, u otra
   * pestaña que lo vuelve a guardar mientras el envío está en vuelo, tampoco se lo pide al servicio, que mandaría una segunda.
   * Si el intento termina diciendo que no quedó nada (un no definitivo del portero o un rechazo de la red al recibir), quita
   * solo la suya: las de otros intentos o pestañas siguen. Si falla con algo quizás en la red sin haber pasado por `sending`,
   * se pone al fallar. Si ningún intento tiene su ficha, el servicio sigue para este sorteo.
   */
  const intentos: FichaDelIntento[] = [];
  const pudoMandar = (): boolean => intentos.some((i) => i.tiene());
  /**
   * Si con este no del portero el sorteo pasa al servicio, sin otra firma. Con `muchos-fallos`, también si un intento de antes pudo dejar
   * algo: por el camino de siempre ya no sale, y el servicio no manda dos veces el mismo sorteo.
   */
  const pasaAlServicio = (e: unknown): boolean => {
    const no = import.meta.env.VITE_SORTEO_SERVIDOR === "1" ? mejorPorElServicio(e) : null;
    return no !== null && modulo !== null && (no === "muchos-fallos" || !pudoMandar()) && sigueSiendoDelServicio(modulo, p, no === "muchos-fallos");
  };
  /** Lo que terminó por el servicio adentro de los reintentos: el sorteo que ya estaba, y el que no se sabe si salió. */
  let yaEstabaEnElServicio = false;
  let sinConfirmarDelServicio: unknown = null;
  /**
   * Se lo pide al servicio otra vez, con la entrada del primer pedido: los topes de la sala no se reinician y, si ya no cabe un pedido
   * entero, no se pide nada. Lo que quedó en la red, o null si no lo mandó. Sin confirmar lanza: pudo haberlo mandado, eso es lo verdadero,
   * y con ese aviso otro Guardar le vuelve a preguntar al servicio, que no manda dos veces el mismo sorteo.
   */
  const pedirleAlServicio = async (m: typeof import("./sorteo-del-servicio")) => {
    ocupadoDesde ??= (p.ahora ?? Date.now)();
    const r = await m.sortearPorElServicio({
      raffleId: p.raffleId,
      firma96: decompressG1(p.signature),
      ...(p.alPaso ? { alPaso: p.alPaso } : {}),
      ...(p.ahora ? { ahora: p.ahora } : {}),
      dormir,
      inicioMs: ocupadoDesde,
    });
    if (r.estado === "error" && esSinConfirmar(r.error)) throw (sinConfirmarDelServicio = r.error);
    if (r.estado !== "listo") return null;
    yaEstabaEnElServicio = r.yaEstaba;
    return r.valor;
  };
  const alPasoDeSiempre = p.alPaso ?? (() => undefined);
  // Un intento que ya empezó también mira `seguir`, con la transacción armada y justo antes de pedir la firma: entre el
  // principio del intento y la firma hay varias esperas de la red, y en ese rato pudo arrancar otro sorteo.
  const seguir = p.seguir;
  const antesDeFirmar = seguir
    ? {
        antesDeFirmar: (): void => {
          if (!seguir()) throw new SeFrenoPorOtroSorteo();
        },
      }
    : {};
  // Lo último que pudo dejar una transacción en el aire. Si después el sorteo se frena por otro, lo que pasó es esto: frenarse no
  // lo borra, y quien graba no vuelve a ofrecer el sorteo como si nunca se hubiera mandado nada.
  const pudoQuedar: { error?: unknown; hay: boolean } = { hay: false };
  const conReintentos = await sortearConReintentos<{ winners: number[]; randomness: string; txHash?: string }>({
    intentar: async () => {
      if (p.seguir && !p.seguir()) throw new SeFrenoPorOtroSorteo();
      if (esperandoAlServicio) throw esperandoAlServicio;
      // Sin la bandera no hay llave: con el literal acá, el armado borra también esta pregunta. Si la red no contesta, es una falla de
      // la red como las demás y se vuelve a intentar: nunca se pide la firma sin saberlo.
      if ((import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && quienSello === "falta") {
        if (await esDeLaLlaveSegunLaRed(p.raffleId)) {
          quienSello = "la-llave";
          throw new Error("sello-de-la-llave");
        }
        quienSello = "se-sabe";
      }
      // Apagado en el build, los pasos van tal cual y no se escribe nada, como siempre.
      const ficha = import.meta.env.VITE_SORTEO_SERVIDOR === "1" ? fichaDelIntento(p.raffleId, p.ahora) : null;
      if (ficha) intentos.push(ficha);
      try {
        return await drawOnChain(
          p.raffleId,
          decompressG1(p.signature),
          ficha
            ? (step, detail) => {
                ficha.alPaso(step);
                alPasoDeSiempre(step, detail);
              }
            : alPasoDeSiempre,
          { pagarConMiCuenta: !!p.pagarConMiCuenta, ...(ficha ? { alMandar: ficha.alMandar } : {}), ...antesDeFirmar },
        );
      } catch (e) {
        ficha?.alFallar(e);
        if (!(e instanceof SeFrenoPorOtroSorteo) && pudoQuedarEnElAire(e)) Object.assign(pudoQuedar, { hay: true, error: e });
        if ((import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && esSoloPorServicio(e)) quienSello = "la-llave";
        if (reservaPosible && esTopeDeSorteos(e)) esperandoAlServicio = e;
        // El portero no paga el firmado: si el servicio lo puede hacer, sale por ahí en este mismo intento. Si está ocupado, siguen los
        // reintentos de siempre, adentro del mismo rato.
        const hecho = modulo && pasaAlServicio(e) ? await pedirleAlServicio(modulo) : null;
        if (hecho) return hecho;
        throw e;
      }
    },
    yaEsta: () => readDraw(p.raffleId),
    // Si ya se sabe que es de la llave (lo dijo la cadena, o el portero), este camino termina acá: otro intento le pediría a la cuenta
    // del proveedor una firma que no sirve. Lo graba el servicio, más abajo.
    // Y lo que se quiso grabar es la tanda de un evento de la v3: otro intento da lo mismo.
    reintentable: (e) =>
      !(e instanceof SeFrenoPorOtroSorteo) &&
      !(e instanceof ElSorteoEsDeUnEvento) &&
      !(sinConfirmarDelServicio !== null && e === sinConfirmarDelServicio) &&
      !((import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && quienSello === "la-llave") &&
      ((esperandoAlServicio !== null && e === esperandoAlServicio) || sorteoReintentable(e)),
    alReintentar: p.alReintentar ?? (() => undefined),
    ...(p.ahora ? { ahora: p.ahora } : {}),
    ...(yaGastadoMs !== undefined ? { yaGastadoMs } : {}),
    dormir,
  });
  const fin = !conReintentos.ok && conReintentos.error instanceof SeFrenoPorOtroSorteo && pudoQuedar.hay ? { ok: false as const, error: pudoQuedar.error } : conReintentos;
  if ((import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && !fin.ok && (quienSello as string) === "la-llave") {
    // La cadena, o el portero, dijeron que es de la llave: queda anotado y lo graba el servicio, sin pedir ninguna firma más.
    await anotarQueEsDeLaLlave(p.raffleId);
    return (await grabarPorLaLlave(p, decompressG1, sorteoReintentable, dormir, true)) ?? { estado: "fallo", error: fin.error };
  }
  if (!fin.ok) {
    // El servicio estaba con otro sorteo y el camino de siempre se frenó en la puerta del premio sin mandar nada: esta cuenta no
    // firma el sorteo, pero el servicio no firma con ella y sí puede mandarlo. Se le pide otra vez, una sola. Si tampoco lo manda, queda
    // el error de la puerta, que es lo que pasó.
    if (servicio !== null && ocupadoDesde !== undefined && !pudoMandar() && esPuertaCerrada(fin.error) && sigueSiendoDelServicio(servicio, p)) {
      try {
        const hecho = await pedirleAlServicio(servicio);
        if (hecho) return comparar(p.esperados, hecho, yaEstabaEnElServicio);
      } catch (e) {
        return { estado: "fallo", error: e };
      }
    }
    // El tope de sorteos que se esperaba por la reserva del servicio y nunca se confirmó como real: si el envío del servicio no
    // llegó, la fecha del mes que viene sería falsa (el tope vuelve a aceptarse cuando el servicio cierra su reserva, unos
    // catorce minutos). Se dice lo que es verdad con el texto de siempre: no se pudo cubrir el sorteo ahora y queda en Mis sorteos.
    if (import.meta.env.VITE_SORTEO_SERVIDOR === "1" && esperandoAlServicio !== null && fin.error === esperandoAlServicio) return { estado: "fallo", error: await sinCubrirPorAhora(fin.error) };
    return { estado: "fallo", error: fin.error };
  }
  return comparar(p.esperados, fin.valor, fin.yaEstaba || yaEstabaEnElServicio);
}

/**
 * Graba por el servicio un sorteo de la llave de quien organiza (`llave-grabar.ts`, detrás de `VITE_LLAVE`), o null si con la cuenta de
 * ahora el camino de siempre anda. Si lo suyo no baja, es una falla como cualquier otra: nunca sigue por el camino de siempre.
 */
async function grabarPorLaLlave(p: PedidoDeGrabacion, descomprimir: (firma: string) => Uint8Array, reintentable: (e: unknown) => boolean, dormir: (ms: number) => Promise<void>, deLaLlave = false): Promise<FinDeLaGrabacion | null> {
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return null;
  let llave: typeof import("./llave-grabar");
  try {
    llave = await import("./llave-grabar");
  } catch (e) {
    return { estado: "fallo", error: e };
  }
  return llave.grabarConLlave(p, { comparar: (valor, yaEstaba) => comparar(p.esperados, valor, yaEstaba), descomprimir, reintentable, dormir, deLaLlave });
}

/**
 * Si el servicio todavía toma este sorteo en esta pestaña: mientras corría el camino de siempre, otro sorteo pudo dejarlo de
 * lado. Una configuración que no se lee, como al empezar: no.
 */
function sigueSiendoDelServicio(m: typeof import("./sorteo-del-servicio"), p: PedidoDeGrabacion, aunqueMarcado = false): boolean {
  try {
    return aunqueMarcado ? m.loTomaElServicio(p.raffleId, !!p.pagarConMiCuenta, p.ahora, true) : m.loTomaElServicio(p.raffleId, !!p.pagarConMiCuenta, p.ahora);
  } catch {
    return false;
  }
}

/** El no del portero que dice lo que es verdad mientras la reserva del servicio siga viva. Si el módulo no baja, el de antes. */
async function sinCubrirPorAhora(e: unknown): Promise<unknown> {
  try {
    const { ErrorPortero } = await import("../stellar/patrocinador");
    return new ErrorPortero("fondo", 503, { detalle: "reserva-del-servicio" });
  } catch {
    return e;
  }
}

/** Cuánto se espera leer lo grabado (`loQueYaQuedo`): una lectura que no vuelve no puede dejar la pantalla en que se está guardando. */
export const TOPE_DE_LO_QUE_YA_QUEDO_MS = 8_000;

/**
 * Si el sorteo ya quedó grabado (lo grabó un intento anterior cuya respuesta se perdió, Mis sorteos u otra persona: el
 * contrato no pide firma para sortear), cómo quedó comparado con lo que vio la sala. Con los mismos ganadores, guardado;
 * con otros, el error grave de siempre. `null` si todavía no está, o el contrato no se deja leer o no contesta a tiempo. Solo lee: no manda nada,
 * no pide ninguna firma ni le pregunta nada al portero.
 */
export async function loQueYaQuedo(raffleId: bigint, esperados: readonly number[]): Promise<FinDeLaGrabacion | null> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    const grabado = await Promise.race([
      readDraw(raffleId),
      new Promise<null>((r) => {
        reloj = setTimeout(() => r(null), TOPE_DE_LO_QUE_YA_QUEDO_MS);
      }),
    ]);
    return grabado ? comparar(esperados, grabado, true) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(reloj);
  }
}

/** Compara los ganadores que dice el contrato con los que la sala ya vio. */
function comparar(esperados: readonly number[], valor: { winners: readonly number[]; txHash?: string }, yaEstaba: boolean): FinDeLaGrabacion {
  const grabados = [...valor.winners];
  if (!mismosGanadores(esperados, grabados)) return { estado: "no-coincide", esperados: [...esperados], grabados };
  return { estado: "guardado", ...(valor.txHash ? { txHash: valor.txHash } : {}), yaEstaba };
}
