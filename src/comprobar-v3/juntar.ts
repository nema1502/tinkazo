import type { Recibo, TandaDelRecibo } from "../recibo-v3/recibo";
import { cierreDe, esDelEvento, noConviven, vidaDe } from "../recibo-v3/cruzar";
import { revisarConFirmas, revisarRecibo } from "../recibo-v3/revisar";
import type { ContratoOficialV3, Revision, Testigos, TransaccionVista } from "../recibo-v3/tipos";
import type { AvisoV3 } from "../stellar/v3/avisos";
import type { EventoPorCerrar } from "../stellar/v3/historial";
import type { LecturaDeEvento } from "../stellar/v3/lecturas";
import { huellaDeLaPrimera, otrosEventos, type Apertura, type OtroEvento } from "./otros";

/**
 * Junta lo que dice la red de un evento y se lo pasa a la revisión (docs/protocolo-v3.md §13.2). No decide nada: el color y los motivos
 * son los de `src/recibo-v3`. Lo que no se pudo mirar no se inventa ni frena lo demás, y la revisión lo dice.
 *
 * De lo que le falta al recibo, completa solo lo que es público y se comprueba igual: el cierre, si ya está en la red, y la firma de un
 * número que ya salió.
 */

/** Los bloques entre los que se busca, los dos adentro. */
export interface Tramo {
  readonly desde?: number | undefined;
  readonly hasta?: number | undefined;
}

/** Los avisos que se encontraron, y si faltan los más viejos: los nodos ya no guardan el bloque desde el que se pidió. */
export interface AvisosVistos {
  readonly avisos: readonly AvisoV3[];
  readonly recortado: boolean;
  /** Quién abrió los otros eventos que están entre esos avisos, si se supo. Los que faltan acá quedan sin saber. */
  readonly aperturas?: readonly Apertura[];
  /** Los otros eventos son más de los que se averiguan. Volver a preguntar da lo mismo. */
  readonly demasiados?: boolean;
}

/** De dónde sale cada cosa. Las de verdad están en `fuentes.ts`. Ninguna lanza: `null` es que no se pudo mirar. */
export interface Fuentes {
  /** El contrato oficial de esa red, o `null` si no tiene ninguno. */
  readonly oficial: (red: string) => ContratoOficialV3 | null;
  /** Cuando `corte` termina contesta con las que ya vio: las que llegaron no se pierden por la que no. */
  readonly transacciones: (red: string, hashes: readonly string[], corte?: Promise<void>) => Promise<ReadonlyMap<string, TransaccionVista>>;
  readonly codigo: (red: string) => Promise<string | "otro" | null>;
  readonly estado: (red: string, numero: string) => Promise<LecturaDeEvento | null>;
  /**
   * Los avisos de un evento y los de cualquier otro que selló la misma lista. Sin `desde`, desde lo más viejo que se guarda. Cuando
   * `corte` termina no averigua más quién abrió los otros: los avisos ya leídos no se pierden por eso.
   */
  readonly avisos: (red: string, que: { readonly numero: string; readonly huella: string | null }, tramo: Tramo, corte?: Promise<void>) => Promise<AvisosVistos | null>;
  /** El hash de la transacción que cerró esa apertura del evento, buscado en la cuenta de quien lo organizó. Sin bloque, desde lo último que mandó. */
  readonly cierre: (red: string, cuenta: string, evento: EventoPorCerrar, desdeElBloque: number | undefined) => Promise<string | null>;
  /** La firma de drand de una ronda que ya nació. */
  readonly firma: (ronda: number) => Promise<string | null>;
  /** ¿Esa firma es la de esa ronda? En otro hilo. */
  readonly firmaVale: (ronda: number, firma: string) => Promise<boolean>;
  /** Ahora, en segundos. */
  readonly ahora: () => bigint;
  /** Las huellas de las listas de ejemplo del sitio (`../ejemplo.ts`). */
  readonly deEjemplo: () => ReadonlySet<string>;
}

export interface Comprobado {
  /** El recibo, con el cierre y las firmas que se encontraron. */
  readonly recibo: Recibo;
  readonly revision: Revision;
  /** El enlace no traía el final de la noche, y estaba en la red. */
  readonly cierreHallado: boolean;
  /** Otros eventos con la misma lista, desde que se abrió este. `null` si no se pudo mirar, o si no se supo cuál es la lista. */
  readonly otros: readonly OtroEvento[] | null;
  /** Por qué no hacía falta buscar otros. `ejemplo`: es la lista del sitio, y la sella cualquiera. `sin-lista`: no se selló ninguna. */
  readonly sinBuscar: "ejemplo" | "sin-lista" | null;
  /**
   * Hasta dónde se pudo buscar desde que se abrió. `tarde`: el evento tiene más días de los que los nodos guardan, y ya no hay dónde.
   * `cortada`: no contestaron, el que contestó guarda menos de lo que debería, o apareció otro evento y no se supo de quién es.
   * `demasiados`: la lista se usó en más eventos de los que se averiguan, y volver a mirar no lo arregla.
   */
  readonly busqueda: "entera" | "tarde" | "cortada" | "demasiados";
  /** Mira lo de antes de que se abriera. Son varios pedidos seguidos, así que va después de contestar. */
  readonly mirarAntes: () => Promise<LoDeAntes | null>;
}

