import { revisarNoche, ventanaDeLaNoche, type Noche, type SelloDeLaNoche } from "./noche";
import { NOCHE_MAX_TANDAS, type TandaHermana } from "./protocol/noche";
import type { Revision } from "./protocol/verificacion";
import type { NetworkName } from "./stellar/config";
import type { SelloDelHistorial } from "./stellar/historial";
import type { LecturaDeLaNoche } from "./stellar/historial-noche";
import type { ChainRaffle } from "./stellar/seals";

/**
 * De dónde sale la noche de cada cuenta: del contrato, si el sorteo todavía está en
 * él, o del historial de la red, si ya venció. Lo comparten la página del evento y
 * Comprobar. Leer es de quien llama (`lectores`): acá solo se decide qué leer y se junta.
 */

/** Un sello del evento (o del comprobante) del que sale la noche: lo que se comprobó de él y por dónde. */
export interface AnclaDeLaNoche {
  red: NetworkName;
  sello: SelloDeLaNoche;
  /** Si el sello salió del historial porque el contrato ya no lo guarda: su ledger y su hora, para saber desde dónde listar. */
  delHistorial: { ledger: number; closedAt: number } | null;
}

/**
 * El sello comprobado de una revisión, como ancla de la noche. `null` si no hay un sello oficial que lo respalde.
 * Lleva solo lo comprobado: el `stx` que trae un enlace no se usa para un sello del contrato, que no lo atestigua. Si
 * se usara, un enlace podría poner en un sorteo vivo el hash del sello escondido y hacerlo pasar por uno del evento.
 */
export function anclaDeLaNoche(r: Pick<Revision, "ancla" | "registro" | "fuente" | "historial">): AnclaDeLaNoche | null {
  if (r.ancla.tipo !== "oficial") return null;
  const red = r.ancla.contrato.red as NetworkName;
  const s = r.registro?.sello;
  if (s && r.fuente !== "historial") {
    return {
      red,
      delHistorial: null,
      sello: {
        id: s.id,
        contract: r.ancla.contrato.contractId,
        organizer: s.organizer,
        listHash: s.listHash,
        round: s.round,
        count: s.count,
        sealedAt: s.sealedAt,
        drawn: s.drawn,
      },
    };
  }
  const h = r.historial?.ok ? r.historial.sello : null;
  if (!h) return null;
  return { red, delHistorial: { ledger: h.ledger, closedAt: h.closedAt }, sello: selloDelHistorial(h) };
}

/** Un sello leído del historial de la red, como sello de la noche: por la transacción de su sello, sin su número. */
export const selloDelHistorial = (h: SelloDelHistorial): SelloDeLaNoche => ({
  contract: h.contractId,
  stx: h.hashInterior,
  organizer: h.organizer,
  listHash: h.listHash,
  round: h.round,
  count: h.count,
  sealedAt: h.closedAt,
  drawn: null,
});

/**
 * Si una página tiene que decir algo de la noche cuando todavía la mira o no la pudo mirar: solo para un comprobante
 * atestiguado que dice ser una tanda de un evento (trae sus hermanas). Uno suelto calla, como antes.
 */
export function hayNocheQueDecir(proof: { noche?: unknown }, r: Pick<Revision, "ancla" | "registro" | "fuente" | "historial">): boolean {
  return !!proof.noche && anclaDeLaNoche(r) !== null;
}

/** Un sorteo leído del contrato, como sello de la noche. */
export const selloDelContrato = (x: ChainRaffle): SelloDeLaNoche => ({
  id: x.id,
  ...(x.contract ? { contract: x.contract } : {}),
  organizer: x.organizer,
  listHash: x.listHash,
  round: x.round,
  count: x.count,
  sealedAt: x.sealedAt,
  drawn: x.drawn,
});

export interface LectoresDeLaNoche {
  /** Lo que ya se leyó de un contrato (sus sorteos y si se cortó antes del primero), o `null` si no se pudo. */
  delContrato?: (contrato: string) => { todos: readonly ChainRaffle[]; truncated: boolean } | null;
  /** Los sellos de una cuenta en el historial de la red, en una noche. */
  historial?: (op: { red: NetworkName; organizer: string; desde: number; hasta: number; cerca: { ledger: number; closedAt: number } }) => Promise<LecturaDeLaNoche>;
  /** Un sello del historial por el hash de su transacción, o `null` si no se pudo leer o no es un sello oficial. */
  porHash?: (red: NetworkName, stx: string) => Promise<SelloDeLaNoche | null>;
}

