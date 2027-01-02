import { validarRondaDeSala } from "../../workers/sala/src/logica";
import type { RondaDeSala } from "../../workers/sala/src/logica";
import { conEspera, PLAZO_DE_LA_SALA_MS } from "../con-espera";
import { listHash, canonicalList } from "../protocol/canonical";
import { select } from "../protocol/select";
import { cifrarNombre, descifrarNombre, generarClave, huellaNombre } from "./cifra";
import { sinSeparadores } from "./nombre-de-sala";

/**
 * El participante de los juegos interactivos, visto desde su celular: entra por el QR de la sala
 * (el enlace de siempre, con la clave después del `#`), se anota con su nombre, ve la lista en vivo
 * y, cuando la pantalla comparte la ronda que decide, calcula su resultado personal.
 *
 * A diferencia de la pantalla (`cliente.ts`), el participante no tiene el token de la sala: solo lee
 * `GET /vivo` (nombres cifrados, estado y ronda compartida) y manda su nombre cifrado. La clave del
 * QR descifra los nombres acá, en el navegador, igual que en la pantalla: el servicio no puede leerlos.
 */

/** Cada cuánto el celular consulta la sala mientras no hay WebSocket para él. */
export const SONDEO_PARTICIPANTE_MS = 3_000;

export type RondaViva = RondaDeSala;

/**
 * Con el resultado a la vista el celular sigue preguntando, más despacio, por si juegan otra con el mismo QR: cada 6 s durante cinco
 * minutos y después cada 30, para no gastar el servicio con un celular que quedó abierto.
 */
export const SONDEO_CON_RESULTADO_MS = 6_000;
export const SONDEO_CON_RESULTADO_LARGO_MS = 30_000;
const PREGUNTAS_SEGUIDAS = 50;

/** El estado del flujo, tal como lo cuenta la sala. */
export type EstadoDeLaLista = "abierta" | "cerrada";

export interface Dependencias {
  fetch?: typeof fetch;
  setTimeout?: typeof setTimeout;
  clearTimeout?: typeof clearTimeout;
  /** Un número entre 0 y 1, para que 150 celulares que recuperan la señal a la vez no pidan en el mismo segundo. Por defecto, Math.random. */
  azar?: () => number;
  /** Donde se oye que volvió la señal (el evento online). Por defecto, la ventana del navegador; sin ventana, como en Node, no se escucha nada. */
  red?: Pick<EventTarget, "addEventListener" | "removeEventListener">;
  /** La llave de este celular. Por defecto, la que guarda el navegador para esa sala; en las pruebas, una por celular. */
  llave?: string;
}

/* ----------------------------------------------------------- anotarse */

export type Anotacion = { ok: true; n: number } | { ok: false; motivo: "red" | string };

/** Las llaves de esta pestaña, por sala: valen aunque el navegador no deje guardar nada. */
const LLAVES = new Map<string, string>();
const ES_LLAVE = /^[A-Za-z0-9_-]{22}$/;

/**
 * La llave al azar de este celular para una sala (16 bytes, como la de la página del stand). La sala guarda solo su
 * huella y la usa para saber que una nueva alta del mismo celular corrige la anterior en lugar de sumar a otra persona.
 * Se guarda en el navegador para que valga también después de recargar la página.
 */
function llaveDelCelular(id: string): string {
  const enMemoria = LLAVES.get(id);
  if (enMemoria) return enMemoria;
  const clave = `tk-participante:${id}`;
  let llave: string | null = null;
  try {
    const guardada = localStorage.getItem(clave);
    if (guardada && ES_LLAVE.test(guardada)) llave = guardada;
  } catch {
    /* sin almacenamiento: vale la de esta pestaña */
  }
  if (!llave) {
    llave = generarClave();
    try {
      localStorage.setItem(clave, llave);
    } catch {
      /* sin almacenamiento: vale la de esta pestaña */
    }
  }
  LLAVES.set(id, llave);
  return llave;
}

