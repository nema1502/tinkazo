/**
 * El ingreso con Google propio de la llave (decisiones 5 y 21 del diseño): el botón de Google del sitio, el mismo de las
 * campañas de personas (`src/campana/google.ts`, que se importa sin tocarlo), con el desafío del portero como `nonce` del
 * token.
 *
 * `google.ts` se baja con `import()`, como lo baja la página de participar: así sigue siendo un trozo propio en los dos
 * armados, y la entrada de participar, que está a pocos bytes de su tope, no cambia ni con la llave prendida (con un import
 * fijo, el armado lo junta en un trozo compartido y participar lo pide de otra forma). Es el único `import()` del módulo
 * fuera de `carga.ts`. Este archivo viaja en el mismo trozo que el sello (`modulo.ts` lo reexporta), pero en ese camino
 * `google.ts` no se baja ni se ejecuta: solo lo baja `montarIngreso`, y solo lo llama P0a (lo vigila `aislamiento.test.ts`).
 *
 * 1. Pide un desafío al portero (ruta 1) con su propósito: `entrar`, `crear` o `perdida`. Vive 5 minutos y sirve una vez.
 * 2. Arma el botón de Google con ese desafío como `nonce`. El `initialize` de `google.ts` no lo trae: se le pasa una envoltura
 *    de la API de Google que lo suma (`conNonce`), y cada desafío arma su propio botón (Google se queda con la configuración
 *    del último `initialize`). Mientras la pantalla está a la vista, el desafío se renueva antes de ponerse viejo
 *    (`RENOVAR_DESAFIO_MS`), salvo justo después de un toque en el botón, con la ventana de Google abierta.
 * 3. Cuando Google entrega el token, se mira que traiga uno de los desafíos que pidió esta pantalla y que le quede vida para
 *    su uso. Si no, se descarta sin mandarlo y el botón se arma otra vez con otro desafío (`otra-vez`). Y que la cuenta elegida sea
 *    la misma con la que la persona entró al sitio (`correoDeLaSesion`): en una compu compartida, Google ofrece las cuentas de
 *    todas, y con la de otra persona se usarían sus sorteos oficiales (`otra-persona`, que tampoco se manda).
 *    - `entrar`: se cambia por la sesión del portero (ruta 2), que queda en el almacén de la pestaña (`sesion.ts`).
 *    - `crear` y `perdida`: se entrega como `TokenDeGoogle`, que NO trae el token. El de crear sale solo con
 *      `tokenParaElToque`, dentro de un toque aparte de la persona que llega después del token: el botón de Google y el pedido
 *      de la passkey son dos toques, nunca uno (Google tampoco deja un toque en esta página: su botón vive en su marco). El
 *      de marcar perdida, que no pide la passkey, sale con `tokenParaMandar`.
 *
 * El token vive solo en memoria: no se guarda, no se escribe en la consola ni en un error. Lo que se lee de él sin verificar
 * (el `nonce`, el nombre y el resumen del `sub`) es para esta página. Lo que vale lo decide el portero.
 */
import type { GoogleId } from "../campana/google";
import { correoDelToken, sujetoDelToken } from "./aparato";
import { RAZONES_TOKEN, deBase64url, type Proposito, type Salida } from "./contrato-portero";
import { anotarUnida, olvidarUnida, sujetoDeLaCuenta, type AlmacenLocal } from "./estado";
import { vigilarQueAbraGoogle } from "./google-no-abre";
import type { ClientePortero, RespuestaDelPortero } from "./portero-llave";
import type { NombreDeRed } from "./red-base";
import { cierreDeAhora, guardarSesion, type SesionGuardada } from "./sesion";

/** Lo que vive un desafío del portero desde que se emite (contrato de rutas, ruta 1). */
export const VIDA_DEL_DESAFIO_MS = 5 * 60_000;
/** Lo que acepta el portero un token desde su `iat`: 300 s. */
export const VIDA_DEL_TOKEN_MS = 300_000;
/** A qué edad se pide otro desafío con la pantalla a la vista: así el token que llega tiene vida para su uso. */
export const RENOVAR_DESAFIO_MS = 150_000;
/** Cuánto no se renueva después de un toque en el botón de Google: la persona puede estar eligiendo su cuenta. */
export const PAUSA_TRAS_EL_TOQUE_MS = 120_000;
/** Cada cuánto se mira si hay que renovar. */
export const REVISAR_CADA_MS = 15_000;
/**
 * Lo que le tiene que quedar a un token de crear para usarlo: en ese tiempo va el desbloqueo de la persona para registrar la
 * passkey y el viaje al portero.
 */
