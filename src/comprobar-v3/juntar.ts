import type { Recibo, TandaDelRecibo } from "../recibo-v3/recibo";
import { revisarConFirmas, revisarRecibo } from "../recibo-v3/revisar";
import type { ContratoOficialV3, Revision, Testigos, TransaccionVista } from "../recibo-v3/tipos";
import type { AvisoV3 } from "../stellar/v3/avisos";
import type { LecturaDeEvento } from "../stellar/v3/lecturas";
import { huellaDeLaPrimera, otrosEventos, type OtroEvento } from "./otros";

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

/** De dónde sale cada cosa. Las de verdad están en `fuentes.ts`. Ninguna lanza: `null` es que no se pudo mirar. */
export interface Fuentes {
  /** El contrato oficial de esa red, o `null` si no tiene ninguno. */
  readonly oficial: (red: string) => ContratoOficialV3 | null;
  readonly transacciones: (red: string, hashes: readonly string[]) => Promise<ReadonlyMap<string, TransaccionVista>>;
  readonly codigo: (red: string) => Promise<string | "otro" | null>;
  readonly estado: (red: string, numero: string) => Promise<LecturaDeEvento | null>;
  /** Los avisos de un evento y los de cualquier otro que selló la misma lista. Sin `desde`, desde lo más viejo que se guarda. */
  readonly avisos: (red: string, que: { readonly numero: string; readonly huella: string | null }, tramo: Tramo) => Promise<readonly AvisoV3[] | null>;
  /** El hash de la transacción que lo cerró, buscado en la cuenta de quien lo organizó. */
  readonly cierre: (red: string, cuenta: string, numero: string, desdeElBloque: number) => Promise<string | null>;
  /** La firma de drand de una ronda que ya nació. */
  readonly firma: (ronda: number) => Promise<string | null>;
  /** ¿Esa firma es la de esa ronda? En otro hilo. */
  readonly firmaVale: (ronda: number, firma: string) => Promise<boolean>;
  /** Ahora, en segundos. */
  readonly ahora: () => bigint;
  /** La huella de la lista de ejemplo del sitio. */
  readonly deEjemplo: () => string;
}

export interface Comprobado {
  /** El recibo, con el cierre y las firmas que se encontraron. */
  readonly recibo: Recibo;
  readonly revision: Revision;
  /** El enlace no traía el final de la noche, y estaba en la red. */
  readonly cierreHallado: boolean;
  /** Otros eventos con la misma lista, desde que se abrió este. `null` si no se pudo mirar. */
  readonly otros: readonly OtroEvento[] | null;
  /** Mira lo de antes de que se abriera. Son varios pedidos seguidos, así que va después de contestar. */
  readonly mirarAntes: () => Promise<LoDeAntes | null>;
}

export interface LoDeAntes {
  readonly otros: readonly OtroEvento[];
  /** Este mismo número ya se había abierto otra vez: esa cuenta volvió a usar la clave. */
  readonly otraApertura: boolean;
}

/** En qué bloque se abrió. Lo que dice la red va antes que lo que dice el recibo. */
const bloqueDeLaApertura = (r: Recibo, vistas: ReadonlyMap<string, TransaccionVista>): number | undefined => vistas.get(r.apertura.hash)?.bloque ?? r.apertura.bloque;

const hashesDe = (r: Recibo): string[] => [r.apertura, ...r.tandas.map((t) => t.sello), r.cierre].flatMap((t) => (t ? [t.hash] : []));

export async function comprobar(recibo: Recibo, f: Fuentes): Promise<Comprobado> {
  const oficial = f.oficial(recibo.red);
  const base: Omit<Testigos, "firmaVale"> = { oficiales: oficial ? [oficial] : [], ahora: f.ahora() };
  // Con un contrato ajeno no se le pregunta nada a la red: contesta lo que quiera quien lo escribió.
  if (oficial?.contrato !== recibo.contrato) return { recibo, revision: revisarRecibo(recibo, { ...base, firmaVale: () => undefined }), cierreHallado: false, otros: null, mirarAntes: async () => null };

  const { red } = recibo;
  /** Una vuelta sin las firmas, para saber qué evento es y qué le falta. Es rápida: la cuenta cara son las firmas. */
  const sinFirmas = (r: Recibo, historial?: ReadonlyMap<string, TransaccionVista>): Revision =>
    revisarRecibo(r, { ...base, firmaVale: () => undefined, ...(historial ? { historial } : {}) });

  const vistas = f.transacciones(red, hashesDe(recibo));
  const codigo = f.codigo(red);
  // Con los sobres adentro ya se sabe cuál es. Un enlace largo los lee de la red, y ahí hay que esperarlos.
  const deEntrada = sinFirmas(recibo);
  const primera = deEntrada.evento ? deEntrada : sinFirmas(recibo, await vistas);
  const numero = primera.evento?.numero ?? null;
  const huella = huellaDeLaPrimera(recibo.lista, primera);

  const [historial, elCodigo, estado, avisos] = await Promise.all([
    vistas,
    codigo,
    numero === null ? null : f.estado(red, numero),
    numero === null ? null : f.avisos(red, { numero, huella }, { desde: bloqueDeLaApertura(recibo, await vistas) }),
  ]);

  let completo = recibo;
  const todas = new Map(historial);
  const hallado = recibo.cierre === null && numero !== null && primera.evento ? await elCierre(recibo, primera, estado, avisos, todas, f) : null;
  if (hallado !== null) {
    for (const [h, v] of await f.transacciones(red, [hallado])) todas.set(h, v);
    completo = { ...completo, cierre: { hash: hallado } };
  }
  completo = await conSusFirmas(completo, (r) => sinFirmas(r, todas), f);

  const testigos: Omit<Testigos, "firmaVale"> = { ...base, codigo: elCodigo, historial: todas, estado, ...(avisos ? { avisos } : {}) };
  const revision = await revisarConFirmas(completo, testigos, f.firmaVale);
  const este = primera.evento && { numero: primera.evento.numero, abierto: primera.evento.abierto, organiza: recibo.organiza, huella, deEjemplo: f.deEjemplo() };
  return {
    recibo: completo,
    revision,
    cierreHallado: hallado !== null,
    otros: avisos && este ? otrosEventos(avisos, este) : null,
    mirarAntes: async () => {
      const hasta = bloqueDeLaApertura(recibo, historial);
      if (!este || hasta === undefined) return null;
      const viejos = await f.avisos(red, este, { hasta });
      return viejos && { otros: otrosEventos(viejos, este), otraApertura: viejos.some((a) => a.name === "opened" && a.id === este.numero && a.opened_at !== este.abierto) };
    },
  };
}

/** El cierre que el recibo no trae: por su aviso y, si los nodos ya no lo tienen, en la cuenta de quien organizó. */
async function elCierre(
  recibo: Recibo,
  { evento }: Revision,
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
  const ultima = [recibo.apertura, ...recibo.tandas.flatMap((t) => (t.sello ? [t.sello] : []))].at(-1);
  const bloque = ultima && (vistas.get(ultima.hash)?.bloque ?? ultima.bloque);
  return bloque === undefined ? null : f.cierre(recibo.red, recibo.organiza, evento.numero, bloque);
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
