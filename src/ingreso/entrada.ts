/**
 * El ingreso propio en la página (#557): entrar, retomar, renovar y salir, y lo que se lee con la página quieta para que la tecla
 * diga antes del toque lo que va a pasar (`tecla.ts`). Lo baja `wallet-ui.ts` con `import()` detrás del literal de la bandera.
 *
 * El momento del sorteo no se interrumpe: todo lo de una sola vez pasa acá, al entrar o al abrir la herramienta.
 * - Al entrar, en la misma ventana: Google, los términos y que el sorteo cuenta (aceptados al seguir), y enseguida Preparar este
 *   celular (o esta compu) con la sesión recién hecha, sin otra ventana de Google. Si el aparato no puede guardar la llave, si la
 *   persona ya eligió Ahora no, o si lo elige ahí mismo, se le ofrece la cuenta del proveedor al entrar, en su propia ventana y con su
 *   propio botón (sin un toque el navegador bloquea la de Google): Seguir con Pollar y Ahora no. Si dice Ahora no, la tecla dice
 *   Dejá tu cuenta lista antes de armar la lista, y su toque la abre (`entrarConElProveedor`, la puerta del paquete siguiente).
 * - Si mientras se leía su cuenta la persona se puso a escribir la lista, nada se abre encima: la tecla dice lo que falta.
 * - Si llegó con un cupón en el enlace, al entrar o al abrir la herramienta se ofrece usarlo con la llave, ya escrito, antes de lo demás.
 * - Nada de esto cae en el momento del sorteo (`enElMomento` de `tecla.ts`): si ya se tocó Sellar, espera a la lista siguiente.
 * - Al abrir la herramienta con la sesión guardada: se retoma sola, sin esperar al proveedor. Si vence en menos de 3 días, se ofrece
 *   renovarla (una vez por sesión y por día: Ahora no se recuerda). Si este aparato no tiene la llave, se ofrece prepararlo, con Ahora no.
 *   Con la portada a la vista no se ofrece nada: espera a que se abra la herramienta. En el navegador de una app no se ofrece renovar.
 * - Antes de decidir qué ofrecer se espera, con tope, la lectura del estado: trae lo de antes de quien ya tenía cuenta
 *   (`adoptar.ts`), y con eso su llave de este aparato vuelve a ser suya y no se le ofrece preparar otra. Sin una respuesta firme
 *   no se ofrece preparar. La sesión de 30 días solo se pierde cuando el servicio dice que venció.
 * - Con la página quieta se leen el aparato, los sorteos que quedan y los del mes, y se vuelven a leer al volver a la pestaña, al
 *   volver a la tecla (también al cerrar una pantalla de la llave), al armar la lista siguiente y después de cada salida de esas
 *   pantallas: la tecla dice Recibir mis sorteos del mes o Sumar sorteos antes del toque, nunca después de la huella. Si el estado
 *   dice que la llave de este aparato quedó marcada perdida, se olvida, la línea junto a la tecla lo dice una vez por página (también
 *   si ya se había olvidado en otra pestaña) y la tecla ofrece prepararlo otra vez, sin abrir la pantalla sola encima (#608). Si el navegador
 *   dice que no hay red, una línea junto a la tecla lo avisa, pero la tecla sigue igual y el toque intenta: ese aviso a veces falla.
 */
import { getLang } from "../i18n";
import { abrirVentanaDeEspera } from "./espera-del-piloto";
import { cargarLlave } from "../llave/carga";
import { revisarAparato, type Aparato } from "../llave/dispositivo";
import type { AccionesDeLaPagina } from "../llave/pagina";
import { claveDeLasCuentas, enDescanso, hayCuentaGuardada, llavePerdidaEnEsteAparato, olvidarLasPerdidas } from "../llave/sin-resolver";
import { app } from "../state";
import { cuponGuardado } from "../stellar/cupon-guardado";
import { marcarPrimerOficial, pasarAModo, puedeCambiarDeModo } from "../ui/modo-ui";
import { ahoraNoDeHoy, pilotoDeLaCuenta } from "./piloto-cuenta";
import { ahoraNoALaLlave } from "../ui/ahora-no-de-la-llave";
import { adoptarLoDeAntes, recordarLoDeAntes } from "./adoptar";
import { renovarLaMarcaDelPiloto } from "./bandera";
import { anotarLeida, olvidarLoDeAntes } from "./las-de-antes";
import { pasoDespuesDeGoogle, ofertaAlAbrir, type AparatoDelMomento } from "./momento";
import { MARGEN_PARA_USARLA_MS, clavePersona, guardarSesionPropia, hastaCuandoCreaConLaSesion, olvidarSesionPropia, olvidarSesionesPropias, porVencer, sesionPropia, type RedDelIngreso, type SesionPropia } from "./sesion-propia";
import { olvidarPorElProveedor } from "./por-el-proveedor";
import { anotarPorUnir } from "./por-unir";
import { AVISO_QUIETA, ponerPalabrasDelPiloto, anotarDelMomento, decirJuntoALaTecla, enElMomento, estadoDe, fotoDeLaLista, mirarLaListaCon, olvidarLecturas, ponerAcciones, seEstaArmandoLaLista, seTocoLaListaDesde, sacarDeJuntoALaTecla, teclaDe, tipoDelAparato } from "./tecla";
import type { DesdeDondeSeToca } from "./tecla";
import type { ClaveDelIngreso } from "./textos";
import { avisarError } from "../errores/aviso";
import { abrirVentanaDeEntrar, type CorreoDeLaVentana, type Entrada, type LlaveParaLaVentana, type ModoDeLaVentana } from "./ventana";
import { prepararAManoPara } from "./vuelta-de-la-llave";
import { bajarElPiloto, palabrasParaLaTecla, piezasDelPiloto } from "./piloto-bajado";

// Con la marca del piloto de la cuenta (#662), lo suyo (textos, la ventana con el correo, la llama) baja aparte: se pide ya, con la
// página quieta, para que esté antes de cualquier toque. Sin la marca no baja nada. La tecla recibe sus palabras de acá.
ponerPalabrasDelPiloto(palabrasParaLaTecla);
if (pilotoDeLaCuenta()) void bajarElPiloto().catch(() => undefined);

/** Lo que el ingreso necesita de la página (`wallet-ui.ts`). */
export interface PuenteDelSitio {
  red(): RedDelIngreso;
  /**
   * Pone (o saca) la sesión del ingreso propio como la de la página, y repinta la cabecera, la puerta y la tecla. `recien`: la
   * persona acaba de entrar (la cabecera lo nota). Retomar una sesión guardada no es entrar.
   */
  ponerSesion(s: SesionPropia | null, recien?: boolean): void;
  /** Quién está adentro: la clave de su sesión. */
  persona(): string | null;
  /** Repinta la tecla con lo que se acaba de leer. */
  repintar(): void;
  /** La cuenta del proveedor, como hoy: para un aparato que no guarda la llave o para quien eligió Ahora no. */
  entrarConElProveedor(): void;
  /**
   * Más formas de entrar: la ventana de siempre, con el correo y la billetera. `desdeLaVentana`: desde la ventana de entrar, que ya
   * mostró el botón de Google y la línea de los términos: no se repiten.
   */
  otrasFormas(desdeLaVentana?: boolean): void;
  /** Los términos quedan aceptados (los de siempre, `terminos-al-sellar.ts`). */
  anotarTerminos(): void;
  /** El navegador de una app. */
  enApp(): boolean;
  /** Si hay entrada con el correo (en la de la app va enseguida de Abrir en el navegador). */
  hayCorreo?(): boolean;
  oscuro(): boolean;
  /** Con el piloto de la cuenta (#662): entrar con el correo en la misma ventana de entrar (mandar el código y entrar con él). */
  correo?: CorreoDeLaVentana;
}

// La lista sellada en la página también es el momento del sorteo, para la tecla y la cabecera (`tecla.ts`).
mirarLaListaCon(() => !!app.frozen);

const almacen = (): Storage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

/** El almacén de la pestaña, donde vive el descanso de la pantalla de preparar (`enDescanso` de `sin-resolver.ts`, #694). */
const almacenDeLaPestana = (): Storage | null => {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
};

