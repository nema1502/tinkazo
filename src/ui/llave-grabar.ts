/**
 * El sorteo de una lista sellada con la llave de quien organiza, grabado solo por el servicio (paquete F, después de la vuelta 4). Lo baja
 * `grabar-sorteo.ts` con `import()` detrás del literal de la bandera: sin la bandera, ni el `import()` ni este archivo viajan.
 *
 * Quien organiza en el contrato es la cuenta del aparato (una C), y el sorteo no pide su firma: lo manda el servicio
 * (`/v1/sorteo`), que mira los topes de la persona dueña. En la red principal, el camino de siempre (la cuenta del proveedor de
 * cuentas firma y `/v1/patrocinio` paga) no sirve para esa lista: el portero le contesta 403 `solo-por-servicio`, y la firma ya
 * le costó al proveedor. Por eso, con esa cuenta, una lista sellada con la llave nunca cae a ese camino:
 * - el servicio la grabó, o ya estaba: lo de siempre (se comparan los ganadores);
 * - el servicio dijo que ahora no (ocupado, tarde, su red o un error interno sin mandar), o no se pudo confirmar: se le vuelve a
 *   pedir, con una espera que crece y sin avisos (la sala no ve un error: el ganador ya está decidido y el show corre igual), hasta
 *   un tope.
 *   Pasado el primer minuto, quien escucha (`escucharLaTardanza`, la caja de la grabación de `draw.ts`) se entera de que tarda,
 *   para sumar una sola línea tranquila, sin contador (`llGrabarTarda`), y se entera también de cuándo termina;
 * - un no que no cambia con otro pedido: se dice enseguida, con su causa de verdad (`elNoQueNoCambia`). Es el tope de sorteos de la
 *   persona, algo archivado en la red que el servicio no paga, un sello que el servicio no reconoce, un pedido que no entiende, la
 *   ruta que no está, una comisión por encima del tope, o el servicio apagado o sin fondos. Los que no tienen un texto justo entre
 *   los de siempre tienen el suyo (`textoAlNoGuardar`, que `draw.ts` pone en la caja de la grabación y `history.ts` en la nota de Mis sorteos). El texto vive en
 *   el catálogo de la llave (`src/llave/textos.ts`) y llega por la puerta (`cargarLlave`): de afuera de la carpeta no se importa el
 *   módulo.
 * Con otra cuenta (la de la red de prueba, que firma y paga lo suyo), el camino de siempre anda y este archivo no toma nada.
 */
import { cargarLlave } from "../llave/carga";
import { seSelloConLaLlave } from "../llave/sin-resolver";
import { app } from "../state";
import { redPrincipalConPollar } from "../stellar/cobro-oficial";
import { conLaSesionPropiaSinBilletera } from "./sesion-sin-billetera";
import { network } from "../stellar/config";
import type { ErrorPortero } from "../stellar/patrocinador";
import type { FinDeLaGrabacion, PedidoDeGrabacion } from "./grabar-sorteo";

/** Lo más que se le vuelve a pedir al servicio el sorteo de una lista sellada con la llave: después se dice que quedó para más tarde. */
export const TOPE_DE_LA_LLAVE_MS = 10 * 60_000;
/** La espera entre un pedido y el siguiente: crece hasta 30 s. */
export const ESPERAS_DE_LA_LLAVE_MS: readonly number[] = [3_000, 6_000, 12_000, 24_000, 30_000];
/** Desde cuándo la grabación tarda más de lo normal: un minuto desde el primer pedido al servicio. */
export const TARDA_DESDE_MS = 60_000;

/** Quién espera saber, por sorteo, si su grabación con la llave tarda (la caja de la grabación de `draw.ts`). */
const alTardar = new Map<string, (tarda: boolean) => void>();

/**
 * Escucha si la grabación del sorteo `raffleId` con la llave tarda más de lo normal: `true` cuando pasa el primer minuto de pedirle
 * al servicio y `false` cuando termina (se grabó, ya estaba, o se dice por qué no). Una escucha por sorteo: la nueva reemplaza a la
 * anterior, y al terminar se suelta sola. Devuelve cómo dejar de escuchar antes.
 */
