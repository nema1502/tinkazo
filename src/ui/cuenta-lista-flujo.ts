import { app } from "../state";
import { gratisMesEnElBuild } from "../alta-textos-con-cobro";
import { sePuedePedir } from "../pedir-eventos";
import { hastaDelGratisMes } from "../plazo-del-gratis-mes";
import { campanasActivo } from "../campana/bandera";
import { VIDA_PREMIO_MS, esInvitada, leerPremio, marcarPremio, soltarInvitada, soltarPremio } from "../campana/invitada";
import { altaActiva, compraQrActiva } from "../stellar/alta-config";
import { network } from "../stellar/config";
import { cuentaAlSorteo } from "../stellar/cuenta-al-sorteo";
import { enPractica, sinGrabar } from "../ensayo-modo";
import { activeWallet } from "../stellar/wallet-lite";
import type { EstadoOficial } from "../stellar/wallet-pollar";
import type { Acceso, Bienvenida, ReclamoDelRegalo, ResultadoDeAlta } from "../stellar/alta-api";
import type { LoCompradoDeLaLlave } from "../llave/comprado";
import type { LoCompradoConLaLlave } from "./llave-comprado";
import type { Para } from "./cuenta-lista-estado";
import type { OpcionesDelPaso } from "./cuenta-lista";
import {
  avisarQueListo,
  avisarQueNoCargo,
  avisarQueTarda,
  esElIntento,
  nuevoIntento,
  quitarAvisosDeLaCuenta,
  tardaSigueA,
} from "./aviso-no-cargo";
import { enElMomento } from "../ingreso/tecla";
import { tocaronLaCuentaQueSalio } from "./cuenta-tapada";
import { seTocoSellar } from "./logo-a-tiempo";
import { hayToqueQueEspera } from "./toque-que-espera";
import { consumirPasoDelCupon, hayPedidoDePasoDelCupon } from "./cupon-paso";
import { pideElPremioAqui } from "./premio-pide";
import { TAPA_LA_SALA } from "./tapa-la-sala";
import { esDireccionDeMomento } from "./momentos/direccion";
import { conSalida, conSusEstilos } from "../carga-con-salida";
import { recargarPagina } from "../se-va";

/**
 * Cuándo se abre «Dejá tu cuenta lista» (`cuenta-lista.ts`), y las compuertas del sello y del sorteo.
 *
 * Aplica solo con las cuatro juntas: modo Oficial (la red principal), una cuenta de Google o de correo (la billetera de
 * Pollar), fuera de la demo, del ensayo y del stand, y con la sesión abierta. Si no, todo devuelve «sigue» sin bajar
 * ningún módulo nuevo: en Prueba y con Freighter el sitio se porta como siempre. Lo primero que se mira es la red.
 *
 * Los momentos:
 * - al entrar y al retomar la sesión (`revisarCuentaOficial`), si falta algo, salvo con un sorteo sellado sin sortear o
 *   con la espera, la tarjeta del juego, la cortina o el estadio a la vista («Nada se abre solo», `docs/ux.md`);
 * - al tocar «Sellar la lista» (`cuentaListaParaGrabar("sello")`), revisando con tope de 4 segundos si la memoria no
 *   dice que está lista;
 * - al sortear (`cuentaListaParaGrabar("sorteo")`), solo con la memoria y sin red: el sorteo se lanza solo desde la
 *   espera;
 * - al tocar «Pagar» el servicio de una campaña de empresa (`cuentaListaParaGrabar("pago")`), revisando igual que al sellar:
 *   así la cuenta queda lista y protegida en esta compu antes de cobrar, y no después, en otra compu sin saber cómo entrar;
 * - cuando el sello o el sorteo fallan por la cuenta (`abrirParaElError`, desde `proteger-flujo.ts`).
 *
 * Quien participó en el sorteo de una empresa (la marca de invitada de `src/campana/invitada.ts`) no organiza: lo que se
 * abre solo (al entrar y al retomar la sesión) se queda cerrado, salvo la entrada de quien ganó, que lo pide con su
 * permiso (`permitirPasoDelPremio`). Lo que pide un toque (sellar, sortear, arreglar el error, Tus dólares) sigue
 * abriéndose: sellar, sortear o arreglar el error es organizar, y suelta la marca.
 *
 * Con `VITE_CUENTA_AL_SORTEO` (`src/stellar/cuenta-al-sorteo.ts`), el paso espera al primer sello oficial:
 * - al entrar y al retomar la sesión no se abre nada ni se baja la pantalla del paso. Con la cuenta ya creada se lee de
 *   fondo, sin abrir nada, para que Sellar no espere. Dos excepciones: el pedido de cupón hecho con un toque (Tengo un
 *   cupón) y el cupón guardado en la pestaña en el momento de entrar, porque la persona vino a usarlo;
 * - al sellar, el paso se baja mientras se lee la cuenta y el botón dice «Revisando tu cuenta…» hasta que se abre;
 * - el paso abierto para el sello, el sorteo, el error y el cupón lleva `aPedido: "sorteo"` (Volver en todo estado y los
 *   textos de ese momento), y el de Tus dólares, `aPedido: "otro"`. El del premio y el del pago, nada;
 * - la cuenta que terminó el paso en esta carga de la página no lo vuelve a ver al sellar.
 * Lo que la cuenta necesita para firmar no cambia: lo que se mira antes de sellar, antes de sortear y cuando el sello
 * falla es lo mismo.
 */

/** Lo que el flujo le mira a la billetera de Pollar sin cargar su módulo (ya está cargado si es la activa). */
interface BilleteraOficial {
  submitsItself: true;
  address: string | null;
  label: string;
  estadoOficialLocal(): { activacion: "lista" | "falta" | "no-se-sabe"; proteccion: "lista" | "no-se-sabe" };
  estadoOficial(fresco?: boolean): Promise<EstadoOficial>;
  olvidarQueEstaLista?(): void;
  /** Avisa cuando la cuenta pudo cambiar (otra pestaña, el kit, volver a la pestaña). Devuelve con qué soltar. */
  alCambiarLaCuenta?(cb: (origen: "canal" | "kit" | "vista") => void, o?: { armar?: boolean }): () => void;
}

function billetera(): BilleteraOficial | null {
  const w = activeWallet() as unknown as Partial<BilleteraOficial> | null;
  if (!w || w.submitsItself !== true || typeof w.estadoOficialLocal !== "function" || typeof w.estadoOficial !== "function") return null;
  return w as BilleteraOficial;
}

/**
 * Volver a cargar desde el paso de la cuenta: recargar suelta lo que quedó colgado (los pedidos al proveedor de cuentas y
 * el candado entre pestañas) y la cuenta se lee como en cualquier carga. La lista se guarda sola al irse la página
 * (`participants.ts`). En la herramienta, la dirección dice `#sortear` o `#mis-sorteos`: `/` sola abre la portada.
 */
export function recargarElPaso(recargar: () => void = recargarPagina): void {
  try {
    const b = document.body;
    // Con la herramienta por momentos, `#lista`, `#premios` y `#listo` también la abren, en el momento en que se estaba.
    if (b.dataset.vista === "app" && !/^#(sortear|mis-sorteos|ta)$/.test(location.hash) && !esDireccionDeMomento(location.hash)) {
      history.replaceState(history.state, "", `${location.pathname}${location.search}#${b.dataset.tab === "historial" ? "mis-sorteos" : "sortear"}`);
    }
  } catch {
    /* sin la dirección, la portada, como cualquier recarga */
  }
  recargar();
}

/**
 * La sesión que ve el acceso al modo Oficial: el token, si sigue abierta y la cuenta. Pagar con el saldo (`pagar`) va
 * solo si la billetera activa es la del proveedor, la de Google o de correo: con cualquier otra, no se ofrece.
 */
function sesionDelAcceso(wp: typeof import("../stellar/wallet-pollar"), ui: typeof import("./wallet-ui")): import("./cuenta-lista-acceso").SesionDelAcceso {
  return {
    token: () => wp.pollarWallet.tokenDeSesion(),
    sesionViva: () => wp.pollarWallet.sesionViva(),
    cuenta: () => ui.currentSession()?.address ?? null,
    ...(activeWallet() === wp.pollarWallet ? { pagar: (p: Parameters<typeof wp.pollarWallet.pagarOrden>[0]) => wp.pollarWallet.pagarOrden(p) } : {}),
  };
}

/** El paso aplica: modo Oficial, cuenta de Google o de correo con la sesión abierta, y no es la demo, el ensayo ni el stand. */
export function aplica(): boolean {
  if (network.name !== "mainnet") return false;
  if (sinGrabar()) return false;
  const w = billetera();
  return !!w && !!w.address;
}

/** Sin red: la memoria dice que falta activar la cuenta. Es lo que mira el sorteo, que puede lanzarse sin un toque. */
export function faltaEnLaMemoria(): boolean {
  if (!aplica()) return false;
  try {
    return billetera()?.estadoOficialLocal().activacion === "falta";
  } catch {
    return false;
  }
}

/** Algo le falta a la cuenta. Lo que no se sabe no cuenta: se vuelve a mirar al sellar. */
export function faltaAlgo(e: EstadoOficial): boolean {
  return e.activacion === "falta" || e.activacion === "preparando" || e.activacion === "fallo" || e.proteccion === "falta" || e.proteccion === "aparato-nuevo" || e.proteccion === "sin-forma";
}

/** Lo que tapa la página para la sala (`tapa-la-sala.ts`), o un sorteo sellado sin sortear: el paso no se abre solo encima. */
export function nadaSeAbreSolo(): boolean {
  if (app.frozen && !app.drawn) return true;
  return typeof document !== "undefined" && document.querySelector(TAPA_LA_SALA) !== null;
}

/** Quien participó en el sorteo de una empresa, en este navegador y en las últimas 48 horas. Sin las campañas, nunca. */
function invitada(): boolean {
  if (!campanasActivo()) return false;
  try {
    return esInvitada(localStorage, Date.now());
  } catch {
    return false;
  }
}