/** Si este celular ya mandó un nombre a esa sala, haya vuelto o no la respuesta: la llave se arma recién al mandarlo. */
export function yaMandoSuNombre(id: string): boolean {
  if (LLAVES.has(id)) return true;
  try {
    return localStorage.getItem(`tk-participante:${id}`) !== null;
  } catch {
    return false;
  }
}

/**
 * El nombre del participante, cifrado con la clave del QR: el servicio guarda bytes que no puede leer. Va con la huella
 * del nombre (para que no se repita en la sala) y la llave de este celular, que es lo que pide toda sala nueva. La sala
 * contesta 201 cuando entra y 200 cuando el mismo celular vuelve a mandar su nombre o lo corrige: las dos salen bien.
 *
 * Con una red que acepta y no contesta, a los 8 s vale lo mismo que sin red. El nombre pudo haber llegado igual: por eso se puede
 * mandar otra vez sin quedar anotado dos veces.
 */
export async function anotarseEnSala(id: string, clave: string, nombre: string, servicio: string, dep: Dependencias = {}): Promise<Anotacion> {
  const f = dep.fetch ?? fetch;
  const d = await cifrarNombre(clave, nombre);
  const h = await huellaNombre(clave, nombre);
  const llave = dep.llave ?? llaveDelCelular(id);
  try {
    return await conEspera<Anotacion>(PLAZO_DE_LA_SALA_MS, async (signal) => {
      const r = await f(`${servicio}/v1/sala/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ d, h, llave }),
        signal,
      });
      if (r.status === 201 || r.status === 200) {
        const { n } = (await r.json()) as { n: number };
        return { ok: true, n };
      }
      const motivo = ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "otro";
      return { ok: false, motivo };
    });
  } catch {
    return { ok: false, motivo: "red" };
  }
}

/* ------------------------------------------------------------- el vivo */

export interface Vivo {
  hay: number;
  estado: EstadoDeLaLista;
  /** La ronda compartida que decide, o `null` si la pantalla todavía no la mandó. */
  ronda: RondaViva | null;
  /**
   * Los números que hay ahora en la sala: si uno de los que ya viste falta, lo quitaron. `null` si el servicio no los
   * manda: entonces no se puede saber a quién quitaron, pero el resto de la vista sigue igual.
   */
  ns: number[] | null;
  /** La sala sabe volver a abrir la lista para otra ronda. Una publicada antes que eso no lo dice. */
  reabre: boolean;
  /** Los nombres cifrados que cambiaron desde la última consulta. */
  nombres: { n: number; d: string }[];
}

/**
 * Lo que hay en la sala ahora: un pedido, sin token. `"no-existe"` si la sala contesta que ya no está (se cerró o
 * venció), y `null` si el pedido falló de otra forma (sin red, sin respuesta a los 8 s, un error del servicio, una respuesta
 * que no se entiende): eso puede pasar una vez y no dice que la sala se haya cerrado.
 */
export async function leerVivo(id: string, desde: number, servicio: string, dep: Dependencias = {}): Promise<Vivo | "no-existe" | null> {
  try {
    return await conEspera<Vivo | "no-existe" | null>(PLAZO_DE_LA_SALA_MS, async (signal) => {
      const r = await (dep.fetch ?? fetch)(`${servicio}/v1/sala/${id}/vivo?desde=${desde}`, { signal });
      if (r.status === 404 || r.status === 410) return "no-existe";
      if (!r.ok) return null;
      const v = (await r.json()) as Partial<Vivo>;
      if (typeof v.hay !== "number" || (v.estado !== "abierta" && v.estado !== "cerrada") || !Array.isArray(v.nombres)) return null;
      const ns = Array.isArray(v.ns) ? v.ns.filter((n): n is number => typeof n === "number") : null;
      return { hay: v.hay, estado: v.estado, ronda: v.ronda ? validarRondaDeSala(v.ronda) : null, ns, reabre: v.reabre === true, nombres: v.nombres };
    });
  } catch {
    return null;
  }
}

/**
 * Tope de la espera entre reintentos después de una falla de red: 3 s las primeras tres veces, el ritmo de siempre, y el doble en cada
 * falla seguida (6, 12, 24, 48) hasta un minuto. Un corte de unos segundos, que es lo común en un salón, se va enseguida: esperando el
 * doble desde la primera, el aviso seguía hasta doce segundos con la señal de vuelta. Uno largo no agota el cupo diario del servicio.
 */
export const ESPERA_DE_REINTENTO_MAXIMA_MS = 60_000;
/** Cuántas fallas seguidas se reintentan sin alargar la espera. */
const SEGUIDAS_AL_RITMO = 3;
export const esperaTrasFallar = (fallos: number): number => Math.min(SONDEO_PARTICIPANTE_MS * 2 ** Math.max(0, fallos - SEGUIDAS_AL_RITMO), ESPERA_DE_REINTENTO_MAXIMA_MS);

export interface EscuchaDeParticipante {
  /** Llegó un nombre que esta clave sí descifra (nuevo, o al volver a pedir los que ya había). Cada `n` se avisa una sola vez. */
  alNombre: (n: number, nombre: string) => void;
  /** Un nombre que ya había se quitó de la sala: la lista del celular tiene que quedarse igual a la que se sella. */
  alQuitado?: (n: number) => void;
  /** La ronda que decide cambió (por primera vez, o la pantalla volvió a compartirla). `reabre`: después se puede volver a abrir la lista. */
  alRonda?: (r: RondaViva, reabre?: boolean) => void;
  /** La lista quedó cerrada: ya no entra nadie. `reabre`: la sala sabe volver a abrirla. */
  alCierre?: (reabre?: boolean) => void;
  /** Van a jugar otra con el mismo QR: la ronda que se mostró quedó atrás. Quien no escucha esto deja de consultar con la primera ronda. */
  alOtra?: () => void;
  /** Se cerró la lista y se volvió a abrir sin que este celular viera ninguna ronda: ya se puede anotar gente otra vez. */
  alReabre?: () => void;
  /** La sala se cerró o venció: no hay más que mirar. Solo con la respuesta de un 404/410 de la sala: nunca por la red. */
  alVencida?: () => void;
  /** El pedido a /vivo volvió a fallar (un corte de red, un error del servicio): el aviso de reconexión se enciende mientras siga sin señal. */
  alReconectando?: (fallos: number) => void;
  /** Volvió la señal: la primera respuesta buena después de una falla limpia el aviso. */
  alReconecto?: () => void;
}

/**
 * Sigue la sala desde el celular: consulta cada 3 s lo que cambia y avisa los nombres descifrados
 * (los de otra clave no se muestran), la ronda compartida y el cierre de la lista. Devuelve cómo parar.
 *
 * El sondeo no corre para siempre: con la ronda compartida ya a la vista solo falta saber si juegan otra
 * (`alOtra`), y eso se pregunta más despacio. Además solo consulta mientras la pestaña
 * está a la vista — con ella escondida se suelta, para no gastar el cupo diario del servicio, y al
 * volver retoma solo. Si la red falla reintenta con espera creciente, y cuando el navegador avisa que volvió la
 * señal pide enseguida en vez de esperar lo que quede del reintento (que puede ser un minuto).
 */
export function seguirVivo(id: string, clave: string, servicio: string, e: EscuchaDeParticipante, dep: Dependencias = {}): { parar: () => void } {
  const poner = dep.setTimeout ?? setTimeout;
  const sacar = dep.clearTimeout ?? clearTimeout;
  let parado = false;
  let desde = 0;
  const vistos = new Set<number>();
  let ultimaRonda: RondaViva | null = null;
  let cerrada = false;
  /** La ronda compartida ya llegó: a partir de acá el sondeo no se vuelve a pedir, salvo que puedan jugar otra. */
  let conRonda = false;
  /** Cuántas veces se preguntó con el resultado a la vista. */
  let conResultado = 0;
  const yaEsta = (): boolean => conRonda && !e.alOtra;
  let sondeo: ReturnType<typeof setTimeout> | undefined;
  let fallos = 0;
  /** El número del último pedido que salió: si sale otro con uno en camino, la respuesta del viejo se descarta. */
  let epoca = 0;
  const azar = dep.azar ?? Math.random;

  /** La pestaña está en segundo plano (en un entorno sin pestaña, como las pruebas de Node, no lo está). */
  const oculta = (): boolean => typeof document !== "undefined" && document.hidden === true;

  /** Agenda el próximo sondeo — y no agenda nada si ya no hay nada que mirar o nadie está mirando. */
  const programar = (espera: number): void => {
    // Siempre hay una sola cadena: lo que estuviera agendado se cancela antes de agendar de nuevo.
    sacar(sondeo);
    if (parado || yaEsta() || oculta()) {
      sondeo = undefined;
      return;
    }
    sondeo = poner(mirar, espera);
  };

  /** La pestaña se esconde o vuelve: con ella escondida se suelta el sondeo, y al volver retoma enseguida. */
  const alVisibilidad = (): void => {
    if (parado) return;
    if (oculta()) {
      sacar(sondeo);
      sondeo = undefined;
      return;
    }
    if (sondeo !== undefined) return;
    void mirar();
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", alVisibilidad);

  /**
   * Volvió la señal: no se espera lo que quede del reintento (hasta un minuto) y se pide enseguida, con un poco de azar
   * para que 150 celulares que recuperan el Wi-Fi a la vez no pidan en el mismo segundo.
   */
  const alRed = (): void => {
    if (parado || yaEsta() || oculta()) return;
    sacar(sondeo);
    sondeo = poner(mirar, Math.floor(azar() * 1000));
  };
  const red: Pick<EventTarget, "addEventListener" | "removeEventListener"> | undefined = dep.red ?? (typeof window !== "undefined" ? window : undefined);
  red?.addEventListener("online", alRed);

  const mismaRonda = (a: RondaViva, b: RondaViva): boolean => a.r === b.r && a.k === b.k && a.randomness === b.randomness && a.listHash === b.listHash;

  const mirar = async (): Promise<void> => {
    if (parado) return;
    // Un pedido nuevo deja sin efecto al que esté en camino (volvió la pestaña o la señal con uno colgado): su respuesta,
    // si llega, se descarta. Así nunca hay dos cadenas de sondeo ni un nombre avisado dos veces.
    const mio = ++epoca;
    const v = await leerVivo(id, desde, servicio, dep);
    if (parado || mio !== epoca) return;
    if (v === "no-existe") {
      // La sala contestó que ya no está: se cerró o venció, y eso no vuelve.
      parado = true;
      e.alVencida?.();
      return;
    }
    if (v === null) {
      // Un corte de red o un error suelto no saca a nadie: la sala no dijo que se fue, así que se vuelve a
      // pedir con espera creciente (`esperaTrasFallar`). Solo un 404/410
      // de la sala da la partida por vencida: nunca por la red.
      fallos++;
      e.alReconectando?.(fallos);
      programar(esperaTrasFallar(fallos));
      return;
    }
    // Volvió la señal: la espera vuelve a lo normal y el aviso de reconexión se limpia.
    if (fallos > 0) {
      fallos = 0;
      e.alReconecto?.();
    }
    // La ronda que este celular mostró ya no es la de la sala: juegan otra. Va antes de tocar los nombres, que ya son los de la que sigue:
    // con ellos el resultado a la vista no cerraría. Vale también si no llegó a ver la lista abierta (se cerró otra vez, o ya salió otra).
    if (e.alOtra && ultimaRonda && !(v.ronda && mismaRonda(ultimaRonda, v.ronda))) {
      ultimaRonda = null;
      conRonda = cerrada = false;
      e.alOtra();
    }
    if (v.estado === "abierta" && cerrada) {
      cerrada = false;
      e.alReabre?.();
    }
    for (const { n, d } of v.nombres) {
      // Los que ya se avisaron no vuelven (el cursor manda, y un pedido repetido no repite el aviso).
      if (vistos.has(n)) continue;
      const nombre = await descifrarNombre(clave, d);
      if (parado || mio !== epoca) return;
      if (nombre === null) continue;
      vistos.add(n);
      desde = Math.max(desde, n);
      e.alNombre(n, nombre);
    }
    // Un nombre que ya se avisó y ya no está: lo quitaron (el filtro de la pantalla, o a mano). Sin la lista de números
    // de la sala no hay cómo saberlo, y no se quita a nadie. Va antes de la ronda: la pantalla quita lo que no sella justo
    // antes de compartirla, y si la ronda llegara primero el celular la calcularía con un nombre de más.
    if (v.ns) {
      const ahora = new Set(v.ns);
      for (const n of vistos) {
        if (!ahora.has(n)) {
          vistos.delete(n);
          e.alQuitado?.(n);
        }
      }
    }
    if (v.ronda && (!ultimaRonda || !mismaRonda(ultimaRonda, v.ronda))) {
      ultimaRonda = v.ronda;
      conRonda = true;
      conResultado = 0;
      e.alRonda?.(v.ronda, v.reabre);
    }
    if (v.estado === "cerrada" && !cerrada) {
      cerrada = true;
      e.alCierre?.(v.reabre);
    }
    programar(!conRonda ? SONDEO_PARTICIPANTE_MS : ++conResultado > PREGUNTAS_SEGUIDAS ? SONDEO_CON_RESULTADO_LARGO_MS : SONDEO_CON_RESULTADO_MS);
  };

  void mirar();
  return {
    parar: (): void => {
      parado = true;
      sacar(sondeo);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", alVisibilidad);
      red?.removeEventListener("online", alRed);
    },
  };
}

/* --------------------------------------------------- el enlace del QR */

/** Lo que viaja en el enlace del participante: la sala y la clave del QR, en el fragmento. */
export interface DatosParticipante {
  id: string;
  clave: string;
  /** El enlace lo armó una pantalla que lee nombres de hasta 60 letras. Sin esto, es de una pantalla anterior, que borra lo de más de 40. */
  largos?: true;
}

const VERSION_ENLACE = 1;

function aB64url(texto: string): string {
  const bytes = new TextEncoder().encode(texto);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function deB64url(s: string): string {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/**
 * El enlace que lleva el QR de la sala para los celulares: esta misma página del sitio, con el id
 * y la clave en el fragmento (que ningún navegador manda a un servidor). La clave es la misma del
 * QR del stand: con ella el celular descifra los nombres de la lista.
 */
export function enlaceDeParticipante(d: DatosParticipante, origen = location.origin): string {
  return `${origen}/#participante=${aB64url(JSON.stringify({ v: VERSION_ENLACE, id: d.id, clave: d.clave, t: 60 }))}`;
}

/** Los datos que trae el fragmento `#participante=…`, o `null` si no es ese enlace o está roto. */
export function datosDeParticipante(hash: string = location.hash): DatosParticipante | null {
  const m = /^#participante=([A-Za-z0-9_-]+)$/.exec(hash);
  if (!m?.[1]) return null;
  try {
    const j = JSON.parse(deB64url(m[1])) as Partial<DatosParticipante> & { v?: unknown; t?: unknown };
    if (j.v !== VERSION_ENLACE) return null;
    if (typeof j.id !== "string" || !/^[0-9A-Za-z]{8}$/.test(j.id)) return null;
    if (typeof j.clave !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(j.clave)) return null;
    return j.t === 60 ? { id: j.id, clave: j.clave, largos: true } : { id: j.id, clave: j.clave };
  } catch {
    return null;
  }
}

/* -------------------------------------------------- el resultado personal */

/** El nombre sin distinguir mayúsculas ni espacios de más (la misma normalización de la pantalla del stand). */
function claveDe(nombre: string): string {
  return sinSeparadores(nombre).normalize("NFC").toLocaleLowerCase();
}

function bytesDeHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/.test(hex)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/**
 * Los nombres que ve el celular en el orden en que entraron a la sala (por su número), que es el orden con el que la
 * pantalla sella. El celular los junta de a pedazos: su propio nombre lo pone apenas la sala lo acepta, antes de que el
 * sondeo traiga a quienes entraron un instante antes. La huella depende del orden, así que el de llegada no sirve.
 * Van tal como se escribieron: la coma la resuelve `ganadoresDe`.
 */
export function listaEnOrden(nombres: ReadonlyMap<number, string>): string[] {
  return [...nombres.entries()].sort((a, b) => a[0] - b[0]).map(([, nombre]) => nombre);
}

export type ResultadoPersonal = "te-toco" | "no-gano" | "lista-distinta";

/**
 * La lista que se selló, o `null` si la del celular no es esa. La pantalla lee cada nombre sin coma, sin punto y coma y sin
 * tabulador (`comprobarNombre`), y un nombre que llegó con coma de una página del celular de antes se lee igual acá. Una
 * pantalla abierta desde antes de ese cambio selló los nombres tal cual (`tal`): el celular prueba también esa, y la huella
 * dice cuál es.
 */
function listaSellada(nombres: string[], ronda: RondaViva): { lista: string[]; hash: Uint8Array; tal: boolean } | null {
  for (const tal of [false, true]) {
    const lista = canonicalList((tal ? nombres : nombres.map(sinSeparadores)).join("\n"));
    if (lista.length < 2) continue;
    const hash = listHash(lista);
    if (Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("") === ronda.listHash) return { lista, hash, tal };
  }
  return null;
}

/**
 * Quienes salieron, con el mismo select del protocolo, o `null` si la lista del celular (los nombres
 * que descifró de la sala, en el orden en que entraron) no es exactamente la que se selló — la huella
 * compartida lo comprueba. Si no cuadra, o la ronda está mal formada, no hay ganadores que mostrar:
 * la vista nunca inventa un resultado.
 */
export function ganadoresDe(nombres: string[], ronda: RondaViva): string[] | null {
  const sellada = listaSellada(nombres, ronda);
  if (!sellada) return null;
  const { lista, hash } = sellada;
  const randomness = bytesDeHex(ronda.randomness);
  if (!randomness || ronda.k < 1 || ronda.k > lista.length) return null;
  let idx: number[];
  try {
    idx = select(randomness, hash, lista.length, ronda.k);
  } catch {
    return null;
  }
  return idx.map((i) => lista[i] as string);
}

/**
 * «Me tocó» o «no ganó», con los mismos ganadores que ve cualquiera: si la lista no cuadra con la
 * que se selló, no afirma nada.
 */
export function resultadoPersonal(nombres: string[], ronda: RondaViva, miNombre: string): ResultadoPersonal {
  const ganadores = ganadoresDe(nombres, ronda);
  if (!ganadores) return "lista-distinta";
  const mios = claveDe(miNombre);
  // Con la lista tal cual, un nombre con coma quedó cortado en la coma y pudo quedar junto con otro: ni quien lo escribió
  // ni quien se llama como lo que quedó antes de la coma pueden saber si el nombre que salió es el suyo.
  if (listaSellada(nombres, ronda)?.tal) {
    const cortados = nombres.filter((n) => n.includes(",")).map((n) => claveDe(n.split(",")[0] ?? ""));
    if (miNombre.includes(",") || cortados.includes(mios)) return "lista-distinta";
  }
  return ganadores.some((g) => claveDe(g) === mios) ? "te-toco" : "no-gano";
}