export function escucharLaTardanza(raffleId: bigint, fn: (tarda: boolean) => void): () => void {
  const clave = String(raffleId);
  alTardar.set(clave, fn);
  return () => {
    if (alTardar.get(clave) === fn) alTardar.delete(clave);
  };
}

/** Lo que `grabar-sorteo.ts` le da a este archivo: comparar, descomprimir la firma, qué vale volver a pedir y cómo se espera. */
export interface DeLaGrabacion {
  comparar(valor: { winners: readonly number[]; txHash?: string }, yaEstaba: boolean): FinDeLaGrabacion;
  descomprimir(firma: string): Uint8Array;
  reintentable(e: unknown): boolean;
  dormir(ms: number): Promise<void>;
  /** La cadena o el portero dijeron que es de la llave: no hace falta que además esté anotado en este navegador. */
  deLaLlave?: boolean;
}

/**
 * Si se sabe que el sorteo `raffleId` se selló con la llave: lo dice la lista sellada de la página o, si se retomó (después de
 * recargar, desde otra pestaña o desde Mis sorteos), lo que la llave anotó al sellar, su fila de Mis sorteos o la cadena, si ya se le
 * preguntó (`esDeLaLlaveSegunLaRed` de `grabar-sorteo.ts`, que lo deja anotado).
 */
export function selladoConLaLlave(raffleId: bigint): boolean {
  if (app.frozen?.raffleId === raffleId && app.frozen.selladaConLlave === true) return true;
  try {
    return seSelloConLaLlave(redDeLaPagina(), network.contractId ?? "", String(raffleId), Date.now(), almacenDelNavegador());
  } catch {
    return false;
  }
}

const redDeLaPagina = (): "mainnet" | "testnet" => (network.name === "mainnet" ? "mainnet" : "testnet");
const almacenDelNavegador = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

/**
 * Si lo graba solo el servicio: una lista sellada con la llave, cuando grabaría la cuenta del proveedor (la red principal). Con el
 * ingreso propio (#557), también cuando quien está adentro es la sesión propia, que no tiene billetera con qué grabar.
 */
export function loGrabaSoloElServicio(raffleId: bigint): boolean {
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conLaSesionPropiaSinBilletera()) return selladoConLaLlave(raffleId);
  return selladoConLaLlave(raffleId) && redPrincipalConPollar();
}

/**
 * El no del servicio por algo archivado en la red que no paga (paquete D: el 503 `archivado` de `/v1/sorteo`, que se lee como
 * `no-permitida` con razón `restaurar`). Pedirlo otra vez da lo mismo hasta que se restaure.
 */
export function esArchivado(e: unknown): boolean {
  const x = e as { name?: unknown; motivo?: unknown; razon?: unknown } | null;
  return !!x && typeof x === "object" && x.name === "ErrorPortero" && x.motivo === "no-permitida" && x.razon === "restaurar";
}

/** Lo que contestó el servicio a un pedido: el estado y el cuerpo (null si no se entiende). */
export interface LoQueContesto {
  estado: number;
  cuerpo: unknown;
}

/**
 * Los rechazos de la red que son del momento: ese envío llegó fuera de su hora, o la red falló por dentro. El servicio arma uno nuevo en
 * cada pedido y ya devolvió lo reservado. Viene solo o como el de adentro (`txFeeBumpInnerFailed/txTooLate`).
 */
const RECHAZO_DEL_MOMENTO = /(?:^|\/)tx(?:TooLate|TooEarly|InternalError)$/;

