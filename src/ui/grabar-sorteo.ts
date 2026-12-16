import { arranqueDelShow, msHasta } from "../arranque-del-show";
import { selladoConLlave } from "../llave/sin-resolver";
import { horaDeLaRonda } from "../reloj-de-la-ronda";
import { drawOnChain, readDraw, type AnchorStep } from "./anchor";
import { unaGrabacionALaVez } from "./grabacion-en-curso";
import { fichaDelIntento, type FichaDelIntento } from "./marca-del-camino";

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
 * grabando, espera esa grabación y dice cómo terminó, sin mandar otra.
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
 * Si el sorteo se selló con la llave de quien organiza (detrás de `VITE_LLAVE`), sin bajar nada suyo: lo dice la lista sellada de esta
 * página o, si se retomó, lo que la llave anotó en este navegador al sellar. El estado y la red son de la página, que ya los tiene:
 * con `import()` solo para que este archivo se pueda usar sin una página. Nunca lanza.
 */
async function seSelloConLaLlave(raffleId: bigint): Promise<boolean> {
  // Sin la bandera no hay llave: con el literal acá, el armado borra también esta lectura.
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  try {
    const [{ app }, { network }] = await Promise.all([import("../state"), import("../stellar/config")]);
    if (app.frozen?.raffleId === raffleId && app.frozen.selladaConLlave === true) return true;
    return selladoConLlave(network.name === "mainnet" ? "mainnet" : "testnet", network.contractId ?? "", String(raffleId), Date.now(), localStorage);
  } catch {
    return false;
  }
}

async function grabar(p: PedidoDeGrabacion): Promise<FinDeLaGrabacion> {
  const dormir = p.dormir ?? dormirDeVerdad;
  // La cadena acepta el sorteo unos segundos después de nacer el número: hasta entonces, nada que mandar. Con el reloj de
  // la ronda (`reloj-de-la-ronda.ts`), el mismo de la puerta de la grabación: sin medir, es el de la compu.
  const falta = msHasta(arranqueDelShow(p.round).grabable, (p.ahora ?? ahoraDeLaRondaMs)());
  if (falta > 0) await dormir(falta);
  const [{ decompressG1 }, { sortearConReintentos, sorteoReintentable }] = await Promise.all([import("../protocol/drand"), import("./sorteo-seguro")]);
  // La llave de quien organiza (detrás de VITE_LLAVE, apagada: el armado borra este bloque). Una lista sellada con la llave la graba
  // solo el servicio cuando grabaría la cuenta del proveedor: nunca el camino de siempre, que le contestaría que no y gastaría una
  // firma (`llave-grabar.ts`). Si lo de la llave no baja, una lista suya no se graba por el camino de siempre: se dice como
  // cualquier falla y Reintentar lo vuelve a bajar. Una lista que no se selló con la llave no baja nada ni depende de eso.
  if ((import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && (await seSelloConLaLlave(p.raffleId))) {
    let llave: typeof import("./llave-grabar");
    try {
      llave = await import("./llave-grabar");
    } catch (e) {
      return { estado: "fallo", error: e };
    }
    const conLlave = await llave.grabarConLlave(p, { comparar: (valor, yaEstaba) => comparar(p.esperados, valor, yaEstaba), descomprimir: decompressG1, reintentable: sorteoReintentable, dormir });
    if (conLlave) return conLlave;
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
  const alPasoDeSiempre = p.alPaso ?? (() => undefined);
  const fin = await sortearConReintentos<{ winners: number[]; randomness: string; txHash?: string }>({
    intentar: async () => {
      if (esperandoAlServicio) throw esperandoAlServicio;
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
          { pagarConMiCuenta: !!p.pagarConMiCuenta, ...(ficha ? { alMandar: ficha.alMandar } : {}) },
        );
      } catch (e) {
        ficha?.alFallar(e);
        if (reservaPosible && esTopeDeSorteos(e)) esperandoAlServicio = e;
        throw e;
      }
    },
    yaEsta: () => readDraw(p.raffleId),
    reintentable: (e) => (esperandoAlServicio !== null && e === esperandoAlServicio) || sorteoReintentable(e),
    alReintentar: p.alReintentar ?? (() => undefined),
    ...(p.ahora ? { ahora: p.ahora } : {}),
    ...(yaGastadoMs !== undefined ? { yaGastadoMs } : {}),
    dormir,
  });
  if (!fin.ok) {
    // El servicio estaba con otro sorteo y el camino de siempre se frenó en la puerta del premio sin mandar nada: esta cuenta no
    // firma el sorteo, pero el servicio no firma con ella y sí puede mandarlo. Se le pide otra vez, una sola, con la entrada del
    // primer pedido: los topes de la sala no se reinician y, si ya no cabe un pedido entero, no se pide nada.
    if (servicio && ocupadoDesde !== undefined && !pudoMandar() && esPuertaCerrada(fin.error) && sigueSiendoDelServicio(servicio, p)) {
      const r = await servicio.sortearPorElServicio({
        raffleId: p.raffleId,
        firma96: decompressG1(p.signature),
        ...(p.alPaso ? { alPaso: p.alPaso } : {}),
        ...(p.ahora ? { ahora: p.ahora } : {}),
        dormir,
        inicioMs: ocupadoDesde,
      });
      if (r.estado === "listo") return comparar(p.esperados, r.valor, r.yaEstaba);
      // Sin confirmar, el servicio pudo haberlo mandado y no se sabe cómo terminó: eso es lo verdadero, y con ese aviso otro
      // Guardar le vuelve a preguntar al servicio, que no manda dos veces el mismo sorteo. Cualquier otro final (otra vez
      // ocupado, un no del servicio, o sin tiempo para pedir) no mandó nada: queda el error de la puerta, que es lo que pasó.
      if (r.estado === "error" && esSinConfirmar(r.error)) return { estado: "fallo", error: r.error };
    }
    // El tope de sorteos que se esperaba por la reserva del servicio y nunca se confirmó como real: si el envío del servicio no
    // llegó, la fecha del mes que viene sería falsa (el tope vuelve a aceptarse cuando el servicio cierra su reserva, unos
    // catorce minutos). Se dice lo que es verdad con el texto de siempre: no se pudo cubrir el sorteo ahora y queda en Mis sorteos.
    if (import.meta.env.VITE_SORTEO_SERVIDOR === "1" && esperandoAlServicio !== null && fin.error === esperandoAlServicio) return { estado: "fallo", error: await sinCubrirPorAhora(fin.error) };
    return { estado: "fallo", error: fin.error };
  }
  return comparar(p.esperados, fin.valor, fin.yaEstaba);
}

/**
 * Si el servicio todavía toma este sorteo en esta pestaña: mientras corría el camino de siempre, otro sorteo pudo dejarlo de
 * lado. Una configuración que no se lee, como al empezar: no.
 */
function sigueSiendoDelServicio(m: typeof import("./sorteo-del-servicio"), p: PedidoDeGrabacion): boolean {
  try {
    return m.loTomaElServicio(p.raffleId, !!p.pagarConMiCuenta, p.ahora);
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

/** Compara los ganadores que dice el contrato con los que la sala ya vio. */
function comparar(esperados: readonly number[], valor: { winners: readonly number[]; txHash?: string }, yaEstaba: boolean): FinDeLaGrabacion {
  const grabados = [...valor.winners];
  if (!mismosGanadores(esperados, grabados)) return { estado: "no-coincide", esperados: [...esperados], grabados };
  return { estado: "guardado", ...(valor.txHash ? { txHash: valor.txHash } : {}), yaEstaba };
}
