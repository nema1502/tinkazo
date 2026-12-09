/**
 * El paso del protocolo y de los costos en la vuelta del vigilante (issue 220). Suma, sin tocar nada de lo que la
 * vuelta del portero ya mira, una vigilancia como la del detector de GitHub (`scripts/vigilar-red.mjs`, que queda de
 * respaldo, y que no valida frescura ni salta nodos que contestan mal): el protocolo y los 17 parámetros de costo de cada red contra la línea base guardada en el servicio,
 * cada diez minutos y sin depender del horario de GitHub.
 *
 * Cómo va la ronda:
 *  1. Lee del KV lo avisado y las rachas sin lectura, en la entrada `protocolo`.
 *  2. Mira los canales: sin por dónde avisar, termina (no da nada por avisado, y la red no se le pide).
 *  3. Le pide la línea base al portero (`GET /v1/patrocinio/linea-base`), de lectura y sin llaves. Si no la
 *     contesta, no pide nada a la red y suma una vuelta sin mirar: a la sexta avisa, y al volver avisa la recuperación.
 *  4. Lee cada red con dos pedidos chicos (`getLatestLedger` y los ajustes). Cada respuesta se valida dentro del
 *     pedido: un RPC que contesta 200 sin protocolo o sin hora de cierre, con un número ilegible o con un ledger
 *     cuya hora de cierre no es de ahora (hace más de 10 minutos o más de 2 en el futuro, contra el reloj del
 *     Worker) cuenta como caído y se prueba con el siguiente de la lista. Solo si ninguno sirve la vuelta cuenta
 *     como sin mirar (el motivo dice qué falló en cada nodo) y no genera aviso de cambio.
 *     Un parámetro que la línea base tiene y la red ya no, en cambio, sí es un cambio (`removed`).
 *  5. Compara y decide (la lógica en `protocolo.ts`): un aviso por cambio o por seis vueltas sin mirar, una sola vez
 *     por racha, y uno corto al recuperar. Todo aviso cuenta si sale por al menos un canal. Si no sale por ninguno,
 *     se deshace solo su marca y se reintenta, sin perder los contadores.
 *  6. Guarda todo junto (una escritura, y solo si cambió el estado: lo avisado, una racha o una observación).
 *
 * La comparación usa el `fetch` y el reloj que le pasan (`Dependencias`), igual que la vuelta: las pruebas la
 * corren con los de mentira y ninguna toca una red de verdad.
 */
import { type Canal, canalesActivos, urlDelPortero } from "./config";
import { codigoDe, enviarPor, motivoDe } from "./envio";
import type { Mensaje } from "./mensaje";
import {
  REDES,
  type Lectura,
  type LineaBase,
  type RondaProtocolo,
  estadoDe,
  estadoVacio,
  lineaBaseDe,
  leerRed,
  textoDeEstado,
  vigilarProtocolo,
  vigilarSinBase,
} from "./protocolo";
import { type Dependencias, type Entorno } from "./vuelta";

/** La entrada propia del KV para lo avisado del protocolo y los costos, al lado de la de la vuelta (`memoria`). */
export const CLAVE_PROTOCOLO = "protocolo";

/** La ruta de la línea base en el portero: read-mostly, sin llaves. La sirve `linea-base.ts` del portero. */
export const RUTA_LINEA_BASE = "/v1/patrocinio/linea-base";

/** Lo más largo que puede ser el motivo de una lectura que falló: el de cada nodo de la lista. */
const MOTIVO_LARGO_MAXIMO = 600;

/** Un pedido de línea base que no contesta en tanto tiempo se da por fallado: se prueba en la vuelta siguiente. */
export const LINEA_BASE_TIEMPO_MS = 20_000;

/** Lo que `pasoProtocolo` admite a mano: el descanso entre reintentos del RPC, para las pruebas. */
export interface OpcionesDelPaso {
  dormir?: (ms: number) => Promise<void>;
}

const dormirPorDefecto = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));

const hostDe = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/**
 * La función que habla con el RPC de una red, parecida a la del detector (`makeCaller`): cada pedido se intenta tres
 * veces con una espera creciente y, si el RPC no contesta, se pasa al siguiente de la lista; el que contesta
 * queda como activo para lo que sigue. A diferencia del detector, también pasa al siguiente cuando un nodo contesta
 * 200 con algo que no sirve (`validar`), sin reintentar en ese. Un error de parámetros o de método (-32602, -32601) no se reintenta. Todo
 * con el `fetch` que le pasan, que en las pruebas es de mentira.
 */