export interface LoDeAntes {
  readonly otros: readonly OtroEvento[];
  /** Apareció otro evento con la misma lista y no se supo de quién es. */
  readonly sinSaber: boolean;
  /** Este mismo número ya se había abierto otra vez: esa cuenta volvió a usar la clave. */
  readonly otraApertura: boolean;
}

/** Lo que guardan los nodos, en segundos, con un margen: 7 días menos uno. Con un evento más nuevo, que falten avisos es del nodo. */
const LO_QUE_GUARDAN = 6n * 86_400n;

/** Lo que se espera en total por la red. Con todo trabado, quien mira se entera de qué faltó y puede volver a comprobar. */
const TOPE_MS = 30_000;
/** Qué parte de lo que queda espera un pedido que tiene otros detrás. */
const PARA_UNO = 2 / 3;

/** Las mismas fuentes con un solo reloj para todas: cuando se acaba, lo que no llegó queda sin mirar. La cuenta de las firmas no usa la red. */
function conReloj(f: Fuentes, ms: number): { readonly fuentes: Fuentes; readonly soltar: () => void } {
  const relojes: ReturnType<typeof setTimeout>[] = [];
  const pasados = (cuanto: number): Promise<void> => new Promise((listo) => void relojes.push(setTimeout(listo, cuanto)));
  const fin = Date.now() + ms;
  const corte = pasados(ms);
  const oNada = <T>(pedido: Promise<T | null>, hasta = corte): Promise<T | null> => Promise.race([pedido, hasta.then(() => null)]);
  const suParte = (): Promise<void> => pasados(Math.max(0, fin - Date.now()) * PARA_UNO);
  return {
    fuentes: {
      ...f,
      // Usan una parte de lo que queda: detrás vienen el cierre y las firmas, y un historial colgado se llevaría todo el tiempo.
      transacciones: (red, hashes) => f.transacciones(red, hashes, suParte()),
      codigo: (red) => oNada(f.codigo(red)),
      estado: (red, numero) => oNada(f.estado(red, numero)),
      avisos: (red, que, tramo) => oNada(f.avisos(red, que, tramo, suParte())),
      cierre: (red, cuenta, evento, desde) => oNada(f.cierre(red, cuenta, evento, desde), suParte()),
      firma: (ronda) => oNada(f.firma(ronda)),
    },
    soltar: () => relojes.forEach((r) => clearTimeout(r)),
  };
}

/** En qué bloque se abrió. Lo que dice la red va antes que lo que dice el recibo. */
const bloqueDeLaApertura = (r: Recibo, vistas: ReadonlyMap<string, TransaccionVista>): number | undefined => vistas.get(r.apertura.hash)?.bloque ?? r.apertura.bloque;

const hashesDe = (r: Recibo): string[] => [r.apertura, ...r.tandas.map((t) => t.sello), r.cierre].flatMap((t) => (t ? [t.hash] : []));

export async function comprobar(recibo: Recibo, todasLasFuentes: Fuentes, tope = TOPE_MS): Promise<Comprobado> {
  const { fuentes, soltar } = conReloj(todasLasFuentes, tope);
  try {
    return await juntar(recibo, fuentes, todasLasFuentes.avisos);
  } finally {
    soltar();
  }
}