/** Sellar, sortear o arreglar el error es organizar: quien lo pide con un toque deja de ser solo invitada. */
function soltarLaMarca(): void {
  try {
    soltarInvitada(localStorage);
  } catch {
    /* sin almacenamiento, no hay marca que soltar */
  }
}

function pestana(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

/**
 * El permiso de la entrada del premio vale para una cuenta. Vive en la memoria de la página y también en la pestaña por 30
 * minutos (`invitada.ts`): sobrevive a una recarga y se copia a la ventana de Google que esa pestaña abre. Con `null` se
 * apaga: la cuenta cambió, se cerró la sesión o terminó el paso.
 */
let cuentaDelPremio: string | null = null;
/** Hasta cuándo vale el permiso de la memoria: los mismos 30 minutos de la marca de la pestaña, y no más. */
let venceElPremio = 0;
export function permitirPasoDelPremio(cuenta: string | null): void {
  cuentaDelPremio = cuenta;
  venceElPremio = cuenta === null ? 0 : Date.now() + VIDA_PREMIO_MS;
  const p = pestana();
  if (!p) return;
  if (cuenta === null) soltarPremio(p);
  else marcarPremio(p, Date.now(), cuenta);
}

/** Esta pestaña espera a quien ganó: el permiso queda pendiente hasta la primera sesión, que lo toma para su cuenta. */
export function esperarAQuienGano(): void {
  const p = pestana();
  if (p) marcarPremio(p, Date.now());
}

/** El permiso vale para la cuenta de ahora: el de la memoria, o el de la pestaña (que, pendiente, se queda con la primera). */
export function pasoDelPremio(): boolean {
  const cuenta = billetera()?.address ?? null;
  // El permiso de la memoria vence con el de la pestaña: pasados los 30 minutos, quien sigue acá organiza como siempre.
  if (cuentaDelPremio !== null && Date.now() >= venceElPremio) cuentaDelPremio = null;
  if (cuentaDelPremio !== null) return cuenta === cuentaDelPremio;
  const p = pestana();
  const marca = p ? leerPremio(p, Date.now()) : null;
  if (!marca) return false;
  if (marca.cuenta !== null) return cuenta === marca.cuenta;
  if (cuenta !== null) permitirPasoDelPremio(cuenta);
  return true;
}

/** En esta carga se atendió la ventana de Google (`campana-ventana.ts`): esa pestaña no es para usar la herramienta. */
let ventanaAtendida = false;
export function callarPasoEnEstaCarga(): void {
  ventanaAtendida = true;
}

/**
 * Nada de lo que se abre solo se abre en esta carga: mandan la entrada del premio (su permiso, o la dirección que todavía la
 * pide) o la ventana de Google. Sin esto, el paso de quien organiza le ganaría a la ventana del premio.
 */
function cedeAlPremio(): boolean {
  return ventanaAtendida || pasoDelPremio() || pideElPremioAqui();
}

/** El paso espera al primer sello oficial (`VITE_CUENTA_AL_SORTEO`). Apagada, todo como siempre. */
const alSorteo = (): boolean => cuentaAlSorteo(network.name);

/**
 * La cuenta que terminó el paso con el botón del final en esta carga de la página, con la variable prendida: el próximo
 * sello de esa cuenta no lo vuelve a abrir aunque la lectura no conteste. Solo deja seguir: si la cuenta no estuviera
 * lista, el sello falla con su error de cuenta y el paso se abre por ahí (`proteger-flujo.ts`). El recuerdo se olvida
 * cuando la sesión se cierra o cambia de cuenta (el evento `tinkazo:sesion` de `wallet-ui.ts`): volver a entrar con la
 * misma cuenta sin recargar la tiene que volver a mirar, porque pudo quedar sin protección en este navegador.
 */
let listaEnEstaCarga: string | null = null;
/** La cuenta del último aviso `tinkazo:sesion`: el aviso se repite con la misma cuenta, y eso no cambia nada de lo leído. */
let cuentaDeLaSesion: string | null | undefined;

// La sesión cambió o se cerró: el recuerdo deja de valer. Volver a entrar con la misma cuenta sin recargar la página
// la tiene que volver a mirar, porque pudo quedar sin protección en este navegador.
if (typeof document !== "undefined") {
  document.addEventListener("tinkazo:sesion", (e) => {
    const cuenta = (e as CustomEvent<string | null>).detail ?? null;
    if (listaEnEstaCarga !== null && cuenta !== listaEnEstaCarga) listaEnEstaCarga = null;
    // Lo que se leyó con la página quieta es de la cuenta de antes: no vale para la de ahora. Una lectura de otra cuenta que
    // sigue en vuelo tampoco frena ni demora la de esta (`adelantarLoDelSello` la descarta al volver).
    if (leidaConCalma !== null && cuenta !== leidaConCalma.cuenta) leidaConCalma = null;
    if (cuenta !== cuentaDeLaSesion) {
      cuentaDeLaSesion = cuenta;
      if (cuenta !== leyendoConCalma) generacion++;
      otraLecturaDesde = 0;
      lecturasSinServir = 0;
    }
  });
  // Volver a la pestaña o a la conexión: lo que decía que faltaba algo pudo cambiar afuera (otra pestaña, otro aparato). Se
  // borra y se vuelve a leer con la página quieta. Lo que decía lista sigue valiendo hasta que venza.
  const alVolver = (): void => {
    if (document.visibilityState === "hidden") return;
    // Si la página quieta ya leyó para el toque o tiene su reloj armado (`mantenerAlDia`). Lo leído sin lista para sellar, sin
    // reloj, también se mira: si no, lo que decía que faltaba un paso seguiría valiendo hasta vencer.
    if (relectura === undefined && leidaConCalma === null) return;
    if (leidaConCalma !== null && !estaLista(leidaConCalma.estado)) olvidarLoLeido();
    adelantarLoDelSello(true);
  };
  document.addEventListener("visibilitychange", alVolver);
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") window.addEventListener("online", alVolver);
}

/**
 * Lo que el toque de Sellar necesita de la cuenta, bajado y leído con la página quieta (#576, `docs/ux.md`, principio 9): las
 * piezas del paso y el estado de la cuenta. Así el toque no espera ninguna descarga ni ninguna lectura de la red para decidir qué
 * mostrar. `leidaConCalma` es la última lectura que le sirve al toque, de una cuenta y con su hora, y vale `VIDA_DE_LO_LEIDO_MS`:
 * - solo se guarda lo que no cambia solo del lado del proveedor: la cuenta lista, o un paso que le falta a la persona (proteger la
 *   cuenta o confirmar este navegador) con la cuenta ya activada. La activación que falta, que se está preparando o que falló la
 *   termina el proveedor por su cuenta: esa lectura no se guarda, y el toque lee como siempre;
 * - mientras la cuenta no esté lista en la memoria y la pestaña esté a la vista, se vuelve a leer sola antes de vencer
 *   (`CADA_RELECTURA_MS`), y al volver a la pestaña o a la conexión;
 * - la borran al instante el cambio de cuenta y el aviso de otra pestaña de que la cuenta cambió (`alCambiarLaCuenta`). Una lectura
 *   que estaba en vuelo cuando llegó uno de esos avisos, o cuando el toque abrió el paso con lo leído, no se guarda (`generacion`).
 */
let leidaConCalma: { cuenta: string; estado: EstadoOficial; desde: number } | null = null;
/** La cuenta cuya lectura con la página quieta está en vuelo, para no pedir dos a la vez. La de otra cuenta no frena a la de ahora. */
let leyendoConCalma: string | null = null;
/** Sube con cada aviso que deja vieja una lectura en vuelo: al volver, esa lectura no se guarda. */
let generacion = 0;
/** La `generacion` que dejó el toque al usar lo leído: una lectura que el toque dejó vieja no lanza otra al volver. */
let generacionDelToque = -1;
/** Las piezas del paso ya se pidieron con la página quieta (si la descarga falla, se vuelve a pedir en la llamada siguiente). */
let piezasPedidas = false;
/** Lo que vale una lectura hecha con la página quieta para el toque de Sellar. */
export const VIDA_DE_LO_LEIDO_MS = 60_000;
/** Cada cuánto se mira, con la pestaña a la vista, si hay que volver a leer: se vuelve a leer pasada la mitad de la vida. */
export const CADA_RELECTURA_MS = 20_000;
/**
 * Una lectura que no supo nada que le sirva al toque se vuelve a probar recién pasado esto: no se pregunta en cada pintada. Cada
 * lectura seguida que no sirve dobla la pausa, hasta `OTRA_LECTURA_TOPE_MS`: una cuenta que tarda en prepararse no le pregunta al
 * proveedor cada 20 segundos mientras la página sigue abierta.
 */
const OTRA_LECTURA_MS = 20_000;
export const OTRA_LECTURA_TOPE_MS = 5 * 60_000;
let otraLecturaDesde = 0;
/** Lecturas seguidas que no le sirvieron al toque. Vuelve a cero con una que sirve, con un cambio de cuenta o con un aviso. */
let lecturasSinServir = 0;
const pausaTrasNoServir = (): number => {
  lecturasSinServir++;
  return Math.min(OTRA_LECTURA_MS * 2 ** (lecturasSinServir - 1), OTRA_LECTURA_TOPE_MS);
};
/** El reloj que mantiene al día lo leído con la página quieta. */
let relectura: ReturnType<typeof setInterval> | undefined;
/** La billetera cuyos avisos de cambio de la cuenta ya se escuchan. */
let avisosDe: BilleteraOficial | null = null;

const estaLista = (e: EstadoOficial): boolean => e.activacion === "lista" && e.proteccion === "lista";

/** Si la lectura le sirve al toque: la cuenta lista, o activada y con un paso que le toca a la persona. */
const leSirveAlToque = (e: EstadoOficial): boolean =>
  estaLista(e) || (e.activacion === "lista" && (e.proteccion === "falta" || e.proteccion === "aparato-nuevo" || e.proteccion === "sin-forma"));

/**
 * Lo que se supo de la cuenta con la página quieta, para la mesa por momentos (`momentos/antes-del-toque.ts`): si le falta un paso
 * que le toca a la persona, la tecla dice Dejá tu cuenta lista antes del toque. Sin la mesa, nadie lo escucha.
 */
export const AVISO_CUENTA_LEIDA = "tinkazo:cuenta-leida";
/** La cuenta de la que se avisó que le falta un paso, hasta que se sepa que ya no. */
let seAvisoQueFalta: string | null = null;
function avisarLoLeido(cuenta: string, falta: boolean): void {
  seAvisoQueFalta = falta ? cuenta : null;
  if (typeof document !== "undefined") document.dispatchEvent(new CustomEvent(AVISO_CUENTA_LEIDA, { detail: { cuenta, falta } }));
}

/**
 * Lo leído ya no vale: se borra, una lectura en vuelo no se guarda y la próxima se puede pedir enseguida. No se avisa nada: olvidar
 * que faltaba un paso no es saber que ya no falta. Lo dice la lectura siguiente, o la cuenta lista en la memoria.
 */
function olvidarLoLeido(): void {
  leidaConCalma = null;
  generacion++;
  otraLecturaDesde = 0;
  lecturasSinServir = 0;
}

/** El paso ya va a leer. Ni la respuesta anterior ni una que siga en vuelo deben adelantarse a esa lectura. */
function descartarAntesDeReleer(cuenta: string | null): void {
  const w = billetera();
  if (!cuenta || w?.address !== cuenta) return;
  olvidarLoLeido();
  generacionDelToque = generacion;
  w.olvidarQueEstaLista?.();
}

/**
 * El rechazo de la cuenta desmiente también el paso terminado en esta carga. No abre nada, no lee y no reintenta el sello. Con `cual`, solo
 * si sigue siendo la cuenta activa.
 */
export function falloLaCuentaAlSellar(cual: string | null = billetera()?.address ?? null): void {
  const cuenta = billetera()?.address ?? null;
  if (!cuenta || cuenta !== cual) return;
  if (listaEnEstaCarga === cuenta) listaEnEstaCarga = null;
  descartarAntesDeReleer(cuenta);
}

/** Escucha, una vez por billetera, el aviso de otra pestaña de que la cuenta cambió: lo leído se borra y se vuelve a leer. */
function oirLaCuenta(w: BilleteraOficial): void {
  if (avisosDe === w || typeof w.alCambiarLaCuenta !== "function") return;
  avisosDe = w;
  try {
    // Sin armar el cliente del proveedor: solo se oye. Volver a la pestaña y a la conexión se miran aparte (`alVolver`), y los
    // avisos del kit no se usan: lo que el kit cambia solo (la activación) no se guarda para el toque.
    w.alCambiarLaCuenta(
      (origen) => {
        if (origen !== "canal") return;
        olvidarLoLeido();
        adelantarLoDelSello(true);
      },
      { armar: false },
    );
  } catch {
    avisosDe = null;
  }
}

/** Hay una lista para sellar en el cuadro (dos renglones o más, como mira la red en `red.ts`). */
const hayListaParaSellar = (): boolean => typeof document !== "undefined" && (document.getElementById("names")?.childElementCount ?? 0) >= 2;

/** El toque de Sellar está puesto. Puede seguir esperando la llave aun cuando ya volvió de revisar la cuenta. */
const enElToque = (): boolean => seTocoSellar() || hayToqueQueEspera();

/**
 * Mientras haga falta, lo leído se renueva solo con la pestaña a la vista, sin depender de que se pinte la tecla. Solo con una
 * lista para sellar: sin ella el reloj se apaga, y lo vuelve a armar la pintada de la tecla cuando la lista alcanza otra vez.
 */
function mantenerAlDia(): void {
  if (relectura !== undefined || !hayListaParaSellar()) return;
  relectura = setInterval(() => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    // Con el toque puesto pasa de largo, sin apagarse: si la cuenta falta un momento, al soltarlo se vuelve a leer igual.
    if (enElToque()) return;
    if (!aplica() || !hayListaParaSellar()) {
      clearInterval(relectura);
      relectura = undefined;
      return;
    }
    adelantarLoDelSello();
  }, CADA_RELECTURA_MS);
}