export const MARGEN_PARA_CREAR_MS = 90_000;
/** Lo que le tiene que quedar a un token para entrar o marcar perdida, que van al portero enseguida. */
export const MARGEN_PARA_MANDAR_MS = 15_000;

const margenDe = (p: Proposito): number => (p === "crear" ? MARGEN_PARA_CREAR_MS : MARGEN_PARA_MANDAR_MS);

// ---------- el botón de las campañas, con import() ----------

/** `src/campana/google.ts`: el botón de Google de las campañas de personas. */
export type BotonDeLasCampanas = typeof import("../campana/google");

let bajando: Promise<BotonDeLasCampanas> | null = null;

/** Baja `google.ts` una sola vez por página. Si falla (sin red en ese momento), la próxima llamada vuelve a intentar. */
export function bajarElBotonDeLasCampanas(): Promise<BotonDeLasCampanas> {
  if (bajando) return bajando;
  const intento = import("../campana/google");
  bajando = intento;
  void intento.catch(() => {
    if (bajando === intento) bajando = null;
  });
  return intento;
}

// ---------- el token como capacidad ----------

/**
 * Un token de Google de propósito `crear` o `perdida`, ya recibido. No trae el token: sale solo con `tokenParaElToque` (crear)
 * o `tokenParaMandar` (perdida).
 */
export interface TokenDeGoogle {
  readonly proposito: "crear" | "perdida";
  /** Cuándo llegó, con el reloj de la página (milisegundos). */
  readonly recibido: number;
  /** Hasta cuándo lo acepta el portero, con el mismo reloj: lo que vence antes, su desafío o los 300 s desde que llegó. */
  readonly vence: number;
  /** El nombre corto del perfil, solo en memoria: de ahí sale el nombre visible de la passkey (`nombreVisible`). */
  readonly nombre: string | null;
  /** El resumen de la cuenta de Google (`sujetoDelToken`): con él se compara una creación a medias o una sesión guardada. */
  readonly sujeto: string | null;
}

/** El token de cada `TokenDeGoogle` y el instante de la página en que llegó (`performance.now`), fuera del objeto. */
const GUARDADOS = new WeakMap<TokenDeGoogle, { jwt: string; marca: number }>();

function nuevoToken(jwt: string, datos: TokenDeGoogle, marca: number): TokenDeGoogle {
  const t = Object.freeze({ ...datos });
  GUARDADOS.set(t, { jwt, marca });
  return t;
}

/** Cuánto le queda a un token para su uso, en milisegundos (con su margen ya descontado). Cero o menos: ya no sirve. */
export const vigenciaDelToken = (t: TokenDeGoogle, ahora: number): number => t.vence - margenDe(t.proposito) - ahora;

export interface OpcionesDelToque {
  ahora?: () => number;
  /** Si el evento lo hizo la persona. Por defecto, `isTrusted`. */
  confiar?: (evento: Event) => boolean;
}

/**
 * El token de crear, para mandarlo dentro del toque de Preparar este celular (`prepararAparato`), o null. Sale solo si:
 * - es un token de crear que entregó esta pantalla;
 * - el evento es un clic que hizo la persona (`isTrusted`);
 * - el clic llegó después del token (`timeStamp` del evento contra el instante en que llegó): el toque que abrió P0a o uno
 *   anterior no sirven. En un navegador cuyo `timeStamp` no es del mismo reloj, esta parte no frena y queda lo anterior;
 * - le queda vida para registrar la passkey y llegar al portero (`MARGEN_PARA_CREAR_MS`). Si no, hay que mostrar P0a otra vez.
 */
export function tokenParaElToque(t: TokenDeGoogle | null | undefined, evento: Event, o: OpcionesDelToque = {}): string | null {
  if (!t || t.proposito !== "crear") return null;
  const guardado = GUARDADOS.get(t);
  if (!guardado) return null;
  const confiar = o.confiar ?? ((e: Event) => e.isTrusted);
  if (evento.type !== "click" || !confiar(evento)) return null;
  if (Number.isFinite(guardado.marca) && Number.isFinite(evento.timeStamp) && evento.timeStamp <= guardado.marca) return null;
  return vigenciaDelToken(t, (o.ahora ?? Date.now)()) > 0 ? guardado.jwt : null;
}

/** El token de marcar perdida, para la ruta 6 (no pide la passkey), o null si no es de ese propósito o ya no tiene vida. */
export function tokenParaMandar(t: TokenDeGoogle | null | undefined, o: { ahora?: () => number } = {}): string | null {
  if (!t || t.proposito !== "perdida") return null;
  const guardado = GUARDADOS.get(t);
  if (!guardado) return null;
  return vigenciaDelToken(t, (o.ahora ?? Date.now)()) > 0 ? guardado.jwt : null;
}