/** Lo más que se espera la lectura del estado antes de decidir qué ofrecer al entrar o al abrir la herramienta. */
export const TOPE_DE_LA_LECTURA_MS = 5_000;
/** Lo menos que pasa entre dos lecturas que no se pidieron a propósito. */
export const ENTRE_LECTURAS_MS = 5_000;

/**
 * La sesión que el navegador no dejó guardar (el almacén lleno o bloqueado): vale para esta página, y la lectura y la tecla la usan
 * igual. Con una guardada, no hay ninguna acá: manda la del almacén, que otra pestaña también ve.
 */
let deEstaPagina: { red: RedDelIngreso; s: SesionPropia } | null = null;

/** La sesión de `red` que sirve ahora: la guardada, o la de esta página. `borrar` en false solo mira (`sesionPropia`). */
function laSesion(red: RedDelIngreso, ahora: number, borrar = true): SesionPropia | null {
  const guardada = sesionPropia(red, ahora, undefined, borrar);
  if (guardada) return guardada;
  const x = deEstaPagina;
  return x && x.red === red && x.s.vence - MARGEN_PARA_USARLA_MS > ahora ? x.s : null;
}

/**
 * Hay otra ventana abierta: la de entrar, Tu cuenta, una pantalla de la llave, el paso de la cuenta, la ventana de siempre o el
 * cupón. Lo que se ofrece al entrar o al abrir la herramienta no se abre encima: la tecla dice lo que falta.
 */
const hayOtraVentana = (): boolean => document.querySelector(".in-ventana, .modal-back, .cuenta-lista") !== null;

const conTope = <T>(p: Promise<T>, ms: number): Promise<T | undefined> => Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);

const aMomento = (a: Aparato): AparatoDelMomento => (a.enApp ? "app" : a.puedeSellar ? "sirve" : "sin-bloqueo");

let aparatoMirado: Aparato | null = null;
async function mirarElAparato(): Promise<AparatoDelMomento> {
  try {
    aparatoMirado ??= await revisarAparato();
    const a = aMomento(aparatoMirado);
    anotarDelMomento({ aparato: a, tipo: aparatoMirado.tipo === "compu" ? "compu" : "celular" });
    return a;
  } catch {
    return "sin-mirar";
  }
}

/** El botón de sellar y lo de la llave en la página, ya bajado. */
const llaveDelSello = (): Promise<typeof import("../ui/llave-sello")> => import("../ui/llave-sello");

/** El módulo de la llave y su contexto en esta página, o null si no se ofrece acá o no bajó. */
async function laLlaveDelArmado(): Promise<{ m: Awaited<ReturnType<typeof cargarLlave>>; ctx: NonNullable<ReturnType<Awaited<ReturnType<typeof cargarLlave>>["contextoDelArmado"]>> } | null> {
  try {
    const m = await cargarLlave();
    const ctx = m.contextoDelArmado();
    return ctx ? { m, ctx } : null;
  } catch {
    return null;
  }
}

/**
 * La sesión del servicio, también en el almacén de la pestaña que lee la llave (`src/llave/sesion.ts`), a nombre de quien está
 * adentro: así el estado, el regalo y Mis sorteos la usan sin pedir Google otra vez.
 */
async function sembrarLaSesionDeLaLlave(s: SesionPropia, red: RedDelIngreso): Promise<void> {
  const l = await laLlaveDelArmado();
  if (!l) return;
  l.m.guardarSesion(red, { sesion: s.sesion, vence: s.vence }, s.sujeto, l.m.cierreDeAhora(), undefined, clavePersona(s));
}