/**
 * Con la página quieta (al abrir la herramienta y mientras se arma la lista, lo llama `freeze.ts`, y después su propio reloj): si a
 * la cuenta de Google o de correo la memoria no la da por lista, baja las piezas del paso de la cuenta y lee su estado, con tope. Lo
 * que se supo lo usa el toque de Sellar sin volver a preguntar (`cuentaListaParaGrabar`). Fuera de Oficial, con Freighter, en la
 * demo o con la cuenta lista en la memoria no baja ni lee nada. No abre nada y nunca lanza.
 *
 * `porUnAviso`: lo pide un aviso (otra pestaña, volver a esta o a la conexión) y no la tecla. Con el toque de Sellar puesto no se lee
 * por debajo: el toque ya revisa la cuenta, y al soltarlo la lee el reloj.
 */
export function adelantarLoDelSello(porUnAviso = false): void {
  try {
    if (!aplica() || (app.frozen && !app.drawn)) return;
    const w = billetera();
    const cuenta = w?.address ?? null;
    if (!w || !cuenta) return;
    const local = w.estadoOficialLocal();
    if (local.activacion === "lista" && local.proteccion === "lista") {
      if (seAvisoQueFalta === cuenta) avisarLoLeido(cuenta, false);
      return;
    }
    oirLaCuenta(w);
    mantenerAlDia();
    if (porUnAviso && enElToque()) return;
    if (!piezasPedidas) {
      piezasPedidas = true;
      void Promise.all([import("./cuenta-lista"), import("../stellar/wallet-pollar"), import("./wallet-ui"), import("./modo-ui"), import("./cuenta-lista-acceso")]).catch(() => {
        piezasPedidas = false;
      });
    }
    // Se vuelve a leer pasada la mitad de la vida: así lo leído no llega a vencer mientras la página sigue quieta.
    const reciente = leidaConCalma !== null && leidaConCalma.cuenta === cuenta && Date.now() - leidaConCalma.desde < VIDA_DE_LO_LEIDO_MS / 2;
    if (reciente || leyendoConCalma === cuenta || Date.now() < otraLecturaDesde) return;
    leyendoConCalma = cuenta;
    const desdeGeneracion = generacion;
    let descartada = false;
    void conTope(w.estadoOficial(true), TOPE_AL_ENTRAR_MS)
      .then(
        (e) => {
          // Si mientras se leía entró otra cuenta o llegó un aviso de cambio, lo leído ya no vale: se vuelve a leer.
          if (desdeGeneracion !== generacion || billetera()?.address !== cuenta) {
            // La dejó vieja el toque, que ya usó lo leído: desde acá la cuenta es del toque y no se vuelve a leer por debajo.
            descartada = generacion !== generacionDelToque;
            return;
          }
          if (leSirveAlToque(e)) {
            leidaConCalma = { cuenta, estado: e, desde: Date.now() };
            lecturasSinServir = 0;
            avisarLoLeido(cuenta, !estaLista(e));
          } else {
            // Lo de antes ya no dice lo de ahora: el toque lee como siempre.
            if (leidaConCalma?.cuenta === cuenta) leidaConCalma = null;
            otraLecturaDesde = Date.now() + pausaTrasNoServir();
          }
        },
        () => {
          if (desdeGeneracion === generacion) otraLecturaDesde = Date.now() + pausaTrasNoServir();
        },
      )
      .finally(() => {
        if (leyendoConCalma === cuenta) leyendoConCalma = null;
        if (descartada) adelantarLoDelSello(true);
      });
  } catch {
    leyendoConCalma = null;
  }
}

/**
 * Lo que se leyó con la página quieta de esta cuenta, si vale todavía. La cuenta lista sigue valiendo para el toque siguiente. Lo
 * que dice que falta un paso abre el paso, y ahí la cuenta cambia: se usa una sola vez, y una lectura en vuelo de antes no se guarda.
 */
function tomarLoLeidoConCalma(w: BilleteraOficial): EstadoOficial | null {
  const l = leidaConCalma;
  if (!l || !w.address || l.cuenta !== w.address || Date.now() - l.desde >= VIDA_DE_LO_LEIDO_MS) return null;
  if (!estaLista(l.estado)) {
    olvidarLoLeido();
    generacionDelToque = generacion;
  }
  return l.estado;
}


function conTope<T>(p: Promise<T>, ms: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<never>((_, no) => {
    reloj = setTimeout(() => no(new Error("tope")), ms);
  });
  return Promise.race([p, tope]).finally(() => clearTimeout(reloj));
}

export const TOPE_AL_ENTRAR_MS = 8_000;
export const TOPE_AL_SELLAR_MS = 4_000;
/** Lo que espera el botón Sellar a que baje la pantalla del paso antes de volver a su texto y avisar que no cargó. */
export const TOPE_DE_LA_DESCARGA_MS = 20_000;

type Extra = Pick<OpcionesDelPaso, "inicial" | "volverA" | "alSeguir" | "alAbrir" | "cupon" | "aPedido"> & {
  /** Si dice que no, la descarga llegó tarde: el paso no se abre solo ni se avisa otra vez. */
  sigue?: () => boolean;
};

/** Cómo terminó el intento de abrir el paso: se abrió (y la promesa dice qué eligió la persona) o no se pudo bajar. */
type Apertura = { abrio: true; eleccion: Promise<boolean> } | { abrio: false; fallo?: true };

/**
 * Baja lo que el paso necesita y lo abre, sin esperar a que se cierre. Si la descarga falla (el wifi de un evento), lo
 * dice con un aviso que ofrece volver a cargar la página, y no se abre: en Oficial no se sigue, pero tampoco en silencio.
 */
