import { conEspera, PLAZO_DE_LA_PANTALLA_MS } from "../con-espera";
import { generarClave } from "./cifra";
import { validarRondaDeSala } from "../../workers/sala/src/logica";
import type { RondaDeSala } from "../../workers/sala/src/logica";

/**
 * La sala, vista desde la pantalla del stand: crear la sala, recibir los
 * nombres cifrados por WebSocket (o consultando cada 3 s si se corta), quitar
 * uno y cerrar la sala. Habla con `workers/sala` (`s.tinkazo.app`).
 *
 * Los nombres solo alimentan rondas de ejemplo: nunca van a un sorteo sellado ni
 * a un comprobante, y para anotarse no hace falta nada. La sala también lleva el
 * registro de equipos de un evento con cupones (escucharSala los trae si se pasa
 * `alEquipo`): ahí cada equipo entra con su cuenta de Stellar, y las cuentas con
 * cupón son las que entran a la lista sellada.
 *
 * La clave que descifra no pasa nunca por el servicio: la genera esta pestaña y
 * va en el QR, después del `#`.
 */

export const SERVICIO = "https://s.tinkazo.app";
/** Cada cuánto se consulta mientras el WebSocket está caído. */
export const SONDEO_MS = 3_000;
/** Cada cuánto se intenta reabrir el WebSocket cuando se cortó. */
export const REINTENTO_MS = 8_000;
/** Plazo de cada paso para quedar en vivo, que el WebSocket abra y que la sala conteste "listo". Vencido, se pasa al sondeo. */
export const OPEN_TIMEOUT_MS = 10_000;
/**
 * Cada cuánto se consulta de respaldo con el WebSocket «en vivo»: un socket que quedó medio muerto (un cambio de wifi, un
 * celular que se durmió) no avisa que se cortó, y sin esto la lista no subía hasta que algo la repintara. Cada consulta son
 * dos pedidos a la sala (nombres y equipos), por eso es lento y no se hace con la pestaña oculta. No bajarlo de 20 s.
 */
export const RESPALDO_MS = 20_000;
/**
 * Cada cuánto se consulta cuando otra pantalla de la misma sala se presentó con el token y esta quedó sin socket. No se vuelve
 * a pelear por la sala (se sacarían una a la otra), pero la lista sigue al día, más despacio que con el socket caído.
 */
export const SONDEO_DE_OTRA_PANTALLA_MS = 10_000;

/** El servicio que se usa: el de siempre, y en local (`localhost`) el que diga `?sala=` para probar con `wrangler dev`. */
export function servicioDeSala(): string {
  try {
    const host = location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      const otro = new URLSearchParams(location.search).get("sala");
      if (otro && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(otro)) return otro;
    }
  } catch {
    /* sin location (pruebas en Node) */
  }
  return SERVICIO;
}

export interface Sala {
  id: string;
  token: string;
  clave: string;
  /** Cuándo se borra sola (ms desde 1970). */
  vence: number;
  servicio: string;
}

/**
 * Lo que se muestra en el QR: la página del celular, con la clave después del `#`. `t=60` dice que esta pantalla lee nombres de
 * hasta 60 letras: sin esa marca (el QR de una pantalla anterior, que borra de la sala lo de más de 40) la página del celular corta en 40.
 */
export const enlaceDeSala = (s: Pick<Sala, "id" | "clave" | "servicio">): string => `${s.servicio}/${s.id}?t=60#${s.clave}`;

export interface Dependencias {
  fetch?: typeof fetch;
  /** Abre un WebSocket (en las pruebas, uno falso). */
  socket?: (url: string) => WebSocket;
  setTimeout?: typeof setTimeout;
  clearTimeout?: typeof clearTimeout;
}