/** Un almacén de pestaña que vive lo que dura una lectura: la sesión de 30 días, sin depender del de la pestaña. */
function almacenDeLaLectura(): { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

/**
 * Lee con la página quieta los sorteos que quedan, si los del mes están para pedir y lo de antes de la persona (`adoptar.ts`). Si el
 * servicio dice que la sesión ya no vale, sale. Si no contesta, nada cambia.
 */
async function leerLoQueQueda(p: PuenteDelSitio, s: SesionPropia): Promise<void> {
  const red = p.red();
  const persona = clavePersona(s);
  // Sin una respuesta firme, la tecla no queda esperando: ofrece Probar de nuevo, y la línea dice qué pasó.
  const sinRespuesta = (): void => {
    if (p.persona() !== persona || enElMomento()) return;
    anotarDelMomento({ fallo: persona });
    p.repintar();
    const datos = { red, sesion: { label: "Tinkazo", address: persona }, retomando: false, llave: hayCuentaGuardada(red, almacen(), persona), ganadores: 1 };
    if (teclaDe(datos) === "reintentar") decirJuntoALaTecla("inNoLeimos", idioma());
  };
  const l = await laLlaveDelArmado();
  if (!l) return sinRespuesta();
  const ahora = Date.now();
  // La de la pestaña, que usan el regalo y Mis sorteos: si se perdió o no se pudo sembrar, se vuelve a sembrar.
  if (!l.m.sesionGuardada(red, ahora, undefined, undefined, persona)) l.m.guardarSesion(red, { sesion: s.sesion, vence: s.vence }, s.sujeto, l.m.cierreDeAhora(), undefined, persona);
  // La lectura va con la sesión de 30 días en un almacén propio: un almacén de la pestaña bloqueado o vacío no es que venció. Así,
  // pedir entrar de nuevo es solo lo que dice el servicio.
  const propio = almacenDeLaLectura();
  if (!l.m.guardarSesion(red, { sesion: s.sesion, vence: s.vence }, s.sujeto, l.m.cierreDeAhora(), propio, persona)) return sinRespuesta();
  const r = await l.m.estadoConSesion(l.ctx.cliente, red, ahora, undefined, propio, persona).catch(() => null);
  if (!r) return sinRespuesta();
  // Mientras se leía salió, o entró otra persona: esto ya no es de quien está adentro.
  if (p.persona() !== persona) return;
  // Mientras se leía empezó un sorteo: nada cambia ahora. La lista siguiente vuelve a leer.
  if (enElMomento()) return;
  if (r.tipo === "entrar") {
    // El servicio dijo que la sesión venció o se cortó en otro lado: se sale, con la página quieta.
    olvidarSesionPropia(red);
    deEstaPagina = null;
    l.m.olvidarSesion(red);
    olvidarLecturas();
    p.ponerSesion(null);
    // Nunca sin decir por qué: la línea junto a la tecla lo dice, también a quien usa un lector de pantalla.
    decirJuntoALaTecla("inSesionTermino", idioma());
    return;
  }
  if (r.tipo !== "estado") return sinRespuesta();
  const regalo = r.estado.regalo;
  // Lo de antes de quien ya tenía cuenta: su llave de este aparato, Ahora no y Mis sorteos vuelven a ser suyos.
  const adopto = adoptarLoDeAntes(red, persona, { cuentas: r.estado.antes?.cuentas ?? [], llaves: r.estado.llaves.map((x) => x.cuenta) }, almacen());
  // Y si hay otra cuenta de antes de su correo sin unir: Mis sorteos y Tu cuenta lo dicen, con un botón que la abre (`por-unir.ts`).
  const cambio = anotarPorUnir(red, persona, r.estado.antes?.porUnir === true, almacen()) || adopto;
  // La llave de este aparato quedó marcada perdida desde otro (#608): se olvida ya, con la página quieta, como hace la llave cuando el
  // servicio rechaza un sello por eso. Así la tecla dice Preparar antes del toque, y al abrir la herramienta se ofrece prepararlo otra
  // vez, como a quien no tiene llave. Nunca después de la huella, con la sala esperando.
  const perdida = olvidarLasPerdidas(red, persona, r.estado.llaves, almacen());
  // Y desde ahora se sabe qué es suyo: la tecla puede ofrecer preparar, y lo de otras personas deja de contar como suyo.
  anotarLeida(persona);
  anotarDelMomento({ quedan: r.estado.sorteos.quedan, delMes: regalo.estado === "disponible", leida: true, de: persona, fallo: null });
  // La línea de que la cuenta tardaba (o de que se estaba retomando, o de que no se pudo) ya no dice la verdad.
  sacarLaLinea("inRetomandoTarda");
  sacarLaLinea("inRetomandoLinea");
  sacarLaLinea("inNoLeimos");
  if (cambio) void import("../ui/history").then((h) => p.persona() === persona && h.renderHistory(persona)).catch(() => undefined);
  // Las cuentas de sellar de sus otros aparatos, para Mis sorteos.
  void llaveDelSello().then((ls) => ls.laLlave()?.refrescarMisCuentas()).catch(() => undefined);
  p.repintar();
  // Y la línea junto a la tecla dice por qué: este aparato ya no puede sellar. También si la cuenta ya se había olvidado en otra
  // pestaña o antes de recargar: lo dice la marca que deja olvidarla, hasta que el aparato quede preparado otra vez.
  if (perdida || (!perdidaDicha.has(persona) && llavePerdidaEnEsteAparato(red, persona, Date.now(), almacen()))) void decirLaPerdidaAlAbrir(p, red, persona);
}

/** A quiénes ya se les dijo en esta página que este aparato perdió su llave: se dice una vez, y no en cada lectura. */
const perdidaDicha = new Set<string>();

/**
 * La línea de la llave perdida, al abrir la herramienta: con la portada a la vista no se escribe ni se anuncia, porque ahí no hay tecla
 * de la que hablar. Si mientras tanto el aparato volvió a estar listo, empezó un sorteo o entró otra persona, no se dice.
 */
async function decirLaPerdidaAlAbrir(p: PuenteDelSitio, red: RedDelIngreso, persona: string): Promise<void> {
  await cuandoSeAbraLaHerramienta();
  if (p.persona() !== persona || enElMomento() || perdidaDicha.has(persona)) return;
  if (decirLaPerdida(red, persona)) p.repintar();
}

/**
 * La línea junto a la tecla de la llave perdida (#608), según lo que la tecla ofrece: si dice Preparar, que se puede preparar otra vez.
 * Si ofrece otra cosa (Ahora no vigente, o un aparato sin bloqueo de pantalla), solo que este aparato ya no sella, y la tecla dice lo
 * que sí se puede hacer. Nunca una línea que ofrece algo que la tecla no hace: la pintada de la tecla que sigue la ajusta (`tecla.ts`).
 * Si a este aparato le queda otra cuenta suya, sella con ella y no hay nada que decir. Devuelve si la dijo.
 */
function decirLaPerdida(red: RedDelIngreso, persona: string): boolean {
  if (hayCuentaGuardada(red, almacen(), persona)) return false;
  perdidaDicha.add(persona);
  const compu = tipoDelAparato() === "compu";
  const preparar = teclaDe({ red, sesion: { label: "Tinkazo", address: persona }, retomando: false, llave: false, ganadores: 1 }) === "preparar";
  decirJuntoALaTecla(preparar ? (compu ? "inPerdidaCompu" : "inPerdidaCelular") : compu ? "inPerdidaCompuSola" : "inPerdidaCelularSola", idioma());
  return true;
}

/** La lectura en curso, y cuándo empezó la última. */
let leyendo: Promise<void> | null = null;
let ultimaLectura = 0;

/**
 * Vuelve a leer lo que queda, con la página quieta: nunca durante un sorteo, nunca dos a la vez y, salvo `ya`, no más de una cada
 * 5 segundos. Solo con la sesión propia de quien está adentro. `otraVez`: lo pidió el toque de Probar de nuevo. Si la lectura en curso
 * tarda tanto que la tecla ya lo ofrece, se pide otra sin esperarla.
 */
export function releer(p: PuenteDelSitio, ya = false, otraVez = false): Promise<void> {
  // Solo mirar: una sesión vencida no se borra desde acá (el aviso del almacén sacaría a las otras pestañas en medio de un sorteo).
  const s = laSesion(p.red(), Date.now(), false);
  if (!s) salirSiVencio(p);
  if (!s || p.persona() !== clavePersona(s) || app.frozen || enElMomento()) return Promise.resolve();
  const persona = clavePersona(s);
  const fallo = estadoDe({ red: p.red(), sesion: { label: "Tinkazo", address: persona }, retomando: false, llave: false, ganadores: 1 }).fallo;
  if (leyendo && !(otraVez && fallo)) return leyendo;
  if (!ya && Date.now() - ultimaLectura < ENTRE_LECTURAS_MS) return Promise.resolve();
  ultimaLectura = Date.now();
  // Si la anterior no contestó, la tecla vuelve a Retomando mientras se lee otra vez.
  if (fallo) {
    anotarDelMomento({ fallo: null });
    p.repintar();
  }
  const lectura = leerLoQueQueda(p, s)
    .catch(() => undefined)
    .finally(() => {
      if (leyendo === lectura) leyendo = null;
    });
  leyendo = lectura;
  return lectura;
}

/**
 * La sesión propia de la página venció (o le queda menos que el margen para usarla) con la página abierta: nadie lo notaba y la tecla
 * seguía diciendo Sellar. Con la página quieta, la persona sale de esta página y la línea junto a la tecla dice por qué, así la tecla
 * pide entrar antes del toque. Nunca con una lista sellada ni en el momento del sorteo: la lista siguiente vuelve a mirar. La guardada
 * no se borra desde acá (el aviso del almacén sacaría a las otras pestañas en medio de un sorteo): cada una sale al quedar quieta.
 */
function salirSiVencio(p: PuenteDelSitio): void {
  if (!p.persona()?.startsWith("tk:") || app.frozen || enElMomento()) return;
  salir(true);
  p.ponerSesion(null);
  decirJuntoALaTecla("inSesionTermino", idioma());
}

let vigilando = false;
/** Lo que hace volver a leer, y la red caída para la tecla. Una vez por página. */
function vigilar(p: PuenteDelSitio): void {
  if (vigilando) return;
  vigilando = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void releer(p);
  });
  // Al volver a la tecla (también cuando se cierra una pantalla de la llave y el foco vuelve a ella).
  document.addEventListener("focusin", (ev) => {
    if ((ev.target as HTMLElement | null)?.id === "btn-freeze") void releer(p);
  });
  // La lista siguiente: el sorteo anterior ya terminó y la página está quieta. El aviso llega también mientras se escribe la lista:
  // con el freno de siempre.
  document.addEventListener("tinkazo:paso", () => void releer(p));
  // Un sello con la llave gasta un sorteo oficial: la tecla lo sabe enseguida, y la lectura siguiente dice el número de verdad. Seguir
  // sin sello también avisa que se selló, y no gasta nada.
  document.addEventListener("tinkazo:sellado", () => {
    if (app.frozen?.selladaConLlave) descontarUno(p);
  });
  // Sin red según el navegador: solo un aviso junto a la tecla, nunca en el momento del sorteo. La tecla no cambia y el toque intenta.
  const red = (): void => {
    const caida = typeof navigator !== "undefined" && navigator.onLine === false;
    anotarDelMomento({ redCaida: caida });
    if (enElMomento()) return;
    if (caida) {
      decirJuntoALaTecla("inSinRedLinea", idioma());
      avisoSinRed = true;
    } else if (avisoSinRed) {
      avisoSinRed = false;
      sacarLaLinea("inSinRedLinea");
    }
  };
  window.addEventListener("online", red);
  window.addEventListener("offline", red);
  anotarDelMomento({ redCaida: typeof navigator !== "undefined" && navigator.onLine === false });
}

/** La línea de junto a la tecla dice que no hay red: al volver, se saca (si sigue diciendo eso). */
let avisoSinRed = false;

/** Descuenta un sorteo de lo leído, si se sabía cuántos quedaban: nunca frena de más, y la lectura siguiente lo corrige. */
function descontarUno(p: PuenteDelSitio): void {
  const persona = p.persona();
  const e = persona ? estadoDe({ red: p.red(), sesion: { label: "Tinkazo", address: persona }, retomando: false, llave: true, ganadores: 1 }) : null;
  if (persona && e && e.quedan !== null) anotarDelMomento({ quedan: Math.max(0, e.quedan - 1), de: persona });
}