/** `sinReloj` busca lo de antes, que va después de contestar y tiene su propia espera. */
async function juntar(recibo: Recibo, f: Fuentes, sinReloj: Fuentes["avisos"]): Promise<Comprobado> {
  const oficial = f.oficial(recibo.red);
  const base: Omit<Testigos, "firmaVale"> = { oficiales: oficial ? [oficial] : [], ahora: f.ahora() };
  // Con un contrato ajeno no se le pregunta nada a la red: contesta lo que quiera quien lo escribió.
  if (oficial?.contrato !== recibo.contrato) return { recibo, revision: revisarRecibo(recibo, { ...base, firmaVale: () => undefined }), cierreHallado: false, otros: null, sinBuscar: null, busqueda: "cortada", mirarAntes: async () => null };

  const { red } = recibo;
  /** Una vuelta sin las firmas, para saber qué evento es y qué le falta. Es rápida: la cuenta cara son las firmas. */
  const sinFirmas = (r: Recibo, historial?: ReadonlyMap<string, TransaccionVista>): Revision =>
    revisarRecibo(r, { ...base, firmaVale: () => undefined, ...(historial ? { historial } : {}) });

  const vistas = f.transacciones(red, hashesDe(recibo));
  const codigo = f.codigo(red);
  // Con los sobres adentro ya se sabe cuál es. Un enlace largo los lee de la red, y ahí hay que esperarlos.
  const deEntrada = sinFirmas(recibo);
  // También si falta el del primer sello: sin él no se sabe qué lista buscar.
  const primera = deEntrada.evento && (deEntrada.tandas.length > 0 || recibo.tandas.length === 0) ? deEntrada : sinFirmas(recibo, await vistas);
  const numero = primera.evento?.numero ?? null;
  const huella = huellaDeLaPrimera(recibo.lista, primera);
  /** La de ejemplo no se busca: sería esperar por algo que no se va a contar. Si después entró alguien más, ya no es la de ejemplo. */
  const esLaDeEjemplo = huella !== null && f.deEjemplo().has(huella) && recibo.lista.length === primera.tandas[0]?.lineas;
  const buscada = esLaDeEjemplo ? null : huella;
  // Con el bloque que dice el recibo los avisos no esperan al historial. Si ese bloque no es el suyo no se llega a verde: la revisión lo
  // compara con el que da la red, y sin nadie que lo dé, la apertura queda sin confirmar.
  const desde = async (): Promise<number | undefined> => recibo.apertura.bloque ?? bloqueDeLaApertura(recibo, await vistas);

  const [historial, elCodigo, estado, vistos] = await Promise.all([
    vistas,
    codigo,
    numero === null ? null : f.estado(red, numero),
    numero === null ? null : desde().then((bloque) => f.avisos(red, { numero, huella: buscada }, { desde: bloque })),
  ]);

  const avisos = vistos?.avisos ?? null;

  let completo = recibo;
  const todas = new Map(historial);
  // También se busca si el final que trae el recibo no está en el historial, o no es una llamada que haya cerrado este evento: puede ser
  // inventado. No se cambia uno por otro, y el de verdad alcanza para saber cuántas tandas hubo. Si la red ya lo cuenta no hace falta.
  const elSuyo = recibo.cierre && historial.get(recibo.cierre.hash);
  const abierto = primera.evento?.abierto;
  /** A qué hora se había abierto lo que cerró esa transacción. `undefined` si no la deja ver: no cerró este número, o entró por dentro de otro contrato. */
  const queCerro = (h: string, v: TransaccionVista | undefined): bigint | undefined => (numero !== null && v ? cierreDe(h, v, numero, oficial)?.abierto : undefined);
  const loCierra = recibo.cierre !== null && abierto !== undefined && queCerro(recibo.cierre.hash, elSuyo || undefined) === abierto;
  const yaSeCuenta = (estado?.evento?.openedAt === abierto && estado?.evento?.closed === true) || avisos?.some((a) => a.name === "closed" && a.id === numero && a.opened_at === abierto) === true;
  const dudoso = recibo.cierre !== null && !loCierra && !yaSeCuenta;
  const hallado = (recibo.cierre === null || dudoso) && primera.evento ? await elCierre(recibo, primera, oficial, estado, avisos, todas, f) : null;
  if (hallado !== null && hallado !== recibo.cierre?.hash) for (const [h, v] of await f.transacciones(red, [hallado])) todas.set(h, v);
  // Si cerró otra apertura, el recibo dice mal la suya: lo cuenta la revisión, y ese final no se le suma. Uno que no se deja leer sí: la
  // revisión dice qué le falta, y sin él diría que el enlace quedó viejo.
  if (hallado !== null && recibo.cierre === null && [undefined, abierto].includes(queCerro(hallado, todas.get(hallado)))) completo = { ...completo, cierre: { hash: hallado } };
  completo = await conSusFirmas(completo, (r) => sinFirmas(r, todas), f);

  const testigos: Omit<Testigos, "firmaVale"> = { ...base, codigo: elCodigo, historial: todas, estado, ...(avisos ? { avisos } : {}) };
  const revision = await revisarConFirmas(completo, testigos, f.firmaVale);
  const este = primera.evento && {
    numero: primera.evento.numero,
    abierto: primera.evento.abierto,
    publicada: revision.evento?.listaAnunciada ? primera.evento.abierto : (revision.tandas[0]?.sellada ?? primera.evento.abierto),
    organiza: recibo.organiza,
    huella: buscada,
  };
  const sinBuscar = recibo.tandas.length === 0 && primera.tandas.length === 0 ? "sin-lista" : esLaDeEjemplo ? "ejemplo" : null;
  const { otros, sinSaber } = avisos && este ? otrosEventos(avisos, este, vistos?.aperturas) : { otros: null, sinSaber: false };
  const busqueda = !vistos || !este ? "cortada" : sinSaber ? (vistos.demasiados ? "demasiados" : "cortada") : !vistos.recortado ? "entera" : base.ahora - este.abierto > LO_QUE_GUARDAN ? "tarde" : "cortada";
  return {
    recibo: completo,
    revision,
    cierreHallado: completo.cierre !== recibo.cierre,
    otros: huella === null && sinBuscar === null ? null : otros,
    sinBuscar,
    busqueda,
    mirarAntes: async () => {
      // Si ya no guardan ni la apertura, lo de antes tampoco.
      if (busqueda === "tarde") return { otros: [], sinSaber: false, otraApertura: false };
      const bloque = bloqueDeLaApertura(recibo, historial);
      if (!este || bloque === undefined) return null;
      // Los de ese mismo bloque ya se contaron.
      const viejos = await sinReloj(red, este, { hasta: bloque - 1 });
      if (!viejos) return null;
      return { ...otrosEventos(viejos.avisos, este, viejos.aperturas), otraApertura: viejos.avisos.some((a) => a.name === "opened" && a.id === este.numero && a.opened_at !== este.abierto) };
    },
  };
}

