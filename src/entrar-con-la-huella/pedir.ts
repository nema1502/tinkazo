/**
 * La pieza que pide la huella para entrar (#557). La baja `import()` desde la portada, la herramienta y las páginas de lectura: es un trozo
 * suyo y el mismo para todas, así lo que se pidió en la portada lo termina la herramienta. No trae el SDK, ni `src/ingreso/`, ni `src/llave/`.
 *
 * - Con la página quieta (`preparar`) trae el desafío, si va a poder pedirla. En el toque (`pedirLaHuella`), la ventana del sistema es lo
 *   primero, sin ninguna espera antes. Una sola por toque, y nunca sin un toque.
 * - Se pide solo una de las llaves anotadas en este navegador. En un aparato nuevo se entra con Google la primera vez, y desde ahí con la huella.
 * - Sin ninguna anotada está el modo callado, detrás de su propia bandera (`VITE_HUELLA_CALLADA`, apagada) y solo si el navegador dice que sabe
 *   (`immediateGet`): muestra la llave de tinkazo.app si hay una, y si no, contesta que no sin mostrar nada. Muestra también las que se guardaron para
 *   otra cosa, que no abren Tinkazo, y por eso nace apagado.
 * - Si no sale, quien llama abre la ventana de entrar de siempre. El cartel es la clave de lo que se dice ahí, o nada.
 */
import { leerPremio } from "../campana/invitada";
import { enNavegadorDeApp } from "../navegador";
import { network } from "../stellar/config";
import { configDelPortero } from "../stellar/patrocinio-config";
import { ingresoPropioEnLaPagina } from "../ui/ingreso-guardado";
import { huellaALaVista, redDeLaHuella, seDejaPedirCallada } from "./bandera";
import { deLaEntrada } from "./enganche";
import { CAMINO_DE_LA_HUELLA, type EntradaConHuella, type PedidoDeHuella, aBase64url, deBase64url, leerDesafioDeHuella, leerEntradaConHuella, leerMotivoDeHuella, loQueSeFirma } from "./contrato";
import { TOPE_DE_BAJARLA_MS } from "./quieta";
import { anotarElNo, anotarLlaves, anotarQueFaltaGoogle, anotarQueSiemprePide, anotarSiAtiende, estaAnotada, guardarLoFirmado, hayQueSaltar, olvidarLaLlave, queOfrecer, seDijoQueNo, yaSeSalto } from "./recuerdo";

/** Lo más que se espera desde el toque hasta que sale algo: sin ninguna llave anotada, y con una, que casi seguro sale. */
export const TOPE_SIN_LLAVE_MS = TOPE_DE_BAJARLA_MS.sinLlave;
export const TOPE_CON_LLAVE_MS = TOPE_DE_BAJARLA_MS.conLlave;
/** Lo más que se espera al servicio después de la huella. */
export const TOPE_DEL_SERVICIO_MS = 8_000;
/** Un desafío más viejo que esto se trae otra vez: vive 5 minutos, y quedan el de la ventana del sistema y el viaje. */
export const DESAFIO_VIEJO_MS = 3 * 60_000;
/** Lo que se pidió en la portada vale esto para la herramienta que llega después. */
export const VIDA_DE_LO_PEDIDO_MS = 60_000;
const VENTANA_DEL_SISTEMA_MS = 60_000;
/** Pedida y con la página todavía adelante: no se abrió nada. Quedan los tres botones, y otro toque en Entrar la pide de nuevo. */
export const SIN_ABRIRSE_MS = 7_000;
/** Con la ventana del sistema adelante se espera más (crear un PIN lleva un rato), y después quedan también los tres botones, sin cortarla. */
export const CON_ALGO_ABIERTO_MS = 30_000;
/** El final, conteste o no el navegador. */
export const TOPE_DEL_PEDIDO_MS = VENTANA_DEL_SISTEMA_MS + 10_000;
/** Las mismas de `src/llave/rp.ts`, que las páginas de lectura no alcanzan: una prueba las ata. */
export const RP = { mainnet: { rpId: "tinkazo.app", origen: "https://tinkazo.app" }, testnet: { rpId: "localhost", origen: "http://localhost:" } } as const;

export type CartelDeLaHuella = "huellaNoSalio" | "huellaNoSalioOtra" | "huellaSacada" | "huellaFaltaGoogle";