/**
 * Las salidas de una pantalla de la llave abierta desde el ingreso (al entrar, al abrir la herramienta o desde la tecla), sin un toque
 * de sellar de por medio. Toda salida vuelve a la tecla, que dice lo que sigue, y vuelve a leer lo que queda.
 * - Sellar la lista (Recibí tus sorteos, Probar de nuevo): si la tecla sella, es su mismo toque, con el desbloqueo en ese gesto. Si no,
 *   el foco va a la tecla.
 * - Ahora no, Sellar de otra forma o el cupón: la tecla se repinta (Ahora no queda anotado en el aparato y la tecla lo lee).
 * - Aparato listo, al entrar: la pantalla se cierra sola y la tecla lo dice. No hay lista que sellar todavía.
 *
 * `desde`: de dónde se abrió la pantalla. Desde la fila de Tu cuenta, Ahora no solo cierra, y el Listo también (no hay lista).
 * `alEntrar`: la pantalla se abrió al entrar o al abrir la herramienta, no con un toque de la tecla. Solo ahí, con el piloto, Sellar de
 * otra forma ofrece enseguida la ventana de seguir sin llave. Ahora no solo cierra, también ahí. Desde la tecla, que está junto a Sellar,
 * no se encadena ninguna ventana: la tecla dice Seguir sin llave, y su toque la abre.
 */
function accionesDeLaTecla(ls: typeof import("../ui/llave-sello"), p: PuenteDelSitio, desde: DesdeDondeSeToca = "tecla", alEntrar = false): AccionesDeLaPagina {
  const tecla = (): HTMLButtonElement | null => document.getElementById("btn-freeze") as HTMLButtonElement | null;
  const volver = (): void => {
    p.repintar();
    void releer(p, true);
  };
  return {
    ...ls.accionesSinLista(tecla()),
    sellar: () => {
      const b = tecla();
      if (b && !b.disabled && !b.dataset.momento) b.click();
      else {
        volver();
        b?.focus();
      }
    },
    // El cupón con la llave (#552), a nombre de la persona. Si el servicio no lo atiende ahora, lo dice junto a la tecla. Con el piloto y
    // al entrar, Sellar de otra forma ofrece enseguida la ventana de seguir sin llave, como Ahora no (#694): la de Google nunca cae en la
    // tecla.
    otraForma: (o) => {
      if (!o?.cupon) {
        volver();
        if (alEntrar && pilotoDeLaCuenta()) ofrecerElProveedor(p);
        return;
      }
      void import("../ui/llave-comprado")
        .then(async (m) => {
          const l = await m.loCompradoConLaLlave(tecla());
          if (l?.ofrece.cupon) await m.abrirCuponConLaLlave(l);
          else decirJuntoALaTecla("inCuponNoAhora", idioma());
        })
        .catch(() => decirJuntoALaTecla("inCuponNoAhora", idioma()))
        .finally(volver);
    },
    alQuedarListo: (sorteos) => {
      const persona = p.persona();
      if (persona && sorteos !== null) anotarDelMomento({ quedan: sorteos, de: persona });
      volver();
      decirJuntoALaTecla(tipoDelAparato() === "compu" ? "inCompuListo" : "inCelularListo", idioma());
      // Con la lista a medio escribir, el foco se queda donde está: la línea junto a la tecla ya lo dice, y un espacio no la aprieta.
      if (!seEstaArmandoLaLista()) tecla()?.focus();
    },
    // Con el piloto de la cuenta (#662): Ahora no cerró y la tecla vuelve a decir lo que sigue (Seguir sin llave). Es una salida limpia,
    // también al entrar: ninguna ventana se encadena. La otra forma de sellar la abre el toque de Seguir sin llave, que la dice antes con
    // su nombre (#694). Si la pantalla de guardar se escondió, lo dice junto a la tecla. Y el Listo ofrece sellar si la lista ya se puede
    // sellar, con lo que dice la tecla.
    alAhoraNo: () => volver(),
    // Desde Tu cuenta, Ahora no no anota nada (#694): la tecla sigue en Crear llave de acceso y su toque nunca abre otra ventana. Y no
    // hay lista de por medio: el Listo solo cierra, sin llevar a armar el sorteo.
    ...(desde === "tu-cuenta" ? { soloCerrarAlAhoraNo: true, sinLista: true } : {}),
    alEsconder: () => decirJuntoALaTecla("cuGuardando", idioma()),
    // Escondida y con la lista a medio armar, lo que la pantalla pide no la tapa: lo dice junto a la tecla, y Crear llave de acceso
    // la vuelve a mostrar.
    seEstaArmando: seEstaArmandoLaLista,
    alFalloEscondida: () => decirJuntoALaTecla("cuFaltaUnPaso", idioma()),
    // Con la pantalla escondida y Sellar tocado, lo que llegue espera a que pase el sorteo.
    enElMomento,
    cuandoEsteQuieta,
    textoDeSellar: () => {
      p.repintar();
      const b = tecla();
      const lista = fotoDeLaLista().trim() !== "";
      return b && lista && !b.disabled && !b.dataset.momento && b.getAttribute("aria-disabled") !== "true" && b.dataset.llave !== "revisando" ? b.textContent?.trim() || null : null;
    },
  };
}

/**
 * Las de la pantalla de preparar abierta al entrar: como las de la tecla, y Ahora no (o Sellar de otra forma) ofrece enseguida la
 * cuenta para sellar de otra forma, con su propio botón. Es lo de una sola vez, y va al entrar, no al tocar Sellar.
 */
function accionesAlEntrar(ls: typeof import("../ui/llave-sello"), p: PuenteDelSitio): AccionesDeLaPagina {
  const deLaTecla = accionesDeLaTecla(ls, p, "tecla", true);
  return {
    ...deLaTecla,
    otraForma: (o) => {
      deLaTecla.otraForma(o);
      // Con el piloto ya la ofreció `accionesDeLaTecla`, que sabe que es al entrar.
      if (!o?.cupon && !pilotoDeLaCuenta()) ofrecerElProveedor(p);
    },
    // Con el piloto de la cuenta (#662), Ahora no solo cierra (`accionesDeLaTecla`): la tecla Seguir sin llave es la puerta.
  };
}

/**
 * El cupón que llegó en el enlace (`cupon-enlace.ts`) y quedó guardado en la pestaña: con la sesión propia se usa con la llave, ya
 * escrito, al entrar o al abrir la herramienta. Es lo de una sola vez: nunca en el momento del sorteo ni encima de otra ventana. Si el
 * servicio no atiende el cupón ahora, lo dice junto a la tecla y el cupón queda guardado. Devuelve si se abrió, cuando se cierra.
 */
async function ofrecerElCupon(p: PuenteDelSitio, persona: string): Promise<boolean> {
  const aTiempo = (): boolean => p.persona() === persona && !enElMomento() && !hayOtraVentana();
  if (cuponGuardado() === null || !aTiempo()) return false;
  try {
    const m = await import("../ui/llave-comprado");
    const l = await m.loCompradoConLaLlave(document.getElementById("btn-freeze"));
    if (!aTiempo()) return false;
    if (!l?.ofrece.cupon) {
      decirJuntoALaTecla("inCuponNoAhora", idioma());
      return false;
    }
    await m.abrirCuponConLaLlave(l);
    void releer(p, true);
    return true;
  } catch {
    if (aTiempo()) decirJuntoALaTecla("inCuponNoAhora", idioma());
    return false;
  }
}

/**
 * La cuenta para sellar de otra forma, ofrecida al entrar en su propia ventana: nunca en el momento del sorteo ni encima de otra.
 * `conPreparar` (#694): si este aparato puede guardar la llave, la principal de esa ventana es prepararlo, también después de un Ahora
 * no de antes. La ventana que sigue ahí mismo a un Ahora no, o a un fallo de preparar, no lo repite. El toque de la tecla, que la
 * persona da después, sí lo ofrece siempre.
 */
function ofrecerElProveedor(p: PuenteDelSitio, conPreparar = false): boolean {
  if (enElMomento() || hayOtraVentana()) return false;
  abrirLaVentana(p, "proveedor", undefined, { conPreparar });
  return document.querySelector(".in-ventana") !== null;
}

/** El toque de Elegir tu cuenta para sellar está esperando la lectura de la cuenta: otro toque no abre dos ventanas. */
let esperandoLaLectura = false;

/**
 * El toque de Elegir tu cuenta para sellar (#694): su ventana, que dice antes con qué cuenta se sigue. Nunca un toque mudo: si otra cosa
 * a la vista no la deja abrir (la lista de cuentas, otro aviso), abre la cuenta del proveedor como antes. Con una ventana de entrar ya a
 * la vista no abre nada encima. Si la cuenta todavía se está leyendo, la espera primero (`leerYOfrecer`). En el momento del sorteo, nada.
 * Con la lista de una campaña, sin `conPreparar`: la llave no sella esas listas, y preparar este aparato dejaría a la persona en la
 * misma tecla.
 */