/**
 * El no del servicio que no cambia con otro pedido, como un error que dice su causa de verdad, o null si puede cambiar en un rato y
 * vale volver a pedir. Se mira solo cuando el servicio aseguró que no manda este sorteo (`hoy` en `sorteo-servidor-api.ts`), que
 * para el camino de siempre es siempre lo mismo (seguir por ahí) y acá no: con la llave no hay otro camino.
 * - Pasajeros: ocupado, tarde, un error interno sin mandar, y los topes de tiempo o de pedidos de la red de por medio (408, 425, y
 *   un 429 que no es del servicio), y un rechazo de la red que es del momento (`RECHAZO_DEL_MOMENTO`). La red llena o la comisión que
 *   quedó corta no llegan acá: el servicio las contesta como 502 `ocupada`, que ya se vuelve a pedir.
 * - Los demás no cambian: el servicio apagado o sin fondos, un sello que no reconoce, un sorteo que la red no aceptaría, un costo de
 *   la simulación por encima del tope (`fee-alta`: son los recursos del sorteo, sin la puja por entrar, que es lo que sube en un pico),
 *   un pedido que no entiende, demasiados pedidos desde esta conexión en la hora, o la ruta que no está. `visto` es null si ni
 *   siquiera salió el pedido, porque la página no tiene la dirección del servicio.
 */
export function elNoQueNoCambia(visto: LoQueContesto | null, m: Pick<typeof import("../stellar/patrocinador"), "ErrorPortero" | "errorDeRespuesta">): ErrorPortero | null {
  if (!visto) return new m.ErrorPortero("desconocido", 0, { detalle: "sin-servicio" });
  const c = (visto.cuerpo && typeof visto.cuerpo === "object" ? visto.cuerpo : {}) as { motivo?: unknown; detalle?: unknown; codigo?: unknown };
  if (visto.estado >= 500) return c.motivo === "apagado" || c.motivo === "fondo" ? m.errorDeRespuesta(visto.estado, visto.cuerpo) : null;
  if (visto.estado === 408 || visto.estado === 425 || (visto.estado === 429 && typeof c.motivo !== "string")) return null;
  if (c.motivo === "rechazada" && RECHAZO_DEL_MOMENTO.test(String(c.codigo))) return null;
  // La simulación pide restaurar algo archivado: lo mismo que el 503 `archivado`.
  if (c.motivo === "fallaria" && c.detalle === "restaurar") return new m.ErrorPortero("no-permitida", visto.estado, { razon: "restaurar" });
  return m.errorDeRespuesta(visto.estado, visto.cuerpo);
}

/** Lo que se le da a la mirada a la red antes de decir que no, si un pedido de antes pudo haber salido. */
const TOPE_DE_LA_MIRADA_MS = 5_000;

/**
 * Graba el sorteo de una lista sellada con la llave solo por el servicio, o null si este sorteo no es de los que graba solo el
 * servicio (sigue lo de siempre). Nunca lanza.
 */