async function prepararPaso(para: Para, extra: Extra = {}): Promise<Apertura> {
  let mods: [
    typeof import("./cuenta-lista"),
    typeof import("../stellar/wallet-pollar"),
    typeof import("./wallet-ui"),
    typeof import("./modo-ui"),
    typeof import("./cuenta-lista-acceso"),
  ];
  let alSeguir = extra.alSeguir;
  try {
    mods = await Promise.all([
      import("./cuenta-lista"),
      import("../stellar/wallet-pollar"),
      import("./wallet-ui"),
      import("./modo-ui"),
      import("./cuenta-lista-acceso"),
    ]);
    if (para === "entrada-con-lista" && !alSeguir) {
      // Sella en el mismo toque del botón del final: `freeze` ya tiene que estar cargado.
      const { freeze } = await import("./freeze");
      alSeguir = () => void freeze();
    }
  } catch (e) {
    console.warn("[tinkazo] no se pudo bajar el paso de la cuenta", e);
    // Una descarga que falla después del tope no avisa ella: lo cuenta `fallo` y lo cambia el dueño del aviso de tardanza.
    if (extra.sigue && !extra.sigue()) return { abrio: false, fallo: true };
    avisarQueNoCargo();
    return { abrio: false, fallo: true };
  }
  // Una descarga que llega después del tope ya se avisó como fallida: el paso no se abre solo.
  if (extra.sigue && !extra.sigue()) return { abrio: false };
  // Un paso que se abre ya no necesita decir que carga ni que cargó.
  quitarAvisosDeLaCuenta();
  const [{ abrirCuentaLista }, wp, ui, modo, { fuenteDelAcceso }] = mods;
  const cuentaQueAbre = billetera()?.address ?? null;
  // La activación lee la transacción con el SDK de Stellar: se baja mientras la persona mira el paso.
  void import("@stellar/stellar-sdk").catch(() => undefined);
  try {
    const sesion = ui.currentSession();
    const porCorreo = wp.pollarWallet.label === "Email";
    // El acceso al modo Oficial (W3): el servidor, con el token de la sesión verificada, o cerrado sin él.
    const acceso = fuenteDelAcceso(sesionDelAcceso(wp, ui));
    const eleccion = abrirCuentaLista(
      wp.pollarWallet,
      {
        // Quien cierra la sesión se lleva el permiso del premio: el de la cuenta siguiente es otro. Entrar con otra cuenta no es Salir:
        // la marca del premio de la pestaña queda, como en la puerta del premio.
        cerrarSesion: (opciones) => {
          if (opciones?.paraCambiar !== true) permitirPasoDelPremio(null);
          return ui.cerrarSesion(opciones);
        },
        pasarAPrueba: () => modo.pasarAModo("testnet"),
        practicarEnPrueba: () => modo.practicarEnPrueba(),
        puedePasarAPrueba: () => modo.puedeCambiarDeModo(),
        // Con el correo, la ventana abre con el correo a la vista, y es la del proveedor: su cuenta, con sus dólares, está ahí.
        // Quien venía de su sesión de Tinkazo volvió a ella al cerrar esa cuenta: ahí `entrar` no abriría nada, y la ventana sigue a Google.
        entrarDeNuevo: () => (porCorreo ? ui.openPicker({ paso: "correo", cuenta: "proveedor" }) : ui.currentSession()?.address.startsWith("tk:") ? ui.openPicker() : (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") ? ui.entrar({ sinHuella: true }) : ui.entrar()),
        recargar: () => recargarElPaso(),
      },
      {
        para,
        // Una función y no el valor de ahora: una sesión retomada de Google trae el correo después de la dirección, y el
        // paso ya abierto lo tiene que ver llegar. Es el correo que el proveedor verificó, nunca uno escrito por la persona.
        correo: () => ui.currentSession()?.mail,
        viaCorreo: porCorreo,
        direccion: sesion?.address ?? null,
        puedeUsarDesbloqueo: () => wp.puedeUsarDesbloqueo(),
        primerOficial: { pendiente: () => modo.haceFaltaConfirmar(network.name, modo.yaConfirmoPrimerOficial()), marcar: () => modo.marcarPrimerOficial() },
        inicial: extra.inicial,
        volverA: extra.volverA,
        alAbrir: extra.alAbrir,
        alSeguir,
        alProteger: () => descartarAntesDeReleer(cuentaQueAbre),
        acceso,
        cupon: extra.cupon,
        ...(extra.aPedido ? { aPedido: extra.aPedido } : {}),
      },
    );
    if (extra.aPedido === "sorteo" && cuentaQueAbre) {
      void eleccion.then((siguio) => {
        if (siguio) listaEnEstaCarga = cuentaQueAbre;
      });
    }
    return { abrio: true, eleccion };
  } catch (e) {
    console.warn("[tinkazo] no se pudo abrir el paso de la cuenta", e);
    avisarQueNoCargo();
    return { abrio: false };
  }
}

/** Abre el paso y espera lo que elija la persona: `true` si siguió con la cuenta lista. Si no se pudo abrir, `false`. */
async function abrirPaso(para: Para, extra: Extra = {}): Promise<boolean> {
  const a = await prepararPaso(para, extra);
  return a.abrio ? a.eleccion : false;
}

/** Hay una lista lista para sellar: dos nombres o más, sin sorteo sellado y fuera de la práctica (como `avisarQueYaEntro`). */
async function hayListaLista(): Promise<boolean> {
  if (app.frozen || enPractica()) return false;
  try {
    const { parseNames } = await import("./participants");
    return parseNames().length >= 2;
  } catch {
    return false;
  }
}

/**
 * Al entrar o al retomar la sesión: si a la cuenta le falta algo, abre el paso. Si lo local ya dice que falta activar
 * (lo normal en una cuenta nueva), se abre enseguida, sin esperar la red; si no, se revisa de fondo con tope de 8
 * segundos y se abre solo si falta algo. Devuelve si lo abrió: si no se pudo bajar, `false` y el aviso de volver a cargar
 * (no espera a que se cierre).
 */
export async function revisarCuentaOficial(origen: "entrada" | "retomar"): Promise<boolean> {
  // La entrada del premio o la ventana de Google mandan: el paso se abre por el botón de quien ganó, con textos de premio.
  if (cedeAlPremio()) return false;
  if (!aplica() || nadaSeAbreSolo()) return false;
  const w = billetera();
  if (!w) return false;
  // La acción Tengo un cupón pidió este campo antes de recargar en Oficial. La elección se consume solo si el paso abre:
  // si la descarga falla, la próxima carga todavía tiene que poder abrirlo.
  if (hayPedidoDePasoDelCupon()) {
    // Lo pidió un toque (Tengo un cupón): quien lo pidió organiza, y la marca de invitada ya no va.
    soltarLaMarca();
    const a = await prepararPaso("entrada", { cupon: "escribir", ...(alSorteo() ? { aPedido: "sorteo" as const } : {}) });
    if (a.abrio) consumirPasoDelCupon();
    return a.abrio;
  }
  // Quien participó no organiza: lo que se abre solo se queda cerrado.
  if (invitada()) return false;
  const prendida = alSorteo();
  // Con la variable, nada se abre solo: el paso espera al primer sello. Solo quien entra con un cupón guardado en la pestaña
  // lo ve enseguida, porque vino a usarlo. Al retomar, tampoco: el cupón sigue guardado y el paso lo trae al sellar.
  if (prendida && !(origen === "entrada" && (await hayCuponGuardado()))) {
    leerDeFondo(w);
    return false;
  }
  let inicial: Partial<EstadoOficial> | null;
  const local = w.estadoOficialLocal();
  if (local.activacion === "falta") inicial = { activacion: "falta" };
  else {
    if (local.activacion === "lista" && local.proteccion === "lista") return false;
    let e: EstadoOficial;
    try {
      e = await conTope(w.estadoOficial(true), TOPE_AL_ENTRAR_MS);
    } catch {
      return false;
    }
    if (!faltaAlgo(e)) return false;
    if (!aplica() || nadaSeAbreSolo()) return false;
    inicial = e;
  }
  const para: Para = origen === "entrada" && (await hayListaLista()) ? "entrada-con-lista" : "entrada";
  // Devuelve si se abrió de verdad (después de bajarlo), no si la persona ya terminó.
  return (await prepararPaso(para, { inicial, ...(prendida ? { aPedido: "sorteo" as const } : {}) })).abrio;
}

/** Hay un cupón guardado en la pestaña (llegó por un enlace con el cupón). Si no se puede saber, no. */
async function hayCuponGuardado(): Promise<boolean> {
  try {
    const { cuponGuardado } = await import("../stellar/cupon-guardado");
    return cuponGuardado() !== null;
  } catch {
    return false;
  }
}

/**
 * Con la variable prendida, al entrar y al retomar: si la memoria dice que la cuenta ya existe en la red y no dice que
 * está protegida, la lectura de siempre, de fondo y sin abrir nada con lo que diga. Deja la memoria al día para que
 * Sellar no espere. Con la cuenta todavía sin crear no se lee nada.
 */
function leerDeFondo(w: BilleteraOficial): void {
  let local: ReturnType<BilleteraOficial["estadoOficialLocal"]>;
  try {
    local = w.estadoOficialLocal();
  } catch {
    return;
  }
  if (local.activacion !== "lista" || local.proteccion === "lista") return;
  void w.estadoOficial(true).catch(() => undefined);
}

/** Sabe decir, sin red, si el paso se va a abrir apenas entra: así la página no anuncia la entrada dos veces. */
export function vaAAbrirseAlEntrar(): boolean {
  if (!aplica() || cedeAlPremio() || invitada() || alSorteo()) return false;
  try {
    return billetera()?.estadoOficialLocal().activacion === "falta";
  } catch {
    return false;
  }
}

export interface ParaGrabar {
  volverA?: HTMLElement | null;
  /** Abrir el paso directo en el campo del cupón (Usar un cupón de la caja de la red). */
  cupon?: "escribir" | undefined;
  /** Mientras se revisa la cuenta (hasta 4 segundos), el botón queda apagado y dice «Revisando tu cuenta…». */
  alRevisar?: (revisando: boolean) => void;
  /** Lo que hace el botón del final dentro de su toque (pedir la pantalla completa). */
  alSeguir?: () => void;
  /** Al abrirse el paso (soltar lo que pidió el toque de antes). */
  alAbrir?: () => void;
  /**
   * Si se puede abrir todavía: se mira cuando ya bajó lo que el paso necesita, justo antes de abrirlo. Si dice que no, no se
   * abre ni se avisa nada, y devuelve `false`. Lo usa el aviso del sorteo de antes (`draw.ts`): si en ese rato arrancó otro
   * sorteo, el paso no se abre encima (docs/ux.md, principio 9).
   */
  sigue?: () => boolean;
}

/**
 * La compuerta del sello, del sorteo y del pago: `true` si se puede seguir en Oficial. Fuera del modo Oficial o sin cuenta
 * de Pollar, siempre `true` y sin esperar nada. Con todo listo en memoria, `true` sin esperar. Para el sello y el pago, si
 * la memoria no lo sabe, revisa con tope de 4 segundos; para el sorteo, solo la memoria. Si falta algo o no se pudo saber,
 * abre el paso y devuelve lo que la persona eligió en él. Con el pago el paso termina en Seguir y no paga nada: quien llama
 * decide si sigue (`alAbrir` le avisa que se abrió).
 */
export async function cuentaListaParaGrabar(para: "sello" | "sorteo" | "pago", o: ParaGrabar = {}): Promise<boolean> {
  // Empezar cualquier sello, sorteo o pago: los avisos de tardanza y de listo de un intento anterior ya no valen.
  quitarAvisosDeLaCuenta();
  if (!aplica()) return true;
  const w = billetera();
  if (!w) return true;
  soltarLaMarca();
  const local = w.estadoOficialLocal();
  if (para === "sorteo") {
    if (local.activacion !== "falta") return true;
    return abrirPaso("sorteo", { ...o, inicial: { activacion: "falta" }, ...(alSorteo() ? { aPedido: "sorteo" as const } : {}) });
  }
  if (local.activacion === "lista" && local.proteccion === "lista") return true;
  // Lo que se leyó con la página quieta (`adelantarLoDelSello`): el toque de Sellar no vuelve a preguntar a la red (#576).
  const sabido = para === "sello" ? tomarLoLeidoConCalma(w) : null;
  if (para === "sello" && alSorteo()) return selloConLaCuentaAlSorteo(w, o, sabido);
  if (sabido) {
    if (sabido.activacion === "lista" && sabido.proteccion === "lista") return true;
    return abrirPaso(para, { ...o, inicial: sabido });
  }
  o.alRevisar?.(true);
  let e: EstadoOficial | null = null;
  try {
    e = await conTope(w.estadoOficial(true), TOPE_AL_SELLAR_MS);
  } catch {
    e = null;
  } finally {
    o.alRevisar?.(false);
  }
  if (e && e.activacion === "lista" && e.proteccion === "lista") return true;
  return abrirPaso(para, { ...o, inicial: e });
}

/**
 * Lo que se mira antes de sellar, con la variable prendida. Como siempre, lee la cuenta con tope de 4 segundos y abre el
 * paso con lo que leyó, aunque la memoria diga que la cuenta se está creando (en otra pestaña pudo quedar lista). Lo distinto:
 * - la cuenta que ya terminó el paso en esta carga sigue sin leer;
 * - el paso se empieza a bajar mientras se lee, porque ya no viene bajado desde la entrada, y el botón dice Revisando tu
 *   cuenta hasta que el paso está abierto, no se pudo bajar o se supo que no hace falta;
 * - se abre con `aPedido: "sorteo"` y se cuenta la etapa «se abrió» del embudo.
 */
function selloConLaCuentaAlSorteo(w: BilleteraOficial, o: ParaGrabar, sabido: EstadoOficial | null = null): Promise<boolean> {
  // Un solo sello con la cuenta en vuelo: un segundo toque (o un segundo paso) no abre otro paso ni sella dos veces.
  if (selloEnVuelo) return Promise.resolve(false);
  const p = selloDeLaCuentaAlSorteo(w, o, sabido).finally(() => {
    if (selloEnVuelo === p) selloEnVuelo = null;
  });
  selloEnVuelo = p;
  return p;
}

let selloEnVuelo: Promise<boolean> | null = null;

async function selloDeLaCuentaAlSorteo(w: BilleteraOficial, o: ParaGrabar, sabido: EstadoOficial | null = null): Promise<boolean> {
  // Un toque nuevo suelta los avisos del flujo antes de cualquier salida: ya no dicen nada cierto.
  quitarAvisosDeLaCuenta();
  const intento = nuevoIntento();
  if (w.address && listaEnEstaCarga === w.address) return true;
  // Lo que se leyó con la página quieta: con la cuenta lista sigue sin esperar nada, y si falta algo el paso se abre con eso.
  if (sabido && sabido.activacion === "lista" && sabido.proteccion === "lista") return true;
  o.alRevisar?.(true);
  let vigente = true;
  // La descarga empieza con la lectura. El paso la espera antes de pedir sus piezas: una sola descarga en vuelo.
  const bajada = conSalida(
    import("./cuenta-lista"),
    () => undefined,
    () => undefined,
  );
  // El tope corre desde el toque y cubre la lectura, la descarga del paso y la de sus piezas.
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const sinTiempo = new Promise<null>((r) => {
    reloj = setTimeout(() => r(null), TOPE_DE_LA_DESCARGA_MS);
  });
  const cargar = async (): Promise<Apertura | true> => {
    let e: EstadoOficial | null = sabido;
    if (!e) {
      try {
        e = await conTope(w.estadoOficial(true), TOPE_AL_SELLAR_MS);
      } catch {
        e = null;
      }
    }
    if (e && e.activacion === "lista" && e.proteccion === "lista") return true;
    await bajada;
    return prepararPaso("sello", { ...o, inicial: e, aPedido: "sorteo", sigue: () => vigente && esElIntento(intento) });
  };
  // El botón no vuelve a quedar activo mientras la descarga siga en vuelo: en ese tramo un toque nuevo no haría nada
  // (el sello sigue esperando la pantalla). Vuelve con el paso abierto, si no se pudo bajar (ahí `prepararPaso` avisa
  // que no cargó) o si pasa el tope sin error (se avisa que sigue cargando, sin ofrecer recargar). Una descarga que
  // llegue después no abre nada solo: el toque nuevo reutiliza la misma descarga.
  const cargando = cargar();
  const r = await Promise.race([cargando, sinTiempo]).finally(() => {
    clearTimeout(reloj);
    o.alRevisar?.(false);
  });
  if (r === true) return true;
  if (r === null) {
    // Sin error: la descarga sigue viva. No se ofrece recargar (la reiniciaría); un toque nuevo la aprovecha.
    vigente = false;
    avisarQueTarda(intento);
    // El aviso refleja lo que pasa con la descarga pendiente: si después falla de verdad, pasa al de volver a cargar, y
    // si llega bien, pasa al de ya cargó (el paso no se abre solo: el toque nuevo lo abre con la descarga ya hecha). Si
    // la sesión se cerró o cambió mientras tanto, o hubo otro toque, no se avisa nada.
    void cargando.then(
      (tarde) => {
        // Solo si el aviso de tardanza de este intento sigue a la vista: si otro aviso lo pisó o la persona lo cerró, nada.
        if (!esElIntento(intento) || !tardaSigueA(intento)) return;
        if (tarde !== true && !tarde.abrio && tarde.fallo) avisarQueNoCargo();
        else avisarQueListo();
      },
      () => {
        if (esElIntento(intento)) quitarAvisosDeLaCuenta();
      },
    );
    return false;
  }
  const a = r;
  if (!a.abrio) return false;
  void conSalida(
    import("./contadores"),
    ({ contarPasoOficial }) => contarPasoOficial("abrio", network.name),
    () => undefined,
  );
  return a.eleccion;
}

/**
 * «Tus dólares digitales» con una cuenta de Google o de correo a la que le falta algo para recibir (crearse o
 * protegerse): el paso, abierto por el toque de la persona. Se abre como al entrar, con Seguir al final. `true` si siguió
 * con la cuenta lista. Solo con el permiso de la entrada del premio se abre para recibir (`premio`): sin cupón, sin compra y
 * sin Pasar a Prueba. La marca de invitada sola no alcanza: quien participó y no ganó nada no recibe un premio, y puede
 * organizar, así que ve el paso de siempre. Siempre viene de un toque, así que la marca de invitada no lo frena. Con la cuenta de quien
 * ya salió en otra pestaña no abre nada y lo dice, como `abrirSumarSorteos` (#718).
 */
export async function abrirDesdeTusDolares(): Promise<boolean> {
  if (!aplica() || tocaronLaCuentaQueSalio()) return false;
  const recibe = pasoDelPremio();
  // Con la variable prendida, Volver en todo estado y los textos de siempre. Quien recibe un premio, el paso de siempre.
  const siguio = await abrirPaso(recibe ? "premio" : "entrada", !recibe && alSorteo() ? { aPedido: "otro" } : {});
  // Con la cuenta lista el permiso ya no hace falta: se apaga, y la marca de la pestaña con él.
  if (recibe && siguio) permitirPasoDelPremio(null);
  return siguio;
}

/**
 * El sello o el sorteo fallaron por la cuenta (falta protegerla, confirmar este navegador, activarla o el acceso al modo
 * Oficial): el paso. Con `cupon: "escribir"` («Usar un cupón» de la ventana «Se te acabaron»), abre en el campo del cupón.
 * Con `sigue`, como en `ParaGrabar`: si dice que no cuando ya bajó, no se abre. Con la cuenta de quien ya salió en otra pestaña no abre
 * nada para sellar, y lo dice (#718). Para el sorteo ya sellado sí: la página conserva esa cuenta justo para terminarlo.
 */
export async function abrirParaElError(
  para: "sello" | "sorteo",
  volverA: HTMLElement | null,
  o: Pick<OpcionesDelPaso, "cupon"> & Pick<ParaGrabar, "sigue"> & { falloDelSello?: boolean } = {},
): Promise<boolean> {
  if (!aplica() || (para === "sello" && tocaronLaCuentaQueSalio())) return false;
  if (para === "sello" && o.falloDelSello) falloLaCuentaAlSellar();
  soltarLaMarca();
  return abrirPaso(para, { volverA, ...(o.cupon ? { cupon: o.cupon } : {}), ...(o.sigue ? { sigue: o.sigue } : {}), ...(alSorteo() ? { aPedido: "sorteo" as const } : {}) });
}

/**
 * Tengo un cupón: el paso de la cuenta abierto en el campo del cupón. Desde el sello, como cuando el sello falló por la
 * cuenta (`abrirParaElError`), con Sellar la lista al final. Desde Tu cuenta o la línea del cupo nadie está sellando: se
 * abre como al entrar, con Seguir al final, igual que Tus dólares digitales. `true` si siguió con la cuenta lista.
 */
export async function abrirElCupon(desde: import("./sumar-sorteos-vista").DesdeDeLaHoja, volverA: HTMLElement | null = null): Promise<boolean> {
  if (desde === "sello") return abrirParaElError("sello", volverA, { cupon: "escribir" });
  if (!aplica() || tocaronLaCuentaQueSalio()) return false;
  // En un aparato que sella con la llave, el cupón va a nombre de la cuenta de Tinkazo (#552), si el portero lo tiene. Si no lo
  // tiene o no contestó, nunca el cupón de la cuenta de Google, que la llave no puede gastar: se dice que no se pudo, como abrir
  // Sumar sorteos.
  if (await selloConLaLlave(billetera()?.address ?? null)) {
    const llave = await loCompradoConLaLlave(volverA);
    if (llave?.ofrece.cupon) return cuponConLaLlave(llave);
    avisarQueNoCargo();
    return false;
  }
  return abrirPaso("entrada", { volverA, cupon: "escribir", ...(alSorteo() ? { aPedido: "otro" as const } : {}) });
}

/**
 * El cupón y la compra con la llave (#552): a nombre de la cuenta de Tinkazo de quien está adentro y para sellar con la llave,
 * con lo que el portero atiende hoy (`ofrece`). null si no atiende nada o no contestó a tiempo (el portero de antes, la llave
 * apagada en él, una pausa): entonces el aparato que sella con la llave no los ofrece, como antes. Detrás del literal de la
 * bandera: sin la llave el armado no baja nada. Nunca lanza.
 */
async function loCompradoConLaLlave(volverA: HTMLElement | null): Promise<LoCompradoConLaLlave | null> {
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return null;
  try {
    return await (await import("./llave-comprado")).loCompradoConLaLlave(volverA);
  } catch {
    return null;
  }
}

/** Tengo un cupón con la llave: su ventana. `true` si sumó sorteos. Nunca lanza. */
async function cuponConLaLlave(llave: Pick<LoCompradoDeLaLlave, "canjear">): Promise<boolean> {
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  try {
    return await (await import("./llave-comprado")).abrirCuponConLaLlave(llave);
  } catch {
    avisarQueNoCargo();
    return false;
  }
}

/**
 * Si este aparato sella con la llave de quien está adentro (detrás de `VITE_LLAVE`), como lo mira Tu cuenta. Con la llave, el
 * cupón y la compra van por sus rutas (`loCompradoConLaLlave`), y sin ellas no se ofrecen. Nunca lanza.
 */
async function selloConLaLlave(cuenta: string | null): Promise<boolean> {
  if (!cuenta || !(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  try {
    const { hayCuentaGuardada } = await import("../llave/sin-resolver");
    return hayCuentaGuardada(network.name === "mainnet" ? "mainnet" : "testnet", localStorage, cuenta);
  } catch {
    return false;
  }
}

/**
 * «Sumar sorteos»: la hoja con todas las formas de conseguir sorteos oficiales que andan para esta cuenta
 * (`sumar-sorteos.ts`), con el servidor de las altas y la sesión de ahora. La abren la ventana «Se te acabaron los
 * sorteos oficiales» (`desde: "sello"`), la línea del cupo (`"ficha"`, lo que vale sin decir nada) y Tu cuenta
 * (`"cuenta"`). Se abre también sin la venta a la vista, con lo que no se compra (el regalo y el cupón) y el QR Muy
 * pronto. En un aparato que sella con la llave, pagar y el cupón van a nombre de la cuenta de Tinkazo y se sellan con la llave
 * (#552), si el portero los tiene: si no, la hoja no los ofrece (el regalo del mes y el QR Muy pronto). Fuera de Oficial con una cuenta de Google o de correo no abre nada. Lo que elige la
 * persona sigue acá: pagar abre la ventana de los paquetes (`pago-paquete.ts`) con el producto y la cantidad, el cupón
 * abre su campo en «Dejá tu cuenta lista» (como al entrar, salvo desde el sello) y Prueba pasa a Prueba. Devuelve `true`
 * si sumó sorteos, por el pago, el cupón o el regalo. Con la cuenta de quien ya salió en otra pestaña no abre nada y lo dice (#718):
 * esa cuenta queda solo para terminar el sorteo ya sellado. Con `sigue`, como en `ParaGrabar`: si dice que no cuando ya bajó, no se
 * abre, y si no bajó, no se avisa. Nunca lanza.
 */
export async function abrirSumarSorteos(o: { producto?: string | null; desde?: import("./sumar-sorteos-vista").DesdeDeLaHoja; sigue?: () => boolean; cantidad?: number | null } = {}): Promise<boolean> {
  if (!aplica() || tocaronLaCuentaQueSalio()) return false;
  const desde = o.desde ?? "ficha";
  // Un pack de eventos (#486), desde Tu cuenta y si el servicio lo vende ahora. Si no, o con un cupón, la hoja de siempre.
  if ((import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") && desde === "cuenta" && o.producto === undefined && o.cantidad === undefined) {
    const pack = await import("../packs/arranque").then((m) => m.comprarUnPack(undefined, o.sigue)).catch(() => null);
    if (pack !== null) return pack;
    // Llegó por un enlace y mientras se preguntaba se puso con su lista, o se abrió otra cosa.
    if (o.sigue && !o.sigue()) return false;
  }
  const volverA = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  let mods: [
    typeof import("./pago-paquete"),
    typeof import("../stellar/wallet-pollar"),
    typeof import("./wallet-ui"),
    typeof import("./cuenta-lista-acceso"),
    typeof import("./cuenta-estado"),
    typeof import("./sumar-sorteos"),
    typeof import("./modo-ui"),
    typeof import("../stellar/alta-oferta"),
    typeof import("./comprar-flujo") | null,
  ];
  // Desde el sello no se compra con Mis dólares, y ahí ya se está en el momento del sorteo.
  const conCompra = import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && desde !== "sello";
  const yaSorteaba = conCompra && enElMomento();
  try {
    mods = await conSusEstilos(
      Promise.all([
        import("./pago-paquete"),
        import("../stellar/wallet-pollar"),
        import("./wallet-ui"),
        import("./cuenta-lista-acceso"),
        import("./cuenta-estado"),
        import("./sumar-sorteos"),
        import("./modo-ui"),
        import("../stellar/alta-oferta"),
        // Con lo demás y no después: comprar así no suma ninguna espera entre el toque y la hoja.
        import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && conCompra ? import("./comprar-flujo").catch(() => null) : null,
      ]),
    );
  } catch (e) {
    console.warn("[tinkazo] no se pudo bajar la ventana de sumar sorteos", e);
    // Desde el enlace de sumar eventos nadie tocó nada en esta página: con el sorteo ya empezado, esto no lo frena y no se dice.
    if ((import.meta.env.VITE_PRECIO_EMPRESA === "1" || import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") && o.sigue && !o.sigue()) return false;
    avisarQueNoCargo();
    return false;
  }
  const [paquete, wp, ui, { fuenteDelAcceso }, { ocultarCorreo }, hoja, modo, { ofertaContesto }] = mods;
  try {
    const sesion = sesionDelAcceso(wp, ui);
    const acceso = fuenteDelAcceso(sesion);
    const conAcceso = typeof acceso === "object" ? acceso : null;
    const cuenta = ui.currentSession()?.address ?? null;
    // Con la llave, el cupón y la compra van a nombre de la cuenta de Tinkazo (#552), si el portero los tiene. Si no, ni la venta
    // ni el cupón: lo que sumen no lo podría gastar.
    const conLlave = await selloConLaLlave(cuenta);
    const llave = conLlave ? await loCompradoConLaLlave(volverA) : null;
    // La venta: solo con la compra a la vista (las tres de `AccesoDelPaso` existen solo así). Sin ella no se pregunta nada.
    const compra = llave?.ofrece.venta ? { orden: llave.orden, pago: llave.pago } : !conLlave && conAcceso?.orden && conAcceso.pago ? { orden: conAcceso.orden, pago: conAcceso.pago } : null;
    const venta = conAcceso?.oferta && compra ? { oferta: conAcceso.oferta, orden: compra.orden, pago: compra.pago, saldo: conAcceso.saldo } : null;
    // La compra con QR, solo con su bandera en el build: apagada, no se baja nada ni se pregunta nada. Con la llave, no.
    const qr = venta && conAcceso && !conLlave && compraQrActiva() ? await compraConQr(wp, ui, sesion, { oferta: venta.oferta, refrescarCupo: () => conAcceso.refrescarCupo() }) : null;
    if ((import.meta.env.VITE_PRECIO_EMPRESA === "1" || import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") && o.sigue && !o.sigue()) return false;
    // Con una compra con QR ya cargada el dinero puede estar en camino: Tu compra la retoma donde quedó.
    const enCurso = qr?.compraQr.abierta?.cargada ? qr.compraQr.abierta.producto : null;
    if (qr && enCurso) {
      qr.alQr(enCurso);
      return false;
    }
    // Quiero más eventos (#775): nunca desde el sello ni con un sorteo sin terminar. En un aparato que sella con la llave tampoco: lo que le
    // queda es de su cuenta de Tinkazo, y ahí lo ofrecen Tu cuenta y la pantalla de la llave. Si no bajó lo que mira el sorteo, no va.
    const momento = (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && sePuedePedir() && desde !== "sello" && !conLlave ? await import("./sorteo-sin-terminar").catch(() => null) : null;
    // Comprar con Mis dólares (#725): nunca desde el sello, que es el momento del sorteo.
    const comprar = import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && venta && cuenta && activeWallet() === (wp.pollarWallet as unknown) ? mods[8] : null;
    // Tocó Sellar mientras esto se preparaba: la hoja no va encima del sorteo.
    if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && conCompra && !yaSorteaba && enElMomento()) return false;
    const deMis =
      import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && comprar && venta && cuenta
        ? comprar.misDolaresDeLaPagina({
            cuenta,
            correo: ui.currentSession()?.mail ?? "",
            cantidad: o.cantidad ?? null,
            orden: venta.orden,
            // La que corre sola no pide confirmar con Google ni toca la sesión de nadie: con la llave hay una que nunca lo hace.
            pago: conLlave ? (id) => import("./llave-comprado").then((m) => m.pagoConLaLlave(id, cuenta, () => ui.currentSession()?.address === cuenta)) : venta.pago,
            alListo: () => conAcceso?.refrescarCupo(),
            // Si cambió el precio, se lee de nuevo.
            reabrir: (cantidad) => {
              mods[7].olvidarOferta();
              return abrirSumarSorteos({ ...o, cantidad });
            },
          })
        : null;
    const eleccion = await hoja.abrirHojaDeSumar({
      ...(import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && deMis ? { misDolares: deMis.fuente } : {}),
      desde,
      venta: venta !== null,
      cupon: altaActiva() && (!conLlave || llave?.ofrece.cupon === true),
      qrActiva: compraQrActiva(),
      puedePrueba: () => modo.puedeCambiarDeModo(),
      regalo: async () => (await leerElRegalo()).disponible,
      // Vacío porque el servidor de precios no contestó es `null`: la fila de pagar sale sin precio. Vacío contestado es
      // la venta en pausa: no se ofrece pagar.
      oferta: async () => {
        if (!venta) return { alta: null, paquetes: [] };
        const o = await venta.oferta();
        return o.paquetes.length > 0 || ofertaContesto() ? o : null;
      },
      // Desde el sello y la ficha ya tiene acceso: por eso llegó ahí. Desde Tu cuenta, lo que ya leyó la línea del cupo.
      // Con la llave no hace falta un acceso de la cuenta de Google: lo de la llave es de la persona.
      acceso: desde === "cuenta" && !llave ? () => accesoDeLaCuenta(cuenta) : async () => true,
      recibir: () => recibirRegalo(),
      ...((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && momento && !momento.sorteoSinTerminar() ? { pedir: { leer: () => loQueSePuedePedir(cuenta), puede: () => !momento.sorteoSinTerminar() } } : {}),
    });
    switch (eleccion.que) {
      case "regalo":
        return true;
      case "cupon":
        if (conLlave) return llave?.ofrece.cupon ? await cuponConLaLlave(llave) : false;
        return await abrirElCupon(desde, volverA);
      case "prueba":
        modo.practicarEnPrueba();
        return false;
      case "de-nuevo":
        return import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && deMis ? await deMis.quien.deNuevo(eleccion.cantidad) : false;
      case "mis-dolares":
      case "cargar":
        return import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && comprar && deMis ? await comprar.seguirConMisDolares(eleccion, deMis.quien) : false;
      case "pagar": {
        if (!venta || !conAcceso) return false;
        const { oferta, orden, pago, saldo } = venta;
        return await paquete.abrirSumarSorteos(
          {
            oferta: () => oferta(),
            // La cantidad, solo con el producto por unidad: un paquete fijo se pide como siempre.
            orden: (p, n) => (n === undefined ? orden(p) : orden(p, n)),
            pago: (id) => pago(id),
            refrescarCupo: () => conAcceso.refrescarCupo(),
            ...(saldo ? { saldo } : {}),
          },
          {
            correo: ocultarCorreo(ui.currentSession()?.mail ?? ""),
            producto: o.producto ?? null,
            ...(eleccion.cantidad !== null ? { cantidad: eleccion.cantidad } : {}),
            // Desde el sello, pagar desde otra app puede tardar: Prueba queda a un toque en el pie.
            ...(desde === "sello" && modo.puedeCambiarDeModo() ? { conPrueba: () => void modo.practicarEnPrueba() } : {}),
            ...(qr ? { alQr: qr.alQr, medio: qr.medio } : {}),
          },
        );
      }
      default:
        return false;
    }
  } catch (e) {
    console.warn("[tinkazo] no se pudo abrir la ventana de sumar sorteos", e);
    return false;
  }
}

/**
 * Si la cuenta tiene acceso al modo Oficial, como lo mira la línea del cupo: lo oficial que trae el estado del patrocinio
 * (casi siempre ya leído). `null` si no se sabe. Nunca lanza.
 */
async function accesoDeLaCuenta(cuenta: string | null): Promise<boolean | null> {
  if (!cuenta) return null;
  try {
    const { estadoDelPatrocinio } = await import("../stellar/patrocinador");
    const e = await estadoDelPatrocinio(cuenta);
    if (e.rige === "cerrado" || !e.oficial) return null;
    return e.oficial.acceso;
  } catch {
    return null;
  }
}

/**
 * Quiero más eventos (#775) es para quien se quedó sin ninguno: el mes de los gratis que ya recibió, o `null` si le queda alguno, si tiene
 * uno abierto hoy o si no se pudo leer. Con cualquier duda no se ofrece, porque el mensaje dice que se le acabaron.
 */
async function loQueSePuedePedir(cuenta: string | null): Promise<{ mes: string | null } | null> {
  if (!cuenta) return null;
  const [regalo, e] = await Promise.all([leerElRegalo(), import("../stellar/patrocinador").then((m) => m.estadoDelPatrocinio(cuenta))]);
  if (!regalo.leido || e.rige === "cerrado" || !e.oficial?.acceso || e.oficial.sorteos?.quedan !== 0) return null;
  const abierto = e.oficial.evento?.abierto;
  return abierto && abierto.quedan > 0 && abierto.termina > Date.now() ? null : { mes: regalo.mesRecibido ?? null };
}

/**
 * El acceso del servidor con la sesión de ahora, solo si sabe pedir el regalo; si no, `null`. Fuera de Oficial con una
 * cuenta de Google o de correo, o si no se pudo bajar, también `null`. Nunca lanza.
 */
async function accesoConRegalo(): Promise<{ cuenta: string; acceso: import("./cuenta-lista").AccesoDelPaso } | null> {
  if (!aplica()) return null;
  try {
    const [wp, ui, { fuenteDelAcceso }] = await Promise.all([
      import("../stellar/wallet-pollar"),
      import("./wallet-ui"),
      import("./cuenta-lista-acceso"),
    ]);
    const cuenta = ui.currentSession()?.address ?? null;
    const acceso = fuenteDelAcceso(sesionDelAcceso(wp, ui));
    return cuenta && typeof acceso === "object" && acceso.reclamar ? { cuenta, acceso } : null;
  } catch {
    return null;
  }
}

/**
 * Lo que dice del regalo la única lectura del estado por sesión: cuántos sorteos puede recibir ahora (`disponible`, o
 * `null`) y si se sabe que la cuenta nunca tuvo sorteos oficiales (`nuncaTuvo`, `null` si no se sabe).
 */
export interface LecturaDelRegalo {
  disponible: number | null;
  nuncaTuvo: boolean | null;
  /**
   * Solo con el gratis por mes: hasta cuándo vale lo leído, en ms del reloj de este aparato (cuando termina el mes del regalo
   * para el servidor). Sin el campo, vale toda la carga.
   */
  hasta?: number;
  /** El mes del regalo para el servidor (`AAAA-MM`), si ya lo recibió: el que viene tiene más (#775). */
  mesRecibido?: string;
  /** El servidor contestó si hay un regalo para pedir (#775). Sin el campo, `disponible` en `null` puede ser que no se supo. */
  leido?: true;
}

const SIN_LECTURA: LecturaDelRegalo = { disponible: null, nuncaTuvo: null };

/** Los accesos que llegan con sorteos: el cupón y la compra. */
const LLEGAN_CON_SORTEOS: readonly Acceso[] = ["cupon", "pago"];
/** Los accesos que nacen sin sorteos: el alta del regalo (`admin`) y la de quien ganó un premio. */
const NACEN_SIN_SORTEOS: readonly Acceso[] = ["admin", "premio"];

/**
 * Si la cuenta tuvo sorteos oficiales alguna vez, por el acceso y el regalo. Con el cupón o la compra, sí. Con el gratis
 * por mes, el servidor manda `bienvenida` también a quien ya los recibió un mes anterior, y lo dice con `renovacion`: tuvo.
 * Con un alta que nace sin sorteos y el regalo de la primera vez todavía sin recibir (`bienvenida` sin `renovacion`),
 * nunca. Lo demás no se sabe.
 */
function nuncaTuvoSorteos(acceso: Acceso, bienvenida: Bienvenida | undefined): boolean | null {
  if (LLEGAN_CON_SORTEOS.includes(acceso)) return false;
  if (bienvenida?.renovacion === true) return false;
  return bienvenida !== undefined && NACEN_SIN_SORTEOS.includes(acceso) ? true : null;
}

/**
 * Hasta cuándo vale lo que se supo del regalo antes de que el servidor diga su mes: con el gratis por mes
 * (`VITE_GRATIS_MES=1`), el cambio de mes del servidor (24 horas antes del fin del mes de Bolivia, `hastaDelGratisMes`) con
 * el reloj de este aparato. Al leer el estado se cambia por el plazo que dice el servidor (`gratisMes.faltaMs`), así un reloj
 * adelantado no guarda la respuesta del mes que termina como la del mes nuevo. Sin el gratis por mes, `null`: el regalo es
 * uno por persona y lo sabido vale toda la carga.
 */
const hastaDelAparato = (): number | null => (gratisMesEnElBuild() ? hastaDelGratisMes(Date.now()) : null);

/** Si lo sabido todavía vale: sin plazo, siempre. */
const vigente = (hasta: number | null): boolean => hasta === null || Date.now() < hasta;

/** Lo que se supo del regalo en esta carga de la página, por cuenta y, con el gratis por mes, hasta que termina su mes. */
let regaloSabido: { cuenta: string; hasta: number | null; promesa: Promise<LecturaDelRegalo> } | null = null;

/**
 * Lo que dice del regalo el servidor para la persona de esta sesión. Lo pregunta una sola vez por cuenta en esta carga
 * de la página, y con el gratis por mes una vez por cuenta y por mes de Bolivia (lo llaman la línea del cupo y la ventana Se te acabaron). Sin el regalo en el servidor (el de
 * antes, que no lo manda), sin respuesta o con cualquier duda, nada se sabe. Una lectura que no salió (sin red, el
 * servicio) no se recuerda: la próxima vez se pregunta de nuevo. Nunca lanza.
 */
export async function leerElRegalo(): Promise<LecturaDelRegalo> {
  const a = await accesoConRegalo();
  if (!a) return SIN_LECTURA;
  if (regaloSabido?.cuenta === a.cuenta && vigente(regaloSabido.hasta)) return regaloSabido.promesa;
  const sabido: { cuenta: string; hasta: number | null; promesa: Promise<LecturaDelRegalo> } = { cuenta: a.cuenta, hasta: hastaDelAparato(), promesa: Promise.resolve(SIN_LECTURA) };
  const olvidar = (): LecturaDelRegalo => {
    if (regaloSabido === sabido) regaloSabido = null;
    return SIN_LECTURA;
  };
  sabido.promesa = a.acceso.estado().then((r) => {
    if (!r.ok) return olvidar();
    // Con el gratis por mes, el plazo del servidor: termina cuando termina su mes, no el del reloj del aparato.
    const g = r.datos.gratisMes;
    if (sabido.hasta !== null && g) sabido.hasta = Date.now() + g.faltaMs + 1;
    const plazo = sabido.hasta === null ? {} : { hasta: sabido.hasta };
    if (r.datos.acceso === "ninguno") return { ...SIN_LECTURA, ...plazo };
    const b = r.datos.bienvenida;
    // Sin el gratis por mes en el sitio, los sorteos de un mes siguiente no se ofrecen: el sitio promete un solo regalo.
    const seOfrece = b?.estado === "lista" && (sabido.hasta !== null || b.renovacion !== true);
    return { disponible: seOfrece && b ? b.sorteos : null, nuncaTuvo: nuncaTuvoSorteos(r.datos.acceso, b), ...plazo, ...((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && g && !b && sabido.hasta !== null ? { mesRecibido: g.mes } : {}), ...(import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS ? { leido: true as const } : {}) };
  }, olvidar);
  regaloSabido = sabido;
  return sabido.promesa;
}

/** Si la persona de esta sesión puede recibir el regalo ahora: cuántos sorteos trae, o `null` (`leerElRegalo`). */
export async function regaloDisponible(): Promise<number | null> {
  return (await leerElRegalo()).disponible;
}

/**
 * Cómo salió Recibirlos. Sin el gratis por mes en el sitio, como siempre, por los sorteos que quedan: `dado` con sorteos y
 * `sin-sorteos` sin ellos, diga lo que diga el servidor del regalo. Con el gratis por mes (`VITE_GRATIS_MES=1`), por lo que
 * dijo el servidor: `dado`, se sumaron. `lleno`, ahora no hay sorteos gratis para dar (el tope del mes, el margen, un
 * freno). `ya`, ya los había recibido (otra pestaña, otro equipo). Si la cuenta igual tiene sorteos, `lleno-con-sorteos` y
 * `ya-con-sorteos`: la línea del cupo dice que no llegó, pero el sello sigue como con `dado`. `sin-sorteos` si el servidor
 * no dijo qué pasó y no quedaron sorteos. En los dos casos, `error` si no se supo (sin red, el servicio, o no hay cómo
 * pedirlo).
 */
export type ReciboDelRegalo = "dado" | "lleno" | "ya" | "lleno-con-sorteos" | "ya-con-sorteos" | "sin-sorteos" | "error";

/**
 * «Recibirlos»: pide el regalo para la cuenta que ya tiene el acceso y vuelve a preguntar el cupo (la línea se entera
 * sola). Si el servidor contestó, en esta carga (y en este mes, con el gratis por mes) no se vuelve a ofrecer: lo da una
 * vez, y si ahora no se da, quien llama lo dice. Si no se supo, se puede ofrecer otra vez (la próxima lectura pregunta).
 * Nunca lanza.
 */
export async function recibirRegalo(): Promise<ReciboDelRegalo> {
  // El plazo del mes en que se pidió: si contesta ya en el mes siguiente, lo sabido vence y el mes nuevo se pregunta.
  // Se mira antes de cualquier espera: es el momento en que la persona tocó Recibirlos, como el mes de antes.
  const previo = regaloSabido;
  const previoVigente = previo !== null && previo.hasta !== null && vigente(previo.hasta);
  const delAparato = hastaDelAparato();
  const a = await accesoConRegalo();
  if (!a?.acceso.reclamar) return "error";
  const hasta = !gratisMesEnElBuild() ? null : previo?.cuenta === a.cuenta && previoVigente ? previo.hasta : delAparato;
  const plazo = hasta === null ? {} : { hasta };
  // Mientras se pide, no se ofrece. Si nunca tuvo sorteos, se sigue sabiendo hasta que lleguen.
  const antes = regaloSabido?.cuenta === a.cuenta ? regaloSabido.promesa : Promise.resolve(SIN_LECTURA);
  const pedido: { cuenta: string; hasta: number | null; promesa: Promise<LecturaDelRegalo> } = {
    cuenta: a.cuenta,
    hasta,
    promesa: antes.then((l) => ({ disponible: null, nuncaTuvo: l.nuncaTuvo, ...plazo }), () => SIN_LECTURA),
  };
  regaloSabido = pedido;
  let r: ResultadoDeAlta<ReclamoDelRegalo> | null = null;
  try {
    r = await a.acceso.reclamar();
    a.acceso.refrescarCupo();
  } catch {
    r = null;
  }
  if (r?.ok) {
    const { regalo, sorteos } = r.datos;
    // Contestó: ya no hay un regalo para pedir, y se sabe.
    if (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) pedido.promesa = pedido.promesa.then((l) => ({ ...l, leido: true as const }));
    const conSorteos = sorteos.quedan > 0;
    // Tuvo sorteos: ya no se dice que nunca los tuvo.
    const tuvo = (): void => {
      if (regaloSabido === pedido) pedido.promesa = Promise.resolve({ disponible: null, nuncaTuvo: false, ...plazo, ...(import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS ? { leido: true as const } : {}) });
    };
    // Sin el gratis por mes en el sitio, como siempre: con sorteos en la cuenta llegó y el sello sigue, sin ellos no.
    if (hasta === null) {
      if (!conSorteos) return "sin-sorteos";
      tuvo();
      return "dado";
    }
    // Lleno: no llegó. Sin sorteos, lo que se sabía de si tuvo sigue valiendo.
    if (regalo === "lleno") {
      if (!conSorteos) return "lleno";
      tuvo();
      return "lleno-con-sorteos";
    }
    // Ya: los había recibido, así que tuvo.
    if (regalo === "ya") {
      tuvo();
      return conSorteos ? "ya-con-sorteos" : "ya";
    }
    // Un servidor que no dice qué pasó con el regalo: como antes, por los sorteos que quedan.
    if (regalo !== "dado" && !conSorteos) return "sin-sorteos";
    tuvo();
    return "dado";
  }
  if (regaloSabido === pedido) regaloSabido = null;
  return "error";
}

/** Olvida lo que se supo del regalo (las pruebas). */
export function olvidarElRegalo(): void {
  regaloSabido = null;
}

/**
 * Tu compra con el QR del banco desde Sumar sorteos (`compra-entrada.ts`): si el servidor se la ofrece a esta cuenta, el
 * medio deducido y quién abre la ventana con el paquete elegido. `null` si no se ofrece o no se pudo bajar. Solo se llama
 * con la compra con QR en el build.
 */
async function compraConQr(
  wp: typeof import("../stellar/wallet-pollar"),
  ui: typeof import("./wallet-ui"),
  sesion: import("./cuenta-lista-acceso").SesionDelAcceso,
  acceso: { oferta: () => Promise<import("../stellar/alta-oferta").Oferta>; refrescarCupo: () => void },
): Promise<{ alQr: (producto: string) => void; medio: "qr" | "app"; compraQr: import("../stellar/alta-api").CompraQrDelEstado } | null> {
  try {
    const [{ entradaDeLaCompra, abrirTuCompra }, { porteroDeLaCompra }] = await Promise.all([import("./compra-entrada"), import("./cuenta-lista-acceso")]);
    const portero = porteroDeLaCompra(sesion);
    const entrada = await entradaDeLaCompra({ estado: () => portero.estado() });
    if (!entrada) return null;
    const alQr = (producto: string): void => {
      void (async () => {
        const oferta = await acceso.oferta();
        const elegido = [...(oferta.alta ? [oferta.alta] : []), ...oferta.paquetes].find((x) => x.id === producto);
        if (!elegido) return;
        abrirTuCompra({
          producto: elegido,
          oferta,
          compraQr: entrada.compraQr,
          billetera: wp.pollarWallet,
          portero,
          cuenta: () => ui.currentSession()?.address ?? null,
          marcaDelPago: (nota) => wp.leerMarcaDelPago(nota),
          afuera: (accion) => void afueraDeLaCompra(accion, wp, ui),
          alCerrar: (s) => {
            if (s.pago?.fase === "listo") acceso.refrescarCupo();
          },
        });
      })().catch((e: unknown) => {
        console.warn("[tinkazo] no se pudo abrir Tu compra", e);
        avisarQueNoCargo();
      });
    };
    return { alQr, medio: entrada.medio, compraQr: entrada.compraQr };
  } catch (e) {
    console.warn("[tinkazo] no se pudo bajar la compra con QR", e);
    return null;
  }
}

/** Lo que sigue fuera de Tu compra: entrar de nuevo, proteger la cuenta o usar un cupón. Lo demás solo cierra. */
async function afueraDeLaCompra(accion: import("./compra-qr").AccionDeAfuera, wp: typeof import("../stellar/wallet-pollar"), ui: typeof import("./wallet-ui")): Promise<void> {
  if (accion === "entrar") return void (wp.pollarWallet.label === "Email" ? ui.openPicker({ paso: "correo", cuenta: "proveedor" }) : ui.entrar());
  if (accion === "proteger") return void (await abrirDesdeTusDolares());
  if (accion === "usar-cupon") return void (await abrirParaElError("sello", null, { cupon: "escribir" }));
}