function tocarElProveedor(p: PuenteDelSitio, conPreparar: boolean): void {
  if (enElMomento() || esperandoLaLectura) return;
  if (conPreparar && faltaLeerParaPreparar(p) && !hayOtraVentana()) return void leerYOfrecer(p);
  if (ofrecerElProveedor(p, conPreparar) || document.querySelector(".in-ventana")) return;
  p.entrarConElProveedor();
}

/**
 * Este aparato puede guardar la llave, pero la cuenta todavía se está leyendo: hasta entonces no se sabe si ya tiene una llave de una
 * cuenta de antes, y no se ofrece preparar otra. Si la lectura ya falló no se espera más: sin el servicio tampoco se podría preparar.
 */
function faltaLeerParaPreparar(p: PuenteDelSitio): boolean {
  const e = estadoDe({ red: p.red(), sesion: { label: "Tinkazo", address: p.persona() ?? "" }, retomando: false, llave: false, ganadores: 1 });
  return e.leida === false && !e.fallo && (e.aparato === "sirve" || e.aparato === "sin-mirar");
}

/**
 * El toque de Elegir tu cuenta para sellar con la cuenta todavía sin leer (#694): la espera un momento y lo dice junto a la tecla, para que
 * la ventana traiga Preparar y no solo la cuenta del proveedor. Si no contesta a tiempo, la ventana se abre igual, sin Preparar. Si la
 * lectura reconoció la llave de este aparato, no hay otra forma que elegir: la tecla ya sella, y la línea lo dice.
 */
async function leerYOfrecer(p: PuenteDelSitio): Promise<void> {
  const red = p.red();
  const persona = p.persona();
  esperandoLaLectura = true;
  decirJuntoALaTecla("inRetomandoLinea", idioma());
  try {
    await conTope(releer(p, true), LECTURA_LENTA_MS);
  } finally {
    esperandoLaLectura = false;
    sacarLaLinea("inRetomandoLinea");
  }
  if (persona === null || p.persona() !== persona || enElMomento()) return;
  if (hayCuentaGuardada(red, almacen(), persona)) {
    if (teclaDe({ red, sesion: { label: "Tinkazo", address: persona }, retomando: false, llave: true, ganadores: 1 }) === null) decirJuntoALaTecla(tipoDelAparato() === "compu" ? "inCompuListo" : "inCelularListo", idioma());
    return;
  }
  ofrecerElProveedor(p, true);
}

type LlaveDelSello = typeof import("../ui/llave-sello");
type LlaveDeLaPagina = NonNullable<ReturnType<LlaveDelSello["laLlave"]>>;

/**
 * Lo de la llave para un toque de la tecla (Preparar, Recibir, Sumar): se baja si falta, y si no llega, el toque no queda mudo. La línea
 * junto a la tecla dice que no se pudo, y el toque siguiente lo vuelve a bajar.
 */
async function conLaLlave(f: (ls: LlaveDelSello, lp: LlaveDeLaPagina) => void | Promise<void>): Promise<void> {
  let par: [LlaveDelSello, LlaveDeLaPagina] | null = null;
  try {
    const [ls] = await Promise.all([llaveDelSello(), cargarLlave()]);
    const lp = ls.laLlave();
    if (lp) par = [ls, lp];
  } catch {
    par = null;
  }
  if (!par) {
    decirJuntoALaTecla("inNoAbrio", idioma());
    avisarError("SITIO-04", "entrar", undefined, "#llave-espera");
    return;
  }
  await f(...par);
}

/** Ya se están pidiendo los sorteos del mes: otro toque no los pide otra vez. */
let recibiendo = false;

/**
 * Recibir mis sorteos del mes: la tecla espera (y lo dice) mientras se piden, y después la línea junto a ella dice cómo salió. Si
 * llegaron, la tecla vuelve a Sellar. Un toque mientras se piden no pide otra vez.
 */
function recibirDelMes(p: PuenteDelSitio): void {
  if (recibiendo) return;
  recibiendo = true;
  const tecla = document.getElementById("btn-freeze");
  tecla?.setAttribute("aria-busy", "true");
  decirJuntoALaTecla("inRecibiendo", idioma());
  void conLaLlave(async (_ls, lp) => {
    const recibo = await lp.recibirRegalo().catch(() => "error" as const);
    await releer(p, true);
    const clave: ClaveDelIngreso = recibo === "dado" || recibo.endsWith("-con-sorteos") ? "inRegaloListo" : recibo === "ya" ? "inRegaloYa" : recibo === "lleno" ? "inRegaloLleno" : "inRegaloNoSalio";
    decirJuntoALaTecla(clave, idioma());
    // No se supo: con su código, como en la pantalla de la llave.
    if (clave === "inRegaloNoSalio") avisarError("LLAVE-08", "cuenta", undefined, "#llave-espera");
  }).finally(() => {
    recibiendo = false;
    tecla?.removeAttribute("aria-busy");
    p.repintar();
  });
}

/** Las acciones de la tecla cuando dice otra cosa que Sellar (`tecla.ts`). */
function ponerLasAcciones(p: PuenteDelSitio): void {
  ponerAcciones({
    "abrir-entrar": () => abrirLaVentana(p, "entrar"),
    "abrir-navegador": () => abrirLaVentana(p, "app"),
    // Nunca en el momento del sorteo, tampoco desde Tu cuenta abierta antes (#694): se mira al tocar y otra vez cuando bajó la llave.
    "abrir-preparar": (desde) => void (enElMomento() ? undefined : conLaLlave((ls, lp) => (enElMomento() ? undefined : lp.abrirAparato(accionesDeLaTecla(ls, p, desde))))),
    "abrir-proveedor": () => p.entrarConElProveedor(),
    // El toque de Elegir tu cuenta para sellar (con el piloto, Seguir sin llave): su ventana, que dice antes con qué cuenta se sigue y
    // deja preparar este aparato (#694).
    "ofrecer-proveedor": () => tocarElProveedor(p, true),
    "ofrecer-campana": () => tocarElProveedor(p, false),
    // La cuenta de siempre de quien ya tenía cuenta pudo ser de Google o de correo: se abre la ventana de siempre, con todas sus formas.
    "abrir-de-siempre": () => p.otrasFormas(),
    "recibir-del-mes": () => recibirDelMes(p),
    "abrir-sumar": () => void conLaLlave((ls, lp) => lp.mostrarFallo("F8", accionesDeLaTecla(ls, p))),
    releer: () => void releer(p, true, true),
  });
}

/** Ahora no a renovar la sesión: hasta cuándo vale la sesión que no se quiso renovar, y cuándo se dijo. */
export const CLAVE_DE_RENOVAR_SALTADO = "tinkazo.ingreso.renovar-saltado";
const UN_DIA_MS = 24 * 60 * 60 * 1000;

function anotarRenovarSaltado(s: SesionPropia): void {
  try {
    almacen()?.setItem(CLAVE_DE_RENOVAR_SALTADO, JSON.stringify({ vence: s.vence, desde: Date.now() }));
  } catch {
    /* sin almacén: se vuelve a ofrecer en la próxima visita */
  }
}

/** Si ya se dijo Ahora no a renovar esta misma sesión hace menos de un día. */
function renovarSaltado(s: SesionPropia, ahora: number): boolean {
  try {
    const x: unknown = JSON.parse(almacen()?.getItem(CLAVE_DE_RENOVAR_SALTADO) ?? "null");
    if (typeof x !== "object" || x === null) return false;
    const { vence, desde } = x as Record<string, unknown>;
    return vence === s.vence && typeof desde === "number" && desde <= ahora && ahora - desde < UN_DIA_MS;
  } catch {
    return false;
  }
}

/**
 * Espera a que la página esté quieta: si hay un sorteo en curso (desde el toque de Sellar hasta que se arma la lista siguiente), a
 * la lista siguiente. Un sello que no salió no arma otra lista: su final (`AVISO_QUIETA`) también hace mirar otra vez. El momento del
 * sorteo no se interrumpe.
 */
function cuandoEsteQuieta(): Promise<void> {
  return new Promise((listo) => {
    const mirar = (): void => {
      document.removeEventListener("tinkazo:paso", mirar);
      document.removeEventListener(AVISO_QUIETA, mirar);
      if (!enElMomento()) return listo();
      document.addEventListener("tinkazo:paso", mirar);
      document.addEventListener(AVISO_QUIETA, mirar);
    };
    mirar();
  });
}