/**
 * Cuánto guarda el contrato cada sorteo: 7 días en la red de prueba y 120 en la principal. Pasado eso, un sello de la
 * noche puede no estar más en él aunque el del evento siga (el escondido se selló antes y vence antes). Un día de
 * margen: el sorteo alarga la vida de lo que escribe y la hora del cierre no es exacta.
 */
export const RETENCION_DEL_CONTRATO_S: Record<NetworkName, number> = { testnet: 7 * 86_400, mainnet: 120 * 86_400 };
const MARGEN_DE_RETENCION_S = 86_400;
/**
 * Hasta dónde una tanda hermana que nombra el enlace estira la noche en Comprobar: dos días a cada lado del sello del
 * comprobante. Un evento largo entra entero, y un enlace armado a mano no estira la noche a una semana.
 */
const HERMANAS_HASTA_S = 2 * 86_400;

/**
 * La noche de cada cuenta del evento. Por cuenta y red: si todos sus sellos salieron del contrato, se usa lo leído
 * del contrato; si alguno salió del historial, se lista el historial. Las cuentas se leen a la vez. `sinMirar`: las
 * cuentas que no se pudieron leer por ningún lado. Nunca lanza.
 *
 * `hermanas`: en Comprobar, las tandas que nombra el enlace. Las que se encuentran entre lo leído del contrato, de esa
 * cuenta, cuentan como del evento para saber qué noche mirar: así una tanda de hace 14 horas de un evento largo no
 * queda afuera. `ahora`, en segundos, para las pruebas.
 */