/** Crea la sala. Falla con el motivo del servicio (`cupo-ip`, `cupo-dia`, `red`…). */
export async function crearSala(dep: Dependencias = {}, servicio = servicioDeSala()): Promise<Sala> {
  const f = dep.fetch ?? fetch;
  let r: Response;
  try {
    r = await f(`${servicio}/v1/sala`, { method: "POST" });
  } catch {
    throw new Error("red");
  }
  if (r.status !== 201) {
    const motivo = ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "otro";
    throw new Error(motivo);
  }
  const { id, token, vence } = (await r.json()) as { id: string; token: string; vence: number };
  return { id, token, vence, clave: generarClave(), servicio };
}

const auth = (s: Sala): HeadersInit => ({ Authorization: `Bearer ${s.token}` });

/** Un pedido de la pantalla que se corta si la red lo acepta y no contesta nunca: el que sigue no se queda esperándolo. */
const conPlazo = (dep: Dependencias, url: string, init: RequestInit): Promise<Response> => conEspera(PLAZO_DE_LA_PANTALLA_MS, (signal) => (dep.fetch ?? fetch)(url, { ...init, signal }));

/** Saca un nombre del objeto. `true` si el servicio lo confirmó (o la sala ya no estaba). */
export async function quitarNombreEnSala(s: Sala, n: number, dep: Dependencias = {}): Promise<boolean> {
  try {
    const r = await conPlazo(dep, `${s.servicio}/v1/sala/${s.id}/nombres/${n}`, { method: "DELETE", headers: auth(s) });
    return r.status === 204 || r.status === 404;
  } catch {
    return false;
  }
}

/** Un nombre cifrado de la sala. `r`: los números que ese celular reemplazó al corregirse. */
export interface NombreDeSala {
  n: number;
  d: string;
  r?: number[];
}

/** Los nombres cifrados que tiene la sala ahora, o `null` si no se pudo leer. Una sala que ya no está no tiene ninguno. */
export async function nombresEnSala(s: Sala, dep: Dependencias = {}): Promise<NombreDeSala[] | null> {
  try {
    // El cuerpo se lee con el mismo plazo: con mala señal también puede quedar a medias, y quien cierra la sala lo está esperando.
    return await conEspera(PLAZO_DE_LA_PANTALLA_MS, async (signal) => {
      const r = await (dep.fetch ?? fetch)(`${s.servicio}/v1/sala/${s.id}/nombres?desde=0`, { headers: auth(s), signal });
      return r.status === 404 ? [] : r.ok ? ((await r.json()) as NombreDeSala[]) : null;
    });
  } catch {
    return null;
  }
}

/** Cierra la sala y borra todo lo que tenía. `true` si quedó cerrada (o ya no estaba). Si la red no contesta, vale lo mismo que sin señal. */
export async function cerrarSala(s: Sala, dep: Dependencias = {}): Promise<boolean> {
  try {
    const r = await conPlazo(dep, `${s.servicio}/v1/sala/${s.id}`, { method: "DELETE", headers: auth(s) });
    return r.status === 204 || r.status === 404;
  } catch {
    return false;
  }
}

/**
 * La pantalla comparte la ronda que decide (la del sello, o la de ejemplo del stand) y la huella de
 * la lista sellada: con eso cada celular calcula su resultado personal. Se puede volver a mandar:
 * la última es la que vale. `true` si la sala la guardó, `"no-existe"` si contestó 404 (la sala ya no está o el
 * servicio no conoce esa ruta: volver a probar no cambia nada) y `false` ante cualquier otro fallo.
 */
export async function compartirRonda(s: Sala, ronda: RondaDeSala, dep: Dependencias = {}): Promise<boolean | "no-existe"> {
  try {
    const r = await (dep.fetch ?? fetch)(`${s.servicio}/v1/sala/${s.id}/ronda`, {
      method: "PUT",
      headers: { ...auth(s), "Content-Type": "application/json" },
      body: JSON.stringify(ronda),
    });
    if (r.status === 404) return "no-existe";
    return r.status === 204;
  } catch {
    return false;
  }
}