/** Lo que esta página lee de un token sin verificarlo: el `nonce`, o null si no tiene la forma. */
export function nonceDelToken(jwt: string): string | null {
  const partes = jwt.split(".");
  if (partes.length !== 3) return null;
  const bytes = deBase64url(partes[1]);
  if (!bytes) return null;
  try {
    const carga: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const nonce = typeof carga === "object" && carga !== null ? (carga as { nonce?: unknown }).nonce : undefined;
    return typeof nonce === "string" && nonce !== "" ? nonce : null;
  } catch {
    return null;
  }
}

/** La API de Google con el desafío como `nonce` de cada token: lo que `google.ts` no pasa en su `initialize`. */
export function conNonce(google: GoogleId, nonce: string): GoogleId {
  return {
    initialize: (configuracion) => {
      const conElDesafio = { ...configuracion, nonce };
      google.initialize(conElDesafio);
    },
    renderButton: (contenedor, opciones) => google.renderButton(contenedor, opciones),
  };
}

// ---------- el botón ----------

/**
 * Por qué no se pudo, con su salida (`salida`, la misma tabla de las rutas):
 * - `google`: el guion de Google no bajó, el botón no apareció a tiempo o Google no entregó nada (reintentar);
 * - `sin-cliente`: el armado no trae el cliente de Google. No se arma nada (otra forma: sellar como siempre);
 * - `servicio`: el portero no contestó, o contestó una falla suya (reintentar);
 * - `espera`: muchos pedidos desde esta conexión (esperar);
 * - `apagado`: la llave está apagada en el portero, el portero no acepta esta página, o rechazó el token por algo que no es
 *   de la cuenta de la persona (firma, emisor, audiencia o mal formado: un cliente de Google distinto en el sitio y en el
 *   portero, por ejemplo). Con cualquier cuenta daría lo mismo (otra forma: sellar como siempre);
 * - `otra-vez`: el token llegó con un desafío viejo, usado o que no es de esta pantalla, o el portero dijo que el token es
 *   viejo. El botón ya quedó armado con otro desafío: la persona elige su cuenta de nuevo (reintentar);
 * - `cuenta`: el portero no acepta esa cuenta de Google porque su correo no está confirmado. El botón ya quedó armado: puede
 *   probar con otra (ayuda);
 * - `otra-persona`: eligió una cuenta de Google que no es la de su sesión. No se manda nada, y el botón ya quedó armado para
 *   elegir la suya (reintentar);
 * - `bloqueada`: la persona está bloqueada (ayuda).
 */
export type FallaDelIngreso = "google" | "sin-cliente" | "servicio" | "espera" | "apagado" | "otra-vez" | "cuenta" | "otra-persona" | "bloqueada";

export interface FallaConSalida {
  motivo: FallaDelIngreso;
  salida: Salida;
  /** Si el botón de Google ya quedó armado otra vez: no hace falta Probar de nuevo. */
  rearmado: boolean;
  /**
   * Para quien opera, nunca a la vista: la razón del portero cuando la da (la de un token rechazado, que el portero también
   * anota como `llave-token`), o la de esta página cuando el token no se mandó (`desafio-ajeno`, `poca-vida`).
   */
  razon?: string;
}

export const SALIDA_DE_LA_FALLA: Readonly<Record<FallaDelIngreso, Salida>> = {
  google: "reintentar",
  "sin-cliente": "otra-forma",
  servicio: "reintentar",
  espera: "esperar",
  apagado: "otra-forma",
  "otra-vez": "reintentar",
  cuenta: "ayuda",
  "otra-persona": "reintentar",
  bloqueada: "ayuda",
};

/** Las razones de un token rechazado que se arreglan eligiendo la cuenta de nuevo, con otro desafío. */
const RAZONES_DE_OTRA_VEZ: ReadonlySet<string> = new Set<(typeof RAZONES_TOKEN)[number]>(["nonce", "viejo", "vencido"]);
/**
 * Una razón que puede pasar sola: `firma` también sale cuando el portero todavía no tiene la llave de Google con que se firmó el
 * token (Google rota sus llaves y el portero las vuelve a pedir con una espera). Se prueba de nuevo en un momento.
 */