export async function grabarConLlave(p: PedidoDeGrabacion, d: DeLaGrabacion): Promise<FinDeLaGrabacion | null> {
  // Con el ingreso propio (#557), la sesión propia no tiene billetera con qué grabar: una lista de la llave la graba solo el servicio.
  const deLaPropia = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && conLaSesionPropiaSinBilletera() && (d.deLaLlave === true || selladoConLaLlave(p.raffleId));
  if (!deLaPropia && !(d.deLaLlave ? redPrincipalConPollar() : loGrabaSoloElServicio(p.raffleId))) return null;
  let modulos: [typeof import("./sorteo-del-servicio"), typeof import("../stellar/sorteo-servidor-api"), typeof import("../stellar/patrocinio-config"), typeof import("../stellar/patrocinador")];
  try {
    modulos = await Promise.all([import("./sorteo-del-servicio"), import("../stellar/sorteo-servidor-api"), import("../stellar/patrocinio-config"), import("../stellar/patrocinador")]);
  } catch (error) {
    return { estado: "fallo", error };
  }
  const [servicio, { pedirElSorteo }, { configDelPortero }, portero] = modulos;
  const ahora = p.ahora ?? Date.now;
  const inicio = ahora();
  const firma96 = d.descomprimir(p.signature);
  // Las fuentes del servicio, con el pedido mirado de cerca: `sortearPorElServicio` junta en `camino-de-hoy` todos los noes seguros,
  // y acá hace falta saber cuál fue. Un pedido abandonado por su tope que contesta después no cuenta: ya hay otro.
  let elNo: ErrorPortero | null = null;
  let pedido = 0;
  const loQueDijo = (): ErrorPortero | null => elNo;
  const deVerdad = servicio.fuentesDeVerdad();
  const fuentes: typeof deVerdad = {
    ...deVerdad,
    pedir: async (id, firma, signal) => {
      const este = ++pedido;
      elNo = null;
      let visto: LoQueContesto | null = null;
      const r = await pedirElSorteo({
        url: configDelPortero().url,
        raffleId: id,
        firma96: firma,
        signal,
        fetch: async (...a) => {
          const res = await fetch(...a);
          visto = { estado: res.status, cuerpo: await res.clone().json().catch(() => null) };
          return res;
        },
      });
      if (r.accion === "hoy" && este === pedido) elNo = elNoQueNoCambia(visto, portero);
      return r;
    },
  };
  /**
   * Un no se dice. Antes, si un pedido de este sorteo pudo haber salido sin que se sepa cómo terminó, se mira la red una vez: el
   * sorteo puede estar grabado aunque el servicio ya no lo tome. Vale también para el tope de sorteos, que nunca es por la reserva
   * que dejó ese pedido: el servicio busca el envío de este mismo sello antes de mirar el tope, y si está en camino contesta el
   * repetido y no el tope (`yaPedido` en `workers/patrocinio/src/servicio.ts`). Por eso no hace falta esperar a que la reserva se
   * cierre, como sí espera el camino de siempre, que arma otra transacción.
   */
  const decirQueNo = async (error: unknown): Promise<FinDeLaGrabacion> => {
    if (servicio.reservaDelServicioViva(p.raffleId, ahora)) {
      let reloj: ReturnType<typeof setTimeout> | undefined;
      const tope = new Promise<null>((r) => {
        reloj = setTimeout(() => r(null), TOPE_DE_LA_MIRADA_MS);
      });
      const ya = await Promise.race([fuentes.leer(p.raffleId).catch(() => null), tope]);
      clearTimeout(reloj);
      if (ya) return d.comparar(ya, true);
    }
    return { estado: "fallo", error };
  };
  let ultimo: unknown = null;
  // Que tarda se avisa una vez, pasado el primer minuto, y que terminó, al final, solo si se había avisado. La escucha no frena nada.
  const clave = String(p.raffleId);
  let tarda = false;
  const avisar = (ahoraTarda: boolean): void => {
    if (tarda === ahoraTarda) return;
    tarda = ahoraTarda;
    try {
      alTardar.get(clave)?.(ahoraTarda);
    } catch {
      // La caja no frena la grabación.
    }
  };
  const mirarSiTarda = (): void => {
    if (!tarda && ahora() - inicio >= TARDA_DESDE_MS) avisar(true);
  };
  try {
    for (let vuelta = 0; ; vuelta++) {
      elNo = null;
      const r = await servicio.sortearPorElServicio({ raffleId: p.raffleId, firma96, ...(p.alPaso ? { alPaso: p.alPaso } : {}), ...(p.ahora ? { ahora: p.ahora } : {}), dormir: d.dormir }, fuentes);
      if (r.estado === "listo") return d.comparar(r.valor, r.yaEstaba);
      if (r.estado === "error") {
        // Lo archivado y un no que no cambia con otro pedido se dicen. Lo demás (la red, lo que no se pudo confirmar) se vuelve a pedir.
        if (esArchivado(r.error) || !d.reintentable(r.error)) return await decirQueNo(r.error);
        ultimo = r.error;
      } else {
        const no = loQueDijo();
        if (no) return await decirQueNo(no);
      }
      // El servicio no lo tomó ahora: otra vez, después de una espera que crece. Pasado el tope, queda en Mis sorteos para más tarde.
      if (ahora() - inicio >= TOPE_DE_LA_LLAVE_MS) return { estado: "fallo", error: ultimo ?? new Error(SIN_TOMAR) };
      mirarSiTarda();
      await d.dormir(ESPERAS_DE_LA_LLAVE_MS[Math.min(vuelta, ESPERAS_DE_LA_LLAVE_MS.length - 1)] ?? 30_000);
      mirarSiTarda();
    }
  } finally {
    avisar(false);
    alTardar.delete(clave);
  }
}