/**
 * Espera a que la herramienta esté a la vista. La sesión se retoma en cada carga, también con la portada: lo que se ofrece al abrir la
 * herramienta no sale encima de la portada, sale cuando la persona la abre.
 */
function cuandoSeAbraLaHerramienta(): Promise<void> {
  const cuerpo = document.body;
  if (cuerpo.dataset.vista === "app") return Promise.resolve();
  return new Promise((listo) => {
    const mirada = new MutationObserver(() => {
      if (cuerpo.dataset.vista !== "app") return;
      mirada.disconnect();
      listo();
    });
    mirada.observe(cuerpo, { attributes: true, attributeFilter: ["data-vista"] });
  });
}

/**
 * Si este aparato no tiene ninguna cuenta de sellar guardada, de nadie, ni una creación a medias. Entonces no hay ninguna llave de una
 * cuenta de antes que reconocer, y preparar el aparato no espera la lectura del estado.
 */
function sinCuentasEnElAparato(red: RedDelIngreso): boolean {
  try {
    // Una creación a medias (de otra cuenta de antes, que se empezó y no terminó) también es algo que reconocer: espera al estado.
    if (almacen()?.getItem(`tinkazo.llave.${red}.creacion`) != null) return false;
    const lista: unknown = JSON.parse(almacen()?.getItem(claveDeLasCuentas(red)) ?? "[]");
    return Array.isArray(lista) && lista.length === 0;
  } catch {
    return false;
  }
}

/** Saca la línea de junto a la tecla si todavía dice eso. */
const sacarLaLinea = (clave: ClaveDelIngreso): void => sacarDeJuntoALaTecla(clave, idioma());

/** Cuánto se espera la primera lectura de quien acaba de entrar antes de decir que tarda. */
export const LECTURA_LENTA_MS = 3_000;

/**
 * Si la primera lectura de quien entró tarda (datos móviles flojos), la tecla no queda en Retomando sin nada que hacer: pasa a Probar de
 * nuevo, cuyo toque pide otra lectura sin esperar a la que tarda, y la línea junto a ella dice que también puede ir armando la lista.
 * Si la lectura contesta, la tecla dice lo que corresponde y la línea se va. Devuelve cómo soltar el reloj.
 */
function avisarSiTarda(p: PuenteDelSitio, persona: string): () => void {
  const reloj = setTimeout(() => {
    if (p.persona() !== persona || enElMomento()) return;
    if (estadoDe({ red: p.red(), sesion: { label: "Tinkazo", address: persona }, retomando: false, llave: false, ganadores: 1 }).leida !== false) return;
    anotarDelMomento({ fallo: persona });
    p.repintar();
    decirJuntoALaTecla("inRetomandoTarda", idioma());
  }, LECTURA_LENTA_MS);
  return () => clearTimeout(reloj);
}

/**
 * Lo que sigue a una sesión nueva o retomada: la llave, el aparato, lo que queda y lo que se ofrece. Con `sinOfrecer`, lo que se ofrece
 * al abrir la herramienta no se ofrece: es la vuelta a la sesión propia después de pagar un premio, no una apertura.
 */
async function despuesDeEntrar(p: PuenteDelSitio, s: SesionPropia, recien: boolean, lista = "", sinOfrecer = false): Promise<void> {
  const red = p.red();
  ponerLasAcciones(p);
  vigilar(p);
  await sembrarLaSesionDeLaLlave(s, red);
  const aparato = await mirarElAparato();
  const persona = clavePersona(s);
  // Sin ninguna cuenta de sellar en este aparato no hay nada de antes que reconocer: la tecla y Preparar no esperan al estado, que se
  // lee de fondo. Así, al volver de Google, Preparar sale enseguida también con datos móviles flojos.
  const nadaQueReconocer = sinCuentasEnElAparato(red);
  if (nadaQueReconocer && p.persona() === persona) {
    anotarDelMomento({ sinAntes: true, de: persona });
    p.repintar();
    void releer(p, true);
  }
  // Antes de decidir qué ofrecer, lo de antes de quien ya tenía cuenta: con tope. Sin una respuesta firme no se ofrece preparar. Si
  // tarda, la línea junto a la tecla lo dice.
  else {
    const soltar = avisarSiTarda(p, persona);
    await conTope(releer(p, true), TOPE_DE_LA_LECTURA_MS);
    soltar();
  }
  // Nada de esto cae en el momento del sorteo: si ya tocó Sellar, espera a que se arme la lista siguiente.
  await cuandoEsteQuieta();
  // Si la lectura no pudo correr (empezó un sorteo) o no contestó a tiempo, una vez más, con tope. Mientras se esperaba pudo empezar
  // un sorteo: se vuelve a esperar a la página quieta antes de abrir nada.
  if (!nadaQueReconocer && estadoDe({ red, sesion: { label: "Tinkazo", address: persona }, retomando: false, llave: false, ganadores: 1 }).leida === false) {
    await conTope(releer(p, true), TOPE_DE_LA_LECTURA_MS);
    await cuandoEsteQuieta();
  }
  // Salió o entró otra persona mientras se esperaba, u otra ventana de entrar está abierta: no se le ofrece nada.
  if (p.persona() !== persona || hayOtraVentana()) return;
  const ahora = Date.now();
  // Con el piloto de la cuenta (#662), el Ahora no a la llave vale hasta mañana (`ahoraNoALaLlave`).
  const ahoraNo = ahoraNoALaLlave(red, ahora, persona, almacen());
  const llave = hayCuentaGuardada(red, almacen(), persona);
  const leida = estadoDe({ red, sesion: { label: "Tinkazo", address: persona }, retomando: false, llave, ganadores: 1 }).leida !== false;
  p.repintar();
  if (recien) {
    // Si mientras se leía su cuenta se puso a escribir la lista, nada se abre encima: la tecla dice lo que falta.
    if (seTocoLaListaDesde(lista)) return;
    const paso = pasoDespuesDeGoogle({ llave, aparato });
    // Llegó con un cupón en el enlace: se usa primero, y después lo del aparato, si nada cambió mientras tanto. Ofrecerlo espera al
    // servicio aunque al final no se abra: lo que sigue vuelve a mirar siempre.
    if (paso !== "navegador") await ofrecerElCupon(p, persona);
    if (p.persona() !== persona || enElMomento() || hayOtraVentana() || seTocoLaListaDesde(lista)) return;
    if (paso === "navegador") abrirLaVentana(p, "app");
    // Un aparato sin bloqueo, o quien ya eligió Ahora no: la cuenta del proveedor no se abre sola (el navegador la bloquearía sin un
    // toque). Se ofrece ahora, al entrar, en su ventana y con su botón. Si dice Ahora no, la tecla dice Dejá tu cuenta lista.
    else if (paso === "proveedor" || (paso === "preparar" && ahoraNo)) ofrecerElProveedor(p, true);
    else if (paso === "preparar" && leida) {
      const ls = await llaveDelSello().catch(() => null);
      const lp = ls?.laLlave();
      // Preparar crea con la sesión recién hecha mientras el servicio la acepta. Pasado eso, la pantalla pide Google otra vez y dice por qué.
      if (ls && lp?.prepararConSesion && p.persona() === persona && !enElMomento() && !hayOtraVentana() && !seTocoLaListaDesde(lista)) lp.prepararConSesion(accionesAlEntrar(ls, p), { sesion: s.sesion, sujeto: s.sujeto, nombre: s.nombre || null, sirveHasta: hastaCuandoCreaConLaSesion(s) });
    }
    return;
  }
  if (sinOfrecer) return;
  await ofrecerAlAbrir(p, persona);
}

/**
 * Al abrir la herramienta: la sesión que vence pronto se renueva, y si no, preparar el aparato si falta. Con la portada a la vista,
 * espera a que se abra la herramienta. Nada de eso tapa la lista que se está armando ni cae en el momento del sorteo: la tecla ya dice
 * lo que falta, y renovar vuelve a ofrecerse la próxima vez que se abra la herramienta. En el navegador de una app no se ofrece
 * renovar: ahí Google no deja entrar, y la ventana sería la de cómo salir, en cada carga.
 */