const RAZONES_DE_UN_MOMENTO: ReadonlySet<string> = new Set<(typeof RAZONES_TOKEN)[number]>(["firma"]);
/** Cuántos rechazos seguidos por la firma se toman como que no anda: lo mismo que al preparar el aparato y al marcarlo perdido. */
const FIRMAS_SEGUIDAS = 2;
/** La única razón que es de la cuenta de Google de la persona y no del sitio: con otra cuenta puede andar. */
const RAZONES_DE_LA_CUENTA: ReadonlySet<string> = new Set<(typeof RAZONES_TOKEN)[number]>(["correo-sin-verificar"]);

/**
 * La falla de una respuesta del portero a la ruta 1 o a la 2, con la razón del portero si la dio. Un token rechazado por emisor,
 * audiencia o mal formado es `apagado`: no lo arregla otra cuenta ni otro toque, y probar de nuevo dejaría a la persona dando
 * vueltas. Por firma es `servicio` (probar de nuevo en un momento): puede ser una llave de Google que el portero todavía no tiene.
 * A la segunda seguida, quien llama la da por `apagado` (`FIRMAS_SEGUIDAS`).
 */
function fallaDe(r: RespuestaDelPortero<"desafio"> | RespuestaDelPortero<"entrar">): { motivo: FallaDelIngreso; razon?: string } {
  if (r.tipo !== "error") return { motivo: "servicio" };
  switch (r.motivo) {
    case "token": {
      const razon = String(r.cuerpo.razon);
      if (RAZONES_DE_OTRA_VEZ.has(razon)) return { motivo: "otra-vez", razon };
      if (RAZONES_DE_LA_CUENTA.has(razon)) return { motivo: "cuenta", razon };
      if (RAZONES_DE_UN_MOMENTO.has(razon)) return { motivo: "servicio", razon };
      return { motivo: "apagado", razon };
    }
    case "bloqueada":
      return { motivo: "bloqueada" };
    case "ip":
      return { motivo: "espera" };
    case "apagado":
    case "no-existe":
    case "origen":
    case "metodo":
    case "cuerpo":
    case "forma":
      return { motivo: "apagado" };
    default:
      return { motivo: "servicio" };
  }
}

/** En qué está: pidiendo el desafío, con el botón a la vista, confirmando la entrada (ruta 2), listo o con una falla. */
export type FaseDelIngreso = "pidiendo" | "boton" | "confirmando" | "listo" | "fallo";

export type IngresoListo =
  /** Crear o marcar perdida: el token, para el toque siguiente. */
  | { tipo: "token"; token: TokenDeGoogle }
  /** Entrar: la sesión del portero, ya guardada en la pestaña si se pudo (`guardada`). */
  | { tipo: "sesion"; sesion: SesionGuardada; nombre: string | null; guardada: boolean };

/** Un reloj que repite `fn` cada `ms` y devuelve cómo pararlo. */
export interface RelojDelIngreso {
  cada(fn: () => void, ms: number): () => void;
}

/** Lo que se mira del documento: si la página está a la vista, y el aviso de cuando cambia. */
export interface DocumentoDelIngreso {
  readonly visibilityState: string;
  addEventListener(tipo: "visibilitychange", fn: () => void): void;
  removeEventListener(tipo: "visibilitychange", fn: () => void): void;
}

export interface OpcionesDelIngreso {
  proposito: Proposito;
  cliente: Pick<ClientePortero, "desafio" | "entrar">;
  /** El cliente de Google del armado (`clienteDeGoogleDelArmado`), o null: sin él no se arma nada (`sin-cliente`). */
  clienteDeGoogle: string | null;
  /** La red de la llave: donde se guarda la sesión de entrar. */
  red: NombreDeRed;
  idioma: () => "es" | "en";
  /** Si la página está en tema oscuro: el botón cambia de colores. */
  oscuro?: () => boolean;
  /** El botón a todo el ancho de su lugar, para la ventana de entrar (`src/campana/google.ts`). */
  enGrande?: boolean;
  /** La línea que queda en el lugar del botón mientras aparece. */
  textoDeEspera?: () => string;
  alListo: (r: IngresoListo) => void;
  alFallar: (f: FallaConSalida) => void;
  alCambiar?: (fase: FaseDelIngreso) => void;
  /** El toque en el botón de Google, antes de que se abra su ventana (si Google lo avisa). */
  alTocar?: () => void;
  /** Después de ese toque la ventana de Google no se abrió, o se cerró sin elegir (`google-no-abre.ts`). El botón sigue armado. */
  alNoAbrir?: () => void;
  /** Para probar sin el guion de verdad: la API de Google. */
  google?: () => Promise<GoogleId>;
  /** Para probar: cómo se baja `google.ts` (por defecto, `bajarElBotonDeLasCampanas`). */
  botonDeLasCampanas?: () => Promise<BotonDeLasCampanas>;
  ahora?: () => number;
  /** El instante de la página, del mismo reloj que el `timeStamp` de los eventos. Por defecto, `performance.now`. */
  marca?: () => number;
  reloj?: RelojDelIngreso;
  documento?: DocumentoDelIngreso | null;
  /** El almacén de la pestaña para la sesión (por defecto `sessionStorage`). */
  pestana?: AlmacenLocal | null;
  /** El almacén de este aparato, para recordar qué cuenta abre un Google (`anotarUnida`, por defecto `localStorage`). */
  almacen?: AlmacenLocal | null;
  /** Quién está adentro del sitio (la dirección de su sesión): la sesión del portero queda a su nombre. */
  persona?: () => string | null;
  /**
   * El correo de la cuenta de Google con la que la persona entró al sitio, o null si todavía no se sabe. Con esto, un token de otra
   * cuenta no se usa, y mientras no se sepa tampoco (se prueba de nuevo en un momento). Sin esta función no se compara.
   */
  correoDeLaSesion?: () => string | null;
}