/** Lo que contestó la llave, en base64url: con eso un aparato nuevo queda listo sin pedir otra huella (`src/ingreso/adoptar-la-que-entro.ts`). */
export interface RespuestaDeLaLlave {
  credentialId: string;
  authenticatorData: string;
  clientDataJSON: string;
  /** En DER, como sale del navegador. */
  firma: string;
  /** Los 32 bytes que firmó. */
  firmado: string;
}
export interface EntroConHuella extends EntradaConHuella {
  tipo: "entro";
  respuesta: RespuestaDeLaLlave;
}
export type Desenlace = EntroConHuella | { tipo: "no"; cartel?: CartelDeLaHuella };

/** Quien espera el desenlace. */
export interface QuienEspera {
  /** Ya puso la huella y falta que conteste el servicio. Cancelar deja los tres botones, sin cartel. */
  terminando(cancelar: () => void): void;
  /** La ventana del sistema salió tarde, con la de siempre ya abierta, y la persona entró igual. */
  alTarde(e: EntroConHuella): void;
  /** Lo mismo, y no abrió: qué decir en la ventana que ya está abierta. */
  noTarde?(cartel: CartelDeLaHuella): void;
  /** Sin la huella la página se va a otra: mientras la ventana del sistema está adelante se la espera, porque irse la cerraría. */
  seVa?: true;
}

/** Cómo terminó, para contarlo sin datos de nadie (`entry_key` del contador). */
export type ComoTermino = "in" | "none" | "no" | "closed" | "google" | "error";
type AlContar = (como: ComoTermino, por: "list" | "silent", tardo: number | null) => void;
let contar: AlContar = (como, por, tardo) =>
  void import("./contar-la-huella").then((m) => m.contarLaHuella(como, por, tardo)).catch(() => undefined);
/** Solo para las pruebas. */
export const contarCon = (f: AlContar): void => void (contar = f);

const NO: Desenlace = { tipo: "no" };
const ahora = (): number => performance.now();

// ---------- si se puede, y qué ----------

const activado = (): boolean => (navigator as { userActivation?: { isActive?: boolean } }).userActivation?.isActive === true;

/** Esta pestaña espera a quien ganó un premio, que entra con la cuenta que tiene dirección (`alPremioPorElProveedor` de `wallet-ui.ts`). */
function entraPorUnPremio(): boolean {
  try {
    return leerPremio(sessionStorage, Date.now()) !== null;
  } catch {
    return false;
  }
}

/**
 * La red, el dominio y el servicio con que se entra en esta página, o null si acá no se ofrece. Mira lo mismo que la herramienta para tomar lo
 * que se entró (`entraPorTinkazo` de `wallet-ui.ts`): si no lo va a usar, no se le pide la huella a nadie.
 */
function lugar(): { red: "mainnet" | "testnet"; rpId: string; servicio: string } | null {
  const red = redDeLaHuella();
  if (red === null || red !== network.name || !huellaALaVista() || !ingresoPropioEnLaPagina(red) || entraPorUnPremio()) return null;
  const { rpId, origen } = RP[red];
  if (red === "mainnet" ? location.origin !== origen : !location.origin.startsWith(origen)) return null;
  if (typeof PublicKeyCredential === "undefined" || !navigator.credentials || enNavegadorDeApp(navigator.userAgent)) return null;
  const { url } = configDelPortero();
  return url === null ? null : { red, rpId, servicio: url };
}

/** Cuentas de sellar que quedaron de antes en este aparato (`claveDeLasCuentas` de `src/llave/sin-resolver.ts`, copiada; una prueba las ata). */
function hayCuentasDeAntes(red: string): boolean {
  try {
    const lista: unknown = JSON.parse(localStorage.getItem(`tinkazo.llave.${red}.cuentas`) ?? "[]");
    return !Array.isArray(lista) || lista.length > 0;
  } catch {
    return true;
  }
}

/** Si el navegador sabe pedir en el modo callado. Sin esa respuesta nunca se pide sin una lista. */
let callado: boolean | null = null;
let preguntando: Promise<void> | null = null;
function preguntarAlNavegador(): Promise<void> {
  return (preguntando ??= (async () => {
    try {
      const f = (PublicKeyCredential as { getClientCapabilities?: () => Promise<Record<string, boolean>> }).getClientCapabilities;
      callado = typeof f === "function" && (await f.call(PublicKeyCredential)).immediateGet === true;
    } catch {
      callado = false;
    }
  })());
}