async function ofrecerAlAbrir(p: PuenteDelSitio, persona: string): Promise<void> {
  await cuandoSeAbraLaHerramienta();
  await cuandoEsteQuieta();
  const red = p.red();
  const ahora = Date.now();
  const s = laSesion(red, ahora, false);
  if (!s || clavePersona(s) !== persona || p.persona() !== persona || hayOtraVentana() || seEstaArmandoLaLista()) return;
  // Llegó con un cupón en el enlace: se usa primero, y después lo de siempre, si nada cambió mientras tanto (también si no se abrió:
  // ofrecerlo espera al servicio).
  await ofrecerElCupon(p, persona);
  if (p.persona() !== persona || enElMomento() || hayOtraVentana() || seEstaArmandoLaLista()) return;
  if (porVencer(s, ahora) && !renovarSaltado(s, ahora)) {
    // Si mientras baja lo de la llave la persona empieza a armar la lista, renovar no se abre encima: vuelve a ofrecerse la próxima vez.
    if (!p.enApp()) abrirLaVentana(p, "renovar", () => p.persona() === persona && !seEstaArmandoLaLista());
    return;
  }
  const llave = hayCuentaGuardada(red, almacen(), persona);
  const oferta = ofertaAlAbrir(estadoDe({ red, sesion: { label: "Tinkazo", address: persona }, retomando: false, llave, ganadores: 1 }));
  // Este aparato perdió su llave: la línea junto a la tecla ya dice por qué y la tecla ofrece prepararlo. La pantalla no se abre sola
  // encima de esa línea, donde no diría el motivo.
  if (oferta === "preparar" && (perdidaDicha.has(persona) || llavePerdidaEnEsteAparato(red, persona, ahora, almacen()))) return;
  // Canceló el aviso del sistema y tocó Ahora no en esta pestaña: la tecla lo sigue ofreciendo, y la pantalla no se abre sola (#694).
  if (oferta === "preparar" && enDescanso(red, persona, almacenDeLaPestana())) return;
  // Con el piloto de la cuenta (#662), la oferta vuelve una vez por día: si hoy dijo Ahora no, no.
  if (oferta === "preparar" && !(pilotoDeLaCuenta() && ahoraNoDeHoy(red, persona, ahora, almacen()))) {
    const ls = await llaveDelSello().catch(() => null);
    if (p.persona() === persona && !enElMomento() && !seEstaArmandoLaLista() && !hayOtraVentana()) ls?.laLlave()?.abrirAparato(accionesDeLaTecla(ls, p, "tecla", true));
  }
}

/**
 * Una entrada que salió bien: se guarda la sesión, la página la toma y sigue lo de una sola vez. `renovando`: la sesión que se
 * renueva. Una entrada de otra cuenta no la reemplaza (la ventana ya no la deja pasar). Renovar no es entrar: la cabecera no lo
 * nota y lo que sigue es lo de abrir la herramienta, que respeta Ahora no.
 */
function alEntrar(p: PuenteDelSitio, e: Entrada, renovando: SesionPropia | null = null): void {
  if (renovando && e.sujeto !== renovando.sujeto) return;
  const ahora = Date.now();
  const s: SesionPropia = { sesion: e.sesion, vence: e.vence, sujeto: e.sujeto, google: ahora, acepto: ahora, nombre: e.perfil.nombre, foto: e.perfil.foto, correo: e.perfil.correo };
  // Si el navegador no deja guardar, vale para esta página.
  deEstaPagina = guardarSesionPropia(p.red(), s) ? null : { red: p.red(), s };
  // Entró con el Google de Tinkazo: lo que eligió antes de seguir por el proveedor ya no manda al cargar.
  olvidarPorElProveedor(p.red());
  // En el piloto, la marca vale lo mismo que la sesión que se acaba de abrir: la sesión no queda guardada sin uso cuando la marca vence.
  renovarLaMarcaDelPiloto();
  // Siguió con la línea de los términos y la de que el sorteo cuenta a la vista: quedan aceptados y no se preguntan al sellar.
  p.anotarTerminos();
  if (renovando) {
    p.ponerSesion(s);
    void despuesDeEntrar(p, s, false);
    return;
  }
  marcarPrimerOficial();
  // Lo que se leyó de quien estaba antes no es de esta persona. Lo de antes que este navegador ya sabía de ella, sí.
  if (p.persona() !== clavePersona(s)) olvidarLecturas();
  recordarLoDeAntes(p.red(), clavePersona(s), almacen());
  // Lo que dice la lista al entrar: si mientras se lee su cuenta la persona la cambia, nada se le abre encima.
  const lista = fotoDeLaLista();
  p.ponerSesion(s, true);
  void despuesDeEntrar(p, s, true, lista);
}

/**
 * El correo de la ventana de entrar, con el piloto: la línea de que el sorteo queda guardado y cualquiera lo comprueba estaba a la vista,
 * así que entrar con el correo queda aceptado como al seguir con Google (lo mismo que Más formas).
 */
function conElPrimerOficial(c: CorreoDeLaVentana): CorreoDeLaVentana {
  return {
    mandar: (correo) => c.mandar(correo),
    // Recién cuando entró: un código mal escrito no deja nada aceptado.
    entrar: async (codigo, cerrar, fondo) => {
      await c.entrar(codigo, cerrar, fondo);
      marcarPrimerOficial();
    },
    ...(c.alIntentar ? { alIntentar: c.alIntentar } : {}),
    ...(c.alFallar ? { alFallar: c.alFallar } : {}),
  };
}

/** Lo del piloto no pudo bajar: esta vez la ventana de entrar se abre como siempre, sin volver a esperarlo. */
let sinEsperarAlPiloto = false;

/** Lo de la llave para la ventana de renovar, o lo del piloto para la de entrar, está bajando: un toque de entrar no abre otra. */
let abriendo = false;

/** Cuántas ventanas pidió la persona con un toque: si pidió una mientras bajaba lo de renovar, renovar le deja el lugar. */
let pedidas = 0;

/** Cómo cerrar la ventana de entrar abierta, si hay una. */
let cerrarLaDeEntrar: (() => void) | null = null;

/**
 * Cierra la ventana de entrar, si quedó abierta: entró alguien sin pasar por ella (otra pestaña, una retoma que llegó tarde o la cuenta
 * del proveedor). Ahí ya no tiene nada que hacer, y entrar con otra cuenta en ella cambiaría la sesión sin que la persona lo note.
 */
export function cerrarLaVentanaDeEntrar(): void {
  const cerrar = cerrarLaDeEntrar;
  cerrarLaDeEntrar = null;
  cerrar?.();
}

/**
 * Lo más que se espera lo de la llave. La ventana de entrar se abre en el acto, con Un momento, y el botón de Google se monta cuando
 * llega. Si no llegó a tiempo (datos móviles flojos), la ventana dice No pudimos entrar y deja Más formas.
 */
export const TOPE_DE_LA_VENTANA_MS = 8_000;

/** Lo más que una ventana espera lo del piloto (#662): pasado, se abre la de siempre, y el toque nunca queda sin respuesta. */
export const TOPE_DEL_PILOTO_MS = 3_000;

/**
 * Abre la ventana de entrar (o la de renovar, la de la app o la del proveedor).
 * - Entrar la pide un toque: se abre en el acto, con lo de la llave por llegar. Nadie toca un botón que no hace nada. Con el piloto y lo
 *   suyo todavía bajando, en el acto se abre Un momento… (`espera-del-piloto.ts`), que la ventana reemplaza al llegar.
 * - La de la app y la del proveedor no usan lo de la llave: se abren sin esperarlo.
 * - Renovar no la pidió un toque y usa lo de la llave: se espera, con tope, y antes de abrir se vuelve a mirar que siga la misma
 *   persona, que no haya empezado un sorteo ni otra ventana, y `aTiempo` (que no esté armando la lista).
 * - La del proveedor se abre también mientras baja lo de renovar: ese toque no queda mudo, y renovar se ofrece la próxima vez.
 */