function llamador(urls: string[], { fetchImpl, sleep }: { fetchImpl: typeof fetch; sleep: (ms: number) => Promise<void> }) {
  let activo = 0;

  async function pedido(url: string, metodo: string, params: unknown): Promise<unknown> {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params }),
      signal: AbortSignal.timeout(20_000),
    });
    const texto = await res.text();
    let cuerpo: unknown = null;
    try {
      cuerpo = JSON.parse(texto);
    } catch {
      // no es JSON: se cuenta abajo según el estado HTTP
    }
    const o = cuerpo as { error?: { code?: number; message?: string }; result?: unknown } | null;
    if (o?.error && typeof o.error === "object") {
      const error = new Error(o.error.message ?? "error del RPC");
      (error as { permanent?: boolean }).permanent = o.error.code === -32602 || o.error.code === -32601;
      throw error;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (o === null || o.result === undefined) throw new Error("la respuesta no es JSON");
    return o.result;
  }

  return async function call(
    metodo: string,
    params: unknown,
    { attempts = 3, validar }: { attempts?: number; validar?: (resultado: unknown, nodo?: string) => string | null } = {},
  ): Promise<unknown> {
    const orden = [activo, ...urls.keys()].filter((indice, i, todos) => todos.indexOf(indice) === i);
    const caidas: Array<{ host: string; message: string }> = [];
    for (const indice of orden) {
      for (let intento = 1; intento <= attempts; intento++) {
        try {
          const resultado = await pedido(urls[indice]!, metodo, params);
          // Un 200 con algo que no sirve (un ledger viejo, sin hora de cierre, con números ilegibles) es una falla
          // de este nodo: no se reintenta en él y se prueba con el siguiente de la lista.
          const motivo = validar?.(resultado, hostDe(urls[indice]!)) ?? null;
          if (motivo !== null) {
            caidas.push({ host: hostDe(urls[indice]!), message: motivo });
            break;
          }
          activo = indice;
          return resultado;
        } catch (e) {
          if ((e as { permanent?: boolean }).permanent) throw new Error(`${metodo}: ${e instanceof Error ? e.message : "error del RPC"}`);
          if (intento < attempts) await sleep(intento * 3000);
          else caidas.push({ host: hostDe(urls[indice]!), message: e instanceof Error ? e.message : String(e) });
        }
      }
    }
    const detalle = urls.length === 1 ? caidas[0]!.message : caidas.map((c) => `${c.host}: ${c.message}`).join("; ");
    throw new Error(`${metodo}: ${detalle}`);
  };
}