type Oferta = readonly string[] | "callado";
/** Qué se puede ofrecer acá, sin mirar la pestaña: alguna llave anotada, el modo callado (si el navegador sabe) o nada. */
function oferta(red: "mainnet" | "testnet"): Oferta | null {
  const o = queOfrecer(red, Date.now());
  if (o === "callado") return !seDejaPedirCallada() || hayCuentasDeAntes(red) ? null : o;
  // Una lista vacía abriría la ventana del código para leer: una anotación rota no cuenta.
  const sirven = o?.filter((id) => deBase64url(id) !== null) ?? [];
  return sirven.length > 0 ? sirven : null;
}

// ---------- el desafío ----------

interface DesafioListo {
  desafio: string;
  firma: Uint8Array<ArrayBuffer>;
  /** Cuándo se pidió, en los dos relojes: con el celular guardado, en muchos el de la página no corre. */
  desde: number;
  pared: number;
}
let listo: DesafioListo | null = null;
let trayendo: Promise<void> | null = null;
const fresco = (): boolean => {
  if (listo === null) return false;
  const pared = Date.now() - listo.pared;
  return ahora() - listo.desde < DESAFIO_VIEJO_MS && pared >= 0 && pared < DESAFIO_VIEJO_MS;
};

function traerElDesafio(red: "mainnet" | "testnet", servicio: string): Promise<void> {
  if (fresco()) return Promise.resolve();
  return (trayendo ??= (async () => {
    const desde = ahora();
    const pared = Date.now();
    try {
      // Sin cabeceras propias: así el navegador no manda otro pedido antes.
      const r = await fetch(servicio + CAMINO_DE_LA_HUELLA, { credentials: "omit", cache: "no-store", signal: cortarEn(TOPE_DEL_SERVICIO_MS) });
      const d = r.ok ? leerDesafioDeHuella(await r.json()) : null;
      if (d || r.status === 404) anotarSiAtiende(red, d !== null);
      if (d) listo = { desafio: d.desafio, firma: await loQueSeFirma(d.desafio), desde, pared };
    } catch {
      /* sin desafío no se pide, y se entra como siempre */
    } finally {
      trayendo = null;
    }
  })());
}
function cortarEn(ms: number): AbortSignal {
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

/**
 * Con la página quieta y nadie adentro, al volver a la pestaña o con el dedo apoyado en Entrar: deja todo a mano para que en el toque la
 * ventana del sistema sea lo primero. No pide nada a la persona. Si no se va a poder pedir, no llama a nadie.
 */
export async function preparar(): Promise<void> {
  const l = lugar();
  if (!l || seDijoQueNo()) return;
  const o = oferta(l.red);
  if (o === null) return;
  if (o === "callado") {
    await preguntarAlNavegador();
    if (!callado) return;
  }
  await traerElDesafio(l.red, l.servicio);
}

/** Dónde se toca para entrar. */
const ENTRAR = "[data-cta-entrar], .cuenta-chip, #btn-freeze, #tecla, #hist-entrar";
let nadieAdentro: () => boolean = () => false;
let vigilando = false;
/**
 * Lo deja todo a mano ahora, y otra vez al volver a la pestaña o al apoyar el dedo en Entrar. `nadie`: que no haya nadie adentro. La
 * herramienta, al llegar, pone la suya.
 */
export function vigilar(nadie: () => boolean): void {
  nadieAdentro = nadie;
  const mirar = (): void => void (nadieAdentro() ? preparar() : undefined);
  mirar();
  if (vigilando) return;
  vigilando = true;
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && mirar());
  document.addEventListener("pointerdown", (e) => e.target instanceof Element && e.target.closest(ENTRAR) && mirar(), { capture: true, passive: true });
}

// ---------- el pedido ----------