/**
 * Quien organizó cierra la lista desde la pantalla: no entra nadie más. `true` solo si la sala contestó que quedó
 * cerrada (o ya lo estaba). Un 404 no es una lista cerrada: la sala ya no está o el servicio no conoce esa ruta, y
 * vuelve como `"no-existe"` para decirlo. `false` ante cualquier otro fallo.
 */
export async function cerrarListaEnSala(s: Sala, dep: Dependencias = {}): Promise<boolean | "no-existe"> {
  try {
    const r = await (dep.fetch ?? fetch)(`${s.servicio}/v1/sala/${s.id}/cierre`, { method: "POST", headers: auth(s) });
    if (r.status === 404) return "no-existe";
    return r.status === 204;
  } catch {
    return false;
  }
}

/**
 * Otra ronda con el mismo QR: la lista se vuelve a abrir y la ronda anterior se olvida. `"no-existe"` si la sala ya no está o es de
 * antes de esto: ahí se puede jugar otra con la misma gente.
 */
export async function reabrirListaEnSala(s: Sala, dep: Dependencias = {}): Promise<boolean | "no-existe"> {
  try {
    const r = await (dep.fetch ?? fetch)(`${s.servicio}/v1/sala/${s.id}/cierre`, { method: "DELETE", headers: auth(s) });
    return r.status === 404 ? "no-existe" : r.status === 204;
  } catch {
    return false;
  }
}

/** Les deja dicho a los celulares del stand qué pasa en la ronda (`ui/stand-avisa.ts`), cifrado. Un 404 no se vuelve a probar. */
export async function anunciarEnSala(s: Sala, a: string, dep: Dependencias = {}): Promise<boolean | "no-existe"> {
  try {
    const r = await conPlazo(dep, `${s.servicio}/v1/sala/${s.id}/anuncio`, {
      method: "PUT",
      headers: { ...auth(s), "Content-Type": "application/json" },
      body: JSON.stringify({ a }),
    });
    return r.status === 404 ? "no-existe" : r.status === 204;
  } catch {
    return false;
  }
}

export type EstadoDeConexion = "conectando" | "en-vivo" | "sondeo";

export interface Escucha {
  /** Llegó un nombre cifrado (nuevo, o al volver a pedir los que ya había). Cada `n` se avisa una sola vez. Si trae `r`, antes se avisa cada número quitado. */
  alNombre: (n: number, dato: string) => void;
  /** Alguien lo quitó (desde otra pestaña): ya no tiene que verse. */
  alQuitado?: (n: number) => void;
  alEstado?: (e: EstadoDeConexion) => void;
  /** La sala se cerró o venció: no hay más que escuchar. */
  alCerrada?: () => void;
  /**
   * La sala ya no acepta el token de esta pantalla: otra compu tomó la campaña (la sala cierra el socket con 4001, o con 4401
   * si el token no vale al presentarse) o contesta 403 al sondeo. No hay nada más que escuchar. Sin esto, un cierre así se
   * trata como una caída y se vuelve a intentar.
   */
  alTomada?: () => void;
  /**
   * Un equipo nuevo, o uno que cambió (sus datos o su estado). Cada versión `v` se avisa una sola vez. Solo se pide
   * a la sala si se pasa esto: el modo stand de los nombres no lo usa.
   */
  alEquipo?: (e: EquipoDeSala) => void;
  /** Un equipo se quitó (desde otra pestaña). */
  alEquipoQuitado?: (n: number) => void;
  /** La pantalla compartió la ronda que decide (la del sello, o la de ejemplo del stand). */
  alRonda?: (r: RondaDeSala) => void;
  /** Quien organizó cerró la lista desde la pantalla: no entra nadie más. */
  alCierreLista?: () => void;
}

/** Un equipo tal como lo guarda la sala: la cuenta en claro y el resto cifrado con la clave del QR. */
export interface EquipoDeSala {
  n: number;
  cuenta: string;
  d: string;
  estado: string;
  /** Sube con cada cambio del equipo en la sala. */
  v: number;
}