/** El servicio no tomó el sorteo en todo el tope (ocupado, tarde, su red): no se afirma ninguna causa, solo que queda para más tarde. */
export const SIN_TOMAR = "servicio-sin-tomar";

/** Los noes que se arreglan de nuestro lado y no con otro pedido: el sello que no se reconoce, la ruta que no está, el sitio mal puesto. */
const DE_NUESTRO_LADO: ReadonlySet<unknown> = new Set(["desconocido", "origen"]);
/** Los noes que con el tiempo pueden cambiar y no son por el costo: el texto de siempre los cuenta como que no se pudo cubrir. */
const PARA_MAS_TARDE: ReadonlySet<unknown> = new Set(["apagado", "cupo-ip", "fee-alta", "rechazada"]);

/** La clave del texto propio de un sorteo de la llave que no se pudo guardar, o null si el de siempre dice la verdad. */
function claveAlNoGuardar(e: unknown): "llGrabarArchivado" | "llGrabarMasTarde" | "llGrabarPorServicio" | null {
  if (esArchivado(e)) return "llGrabarArchivado";
  const x = e as { name?: unknown; message?: unknown; motivo?: unknown; detalle?: unknown } | null;
  if (!x || typeof x !== "object") return null;
  if (x.message === SIN_TOMAR) return "llGrabarMasTarde";
  if (x.name !== "ErrorPortero") return null;
  if (x.motivo === "solo-por-servicio") return "llGrabarPorServicio";
  // Un error del contrato que no es del número ni de que ya se sorteó (esos tienen su texto y su salida).
  if (x.motivo === "fallaria") return /Error\(Contract,\s*#[12]\)/.test(String(x.detalle)) ? null : "llGrabarArchivado";
  return DE_NUESTRO_LADO.has(x.motivo) ? "llGrabarArchivado" : PARA_MAS_TARDE.has(x.motivo) ? "llGrabarMasTarde" : null;
}

/** Lo más que se espera el texto propio: quien lo pide tiene el botón de volver a probar apagado hasta que llega. */
export const TOPE_DEL_TEXTO_MS = 2_000;

/**
 * El texto de un sorteo de la llave que no se pudo guardar, si tiene uno propio, o null (el de siempre), en palabras simples y sin
 * decir una causa que no es: `llGrabarArchivado` (falta un paso de Tinkazo, el resultado no cambia y se puede escribir),
 * `llGrabarPorServicio` (lo guarda Tinkazo, con otro toque) o `llGrabarMasTarde` (todavía no se guardó y queda en Mis sorteos), de `src/llave/textos.ts`, con sus reglas. Lo da el módulo de la
 * llave, que en una sesión con la llave ya suele estar bajado. Si no baja, o no llega en `TOPE_DEL_TEXTO_MS`, null. Nunca lanza.
 */
export async function textoAlNoGuardar(e: unknown, idioma: "es" | "en"): Promise<string | null> {
  const clave = claveAlNoGuardar(e);
  if (!clave) return null;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<null>((r) => {
    reloj = setTimeout(() => r(null), TOPE_DEL_TEXTO_MS);
  });
  try {
    return await Promise.race([cargarLlave().then((m) => m.textoDeLaLlave(clave, idioma)), tope]);
  } catch {
    return null;
  } finally {
    clearTimeout(reloj);
  }
}

/** La línea de cuando la grabación tarda (`llGrabarTarda`), por la puerta del módulo como lo archivado, o null si no baja. Nunca lanza. */
export async function textoDeLaTardanza(idioma: "es" | "en"): Promise<string | null> {
  try {
    return (await cargarLlave()).textoDeLaLlave("llGrabarTarda", idioma);
  } catch {
    return null;
  }
}

/**
 * Lo mismo para Mis sorteos (`history.ts`), que no tiene la lista sellada a mano: el texto propio si el sorteo `raffleId` se selló
 * con la llave en este navegador, o null (el de siempre). Nunca lanza.
 */
export async function textoDelSorteoAlNoGuardar(raffleId: bigint, e: unknown, idioma: "es" | "en"): Promise<string | null> {
  return selladoConLaLlave(raffleId) ? textoAlNoGuardar(e, idioma) : null;
}