interface Pedido {
  /** Lo primero que se sabe: entró, no, o que se abra la ventana de siempre porque esto tarda. */
  respuesta: Promise<Desenlace>;
  /** Terminó del todo. */
  fin: number | null;
  /** Ya se contestó `respuesta`. */
  contestado: boolean;
  /** Hasta cuándo un segundo toque no abre nada. */
  hasta: number;
  /** La herramienta ya tomó esta respuesta. */
  tomado: boolean;
  quien: QuienEspera | null;
  cancelar: (() => void) | null;
  /** No se abrió ninguna ventana del sistema: el toque siguiente lo corta y pide otra vez. */
  soltar: (() => void) | null;
}
let pedido: Pedido | null = null;
/** Solo para las pruebas: como una página que se abre. */
export function empezarDeNuevo(): void {
  pedido = listo = trayendo = preguntando = callado = null;
  deLaEntrada.pidioLaPortada = false;
}

/** Un toque en Entrar antes de que llegue la herramienta: se pide ahí, y ella lo termina (`pedirLaHuella`). `toque`: cuándo fue. */
export function pedirEnLaPortada(toque = ahora()): void {
  if (pedido && (pedido.fin === null || (!pedido.tomado && ahora() - pedido.fin < VIDA_DE_LO_PEDIDO_MS))) return;
  // Esta pieza llegó cuando ya no le toca: la herramienta abre la ventana de siempre.
  if (ahora() - toque > TOPE_CON_LLAVE_MS) return;
  pedido = empezar(null, toque);
  deLaEntrada.pidioLaPortada = true;
}

/**
 * El toque en Entrar. Contesta `espera` si ya hay un pedido en camino y todavía no le toca abrir nada a este toque. Lo que se empezó en la
 * portada se toma acá: no se pide dos veces por un mismo toque.
 */
export async function pedirLaHuella(quien: QuienEspera, toque = ahora()): Promise<Desenlace | { tipo: "espera" }> {
  deLaEntrada.pidioLaPortada = false;
  const p = pedido;
  if (p && !p.tomado && (p.fin === null || ahora() - p.fin < VIDA_DE_LO_PEDIDO_MS)) {
    p.tomado = true;
    p.quien = quien;
    if (p.cancelar && !p.contestado) quien.terminando(p.cancelar);
    return p.respuesta;
  }
  p?.soltar?.();
  if (p && p.fin === null) return !p.contestado && ahora() < p.hasta ? { tipo: "espera" } : NO;
  pedido = empezar(quien, toque);
  pedido.tomado = true;
  return pedido.respuesta;
}