export async function nochesDe(
  anclas: readonly AnclaDeLaNoche[],
  lectores: LectoresDeLaNoche,
  o: { ignorar?: ReadonlySet<string>; hermanas?: readonly TandaHermana[]; ahora?: () => number } = {},
): Promise<{ noches: Noche[]; sinMirar: number; vistas?: ReadonlySet<string> }> {
  /** Del historial: los hashes de las tandas hermanas que se pudieron buscar (`hermanasDelHistorial`). */
  const vistas = new Set<string>();
  const buscaHermanas = !!lectores.porHash && !!o.hermanas?.length;
  const grupos = new Map<string, AnclaDeLaNoche[]>();
  for (const a of anclas) {
    const clave = `${a.red}:${a.sello.organizer}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), a]);
  }
  const ahora = o.ahora ?? (() => Date.now() / 1000);
  const opciones = { ...(o.ignorar ? { ignorar: o.ignorar } : {}) };
  const leidas = await Promise.all(
    [...grupos.values()].map(async (g): Promise<Noche | null> => {
      const primera = g[0] as AnclaDeLaNoche;
      const organizer = primera.sello.organizer;
      try {
        const delHistorial = g.find((a) => a.delHistorial)?.delHistorial ?? null;
        if (!delHistorial) {
          const contratos = [...new Set(g.map((a) => a.sello.contract).filter((c): c is string => !!c))];
          const leidos = contratos.map((c) => lectores.delContrato?.(c) ?? null);
          if (!contratos.length || !leidos.every((x) => x !== null)) return null;
          const todos = leidos.flatMap((x) => (x as { todos: readonly ChainRaffle[] }).todos.map(selloDelContrato));
          const delEvento = [...g.map((a) => a.sello), ...hermanasLeidas(g, todos, o.hermanas ?? [])];
          const { desde } = ventanaDeLaNoche(delEvento);
          // Cortado por el tope de lectura: completo solo si se llegó a ver algo de antes de la noche.
          const cortado = leidos.some((x) => x?.truncated && !x.todos.some((r) => r.sealedAt < desde));
          // El contrato ya pudo borrar un sello del principio de la noche: lo que no está no se da por visto.
          const vencido = ahora() - desde > RETENCION_DEL_CONTRATO_S[primera.red] - MARGEN_DE_RETENCION_S;
          return revisarNoche(organizer, delEvento, todos, { ...opciones, completo: !cortado && !vencido });
        }
        if (!lectores.historial) return null;
        const propios = g.map((a) => a.sello);
        // Las tandas hermanas se piden una por una por el hash de su sello: así una de hace 14 horas de un evento largo
        // estira la noche como en el contrato, y la que no se pudo pedir no se toma por ajena.
        const hermanas = buscaHermanas ? await hermanasDelHistorial(primera, o.hermanas ?? [], lectores, vistas) : [];
        const delEvento = [...propios, ...hermanas];
        const { desde, hasta } = ventanaDeLaNoche(delEvento);
        const l = await lectores.historial({ red: primera.red, organizer, desde, hasta, cerca: delHistorial });
        // Lo comprobado de cada sello del evento cuenta aunque la lectura de la noche no lo haya alcanzado.
        return l.ok ? revisarNoche(organizer, delEvento, [...l.sellos, ...delEvento], { ...opciones, completo: l.completo }) : null;
      } catch {
        /* lo que no se pudo leer no se afirma */
        return null;
      }
    }),
  );
  const noches = leidas.filter((n): n is Noche => n !== null);
  return { noches, sinMirar: leidas.length - noches.length, ...(buscaHermanas ? { vistas } : {}) };
}

/** Cuántas tandas hermanas se piden a la vez al historial. */
const HERMANAS_A_LA_VEZ = 3;

/**
 * Las tandas hermanas de un comprobante leídas del historial por el hash de su sello: las de la misma cuenta y a menos
 * de dos días del ancla. Anota en `vistas` cada hash que se pudo leer, sea de la cuenta o no. Una hermana sin hash no se
 * puede pedir sola (el historial no busca por número). Nunca lanza.
 */
async function hermanasDelHistorial(a: AnclaDeLaNoche, hermanas: readonly TandaHermana[], lectores: LectoresDeLaNoche, vistas: Set<string>): Promise<SelloDeLaNoche[]> {
  const propio = a.sello.stx?.toLowerCase();
  if (propio && hermanas.some((h) => h.stx === propio)) vistas.add(propio);
  const fila = [...new Set(hermanas.map((h) => h.stx).filter((x): x is string => !!x && x !== propio))].slice(0, NOCHE_MAX_TANDAS);
  const out: SelloDeLaNoche[] = [];
  await Promise.all(
    Array.from({ length: Math.min(HERMANAS_A_LA_VEZ, fila.length) }, async () => {
      for (let stx = fila.shift(); stx !== undefined; stx = fila.shift()) {
        try {
          const s = await lectores.porHash?.(a.red, stx);
          if (!s) continue;
          vistas.add(stx);
          if (s.organizer === a.sello.organizer && Math.abs(s.sealedAt - a.sello.sealedAt) <= HERMANAS_HASTA_S) out.push(s);
        } catch {
          /* la que no se pudo leer queda sin ver */
        }
      }
    }),
  );
  return out;
}

/** Las tandas hermanas que nombra el enlace y están entre lo leído del contrato, de la misma cuenta y cerca del ancla. */
function hermanasLeidas(g: readonly AnclaDeLaNoche[], todos: readonly SelloDeLaNoche[], hermanas: readonly TandaHermana[]): SelloDeLaNoche[] {
  if (!hermanas.length) return [];
  const a = g[0] as AnclaDeLaNoche;
  return todos.filter(
    (s) =>
      s.organizer === a.sello.organizer &&
      Math.abs(s.sealedAt - a.sello.sealedAt) <= HERMANAS_HASTA_S &&
      hermanas.some((h) => !!h.id && s.id === h.id && (s.contract ?? a.sello.contract) === a.sello.contract),
  );
}

/**
 * Lo más que el veredicto del evento espera a la noche antes de salir con lo ya comprobado. Del contrato la noche llega
 * enseguida; del historial puede tardar hasta 15 segundos, y quien abre el enlace para ver quién ganó no espera eso.
 */
export const ESPERA_DEL_VEREDICTO_MS = 3_000;

/**
 * El orden en que una página muestra la noche: lo comprobado de los sorteos se muestra ya, y la noche se busca después.
 * Mientras se mira, `mirando(true)`; al terminar (o si falla), `mirando(false)` y se vuelve a mostrar.
 *
 * `tope`: el veredicto puede esperar a la noche un rato, para no mostrar un verde que enseguida baja. Pasado `tope.ms`
 * sin terminar, se llama a `tope.vencio()` y se vuelve a mostrar: la página saca el veredicto con lo que ya sabe y
 * sigue diciendo que mira la noche, y lo baja a amarillo solo si después aparece un sorteo que falta.
 */
export async function laNocheDespues(o: {
  mostrar: () => void;
  buscar: () => Promise<void>;
  mirando: (si: boolean) => void;
  tope?: { ms: number; vencio: () => void };
}): Promise<void> {
  o.mirando(true);
  o.mostrar();
  const tope = o.tope;
  const reloj = tope
    ? setTimeout(() => {
        tope.vencio();
        o.mostrar();
      }, tope.ms)
    : undefined;
  try {
    await o.buscar();
  } catch {
    /* lo que no se pudo leer no se afirma */
  } finally {
    clearTimeout(reloj);
    o.mirando(false);
    o.mostrar();
  }
}