/** El cierre que el recibo no trae: por su aviso y, si los nodos ya no lo tienen, en la cuenta de quien organizó. */
async function elCierre(
  recibo: Recibo,
  { evento, tandas }: Revision,
  oficial: ContratoOficialV3,
  estado: LecturaDeEvento | null,
  avisos: readonly AvisoV3[] | null,
  vistas: ReadonlyMap<string, TransaccionVista>,
  f: Fuentes,
): Promise<string | null> {
  if (!evento) return null;
  // De esta apertura y no de otra: la misma clave se puede volver a abrir cuando el evento venció.
  const aviso = avisos?.find((a) => a.name === "closed" && a.id === evento.numero && a.opened_at === evento.abierto);
  if (aviso) return aviso.tx;
  if (estado?.evento?.openedAt === evento.abierto && estado.evento.closed === false) return null;
  // Desde la última que el historial tiene y es de este evento: otra, puesta en su lugar, puede ser de después del cierre y taparlo. El
  // bloque que dice el recibo lo escribió quien lo armó: vale si no hay otro.
  const suyas = [recibo.apertura, ...recibo.tandas.flatMap((t) => (t.sello ? [t.sello] : []))];
  const confirmada = suyas.flatMap(({ hash }) => {
    const vista = vistas.get(hash);
    return vista && esDelEvento(hash, vista, evento.numero, oficial) ? [{ hash, vista }] : [];
  }).at(-1);
  const deLaRed = confirmada?.vista.bloque ?? vistas.get(recibo.apertura.hash)?.bloque;
  // La hora de la apertura la pudo correr quien armó el enlace. También es el suyo el que no puede convivir con esa apertura.
  const sellado = confirmada && confirmada.hash !== recibo.apertura.hash ? confirmada.vista.hora : undefined;
  const suVida = vidaDe(evento.abierto, [evento.termina, sellado, ...tandas.map((t) => t.nace)]);
  const buscar = (desde: number | undefined): Promise<string | null> =>
    f.cierre(recibo.red, recibo.organiza, { numero: evento.numero, esSuya: (otra, hora) => otra === evento.abierto || noConviven(suVida, vidaDe(otra, [], hora)) }, desde);
  if (deLaRed !== undefined) return buscar(deLaRed);
  // Con un bloque inventado, o sin ninguno, el final quedaría sin encontrar: se busca también desde lo último que mandó esa cuenta.
  const dicho = suyas.at(-1)?.bloque;
  return (dicho === undefined ? null : await buscar(dicho)) ?? buscar(undefined);
}

/** Pone las firmas que faltan de los números que ya salieron. De a una: sin la de una tanda no se sabe quién entraba en la que sigue. */
async function conSusFirmas(recibo: Recibo, mirar: (r: Recibo) => Revision, f: Fuentes): Promise<Recibo> {
  let r = recibo;
  for (let vuelta = 0; vuelta < recibo.tandas.length && r.tandas.some((t) => t.firma === null); vuelta++) {
    const revision = mirar(r);
    const falta = revision.faltas.find((x) => x.tipo === "sin-firma" || x.tipo === "sin-resultado")?.parte;
    const tanda = revision.tandas.find((t) => t.tanda === falta);
    if (!tanda || tanda.ronda > BigInt(Number.MAX_SAFE_INTEGER)) break;
    const firma = await f.firma(Number(tanda.ronda));
    if (firma === null) break;
    r = { ...r, tandas: r.tandas.map((t, i): TandaDelRecibo => (i + 1 === tanda.tanda ? { ...t, firma } : t)) };
  }
  return r;
}