export function abrirLaVentana(p: PuenteDelSitio, modo: ModoDeLaVentana = "entrar", aTiempo: () => boolean = () => true, extra: { conPreparar?: boolean } = {}): void {
  // Con alguien ya adentro, entrar no tiene nada que abrir: la retoma de su sesión llegó antes que la ventana. Renovar y la de la app
  // no las pidió un toque de entrar: nunca en el momento del sorteo.
  if ((abriendo && modo !== "proveedor") || document.querySelector(".in-ventana") || (modo === "entrar" && p.persona() !== null) || (modo !== "entrar" && enElMomento())) return;
  const real: ModoDeLaVentana = modo !== "app" && p.enApp() ? "app" : modo;
  // Con el piloto, la de entrar es la suya, que baja aparte: si todavía no llegó, la ventana se abre cuando llega (o como siempre, si no
  // pudo bajar o no contestó a tiempo). Lo pide un toque de entrar, nunca el de Sellar. La de la otra forma de sellar no lo espera: dice
  // siempre con qué cuenta se sigue, con sus palabras de siempre si las del piloto no llegaron.
  if ((real === "entrar" || real === "app") && pilotoDeLaCuenta() && !piezasDelPiloto() && !sinEsperarAlPiloto) {
    abriendo = true;
    // Mientras tanto, el toque tiene respuesta: Un momento…, en su ventana. Si la persona la cierra, no se abre nada después.
    const espera = abrirVentanaDeEspera(() => {
      abriendo = false;
    });
    const seguir = (bajo: boolean): void =>
      espera.seguir(() => {
        abriendo = false;
        sinEsperarAlPiloto = !bajo;
        abrirLaVentana(p, modo, aTiempo, extra);
        sinEsperarAlPiloto = false;
      });
    void conTope(bajarElPiloto(), TOPE_DEL_PILOTO_MS).then(
      (m) => seguir(m !== undefined),
      () => seguir(false),
    );
    return;
  }
  const llaveDeLaVentana = (): Promise<LlaveParaLaVentana | null> =>
    conTope(laLlaveDelArmado(), TOPE_DE_LA_VENTANA_MS).then((l) => (l ? { montarIngreso: l.m.montarIngreso, cliente: l.ctx.cliente, clienteDeGoogle: l.ctx.clienteDeGoogle, red: p.red() } : null));
  const abrir = (llave: LlaveParaLaVentana | null | Promise<LlaveParaLaVentana | null>, s: SesionPropia | null): void => {
    // Seguir en Prueba, con el piloto: solo desde Oficial y si se puede cambiar de modo ahora. Cierra esta ventana antes de cambiar.
    let cerrarEsta: (() => void) | null = null;
    const aPrueba = (): { alPrueba?: () => void } =>
      p.red() === "mainnet" && puedeCambiarDeModo()
        ? {
            alPrueba: () => {
              cerrarEsta?.();
              void pasarAModo("testnet");
            },
          }
        : {};
    // El correo es del proveedor: solo donde está su llave (`hayCorreo`), como en la ventana de siempre.
    const elCorreo = (): { correo?: CorreoDeLaVentana } => (p.correo && p.hayCorreo?.() !== false ? { correo: conElPrimerOficial(p.correo) } : {});
    const v = abrirVentanaDeEntrar({
      modo: real,
      llave,
      // Si lo de la llave no llegó a tiempo, Probar de nuevo lo vuelve a pedir, con el mismo tope.
      otraVezLaLlave: llaveDeLaVentana,
      alEntrar: (e) => alEntrar(p, e, s),
      // Renovar es con la misma cuenta: el correo, si se sabe, y siempre el resumen.
      ...(s ? { sujetoDeLaSesion: s.sujeto, ...(s.correo ? { correoDeLaSesion: () => s.correo } : {}) } : {}),
      // Más formas desde la ventana de entrar: la línea de que el sorteo queda guardado y cualquiera lo comprueba estaba a la vista.
      // Queda aceptado como al seguir con Google, y Este sorteo cuenta no se pregunta al sellar con la cuenta que elija.
      // Si la línea no estaba a la vista (Google no cargó), no se marca nada: la ventana de siempre pinta su línea de los términos.
      otrasFormas: (terminosALaVista = true) => {
        const vistos = real === "entrar" && terminosALaVista;
        if (vistos) marcarPrimerOficial();
        p.otrasFormas(vistos);
      },
      oscuro: () => p.oscuro(),
      // Dentro de una app el correo sí anda: va a la vista, enseguida de Abrir en el navegador.
      ...(real === "app" && p.hayCorreo?.() === true ? { conCorreo: true } : {}),
      // Ahora no a renovar no se vuelve a ofrecer por esa misma sesión hasta mañana.
      ...(real === "renovar" ? { alSaltear: () => void (s && anotarRenovarSaltado(s)) } : {}),
      // La cuenta para sellar de otra forma, con el gesto de su botón.
      ...(real === "proveedor" ? { alProveedor: () => p.entrarConElProveedor() } : {}),
      // Con el piloto de la cuenta (#662): Entrá con Google, el correo en la misma ventana y, si Google no carga, Seguir en Prueba.
      ...(real === "entrar" && pilotoDeLaCuenta() ? { piloto: true, ...aPrueba(), ...elCorreo() } : {}),
      // Dentro de una app, con el piloto: Entrar con mi correo y Tengo una billetera en lugar de Más formas de entrar.
      ...(real === "app" && pilotoDeLaCuenta() ? { piloto: true, ...elCorreo() } : {}),
      // Y, en un aparato que puede guardar la llave, prepararlo (#694): Ahora no tiene vuelta.
      ...(real === "proveedor" && extra.conPreparar ? prepararEnLaVentana(p) : {}),
    });
    cerrarEsta = v.cerrar;
    if (real === "entrar") cerrarLaDeEntrar = v.cerrar;
  };
  if (real !== "renovar") {
    pedidas++;
    abrir(real === "entrar" ? llaveDeLaVentana() : null, null);
    return;
  }
  abriendo = true;
  const antes = pedidas;
  void llaveDeLaVentana()
    .then((llave) => {
      // Mientras bajaba lo de la llave: salió, entró otra persona, empezó un sorteo, se abrió otra ventana o empezó a armar la lista.
      const s = laSesion(p.red(), Date.now());
      if (!s || pedidas !== antes || p.persona() !== clavePersona(s) || enElMomento() || document.querySelector(".in-ventana, .modal-back, .cuenta-lista") || !aTiempo()) return;
      abrir(llave, s);
    })
    .finally(() => {
      abriendo = false;
    });
}

/** Preparar este aparato desde la ventana del proveedor, si se le ofrece a quien está adentro (#694): la pantalla de preparar de la tecla. */
function prepararEnLaVentana(p: PuenteDelSitio): { preparar?: { aparato: "celular" | "compu"; alTocar: () => void } } {
  const aparato = prepararAManoPara(p.red(), p.persona());
  if (!aparato) return {};
  return { preparar: { aparato, alTocar: () => void conLaLlave((ls, lp) => (enElMomento() ? undefined : lp.abrirAparato(accionesDeLaTecla(ls, p)))) } };
}

/**
 * Retoma la sesión guardada, sin esperar a nadie. Devuelve si había una. `sinOfrecer`: la página vuelve a la sesión propia después de
 * pagar un premio (#647), y lo que se ofrece al abrir la herramienta (renovar, preparar el aparato, el cupón) no se repite entre premios.
 */
export function retomar(p: PuenteDelSitio, opciones: { sinOfrecer?: boolean } = {}): boolean {
  const s = sesionPropia(p.red(), Date.now());
  if (!s) return false;
  // Con la ventana de entrar abierta (otra pestaña entró, o la retoma llegó tarde): ya hay alguien adentro, y la ventana se cierra.
  cerrarLaVentanaDeEntrar();
  // Lo de antes que este navegador ya sabía de la persona, antes de que la página la tome: su llave se ve desde la primera pintada.
  recordarLoDeAntes(p.red(), clavePersona(s), almacen());
  p.ponerSesion(s);
  void despuesDeEntrar(p, s, false, "", opciones.sinOfrecer === true);
  return true;
}

/**
 * Salir: la sesión del ingreso propio se olvida en las dos redes, y lo que se leyó de la persona también. La llave queda en el aparato.
 * `soloEstaPagina`: la persona ya salió en otra pestaña y otra entró: lo guardado es de la que entró, y no se borra.
 */
export function salir(soloEstaPagina = false): void {
  if (!soloEstaPagina) olvidarSesionesPropias();
  deEstaPagina = null;
  olvidarLecturas();
  olvidarLoDeAntes();
}

/** El idioma de la página, para quien arma textos afuera. */
export const idioma = (): "es" | "en" => (getLang() === "en" ? "en" : "es");