/** Sincrónico hasta pedir la huella, si ya está todo a mano: en el toque nada la hace esperar. */
function empezar(quien: QuienEspera | null, toque: number): Pedido {
  let contestar: (d: Desenlace) => void = () => undefined;
  const p: Pedido = { respuesta: new Promise((r) => (contestar = r)), fin: null, contestado: false, hasta: toque + TOPE_SIN_LLAVE_MS, tomado: false, quien, cancelar: null, soltar: null };
  /** El final. Si la ventana de siempre ya se abrió, importa que haya entrado, o lo que haya que decir de la huella que puso. */
  const terminar = (d: Desenlace): void => {
    if (p.fin !== null) return;
    p.fin = ahora();
    p.cancelar = p.soltar = null;
    if (!p.contestado) return dar(d);
    if (d.tipo !== "entro") return d.cartel && p.quien?.noTarde?.(d.cartel);
    if (p.quien) p.quien.alTarde(d);
    else p.respuesta = Promise.resolve(d);
  };
  const dar = (d: Desenlace): void => {
    p.contestado = true;
    contestar(d);
  };

  const l = lugar();
  const salta = hayQueSaltar();
  if (salta) yaSeSalto();
  const que = l === null || salta || seDijoQueNo() || !activado() ? null : oferta(l.red);
  if (l === null || que === null || (que === "callado" && callado === false)) {
    terminar(NO);
    return p;
  }
  const tope = que === "callado" ? TOPE_SIN_LLAVE_MS : TOPE_CON_LLAVE_MS;
  // Esta pieza bajó tarde: ese toque ya siguió por el camino de siempre.
  if (ahora() - toque >= tope) {
    terminar(NO);
    return p;
  }
  p.hasta = toque + tope;
  const aMano = (): boolean => fresco() && (que !== "callado" || callado === true);
  /** Se fue el foco: salió la ventana del sistema. Sin eso no se sabe si la persona dijo que no o si no había ninguna llave. */
  let salioAlgo = false;
  let pedida = false;
  /** Lo que se suelta cuando termina la ventana del sistema. */
  const relojes: Array<ReturnType<typeof setTimeout>> = [];
  const seFue = (): void => void (salioAlgo = true);
  let cortar: () => void = () => undefined;
  /**
   * Entró con Google, su correo o su billetera con esto todavía pedido: se corta, o el navegador rechazaría la huella de preparar este aparato o la
   * de sellar. No es un no: la ventana de Google también saca el foco.
   */
  const entroPorOtroLado = (e: Event): void => {
    if ((e as CustomEvent<string | null>).detail === null) return;
    salioAlgo = false;
    cortar();
  };
  const reloj = setTimeout(() => {
    if (p.fin !== null) return;
    // Venció sin poder pedirla. Con la lista, una vez pedida manda el reloj de `pedir`: la ventana del sistema ya está saliendo.
    if (!pedida) terminar(NO);
    else if (que === "callado" && !salioAlgo && document.hasFocus()) dar(NO);
  }, Math.max(0, toque + tope - ahora()));

  const pedir = (): void => {
    const { desafio, firma } = listo as DesafioListo;
    // Cada desafío sirve una sola vez.
    listo = null;
    pedida = true;
    addEventListener("blur", seFue);
    const desde = ahora();
    const corte = new AbortController();
    cortar = (): void => {
      corte.abort();
      nada(desde);
    };
    document.addEventListener("tinkazo:sesion", entroPorOtroLado);
    relojes.push(
      setTimeout(() => {
        if (salioAlgo || !document.hasFocus()) return;
        // Desde acá están los tres botones: si se va el foco es otra ventana, la de Google, y no la de la huella.
        removeEventListener("blur", seFue);
        p.soltar = cortar;
        if (!p.contestado) dar(NO);
      }, SIN_ABRIRSE_MS),
      setTimeout(() => void (p.contestado || p.quien?.seVa ? undefined : dar(NO)), CON_ALGO_ABIERTO_MS),
      setTimeout(cortar, TOPE_DEL_PEDIDO_MS),
    );
    let respuesta: Promise<Credential | null>;
    try {
      respuesta = navigator.credentials.get(opciones(l.rpId, firma, que, corte.signal));
    } catch (e) {
      respuesta = Promise.reject(e);
    }
    respuesta.then(
      (c) => (c ? comprobar(c, desafio, firma) : nada(desde)),
      () => nada(desde),
    );
  };
  const soltar = (): void => {
    clearTimeout(reloj);
    relojes.forEach(clearTimeout);
    removeEventListener("blur", seFue);
    document.removeEventListener("tinkazo:sesion", entroPorOtroLado);
  };
  /** No hubo huella: canceló, no hay ninguna llave o el navegador no pudo. Cuenta como un no solo si se vio que salió una ventana. */
  const nada = (desde: number): void => {
    if (p.fin !== null) return;
    soltar();
    if (salioAlgo) anotarElNo(l.red, que, Date.now());
    contar(salioAlgo ? "no" : "none", que === "callado" ? "silent" : "list", salioAlgo ? null : ahora() - desde);
    terminar(NO);
  };
  const comprobar = async (c: Credential, desafio: string, firmado: Uint8Array<ArrayBuffer>): Promise<void> => {
    // Ya se había cortado.
    if (p.fin !== null) return;
    soltar();
    const por = que === "callado" ? "silent" : "list";
    const estaba = estaAnotada(l.red, c.id);
    const corte = new AbortController();
    let seCancelo = false;
    p.cancelar = () => {
      seCancelo = true;
      corte.abort();
      terminar(NO);
    };
    if (!p.contestado) p.quien?.terminando(p.cancelar);
    const plazo = setTimeout(() => corte.abort(), TOPE_DEL_SERVICIO_MS);
    const llave = enTexto(c as PublicKeyCredential, firmado);
    const cuerpo = loQueSeManda(llave, desafio, !estaba);
    const r = await preguntarle(l.servicio, cuerpo, corte.signal).catch(() => null);
    clearTimeout(plazo);
    // Canceló: una sesión que llega después no entra a nadie.
    if (seCancelo) return;
    if (r !== null && typeof r === "object") {
      anotarLlaves(l.red, [c.id]);
      contar("in", por, null);
      return terminar({ tipo: "entro", ...r, respuesta: llave });
    }
    if (r === "no-abre" || r === "sacada") olvidarLaLlave(l.red, c.id, que, Date.now());
    if (r === "falta-google") {
      anotarQueFaltaGoogle(l.red, c.id);
      guardarLoFirmado(l.red, JSON.stringify(cuerpo));
    }
    if (r === "siempre-google") anotarQueSiemprePide(l.red, c.id);
    if (r === "no-existe") anotarSiAtiende(l.red, false);
    const pideGoogle = r === "falta-google" || r === "siempre-google";
    contar(pideGoogle ? "google" : r === "no-abre" || r === "sacada" ? "closed" : "error", por, null);
    // Apagado en el servicio: los tres botones y nada más.
    if (r === "no-existe") return terminar(NO);
    terminar({ tipo: "no", cartel: r === "sacada" ? "huellaSacada" : pideGoogle ? "huellaFaltaGoogle" : estaba ? "huellaNoSalio" : "huellaNoSalioOtra" });
  };

  if (aMano()) pedir();
  else
    void (async () => {
      // Primero si el navegador sabe: donde no, se sigue en el acto, sin pedirle nada al servicio.
      if (que === "callado") await preguntarAlNavegador();
      if (p.fin === null && (que !== "callado" || callado)) await traerElDesafio(l.red, l.servicio);
      // Llegó tarde, el navegador no sabe, o ya no es el toque de la persona.
      if (p.fin !== null) return;
      if (!aMano() || !activado()) {
        soltar();
        return terminar(NO);
      }
      pedir();
    })();
  return p;
}