export interface IngresoMontado {
  /** Saca el botón, corta las renovaciones y no avisa nada más. */
  sacar(): void;
  /** Arma todo otra vez con otro desafío: Probar de nuevo, o elegir otra cuenta después de un token. */
  reintentar(): void;
  /**
   * Vuelve a pintar el botón (otro idioma u otro tema) con el desafío de ahora, o con otro si ya está para renovar. Sin un
   * botón a la vista no hace nada.
   */
  repintar(): void;
}

interface Desafio {
  desafio: string;
  /** Cuándo se pidió, con el reloj de la página: el portero lo emitió después, así que vence después de esto más 5 minutos. */
  pedido: number;
}

const relojDeVerdad: RelojDelIngreso = {
  cada: (fn, ms) => {
    const id = setInterval(fn, ms);
    return () => clearInterval(id);
  },
};

const marcaDeVerdad = (): number => (typeof performance === "object" && typeof performance.now === "function" ? performance.now() : Number.NaN);

/**
 * Arma el botón de Google con el desafío del portero en `contenedor` (P0a), y lo renueva mientras la pantalla está a la vista.
 * Lo que entrega Google se avisa en `alListo` una vez por desafío: con el token (o la sesión) el botón se saca, y otro pide
 * `reintentar`. Lo que falla se avisa en `alFallar`. Nunca pide la passkey ni llama a nada de la ceremonia.
 */