/**
 * Escucha la sala. Abre el WebSocket y, si se corta, no abre o la sala no
 * contesta, consulta cada 3 s lo que falta y vuelve a intentarlo cada 8 s (mientras
 * tanto el estado sigue siendo "sondeo"). Al reconectar pide todo lo
 * que no vio, así que no se pierde ningún nombre. Con el socket en vivo consulta
 * además cada 20 s, y con la pestaña oculta no: un socket medio muerto no avisa.
 * Si otra pantalla de la misma sala toma el relevo (cierre 4000), no reabre el
 * socket pero sigue consultando cada 10 s. Devuelve cómo parar.
 */
export function escucharSala(s: Sala, e: Escucha, dep: Dependencias = {}, vistos: Iterable<number> = []): { parar: () => void; consultar: () => Promise<boolean> } {
  const f = dep.fetch ?? fetch;
  const abrir = dep.socket ?? ((url: string) => new WebSocket(url));
  const poner = dep.setTimeout ?? setTimeout;
  const sacar = dep.clearTimeout ?? clearTimeout;
  const visto = new Set<number>(vistos);
  let ultimo = Math.max(0, ...visto);
  let parado = false;
  let estado: EstadoDeConexion = "conectando";
  let ws: WebSocket | null = null;
  let openTimeout: ReturnType<typeof setTimeout> | undefined;
  let sondeo: ReturnType<typeof setTimeout> | undefined;
  let reintento: ReturnType<typeof setTimeout> | undefined;
  let respaldo: ReturnType<typeof setTimeout> | undefined;
  /** Otra pantalla de esta sala tomó el relevo (cierre 4000): acá ya no se abre el socket, solo se consulta. */
  let otraPantalla = false;

  const cambiar = (nuevo: EstadoDeConexion): void => {
    if (estado === nuevo) return;
    estado = nuevo;
    e.alEstado?.(nuevo);
  };
  const recibir = (n: number, d: string, r?: number[]): void => {
    // Una corrección borra e inserta: la consulta no trae el `quitado`, así que `r` recupera todos los números viejos.
    if (r) for (const anterior of r) e.alQuitado?.(anterior);
    if (visto.has(n)) return;
    visto.add(n);
    ultimo = Math.max(ultimo, n);
    e.alNombre(n, d);
  };
  const cerrada = (): void => {
    if (parado) return;
    parar();
    e.alCerrada?.();
  };
  const tomada = (): void => {
    if (parado) return;
    parar();
    e.alTomada?.();
  };
  /** Un 403 con el motivo `token`: la sala no reconoce el token de esta pantalla. Solo cuenta si alguien lo está escuchando. */
  const sinToken = async (r: Response): Promise<boolean> => {
    if (!e.alTomada || r.status !== 403) return false;
    const x = typeof r.json === "function" ? ((await r.json().catch(() => null)) as { error?: unknown } | null) : null;
    // Solo el motivo `token` de la sala cuenta: un 403 sin cuerpo que se entienda (una regla del borde, un proxy) no dice nada de la campaña.
    return x !== null && x.error === "token";
  };
  /**
   * Lo más nuevo que trajo una consulta: la sala manda solo lo que cambió desde esa versión. Los mensajes del
   * socket no la mueven: uno que llega antes que la primera consulta no puede tapar a los equipos anteriores.
   */
  let desdeV = 0;
  /** La última versión que se avisó de cada equipo, para no repetir lo que ya llegó por el otro camino. */
  const versionDe = new Map<number, number>();
  const recibirEquipo = (x: EquipoDeSala): void => {
    if ((versionDe.get(x.n) ?? 0) >= x.v) return;
    versionDe.set(x.n, x.v);
    e.alEquipo?.(x);
  };

  // Cancelar el temporizador no basta: una consulta en vuelo podría volver a programarlo.
  let pollChain = 0;
  const cancelPolling = (): void => {
    pollChain++;
    sacar(sondeo);
  };
  /**
   * Cambia al quedar en vivo. Lo que se consultó antes ya no vale: desde ahí el socket avisa quién sale de la lista, y una
   * respuesta vieja lo volvería a poner. Un corte no la cambia: con la red muy lenta, una consulta que tarda más que un
   * reintento sigue siendo la única que trae los nombres.
   */
  let liveEpoch = 0;

  /**
   * Pide lo que falta. Sirve para recargar la pantalla, para el sondeo y para ponerse al día al reconectar. `true` solo si la sala
   * contestó y se leyó todo: sin red, con un error o con la respuesta descartada, la lista puede no estar completa.
   */
  const consultar = async (): Promise<boolean> => {
    if (parado) return false;
    const epoch = liveEpoch;
    const stale = (): boolean => parado || epoch !== liveEpoch;
    try {
      const r = await f(`${s.servicio}/v1/sala/${s.id}/nombres?desde=${ultimo}`, { headers: auth(s) });
      if (stale()) return false;
      if (r.status === 404) return cerrada(), false;
      if ((await sinToken(r)) && !stale()) return tomada(), false;
      if (stale() || !r.ok) return false;
      for (const x of (await r.json()) as { n: number; d: string; r?: number[] }[]) {
        if (stale()) return false;
        recibir(x.n, x.d, x.r);
      }
      if (!stale() && e.alEquipo) {
        const q = await f(`${s.servicio}/v1/sala/${s.id}/equipos?desde=${desdeV}`, { headers: auth(s) });
        if (stale()) return false;
        if (q.status === 404) return cerrada(), false;
        if ((await sinToken(q)) && !stale()) return tomada(), false;
        if (stale() || !q.ok) return false;
        for (const x of (await q.json()) as EquipoDeSala[]) {
          if (stale()) return false;
          desdeV = Math.max(desdeV, x.v);
          recibirEquipo(x);
        }
      }
      return !stale();
    } catch {
      /* sin red: se vuelve a intentar */
      return false;
    }
  };

  /**
   * La consulta que pide la pantalla. Si la sala quedó en vivo mientras volaba, su respuesta se descartó y se pide otra vez:
   * quien la espera cuenta con que la lista quedó al día. Si no se pudo leer, contesta `false`.
   */
  const ponerseAlDia = async (): Promise<boolean> => {
    let epoch: number, leida: boolean;
    do {
      epoch = liveEpoch;
      leida = await consultar();
    } while (epoch !== liveEpoch);
    return leida;
  };

  const sondear = (): void => {
    if (parado || estado === "en-vivo") return;
    const chain = pollChain;
    void consultar().finally(() => {
      if (chain === pollChain) sondeo = poner(sondear, otraPantalla ? SONDEO_DE_OTRA_PANTALLA_MS : SONDEO_MS);
    });
  };

  /** Con el socket en vivo y la pestaña a la vista, una consulta cada tanto: si el socket se murió sin avisar, la lista igual sube. */
  const respaldar = (): void => {
    if (parado) return;
    respaldo = poner(() => {
      const oculta = typeof document !== "undefined" && document.visibilityState === "hidden";
      if (!parado && estado === "en-vivo" && !oculta) void consultar();
      respaldar();
    }, RESPALDO_MS);
  };

  const conectar = (): void => {
    if (parado) return;
    let abierto = false;
    let socket: WebSocket;
    try {
      socket = abrir(`${s.servicio.replace(/^http/, "ws")}/v1/sala/${s.id}/pantalla`);
    } catch {
      return caer();
    }
    ws = socket;
    const startTimeout = (): void => {
      sacar(openTimeout);
      openTimeout = poner(() => {
        if (ws !== socket) return;
        // Descartarlo antes de cerrar: el evento de cierre puede llegar después del reintento.
        ws = null;
        socket.close();
        caer();
      }, OPEN_TIMEOUT_MS);
    };
    startTimeout();
    socket.addEventListener("open", () => {
      if (ws !== socket) return;
      // El plazo vuelve a empezar y termina recién con "listo": un socket que abre y queda mudo no avisa que no sirve.
      startTimeout();
      abierto = true;
      socket.send(JSON.stringify({ t: "hola", token: s.token }));
    });
    socket.addEventListener("message", (ev: MessageEvent) => {
      if (ws !== socket || typeof ev.data !== "string" || ev.data === "pong") return;
      let m: { t?: string; n?: number; d?: string; r?: number[]; v?: number; cuenta?: string; estado?: string; ronda?: unknown };
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.t === "listo") {
        sacar(openTimeout);
        cancelPolling();
        liveEpoch++;
        cambiar("en-vivo");
        if (parado) return;
        // Al presentarse, la sala dice el estado de la lista y la ronda compartida (si ya se mandó): la pantalla que se
        // recarga se pone al día sin pedir nada más.
        if (m.estado === "cerrada") e.alCierreLista?.();
        if (m.ronda !== null && m.ronda !== undefined) {
          const ronda = validarRondaDeSala(m.ronda);
          if (ronda) e.alRonda?.(ronda);
        }
        void consultar();
      } else if (m.t === "ronda") {
        // El mensaje viaja con su tipo; la ronda en sí son exactamente cuatro campos.
        const { t: _, ...rondaCruda } = m as { t?: string } & Record<string, unknown>;
        const ronda = validarRondaDeSala(rondaCruda);
        if (ronda) e.alRonda?.(ronda);
      } else if (m.t === "lista-cerrada") e.alCierreLista?.();
      else if (m.t === "nombre" && typeof m.n === "number" && typeof m.d === "string") recibir(m.n, m.d, Array.isArray(m.r) ? m.r.filter((n): n is number => typeof n === "number") : undefined);
      else if (m.t === "quitado" && typeof m.n === "number") e.alQuitado?.(m.n);
      else if (m.t === "equipo" && typeof m.n === "number" && typeof m.d === "string" && typeof m.v === "number" && typeof m.cuenta === "string" && typeof m.estado === "string")
        recibirEquipo({ n: m.n, cuenta: m.cuenta, d: m.d, estado: m.estado, v: m.v });
      else if (m.t === "equipo-quitado" && typeof m.n === "number") e.alEquipoQuitado?.(m.n);
    });
    socket.addEventListener("close", (ev: CloseEvent) => {
      if (ws !== socket) return;
      sacar(openTimeout);
      ws = null;
      // 1000 es «cerrada» o «vencida»; 4000 es otra pantalla de la misma sala: esta no vuelve a pelear por ella.
      if (ev.code === 1000 && abierto) return cerrada();
      if (ev.code === 4000) {
        otraPantalla = true;
        cambiar("sondeo");
        cancelPolling();
        sondear();
        return;
      }
      // 4001: otra compu tomó la campaña. 4401: la sala no reconoció el token al presentarse. Con quien lo escucha, no se reintenta.
      if ((ev.code === 4001 || ev.code === 4401) && e.alTomada) return tomada();
      caer();
    });
    socket.addEventListener("error", () => undefined);
  };

  /** El WebSocket no abrió o se cortó: se consulta cada 3 s y se reintenta cada 8. */
  function caer(): void {
    if (parado) return;
    cambiar("sondeo");
    if (parado) return;
    cancelPolling();
    sondear();
    sacar(reintento);
    reintento = poner(conectar, REINTENTO_MS);
  }

  function parar(): void {
    parado = true;
    cancelPolling();
    sacar(reintento);
    sacar(respaldo);
    sacar(openTimeout);
    const socket = ws;
    ws = null;
    try {
      socket?.close(1000, "listo");
    } catch {
      /* ya cerrado */
    }
  }

  void consultar();
  conectar();
  respaldar();
  return { parar, consultar: ponerseAlDia };
}