/** Lo que se le pide al navegador. Con la lista, lo mismo que al sellar (`pedirDesbloqueo` de `src/llave/ceremonia.ts`, que trae el SDK). */
function opciones(rpId: string, challenge: Uint8Array<ArrayBuffer>, que: Oferta, signal: AbortSignal): CredentialRequestOptions {
  const comun = { challenge, rpId, userVerification: "required", timeout: VENTANA_DEL_SISTEMA_MS } as const;
  // `uiMode` y `hints` todavía no están en los tipos. El modo callado no admite la señal para cortarlo: ahí manda solo nuestro reloj.
  if (que === "callado") return { uiMode: "immediate", publicKey: comun } as CredentialRequestOptions;
  const allowCredentials = que.flatMap((id) => {
    const b = deBase64url(id);
    return b ? [{ type: "public-key" as const, id: b, transports: ["internal" as const] }] : [];
  });
  return { publicKey: { ...comun, allowCredentials, hints: ["client-device"] } as PublicKeyCredentialRequestOptions, signal };
}

function enTexto(c: PublicKeyCredential, firmado: Uint8Array): RespuestaDeLaLlave {
  const r = c.response as AuthenticatorAssertionResponse;
  const b = (x: ArrayBuffer): string => aBase64url(new Uint8Array(x));
  return { credentialId: b(c.rawId), authenticatorData: b(r.authenticatorData), clientDataJSON: b(r.clientDataJSON), firma: b(r.signature), firmado: aBase64url(firmado) };
}

const loQueSeManda = ({ firmado: _, ...llave }: RespuestaDeLaLlave, desafio: string, nueva: boolean): PedidoDeHuella => ({ desafio, ...llave, nueva });

/** Le pregunta al servicio de quién es esa huella. Devuelve la entrada, su motivo, o null si no se entendió. */
async function preguntarle(servicio: string, cuerpo: PedidoDeHuella, signal: AbortSignal): Promise<EntradaConHuella | ReturnType<typeof leerMotivoDeHuella>> {
  // Como texto, sin cabeceras propias: el navegador no manda otro pedido antes, y con internet lento eso se nota. El origen lo mira el servicio.
  const x = await fetch(servicio + CAMINO_DE_LA_HUELLA, { method: "POST", body: JSON.stringify(cuerpo), credentials: "omit", cache: "no-store", signal });
  const dijo: unknown = await x.json();
  return x.status === 200 ? leerEntradaConHuella(dijo) : leerMotivoDeHuella(x.status, dijo);
}