/** La línea base que guarda el portero: la ruta que sirve `linea-base.ts`. Nunca falla: dice por qué no pudo. */
export async function leerLineaBase(portero: string, llamar: typeof fetch): Promise<{ ok: true; base: LineaBase } | { ok: false; motivo: string }> {
  let res: Response;
  try {
    // Sin la clave de operar ni ninguna otra: es de lectura, y una redirección es una falla.
    res = await llamar(`${portero}${RUTA_LINEA_BASE}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(LINEA_BASE_TIEMPO_MS),
    });
  } catch (e) {
    const nombre = e && typeof e === "object" ? String((e as { name?: unknown }).name) : "";
    return { ok: false, motivo: nombre === "TimeoutError" || nombre === "AbortError" ? "tiempo" : "red" };
  }
  if (!res.ok) return { ok: false, motivo: `HTTP ${res.status}` };
  try {
    const base = lineaBaseDe(await res.text());
    return base ? { ok: true, base } : { ok: false, motivo: "la respuesta no es una línea base que se entienda" };
  } catch {
    return { ok: false, motivo: "la respuesta no es JSON" };
  }
}

/**
 * El paso de protocolo y costos de la vuelta. Nunca se cae: lo que sale mal queda anotado en el registro y se
 * reintenta en la vuelta siguiente. No devuelve nada: lo que se pudo mirar y lo que se avisó van por el registro
 * (`wrangler tail` o el panel de Cloudflare), con una corrida cada diez minutos en el log. En los finales de
 * cada intento, un `return` por camino: nada de lo que quedó pendiente se tira, y la vuelta del portero sigue
 * igual aunque este paso entero se caiga.
 */
export async function pasoProtocolo(env: Entorno, dep: Dependencias, opciones: OpcionesDelPaso = {}): Promise<void> {
  const { registrar } = dep;
  try {
    // 1. Lo avisado. Sin saber qué ya se avisó, no se puede avisar nada como nuevo: termina, y la red ni se pide.
    let texto: string | null;
    try {
      texto = await env.MEMORIA.get(CLAVE_PROTOCOLO);
    } catch {
      registrar("error-kv", { donde: "protocolo-lectura" });
      return;
    }
    const estado = texto === null ? estadoVacio() : estadoDe(texto);

    // 2. Los canales. Sin por dónde avisar, no se puede decir nada: termina sin pedir nada, y lo que ya hubo de
    // avisar queda como estaba, para que con canales de vuelta salga como nuevo.
    const canales: Canal[] = canalesActivos(env);
    if (canales.length === 0) {
      registrar("protocolo", { avisos: 0, errores: 0, canales: 0 });
      return;
    }

    // 3 y 4. La línea base y, si está, cada red. Sin base no se pide nada al nodo y solo avanza su racha.
    const base = await leerLineaBase(urlDelPortero(env.PORTERO_URL), dep.fetch);
    let ronda: RondaProtocolo;
    if (!base.ok) {
      registrar("protocolo-sin-base", { motivo: base.motivo });
      ronda = vigilarSinBase({ estado, motivo: base.motivo });
    } else {
      // El reloj se mira una vez por vuelta: la frescura de lo leído se mide contra el mismo instante en todas partes.
      const ahora = dep.ahora();
      const lecturas: Record<string, Lectura | undefined> = {};
      const fallas: Record<string, string> = {};
      await Promise.all(
        Object.keys(REDES).map(async (red) => {
          const call = llamador(REDES[red]!.rpcUrls, { fetchImpl: dep.fetch, sleep: opciones.dormir ?? dormirPorDefecto });
          try {
            lecturas[red] = await leerRed(call, ahora);
          } catch (e) {
            // Con tres nodos, el motivo trae uno por cada uno: no cabe en los 200 caracteres de `motivoDe`.
            fallas[red] = (e instanceof Error ? e.message : String(e)).slice(0, MOTIVO_LARGO_MAXIMO);
          }
        }),
      );
      ronda = await vigilarProtocolo({ redes: Object.keys(REDES), lecturas, fallas, base: base.base, ahora, estado });
    }

    // Las lecturas a medias o atrasadas quedan en el mismo registro que un corte del nodo. Ninguna da aviso de cambio.
    for (const error of ronda.errores) {
      if (REDES[error.red]) registrar("protocolo-sin-red", { red: error.red, motivo: error.motivo });
    }

    // 5. Mandar por los canales de siempre. La ronda ya deja el estado como si todo hubiera salido, así que un aviso
    // que no sale por ningún canal deshace solo su propia marca. Los contadores sí se conservan.
    for (const aviso of ronda.avisos) {
      const mensaje: Mensaje = { asunto: aviso.asunto, texto: aviso.texto };
      let salieron = 0;
      for (const canal of canales) {
        try {
          await enviarPor(canal, mensaje, env, dep.fetch);
          salieron += 1;
          registrar("aviso-enviado", { canal, tipo: "protocolo", red: aviso.red });
        } catch (e) {
          registrar("error-envio", { canal, codigo: codigoDe(e), motivo: motivoDe(e), tipo: "protocolo", red: aviso.red });
        }
      }
      if (salieron > 0) continue;
      if (aviso.tipo === "cambio") {
        const anterior = estado.el[aviso.red];
        if (anterior) ronda.siguiente.el[aviso.red] = anterior;
        else delete ronda.siguiente.el[aviso.red];
      } else if (aviso.tipo === "recuperada-base") {
        if (estado.miradaBase) ronda.siguiente.miradaBase = { ...estado.miradaBase };
        else delete ronda.siguiente.miradaBase;
      } else if (aviso.tipo === "sin-base" && ronda.siguiente.miradaBase) {
        ronda.siguiente.miradaBase.avisoSinMirar = estado.miradaBase?.avisoSinMirar ?? false;
      } else if (aviso.tipo === "sin-red") {
        const observacion = ronda.siguiente.observadas?.[aviso.red];
        if (observacion) observacion.avisoSinMirar = estado.observadas?.[aviso.red]?.avisoSinMirar ?? false;
      } else if (aviso.tipo === "recuperada-red") {
        // La lectura buena había borrado la racha: vuelve como estaba, para que la recuperación se avise en la próxima.
        const anterior = estado.observadas?.[aviso.red];
        if (anterior) ronda.siguiente.observadas = { ...(ronda.siguiente.observadas ?? {}), [aviso.red]: { ...anterior } };
      }
    }

    // 6. Guardar estado y marcas en una escritura. Si falla, la vuelta siguiente reintenta lo que no quedó marcado.
    if (textoDeEstado(estado) !== textoDeEstado(ronda.siguiente)) {
      try {
        await env.MEMORIA.put(CLAVE_PROTOCOLO, textoDeEstado(ronda.siguiente));
      } catch {
        registrar("error-kv", { donde: "protocolo-escritura" });
      }
    }
    registrar("protocolo", { avisos: ronda.avisos.length, errores: ronda.errores.length });
  } catch (e) {
    // Una falla que el paso no esperaba: queda anotada y no sube, para no tumbar la vuelta del portero.
    registrar("error-interno", { donde: "protocolo", error: e instanceof Error ? e.name : "desconocido" });
  }
}