export function montarIngreso(contenedor: HTMLElement, o: OpcionesDelIngreso): IngresoMontado {
  const ahora = o.ahora ?? Date.now;
  const marca = o.marca ?? marcaDeVerdad;
  const bajarElBoton = o.botonDeLasCampanas ?? bajarElBotonDeLasCampanas;
  const cargar = o.google ?? (() => bajarElBoton().then((m) => m.cargarElGuionDeGoogle()));
  const documento = o.documento !== undefined ? o.documento : typeof document === "object" ? (document as DocumentoDelIngreso) : null;
  const doc = contenedor.ownerDocument;
  let vivo = true;
  /** El último pedido de desafío: una respuesta de uno anterior no cambia nada. */
  let pedidoVivo = 0;
  /** El botón montado: lo que avisa uno que ya se sacó no cambia nada. */
  let botonVivo = 0;
  let actual: Desafio | null = null;
  /** Los desafíos que pidió esta pantalla y siguen vivos: un token que llega con uno de ellos es de acá. */
  let emitidos: Desafio[] = [];
  let sacarBoton: (() => void) | null = null;
  /** Deja de mirar si la ventana de Google se abrió: se va con su botón. */
  let dejarDeMirar: (() => void) | null = null;
  /** `google.ts`, cuando ya bajó. */
  let campanas: BotonDeLasCampanas | null = null;
  let ultimoToque = Number.NEGATIVE_INFINITY;
  /** Entrando (ruta 2 en curso): no se renueva ni se toma otro token. */
  let entrando = false;
  /** Cuántas veces seguidas el portero rechazó por la firma el token de entrar. Cualquier otra respuesta suya corta la cuenta. */
  let firmasSeguidas = 0;
  let renovando = false;
  /** Un desafío nuevo que llegó con la ventana de Google abierta: se monta cuando termina la pausa. */
  let pendiente: Desafio | null = null;

  const vivos = (t: number): Desafio[] => emitidos.filter((d) => d.pedido + VIDA_DEL_DESAFIO_MS > t);
  /** Si la persona tocó el botón hace poco: puede estar eligiendo su cuenta en la ventana de Google, y el botón no se toca. */
  const enPausa = (): boolean => ahora() - ultimoToque < PAUSA_TRAS_EL_TOQUE_MS;

  function quitarBoton(): void {
    dejarDeMirar?.();
    dejarDeMirar = null;
    const sacar = sacarBoton;
    sacarBoton = null;
    sacar?.();
  }

  function fallar(motivo: FallaDelIngreso, rearmado: boolean, razon?: string): void {
    if (!vivo) return;
    o.alCambiar?.("fallo");
    o.alFallar({ motivo, salida: SALIDA_DE_LA_FALLA[motivo], rearmado, ...(razon ? { razon } : {}) });
  }

  /** La línea de espera en el lugar del botón, mientras llega el desafío. */
  function enEspera(): void {
    contenedor.replaceChildren();
    const texto = o.textoDeEspera?.();
    if (!texto) return;
    const p = doc.createElement("p");
    p.className = "cl-texto-caja ll-espera";
    p.setAttribute("role", "status");
    p.textContent = texto;
    contenedor.append(p);
  }

  function montarBoton(): void {
    const desafio = actual;
    if (!vivo || !desafio || !o.clienteDeGoogle) return;
    if (!campanas) {
      // `google.ts` todavía no bajó (el primer botón): se monta cuando llega, si sigue siendo el desafío de ahora.
      const p = pedidoVivo;
      void bajarElBoton().then(
        (m) => {
          campanas = m;
          if (vivo && p === pedidoVivo) montarBoton();
        },
        () => {
          if (!vivo || p !== pedidoVivo) return;
          botonVivo++;
          quitarBoton();
          contenedor.replaceChildren();
          fallar("google", false);
        },
      );
      return;
    }
    const b = ++botonVivo;
    quitarBoton();
    contenedor.replaceChildren();
    const boton = campanas.botonDeGoogle({
      clienteId: o.clienteDeGoogle,
      idioma: o.idioma,
      ...(o.oscuro ? { oscuro: o.oscuro } : {}),
      ...(o.enGrande ? { enGrande: true } : {}),
      cargar: () => cargar().then((google) => conNonce(google, desafio.desafio)),
    });
    sacarBoton = boton.montar(
      contenedor,
      (jwt) => {
        if (vivo && b === botonVivo) alEntrarConGoogle(jwt);
      },
      () => {
        if (!vivo || b !== botonVivo) return;
        quitarBoton();
        fallar("google", false);
      },
      o.textoDeEspera?.(),
      () => {
        if (!vivo || b !== botonVivo) return;
        ultimoToque = ahora();
        // La ventana de Google se abre: una renovación que ya salió no cambia este botón, su respuesta no cuenta.
        pedidoVivo++;
        renovando = false;
        dejarDeMirar?.();
        dejarDeMirar = o.alNoAbrir ? vigilarQueAbraGoogle(o.alNoAbrir, doc) : null;
        o.alTocar?.();
      },
    );
    o.alCambiar?.("boton");
  }

  /**
   * Pide un desafío y arma el botón con él. Al renovar (`renovar`), el botón de ahora queda a la vista y sirve hasta que
   * llega el nuevo, y si el pedido falla se queda mientras su desafío tenga vida: se vuelve a probar en la próxima revisión.
   * Con la ventana de Google abierta (`enPausa`), lo que llega de una renovación no cambia el botón: el desafío nuevo queda
   * `pendiente` y se monta al terminar la pausa, y una falla se deja para la próxima revisión.
   */
  function armar(renovar: boolean): void {
    if (!vivo || entrando) return;
    if (!o.clienteDeGoogle) {
      botonVivo++;
      quitarBoton();
      contenedor.replaceChildren();
      fallar("sin-cliente", false);
      return;
    }
    const p = ++pedidoVivo;
    if (!renovar) {
      botonVivo++;
      pendiente = null;
      quitarBoton();
      enEspera();
      o.alCambiar?.("pidiendo");
    }
    renovando = renovar;
    const pedido = ahora();
    // `google.ts` y el guion de Google bajan mientras se pide el desafío: es una sola bajada por página.
    void cargar().catch(() => undefined);
    const alResponder = (r: RespuestaDelPortero<"desafio">): void => {
      if (!vivo || p !== pedidoVivo) return;
      renovando = false;
      if (r.tipo === "ok") {
        const nuevo = { desafio: r.cuerpo.desafio, pedido };
        emitidos = [...vivos(ahora()), nuevo];
        if (renovar && enPausa()) {
          pendiente = nuevo;
          return;
        }
        actual = nuevo;
        pendiente = null;
        montarBoton();
        return;
      }
      // Al renovar, el botón de ahora sigue con la ventana de Google abierta, o mientras su desafío sirva para este propósito.
      if (renovar && (enPausa() || (actual && sacarBoton && actual.pedido + VIDA_DEL_DESAFIO_MS - ahora() > margenDe(o.proposito)))) return;
      botonVivo++;
      quitarBoton();
      contenedor.replaceChildren();
      const f = fallaDe(r);
      fallar(f.motivo, false, f.razon);
    };
    void o.cliente.desafio(o.proposito).then(alResponder, () => alResponder({ tipo: "sin-respuesta", detalle: "corte" }));
  }

  /**
   * Lo que entrega Google, de un botón vivo. Mientras se entra no llega nada: `entrar` saca el botón y lo da por muerto, así
   * que un segundo token del mismo toque no se toma.
   */
  function alEntrarConGoogle(jwt: string): void {
    const t = ahora();
    emitidos = vivos(t);
    const nonce = nonceDelToken(jwt);
    const suyo = nonce === null ? undefined : emitidos.find((d) => d.desafio === nonce);
    const vence = suyo ? Math.min(suyo.pedido + VIDA_DEL_DESAFIO_MS, t + VIDA_DEL_TOKEN_MS) : 0;
    if (!suyo || vence - t < margenDe(o.proposito)) {
      // No es de esta pantalla, o a su desafío le queda poco: no se manda. Otro desafío y otro botón.
      armar(false);
      fallar("otra-vez", true, suyo ? "poca-vida" : "desafio-ajeno");
      return;
    }
    // La cuenta elegida tiene que ser la de quien está adentro. Si no se puede comparar (el correo de la sesión todavía no llegó), no
    // se supone que sí.
    if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && esDeQuienEntroSinCorreo(jwt)) {
      // La misma cuenta que la de adentro: sigue como si el correo coincidiera.
    } else if (o.correoDeLaSesion) {
      const elegido = correoDelToken(jwt);
      const suyoDeLaSesion = o.correoDeLaSesion()?.trim().toLowerCase() || null;
      // Sin el correo, con una cuenta propia adentro, ya se comparó el código de la cuenta: es de otra persona, no que no se sepa.
      if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && suyoDeLaSesion === null && o.persona?.()?.startsWith("tk:")) {
        armar(false);
        return fallar("otra-persona", true, "otra-cuenta");
      }
      if (elegido === null || suyoDeLaSesion === null || elegido !== suyoDeLaSesion) {
        armar(false);
        const sinSaber = elegido === null || suyoDeLaSesion === null;
        fallar(sinSaber ? "servicio" : "otra-persona", true, sinSaber ? "sin-comparar" : "otra-cuenta");
        return;
      }
    }
    const nombre = campanas?.nombreDeLaCredencial(jwt) ?? null;
    const sujeto = sujetoDelToken(jwt);
    if (o.proposito === "entrar") {
      entrar(jwt, nombre, sujeto);
      return;
    }
    const token = nuevoToken(jwt, { proposito: o.proposito, recibido: t, vence, nombre, sujeto }, marca());
    // Un token por desafío, como al entrar: el portero lo gasta al crear o al marcar perdida. El botón se saca y ni una
    // renovación en camino ni un desafío guardado lo vuelven a armar: otro toque no da un segundo token con el mismo
    // desafío, quizás de otra cuenta. Para elegir otra cuenta, `reintentar` pide otro desafío.
    pedidoVivo++;
    renovando = false;
    pendiente = null;
    botonVivo++;
    quitarBoton();
    contenedor.replaceChildren();
    o.alCambiar?.("listo");
    o.alListo({ tipo: "token", token });
  }

  /**
   * Quien entró con la huella no trae su correo (#557): si adentro hay una cuenta propia y no se sabe el correo, se compara el código de la
   * cuenta, el del token contra el de la persona. Con otra, o con el correo a mano, decide la comparación de siempre.
   */
  function esDeQuienEntroSinCorreo(jwt: string): boolean {
    const adentro = o.persona?.() ?? "";
    if (!adentro.startsWith("tk:") || o.correoDeLaSesion?.()?.trim()) return false;
    return adentro === `tk:${sujetoDeLaCuenta(o.red, sujetoDelToken(jwt), o.almacen) ?? ""}`;
  }

  /**
   * Cambia el token de entrar por la sesión (ruta 2) y la guarda en la pestaña. El desafío se gasta: el botón se saca. Si
   * mientras tanto se cerró la sesión del sitio (`olvidarSesiones`), la que llega no se guarda.
   */
  function entrar(jwt: string, nombre: string | null, sujeto: string | null): void {
    const desde = cierreDeAhora();
    const persona = o.persona?.();
    entrando = true;
    // Ni una renovación que ya salió ni un desafío guardado vuelven a armar el botón mientras se entra.
    pedidoVivo++;
    renovando = false;
    pendiente = null;
    botonVivo++;
    quitarBoton();
    contenedor.replaceChildren();
    o.alCambiar?.("confirmando");
    const alResponder = (r: RespuestaDelPortero<"entrar">): void => {
      entrando = false;
      if (r.tipo === "ok") {
        // Si ese Google abre la cuenta de un correo, de quién es lo dice el portero, no el token.
        const suyo = r.cuerpo.sujeto ?? sujeto;
        anotarUnida(o.red, sujeto, r.cuerpo.sujeto, o.almacen);
        // La sesión es de la persona aunque la pantalla ya no esté: se guarda igual, salvo que en el medio se haya cerrado la
        // sesión del sitio.
        const guardada = guardarSesion(o.red, r.cuerpo, suyo, desde, o.pestana, persona);
        if (!vivo) return;
        o.alCambiar?.("listo");
        o.alListo({ tipo: "sesion", sesion: { sesion: r.cuerpo.sesion, vence: r.cuerpo.vence, sujeto: suyo }, nombre, guardada });
        return;
      }
      if (r.tipo === "error" && r.motivo === "falta-codigo") olvidarUnida(o.red, sujeto, o.almacen);
      if (!vivo) return;
      const f = fallaDe(r);
      if (r.tipo === "error") firmasSeguidas = f.razon === "firma" ? firmasSeguidas + 1 : 0;
      // Otra vez la firma: no es una llave de Google que estaba por llegar. Sin dar más vueltas, sellar como siempre.
      if (firmasSeguidas >= FIRMAS_SEGUIDAS) {
        fallar("apagado", false, f.razon);
        return;
      }
      // Lo que se arregla eligiendo la cuenta de nuevo, con otro desafío: el botón vuelve enseguida.
      if (f.motivo === "otra-vez" || f.motivo === "cuenta") {
        armar(false);
        fallar(f.motivo, true, f.razon);
        return;
      }
      fallar(f.motivo, false, f.razon);
    };
    void o.cliente.entrar(jwt).then(alResponder, () => alResponder({ tipo: "sin-respuesta", detalle: "corte" }));
  }

  /**
   * Renueva el desafío si está viejo, con la pantalla a la vista.
   * - Con la ventana de Google abierta (un toque reciente) no se toca el botón, aunque su desafío ya no sirva: si hace falta
   *   otro, se pide y queda `pendiente`. El token que llegue con el viejo se mira al llegar (`alEntrarConGoogle`).
   * - Al terminar la pausa, el pendiente se monta, si todavía le queda vida para este propósito.
   * - Sin pausa, si el desafío de ahora ya no sirve (la página estuvo escondida y el reloj no corrió), el botón se saca
   *   enseguida: un toque en él daría un token que no se manda.
   */
  const revisar = (): void => {
    if (!vivo || entrando || renovando || !actual || !sacarBoton) return;
    if (documento && documento.visibilityState === "hidden") return;
    const t = ahora();
    const sirveHasta = VIDA_DEL_DESAFIO_MS - margenDe(o.proposito);
    if (enPausa()) {
      if (!pendiente && t - actual.pedido >= RENOVAR_DESAFIO_MS) armar(true);
      return;
    }
    if (pendiente) {
      const listo = pendiente;
      pendiente = null;
      if (t - listo.pedido < sirveHasta) {
        actual = listo;
        montarBoton();
        return;
      }
    }
    const edad = t - actual.pedido;
    if (edad >= sirveHasta) {
      armar(false);
      return;
    }
    if (edad >= RENOVAR_DESAFIO_MS) armar(true);
  };
  const pararReloj = (o.reloj ?? relojDeVerdad).cada(revisar, REVISAR_CADA_MS);
  documento?.addEventListener("visibilitychange", revisar);

  armar(false);

  return {
    sacar: () => {
      if (!vivo) return;
      vivo = false;
      pararReloj();
      documento?.removeEventListener("visibilitychange", revisar);
      quitarBoton();
      contenedor.replaceChildren();
    },
    reintentar: () => {
      if (vivo && !entrando) armar(false);
    },
    repintar: () => {
      // Sin un botón a la vista (pidiendo, entrando o con una falla) no hay nada que pintar de nuevo.
      if (!vivo || entrando || !actual || !sacarBoton) return;
      if (ahora() - actual.pedido < RENOVAR_DESAFIO_MS) montarBoton();
      else armar(false);
    },
  };
}
