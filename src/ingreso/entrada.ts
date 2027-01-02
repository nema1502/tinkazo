/**
 * El ingreso propio en la página (#557): entrar, retomar, renovar y salir, y lo que se lee con la página quieta para que la tecla
 * diga antes del toque lo que va a pasar (`tecla.ts`). Lo baja `wallet-ui.ts` con `import()` detrás del literal de la bandera.
 *
 * El momento del sorteo no se interrumpe: todo lo de una sola vez pasa acá, al entrar o al abrir la herramienta.
 * - Al entrar, en la misma ventana: Google, los términos y que el sorteo cuenta (aceptados al seguir), y enseguida Preparar este
 *   celular (o esta compu) con la sesión recién hecha, sin otra ventana de Google. Si el aparato no puede guardar la llave, o si la
 *   persona ya eligió Ahora no antes, se le ofrece la cuenta del proveedor al entrar, en su propia ventana y con su propio botón (sin un
 *   toque el navegador bloquea la de Google): Seguir con Pollar y Ahora no. Ahora no en Preparar solo cierra (#792). Después de un Ahora
 *   no, la tecla dice Elegir tu cuenta para sellar antes de armar la lista, y su toque abre esa ventana.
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
 *   dice que la llave de este aparato quedó marcada perdida, se olvida, la línea junto a la tecla lo dice una vez por pérdida (también
 *   si ya se había olvidado en otra pestaña) y la tecla ofrece prepararlo otra vez, sin abrir la pantalla sola encima (#608). Si el navegador
 *   dice que no hay red, una línea junto a la tecla lo avisa, pero la tecla sigue igual y el toque intenta: ese aviso a veces falla.
 */
import { getLang } from "../i18n";
import { cargarLlave } from "../llave/carga";
import { revisarAparato, type Aparato } from "../llave/dispositivo";
import type { AccionesDeLaPagina } from "../llave/pagina";
import { cuandoTermineLaOtraPestana } from "../llave/otra-pestana";
import { ahoraNoVigente, anotarMisCuentas, anotarSesionCortada, anotarSiAtiendeElPermiso, borrarLaPerdida, claveDeLasCuentas, enDescanso, hayCuentaGuardada, llavePerdidaEnEsteAparato, misCuentas, olvidarLasPerdidas, otraPestanaSellaHasta, pestanaGuardada } from "../llave/sin-resolver";
import { despuesDeSellar, leerEvento } from "../evento-cuenta";
import { app } from "../state";
import { cuponGuardado } from "../stellar/cupon-guardado";
import { laCuentaYaSalio } from "../ui/cuenta-tapada";
import { consumirPasoDelCupon, hayPedidoDePasoDelCupon } from "../ui/cupon-paso";
import { hayAlgoPorGuardar } from "../ui/grabacion-en-curso";
import { sorteoSinTerminar } from "../ui/logo-a-tiempo";
import { esperaALaRed, hayToqueQueEspera } from "../ui/toque-que-espera";
import { marcarPrimerOficial, practicarEnPrueba } from "../ui/modo-ui";
import { anotarLaOferta } from "../ui/oferta-de-entrada";
import { llego, mirarLaLlegada } from "../ui/recien-llegada";
import { dormirElPermiso } from "../ui/salir-de-la-llave";
import { adoptarLoDeAntes, recordarLoDeAntes } from "./adoptar";
import { renovarLaMarcaDelPiloto } from "./bandera";
import { contarQueAbrio, contarQueEntro } from "./contar-la-entrada";
import { anotarLeida, anotarSinRespuesta, buscandoLoDe, olvidarLoDeAntes, sinLeerTodavia } from "./las-de-antes";
import { pasoDespuesDeGoogle, ofertaAlAbrir, type AparatoDelMomento } from "./momento";
import { MARGEN_PARA_USARLA_MS, VENTANA_PARA_CREAR_MS, clavePersona, guardarSesionPropia, hastaCuandoCreaConLaSesion, olvidarSesionPropia, olvidarSesionesPropias, porVencer, sesionPropia, type RedDelIngreso, type SesionPropia } from "./sesion-propia";
import { olvidarPorElProveedor } from "./por-el-proveedor";
import { anotarPorUnir } from "./por-unir";
import { AVISO_QUIETA, anotarDelMomento, decirJuntoALaTecla, decirLaPerdida, enElMomento, estadoDe, fotoDeLaLista, loQueLeQueda, mirarLaListaCon, olvidarLecturas, olvidarQueSeDijoLaPerdida, ponerAcciones, seDijoLaPerdida, seEstaArmandoLaLista, seTocoLaListaDesde, teclaDe, tipoDelAparato } from "./tecla";
import { clave, type Clave } from "../personajes/clave";
import { SIN_ACEPTAR, deLaEntrada } from "../entrar-con-la-huella/enganche";
import type { CartelDeLaHuella, RespuestaDeLaLlave } from "../entrar-con-la-huella/pedir";
import { alSalir, anotarLaEntrada, pasoPorGoogle, sumarLlaves, tomarLoFirmado } from "../entrar-con-la-huella/recuerdo";
import { adoptarLaQueEntro } from "./adoptar-la-que-entro";
import { tx as textoDeLaEntrada } from "./escena/textos";
import type { FormasDeEntrar, Salio } from "./escena/ventana";
import { guardarElPase } from "../ui/premio-esperando-guardado";
import { mientrasSeOfrece } from "../ui/ya-se-ofrecio";
import { textoDelIngreso, type ClaveDelIngreso } from "./textos";
import { avisarError } from "../errores/aviso";
import { abrirVentanaDeEntrar, type Entrada, type LlaveParaLaVentana, type ModoDeLaVentana } from "./ventana";
import { prepararAManoPara } from "./vuelta-de-la-llave";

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
  /** Con la cuenta de siempre de quien ya tenía una: la ventana de entrar con el Google del proveedor y el correo. */
  entrarConLaDeSiempre(): void;
  /** Con qué más se entra en este aparato, a la vista en la ventana de entrar: el correo y la billetera. `para`: para qué se entra. */
  formas(para?: { motivo?: string | undefined; detalle?: string | undefined; volverA?: HTMLElement | undefined }): FormasDeEntrar;
  /** Los términos quedan aceptados (los de siempre, `terminos-al-sellar.ts`). */
  anotarTerminos(): void;
  /** El navegador de una app. */
  enApp(): boolean;
  /** Si el proveedor está en este armado: con su correo, y con su cuenta para sellar de otra forma. */
  hayCorreo?(): boolean;
  /** Entrar, desde la tecla: la página decide si pide la huella o abre la ventana (#557). Solo con esa bandera. */
  entrar?(para: { motivo: string; volverA?: HTMLElement }): void;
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
/** Lo más que la tecla espera a que un aparato nuevo quede listo solo, con la llave que abrió la puerta (#557). Después ofrece prepararlo. */
export const TOPE_DE_QUEDAR_LISTO_MS = 20_000;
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
 * Hay otra ventana abierta: la de entrar, Tu cuenta, una pantalla de la llave, el paso de la cuenta o el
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
    // Mis sorteos deja de decir que los busca: la próxima lectura los trae.
    if (buscandoLoDe(persona)) {
      anotarSinRespuesta(persona);
      pintarMisSorteos(p, persona);
    }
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
  // Mientras se leía pudo empezar un sorteo, incluso un toque que seguirá solo al volver la red.
  if (sorteoEnCurso()) return;
  // En otra pestaña se tocó Salir mientras se leía, y acá falta guardar su sorteo: esta cuenta sale cuando termine.
  if (r.tipo === "entrar" && esperaASuSorteo(p)) return;
  if (r.tipo === "entrar") {
    // El servicio dijo que la sesión venció o se cortó en otro lado: se sale, con la página quieta.
    const laDeAhora = sesionPropia(red, Date.now(), undefined, false);
    olvidarSesionPropia(red);
    deEstaPagina = null;
    l.m.olvidarSesion(red);
    // Cortada desde otro aparato: lo que confirmó para todo el evento se fue con esa sesión, y al volver a entrar confirma otra vez.
    // Si mientras se leía volvió a entrar en otra pestaña, lo que ya confirmó ahí sigue: se va solo lo de antes de esa sesión.
    if (r.cortada !== undefined && !(laDeAhora !== null && laDeAhora.vence > s.vence && anotarSesionCortada(red, laDeAhora.vence - 1, almacen()))) dormirElPermiso();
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
  // Si otra pestaña está sellando con ella, acá no cambia nada: se vuelve a leer cuando termine (#663).
  const marcadas = hayCuentaGuardada(red, almacen(), persona) ? r.estado.llaves.filter((x) => x.estado === "perdida").map((x) => x.cuenta) : [];
  const laUsaOtra = marcadas.length > 0 && otraPestanaSellaHasta(red, marcadas, Date.now(), almacen(), pestanaGuardada(almacenDeLaPestana())) !== null;
  if (laUsaOtra) releerCuandoTermineLaOtra(p, red, marcadas);
  const perdida = !laUsaOtra && olvidarLasPerdidas(red, persona, r.estado.llaves, almacen());
  // Y desde ahora se sabe qué es suyo: la tecla puede ofrecer preparar, y lo de otras personas deja de contar como suyo.
  const primera = sinLeerTodavia(persona);
  anotarLeida(persona);
  // Las cuentas con que selló en sus otros aparatos, ya: Mis sorteos los trae en esta misma visita, también la primera (#792).
  const antesDeSaber = misCuentas(red, persona, almacen()).cuentas.length;
  anotarMisCuentas(red, persona, r.estado.llaves.filter((x) => x.estado !== "creando" && x.estado !== "rechazada").map((x) => x.cuenta), almacen());
  const deOtroAparato = misCuentas(red, persona, almacen()).cuentas.length > antesDeSaber;
  anotarDelMomento({ quedan: r.estado.sorteos.quedan, evento: leerEvento(r.estado.evento), delMes: regalo.estado === "disponible", leida: true, de: persona, fallo: null });
  avisarDelEvento();
  // La línea de que la cuenta tardaba (o de que se estaba retomando, o de que no se pudo) ya no dice la verdad.
  sacarLaLinea("inRetomandoTarda");
  sacarLaLinea("inRetomandoLinea");
  sacarLaLinea("inNoLeimos");
  if (cambio || primera || deOtroAparato) pintarMisSorteos(p, persona);
  // La llave de este aparato, si la persona pasó por Google y el servicio la tiene activa, abre también la puerta la próxima vez (#557). Y la
  // que pidió ese Google, si es suya. Esto corre muchas veces por visita: no toca a las que se les dijo que no.
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && pasoPorGoogle(red)) {
    const activas = r.estado.llaves.filter((x) => x.estado === "activa");
    const deAca = l.m.estado.cuentasDe(red, persona, almacen()).filter((c) => activas.some((x) => x.cuenta === c.cuenta)).map((c) => c.credentialId);
    sumarLlaves(red, deAca, activas.map((x) => x.credentialId));
  }
  // Lo mismo con lo que sabe la llave de la página, si ya bajó.
  void llaveDelSello().then((ls) => ls.laLlave()?.refrescarMisCuentas()).catch(() => undefined);
  p.repintar();
  // Y la línea junto a la tecla dice por qué: este aparato ya no puede sellar. También si la cuenta ya se había olvidado en otra
  // pestaña o antes de recargar: lo dice la marca que deja olvidarla, hasta que el aparato quede preparado otra vez.
  if (perdida) olvidarQueSeDijoLaPerdida(persona);
  if (laUsaOtra) return;
  if (hayCuentaGuardada(red, almacen(), persona)) recuperarLaLlave(red, persona);
  else if (perdida || llavePerdidaEnEsteAparato(red, persona, Date.now(), almacen())) void decirLaPerdidaAlAbrir(p, red, persona);
}

/**
 * La lectura terminó y Mis sorteos todavía dice que los busca: algo falló al anotar la respuesta, o empezó un sorteo en el medio. Deja de
 * decirlo. En el momento del sorteo no se pinta nada: la lectura de la lista siguiente los trae.
 */
function dejarDeBuscar(p: PuenteDelSitio, persona: string): void {
  if (p.persona() !== persona || !buscandoLoDe(persona)) return;
  anotarSinRespuesta(persona);
  if (!enElMomento()) pintarMisSorteos(p, persona);
}

/** Vuelve a pintar Mis sorteos de `persona`, que le pregunta a la cadena si se supo de otra cuenta suya. Nunca lanza. */
function pintarMisSorteos(p: PuenteDelSitio, persona: string): void {
  void import("../ui/history").then((h) => p.persona() === persona && h.renderHistory(persona)).catch(() => undefined);
}

/** enElMomento incluye la lista sellada aun con el resultado a la vista. */
const sorteoEnCurso = (): boolean => enElMomento() || sorteoSinTerminar() || hayToqueQueEspera() || esperaALaRed();

function recuperarLaLlave(red: RedDelIngreso, persona: string): void {
  olvidarQueSeDijoLaPerdida(persona);
  borrarLaPerdida(red, persona, almacen());
}

/** Ya se espera a la pestaña que sella: las lecturas que llegan mientras tanto no suman otra espera. */
let esperandoALaOtra = false;
function releerCuandoTermineLaOtra(p: PuenteDelSitio, red: RedDelIngreso, cuentas: readonly string[]): void {
  if (esperandoALaOtra) return;
  esperandoALaOtra = true;
  cuandoTermineLaOtraPestana({ red, cuentas, almacen, miPestana: pestanaGuardada(almacenDeLaPestana()) }, () => {
    esperandoALaOtra = false;
    void releer(p, true);
  });
}

/**
 * La línea de la llave perdida, al abrir la herramienta: con la portada a la vista no se escribe ni se anuncia, porque ahí no hay tecla
 * de la que hablar. Si mientras tanto el aparato volvió a estar listo, empezó un sorteo o entró otra persona, no se dice.
 */
async function decirLaPerdidaAlAbrir(p: PuenteDelSitio, red: RedDelIngreso, persona: string): Promise<void> {
  await cuandoSeAbraLaHerramienta();
  decirLaPerdidaDe(p, red, persona);
}

/**
 * La línea junto a la tecla de la llave perdida (#608), según lo que la tecla ofrece: si dice Preparar, que se puede preparar otra vez.
 * Si ofrece otra cosa (Ahora no vigente, o un aparato sin bloqueo de pantalla), solo que este aparato ya no sella, y la tecla dice lo
 * que sí se puede hacer. Si no se pudo decir (sin tecla, o empezó un sorteo), la marca queda para la lectura siguiente.
 */
const decirLaPerdidaDe = (p: PuenteDelSitio, red: RedDelIngreso, persona: string): void =>
  decirLaPerdida(persona, () => p.persona() === persona && !sorteoEnCurso() && !hayCuentaGuardada(red, almacen(), persona), idioma);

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
      dejarDeBuscar(p, persona);
    });
  leyendo = lectura;
  return lectura;
}

/**
 * En otra pestaña se tocó Salir y esta conserva la cuenta hasta que su sorteo quede guardado, con su tope (#718): que la sesión guardada ya
 * no esté no es que venció. Sin la cuenta ese sorteo no se guarda. La suelta `wallet-ui.ts` cuando termina.
 */
const esperaASuSorteo = (p: PuenteDelSitio): boolean => laCuentaYaSalio() && hayAlgoPorGuardar(p.persona() ?? undefined);

/**
 * La sesión propia de la página venció (o le queda menos que el margen para usarla) con la página abierta: nadie lo notaba y la tecla
 * seguía diciendo Sellar. Con la página quieta, la persona sale de esta página y la línea junto a la tecla dice por qué, así la tecla
 * pide entrar antes del toque. Nunca con una lista sellada ni en el momento del sorteo: la lista siguiente vuelve a mirar. La guardada
 * no se borra desde acá (el aviso del almacén sacaría a las otras pestañas en medio de un sorteo): cada una sale al quedar quieta.
 */
function salirSiVencio(p: PuenteDelSitio): void {
  if (!p.persona()?.startsWith("tk:") || app.frozen || enElMomento() || esperaASuSorteo(p)) return;
  salir(true);
  p.ponerSesion(null);
  decirJuntoALaTecla("inSesionTermino", idioma());
}

let vigilando = false;
/** Lo que hace volver a leer, y la red caída para la tecla. Una vez por página. */
function vigilar(p: PuenteDelSitio): void {
  if (vigilando) return;
  vigilando = true;
  if (import.meta.env.VITE_PERMISO === "1") mirarLaLlegada();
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
      if (document.getElementById("llave-espera")?.textContent === textoDelIngreso("inSinRedLinea", idioma())) decirJuntoALaTecla(null, idioma());
    }
  };
  window.addEventListener("online", red);
  window.addEventListener("offline", red);
  anotarDelMomento({ redCaida: typeof navigator !== "undefined" && navigator.onLine === false });
}

/** La línea de junto a la tecla dice que no hay red: al volver, se saca (si sigue diciendo eso). */
let avisoSinRed = false;

/** La página se entera de lo que se supo del evento de hoy: la línea junto a la tecla lo dice (`ui/cupo-patrocinio.ts`). */
const avisarDelEvento = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:evento"));

/**
 * Descuenta un sorteo de lo leído, si se sabía cuántos quedaban: nunca frena de más, y la lectura siguiente lo corrige. Si el servicio
 * cuenta el evento entero como uno, descuenta lo que gastó ese sello, que puede ser nada.
 */
function descontarUno(p: PuenteDelSitio): void {
  const persona = p.persona();
  const e = persona ? estadoDe({ red: p.red(), sesion: { label: "Tinkazo", address: persona }, retomando: false, llave: true, ganadores: 1 }) : null;
  if (!persona || !e || e.quedan === null) return;
  if (!e.evento) return anotarDelMomento({ quedan: Math.max(0, e.quedan - 1), de: persona });
  const premios = app.frozen?.numWinners ?? 1;
  anotarDelMomento({ ...despuesDeSellar(e.evento, e.quedan, premios), de: persona });
  avisarDelEvento();
}

/**
 * Las salidas de una pantalla de la llave abierta desde el ingreso (al entrar, al abrir la herramienta o desde la tecla), sin un toque
 * de sellar de por medio. Toda salida vuelve a la tecla, que dice lo que sigue, y vuelve a leer lo que queda.
 * - Sellar la lista (Recibí tus sorteos, Probar de nuevo): si la tecla sella, es su mismo toque, con el desbloqueo en ese gesto. Si no,
 *   el foco va a la tecla.
 * - Ahora no: solo la tecla, que se repinta (queda anotado en el aparato y la tecla lo lee). No se abre nada más (#792).
 * - Sellar de otra forma: la ventana de la cuenta del proveedor, que lo nombra antes de ir. El cupón, su caja.
 * - Aparato listo, al entrar: la pantalla se cierra sola y la tecla lo dice. No hay lista que sellar todavía.
 */
function accionesDeLaTecla(ls: typeof import("../ui/llave-sello"), p: PuenteDelSitio): AccionesDeLaPagina {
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
    // El cupón con la llave (#552), a nombre de la persona. Si el servicio no lo atiende ahora, lo dice junto a la tecla.
    // Sellar de otra forma, después de una falla: su ventana, que dice a dónde va antes de ir. Preparar no se repite ahí: acaba de fallar.
    otraForma: (o) => {
      if (!o?.cupon) {
        volver();
        tocarElProveedor(p, false);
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
    // Ahora no solo cierra (#792): la tecla dice lo que sigue, y desde ahí elige la persona.
    ahoraNo: volver,
    alQuedarListo: (sorteos) => {
      const persona = p.persona();
      if (persona) recuperarLaLlave(p.red(), persona);
      if (persona && sorteos !== null) anotarDelMomento({ quedan: sorteos, de: persona });
      // Este aparato recién quedó listo: es el momento de ofrecer confirmar una sola vez (issue 850), si nada tarda.
      if (import.meta.env.VITE_PERMISO === "1") llego();
      volver();
      decirJuntoALaTecla(tipoDelAparato() === "compu" ? "inCompuListo" : "inCelularListo", idioma());
      tecla()?.focus();
    },
  };
}

/**
 * El cupón que llegó en el enlace (`cupon-enlace.ts`) y quedó guardado en la pestaña: con la sesión propia se usa con la llave, ya
 * escrito, al entrar o al abrir la herramienta. También si la persona tocó Tengo un cupón en Prueba (`cupon-paso.ts`): la página pasó a
 * Oficial para eso, y la caja se abre vacía para escribirlo. Es lo de una sola vez: nunca en el momento del sorteo ni encima de otra
 * ventana. Si el servicio no atiende el cupón ahora, lo dice junto a la tecla y el cupón queda guardado. Devuelve si se abrió, cuando se
 * cierra.
 */
async function ofrecerElCupon(p: PuenteDelSitio, persona: string): Promise<boolean> {
  const aTiempo = (): boolean => p.persona() === persona && !enElMomento() && !hayOtraVentana();
  const loPidio = hayPedidoDePasoDelCupon();
  if ((cuponGuardado() === null && !loPidio) || !aTiempo()) return false;
  try {
    const m = await import("../ui/llave-comprado");
    const l = await m.loCompradoConLaLlave(document.getElementById("btn-freeze"));
    if (!aTiempo()) return false;
    // Se abre o se dice por qué no: el pedido ya tuvo su respuesta, y no vuelve solo en la próxima carga.
    if (loPidio) consumirPasoDelCupon();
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
 * no de antes. La que sigue ahí mismo a un fallo de preparar no lo repite. El toque de la tecla, que la persona da después, sí lo ofrece
 * siempre. Sin el Google del proveedor en este armado no se abre: prometería una ventana que no hay (#737).
 */
function ofrecerElProveedor(p: PuenteDelSitio, conPreparar = false): boolean {
  if (enElMomento() || hayOtraVentana() || p.hayCorreo?.() === false) return false;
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
  if (!ofrecerElProveedor(p, true) && !hayOtraVentana()) p.entrarConElProveedor();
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

/**
 * Usar un cupón con Quiero más eventos (#775): Tu cuenta lo ofrece apenas se cierra el resultado, con la lista sellada todavía en la página.
 * El toque mira lo mismo que miró Tu cuenta para mostrar el botón, y otra vez cuando bajó la llave, así no queda mudo. Lo que mira baja con
 * `import()`: apagado no viaja nada de más.
 */
async function cuponConElResultadoCerrado(p: PuenteDelSitio): Promise<void> {
  const m = await import("./resultado-cerrado").catch(() => null);
  if (!m) return decirJuntoALaTecla("inNoAbrio", idioma());
  if (m.enPlenoMomento()) return;
  await conLaLlave((ls) => (m.enPlenoMomento() ? undefined : accionesDeLaTecla(ls, p).otraForma({ cupon: true })));
}

/** Sumar sorteos sin comprar: los del mes o un cupón, en la pantalla de la llave. */
const mostrarSumar = (p: PuenteDelSitio, ls: LlaveDelSello, lp: LlaveDeLaPagina): void =>
  lp.mostrarFallo("F8", accionesDeLaTecla(ls, p), { sumar: true, ...((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && loQueLeQueda(p.persona() ?? "") === 0 ? { sinNinguno: true } : {}) });

/**
 * Sumar sorteos con la compra con Mis dólares prendida (#725): su hoja, y si acá no corresponde (la venta cerrada) o no bajó, la pantalla de
 * siempre. En el momento del sorteo no se abre nada: se mira acá y otra vez cuando bajó.
 */
async function sumarOFallo(p: PuenteDelSitio): Promise<void> {
  // Un pack de eventos (#486), si el servicio lo vende ahora. Si no, o con un cupón, lo de siempre.
  if (import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") {
    const tecla = document.getElementById("btn-freeze");
    tecla?.setAttribute("aria-busy", "true");
    const pack = await import("../packs/arranque").then((m) => m.comprarUnPack()).catch(() => null);
    tecla?.removeAttribute("aria-busy");
    if (pack !== null) return;
  }
  if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1") {
    const tecla = document.getElementById("btn-freeze");
    tecla?.setAttribute("aria-busy", "true");
    const m = await import("../ui/comprar-flujo").catch(() => null);
    tecla?.removeAttribute("aria-busy");
    if (m && (await m.sumarConLaPropia()) !== null) return;
  }
  await conLaLlave((ls, lp) => mostrarSumar(p, ls, lp));
}

const conElFocoEnLaTecla = (): { volverA?: HTMLElement } => {
  const volverA = document.getElementById("btn-freeze");
  return volverA ? { volverA } : {};
};

/** Las acciones de la tecla cuando dice otra cosa que Sellar (`tecla.ts`). */
function ponerLasAcciones(p: PuenteDelSitio): void {
  ponerAcciones({
    "abrir-entrar": () => ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && p.entrar ? p.entrar({ motivo: textoDeLaEntrada("tMotivo"), ...conElFocoEnLaTecla() }) : abrirLaVentana(p, "entrar", undefined, { motivo: textoDeLaEntrada("tMotivo"), volverA: document.getElementById("btn-freeze") ?? undefined, enLaTecla: true })),
    "abrir-navegador": () => abrirLaVentana(p, "app"),
    // Nunca en el momento del sorteo, tampoco desde Tu cuenta abierta antes (#694): se mira al tocar y otra vez cuando bajó la llave.
    "abrir-preparar": () => void (enElMomento() ? undefined : conLaLlave((ls, lp) => (enElMomento() ? undefined : lp.abrirAparato(accionesDeLaTecla(ls, p))))),
    "abrir-proveedor": () => p.entrarConElProveedor(),
    // El toque de Elegir tu cuenta para sellar: su ventana, que dice antes con qué cuenta se sigue y deja preparar este aparato (#694).
    "ofrecer-proveedor": () => tocarElProveedor(p, true),
    "ofrecer-campana": () => tocarElProveedor(p, false),
    "ofrecer-otra-forma": () => tocarElProveedor(p, false),
    // La cuenta de siempre de quien ya tenía cuenta pudo ser de Google o de correo: la ventana de entrar trae las dos.
    "abrir-de-siempre": () => p.entrarConLaDeSiempre(),
    "recibir-del-mes": () => recibirDelMes(p),
    "abrir-sumar": () => void (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" || import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto" ? sumarOFallo(p) : conLaLlave((ls, lp) => mostrarSumar(p, ls, lp))),
    // El tope de sorteos lleno: a Prueba, con la lista puesta. Si no se pudo pasar, la línea lo dice.
    "abrir-prueba": () => void (practicarEnPrueba() ? undefined : decirJuntoALaTecla("inNoAbrio", idioma())),
    // Tengo un cupón de la ventana Oficial o Prueba. Nunca en el momento del sorteo: se mira al tocar y otra vez cuando bajó la llave.
    "abrir-cupon": () => void (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS ? cuponConElResultadoCerrado(p) : enElMomento() ? undefined : conLaLlave((ls) => (enElMomento() ? undefined : accionesDeLaTecla(ls, p).otraForma({ cupon: true })))),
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
  // Una sola mirada para todos los que esperan: con la portada a la vista, cada lectura puede pedir esto otra vez.
  return (abriendose ??= new Promise((listo) => {
    const mirada = new MutationObserver(() => {
      if (cuerpo.dataset.vista !== "app") return;
      mirada.disconnect();
      abriendose = null;
      listo();
    });
    mirada.observe(cuerpo, { attributes: true, attributeFilter: ["data-vista"] });
  }));
}
let abriendose: Promise<void> | null = null;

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
function sacarLaLinea(clave: ClaveDelIngreso): void {
  if (document.getElementById("llave-espera")?.textContent === textoDelIngreso(clave, idioma())) decirJuntoALaTecla(null, idioma());
}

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
  const conLaHuella = (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") ? loQueContestoLaLlave : null;
  if (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") {
    loQueContestoLaLlave = null;
    deLaEntrada.confirmar = (para) => confirmarConGoogle(p, para);
  }
  await sembrarLaSesionDeLaLlave(s, red);
  const aparato = await mirarElAparato();
  const persona = clavePersona(s);
  /** Este aparato todavía se está dejando listo solo: la red tarda. */
  let quedandoListo = false;
  // Entró con una llave que su sistema copió a este aparato: queda listo solo, sin otra huella, antes de decidir qué ofrecerle (#557).
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && conLaHuella && !hayCuentaGuardada(red, almacen(), persona)) {
    quedandoListo = true;
    // La tecla dice Retomando tu cuenta, y no Preparar, hasta que termine. Con su tope: nadie queda esperando a una red que no contesta.
    anotarDelMomento({ quedandoListo: persona });
    const suelta = (): void => {
      clearTimeout(reloj);
      if (p.persona() !== persona || !estadoDe({ red, sesion: { label: "Tinkazo", address: persona }, retomando: false, llave: false, ganadores: 1 }).quedandoListo) return;
      anotarDelMomento({ quedandoListo: null });
      p.repintar();
    };
    const reloj = setTimeout(suelta, TOPE_DE_QUEDAR_LISTO_MS);
    await conTope(dejarloListo(p, s, conLaHuella).finally(() => (quedandoListo = false, suelta())), TOPE_DE_LA_LECTURA_MS);
  }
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
  const ahoraNo = ahoraNoVigente(red, ahora, persona, almacen());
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
    // Recién puso la huella y su aparato todavía se está dejando listo: preparar le pediría Google encima. Si no queda, lo ofrece la tecla.
    else if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && quedandoListo) return;
    else if (paso === "preparar" && leida) {
      const ls = await llaveDelSello().catch(() => null);
      const lp = ls?.laLlave();
      const espera = await loQueLoEspera();
      // Preparar crea con la sesión recién hecha mientras el servicio la acepta. Pasado eso, la pantalla pide Google otra vez y dice por qué.
      if (ls && lp?.prepararConSesion && p.persona() === persona && !enElMomento() && !hayOtraVentana() && !seTocoLaListaDesde(lista)) lp.prepararConSesion({ ...accionesDeLaTecla(ls, p), ...espera }, { sesion: s.sesion, sujeto: s.sujeto, nombre: s.nombre || null, sirveHasta: hastaCuandoCreaConLaSesion(s) });
    }
    return;
  }
  if (sinOfrecer) return;
  await ofrecerAlAbrir(p, persona);
}

/** Lo que trajo un pack se gasta solo con la huella: si lo está esperando, al preparar el aparato se le dice cuánto es (#486). */
async function loQueLoEspera(): Promise<{ para?: { titulo: string; linea: string } }> {
  if (!(import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto")) return {};
  const para = await import("../packs/arranque").then((m) => m.loQueLoEspera()).catch(() => null);
  return para ? { para } : {};
}

/** Lo que contestó la llave de quien acaba de entrar con la huella, hasta que se decide qué ofrecerle. */
let loQueContestoLaLlave: RespuestaDeLaLlave | null = null;

/** Deja listo este aparato con la llave que abrió la puerta. Si termina después de lo que se la espera, la tecla se entera igual. */
async function dejarloListo(p: PuenteDelSitio, s: SesionPropia, r: RespuestaDeLaLlave): Promise<void> {
  const l = await laLlaveDelArmado();
  const persona = clavePersona(s);
  if (l && (await adoptarLaQueEntro(l, s, persona, r)) && p.persona() === persona) p.repintar();
}

/**
 * Quien entró con la huella no trae su correo. Lo que lo necesita (sus dólares y comprar) lo pide con la ventana de renovar, que dice para qué.
 * La pide un toque, así que se abre en el acto, también con el resultado del sorteo ya cerrado y la lista sellada en la página. Devuelve si
 * confirmó.
 */
function confirmarConGoogle(p: PuenteDelSitio, para: "dolares" | "comprar"): Promise<boolean> {
  const hayUna = (): boolean => document.querySelector(".in-ventana") !== null;
  if (hayUna()) return Promise.resolve(false);
  return new Promise((listo) => {
    abrirLaVentana(p, "renovar", undefined, { alTerminar: listo, detalle: textoDeLaEntrada(para === "dolares" ? "huellaDolares" : "huellaComprar") });
    // No se abrió (ya salió), o adentro de una app, donde Google no deja confirmar: nadie queda esperando.
    if (!hayUna() || p.enApp()) listo(false);
  });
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
  if (!s || clavePersona(s) !== persona || p.persona() !== persona || hayOtraVentana()) return;
  // Quien tocó Tengo un cupón en Prueba está esperando su caja, y su lista ya escrita vino con ella: ese pedido no lo frena la lista.
  if (!hayPedidoDePasoDelCupon() && seEstaArmandoLaLista()) return;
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
  if (oferta === "preparar") {
    if (sorteoEnCurso()) return;
    // Sin cuentas, el estado se lee de fondo y la marca de antes de recargar puede llegar primero.
    if (llavePerdidaEnEsteAparato(red, persona, ahora, almacen())) decirLaPerdidaDe(p, red, persona);
    if (seDijoLaPerdida(persona)) return;
  }
  // Canceló el aviso del sistema, o preparar falló, hace unas horas: la tecla lo sigue ofreciendo, y la pantalla no se abre sola (#694).
  if (oferta === "preparar" && enDescanso(red, persona, almacenDeLaPestana(), almacen(), ahora)) return;
  if (oferta === "preparar") {
    const ls = await llaveDelSello().catch(() => null);
    const espera = await loQueLoEspera();
    if (p.persona() === persona && !seDijoLaPerdida(persona) && !sorteoEnCurso() && !seEstaArmandoLaLista() && !hayOtraVentana()) ls?.laLlave()?.abrirAparato({ ...accionesDeLaTecla(ls, p), ...espera });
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
  // Con la huella no hubo ninguna línea de los términos a la vista, y al confirmar después con Google tampoco.
  const sinAceptar = (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && (e.con === "key" || renovando?.acepto === SIN_ACEPTAR);
  const s: SesionPropia = { sesion: e.sesion, vence: e.vence, sujeto: e.sujeto, google: ahora, acepto: sinAceptar ? SIN_ACEPTAR : ahora, nombre: e.perfil.nombre, foto: e.perfil.foto, correo: e.perfil.correo };
  if (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") {
    // Con la huella no se confirmó con Google: con esa sesión el servicio no deja sumar otra llave, y la pantalla no lo ofrece.
    if (e.con === "key") s.google = ahora - VENTANA_PARA_CREAR_MS - 1;
    anotarLaEntrada(p.red(), e.con ?? "google", ahora);
    loQueContestoLaLlave = e.respuesta ?? null;
    // La huella había pedido este Google: con la sesión nueva, desde la próxima vez abre sola.
    const firmado = e.con === "key" ? null : tomarLoFirmado(p.red());
    if (firmado) void import("../entrar-con-la-huella/confirmar").then((m) => m.confirmarConLaSesion(firmado, e.sesion)).catch(() => undefined);
    // Su Google abre la cuenta de un correo: este aparato lo anota, como al entrar con ese Google, y al confirmar con él sabe que es suya.
    const { deGoogle } = e;
    if (deGoogle) void laLlaveDelArmado().then((l) => l?.m.estado.anotarUnida(p.red(), deGoogle, e.sujeto, almacen()));
    if (e.con === "key") void import("../entrar-con-la-huella/contar-la-huella").then((m) => m.contarQueEntro(p.red())).catch(() => undefined);
  }
  // Si el navegador no deja guardar, vale para esta página.
  deEstaPagina = guardarSesionPropia(p.red(), s) ? null : { red: p.red(), s };
  // Con la huella no hay un token de Google con que preguntarle a la sala por sus premios: queda el pase que firmó el servicio, donde va el de la
  // sala, y al ponerse la sesión la página pregunta con él (`src/ui/premio-esperando.ts`).
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && import.meta.env.VITE_CUENTA_DEL_PREMIO === "1" && e.premio) guardarElPase(clavePersona(s), e.premio);
  // Entró con el Google de Tinkazo: lo que eligió antes de seguir por el proveedor ya no manda al cargar.
  olvidarPorElProveedor(p.red());
  // En el piloto, la marca vale lo mismo que la sesión que se acaba de abrir: la sesión no queda guardada sin uso cuando la marca vence.
  renovarLaMarcaDelPiloto();
  // Siguió con la línea de los términos y la de que el sorteo cuenta a la vista: quedan aceptados y no se preguntan al sellar.
  if (!sinAceptar) p.anotarTerminos();
  if (renovando) {
    p.ponerSesion(s);
    const ofrecido = despuesDeEntrar(p, s, false);
    if (import.meta.env.VITE_PRECIO_EMPRESA === "1" || import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") mientrasSeOfrece(ofrecido);
    return;
  }
  // Con la huella se cuenta aparte, arriba.
  if (e.con !== "key") contarQueEntro(e.con ?? "google", p.red());
  marcarPrimerOficial();
  // Lo que se leyó de quien estaba antes no es de esta persona. Lo de antes que este navegador ya sabía de ella, sí.
  if (p.persona() !== clavePersona(s)) olvidarLecturas();
  recordarLoDeAntes(p.red(), clavePersona(s), almacen());
  // Lo que dice la lista al entrar: si mientras se lee su cuenta la persona la cambia, nada se le abre encima.
  const lista = fotoDeLaLista();
  if (import.meta.env.VITE_PERMISO === "1") {
    mirarLaLlegada();
    llego();
  }
  p.ponerSesion(s, true);
  // Alguien acaba de entrar: con la cara nueva, su personaje lo saluda (`src/ui/ventanas/`). Sin ella nadie lo escucha. En el momento
  // del sorteo (la lista sellada, la espera, el show) no sale nada encima.
  if (!enElMomento()) document.dispatchEvent(new Event("tinkazo:entro"));
  const ofrecido = despuesDeEntrar(p, s, true, lista);
  anotarLaOferta(ofrecido);
  // Quien llegó por el enlace de sumar eventos la ve recién cuando se ofreció todo esto (`ui/sumar-desde-un-enlace.ts`).
  if (import.meta.env.VITE_PRECIO_EMPRESA === "1" || import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") mientrasSeOfrece(ofrecido);
}

if (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") {
  deLaEntrada.entrar = (p, { tipo: _, nombre, ...e }) => {
    // Mientras se pedía pudo entrar alguien por otro lado: manda esa.
    if (p.persona() !== null) return;
    cerrarLaVentanaDeEntrar();
    alEntrar(p, { ...e, con: "key", perfil: { nombre, foto: "", correo: "" } });
  };
  deLaEntrada.decir = (cartel) => decirEnLaDeEntrar?.(cartel);
}

/** Lo de la llave para la ventana de renovar está bajando: un toque de entrar no abre otra. */
let abriendo = false;

/** Cuántas ventanas pidió la persona con un toque: si pidió una mientras bajaba lo de renovar, renovar le deja el lugar. */
let pedidas = 0;

/** Cómo cerrar la ventana de entrar abierta, si hay una. */
let cerrarLaDeEntrar: ((entro?: boolean) => void) | null = null;
/** Y cómo decir en ella que la huella no abrió (#557). */
let decirEnLaDeEntrar: ((cartel: CartelDeLaHuella) => void) | undefined;

/**
 * Cierra la ventana de entrar, si quedó abierta: entró alguien sin pasar por ella (otra pestaña, una retoma que llegó tarde o la cuenta
 * del proveedor). Ahí ya no tiene nada que hacer, y entrar con otra cuenta en ella cambiaría la sesión sin que la persona lo note.
 */
export function cerrarLaVentanaDeEntrar(): void {
  const cerrar = cerrarLaDeEntrar;
  cerrarLaDeEntrar = null;
  // Se cierra porque ya hay alguien adentro, no porque se arrepintió.
  cerrar?.(true);
}

/**
 * Mientras la persona elige su cuenta, se le pregunta al servicio si atiende el permiso por horas (issue 850): la pantalla de Preparar
 * sale apenas vuelve, y su línea dice si con eso alcanza para todo el evento. No se espera: sin la respuesta, no promete nada.
 */
const preguntarPorElPermiso =
  (red: RedDelIngreso) =>
  <L extends Awaited<ReturnType<typeof laLlaveDelArmado>>>(l: L): L => {
    if (import.meta.env.VITE_PERMISO === "1" && l) void l.ctx.cliente.atiendeElPermiso().then((r) => anotarSiAtiendeElPermiso(red, r, almacen())).catch(() => undefined);
    return l;
  };

/**
 * Lo más que se espera lo de la llave. La ventana de entrar se abre en el acto, con Un momento, y el botón de Google se monta cuando
 * llega. Si no llegó a tiempo (datos móviles flojos), la ventana dice No pudimos entrar y deja Correo y Billetera.
 */
export const TOPE_DE_LA_VENTANA_MS = 8_000;

/**
 * Abre la ventana de entrar (o la de renovar, la de la app o la del proveedor).
 * - Entrar la pide un toque: se abre en el acto, con lo de la llave por llegar. Nadie toca un botón que no hace nada.
 * - La de la app y la del proveedor no usan lo de la llave: se abren sin esperarlo.
 * - Renovar no la pidió un toque y usa lo de la llave: se espera, con tope, y antes de abrir se vuelve a mirar que siga la misma
 *   persona, que no haya empezado un sorteo ni otra ventana, y `aTiempo` (que no esté armando la lista).
 * - Renovar para otra cosa (`alTerminar`, #557) sí la pidió un toque: se abre en el acto, como entrar. Quien llama miró que no sea el momento.
 * - La del proveedor se abre también mientras baja lo de renovar: ese toque no queda mudo, y renovar se ofrece la próxima vez.
 */
export function abrirLaVentana(p: PuenteDelSitio, modo: ModoDeLaVentana = "entrar", aTiempo: () => boolean = () => true, extra: { conPreparar?: boolean; motivo?: string | undefined; detalle?: string | undefined; paso?: "correo" | "billetera" | undefined; cupon?: boolean | undefined; volverA?: HTMLElement | undefined; cartel?: CartelDeLaHuella | undefined; alTerminar?: (confirmo: boolean) => void; enLaTecla?: boolean } = {}): void {
  const aPedido = (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && extra.alTerminar !== undefined;
  // Con alguien ya adentro, entrar no tiene nada que abrir: la retoma de su sesión llegó antes que la ventana. Renovar y la de la app
  // no las pidió un toque de entrar: nunca en el momento del sorteo.
  if ((abriendo && modo !== "proveedor" && !aPedido) || document.querySelector(".in-ventana") || (modo === "entrar" && p.persona() !== null) || (modo !== "entrar" && !aPedido && enElMomento())) return;
  if (modo === "entrar") contarQueAbrio(extra.enLaTecla === true);
  const real: ModoDeLaVentana = modo !== "app" && p.enApp() ? "app" : modo;
  const llaveDeLaVentana = (): Promise<LlaveParaLaVentana | null> =>
    conTope(laLlaveDelArmado().then(preguntarPorElPermiso(p.red())), TOPE_DE_LA_VENTANA_MS).then((l) => (l ? { montarIngreso: l.m.montarIngreso, cliente: l.ctx.cliente, clienteDeGoogle: l.ctx.clienteDeGoogle, red: p.red() } : null));
  const abrir = (llave: LlaveParaLaVentana | null | Promise<LlaveParaLaVentana | null>, s: SesionPropia | null): void => {
    const v = abrirVentanaDeEntrar({
      modo: real,
      llave,
      // Si lo de la llave no llegó a tiempo, Probar de nuevo lo vuelve a pedir, con el mismo tope.
      otraVezLaLlave: llaveDeLaVentana,
      alEntrar: (e) => alEntrar(p, e, s),
      // Renovar es con la misma cuenta: el correo, si se sabe, y siempre el resumen.
      ...(s ? { sujetoDeLaSesion: s.sujeto, ...(s.correo ? { correoDeLaSesion: () => s.correo } : {}) } : {}),
      formas: real === "entrar" || real === "app" ? conLoQueSeAcepta(p.formas(extra)) : {},
      ...(extra.motivo ? { motivo: extra.motivo } : {}),
      ...(extra.detalle ? { detalle: extra.detalle } : {}),
      ...(extra.paso ? { paso: extra.paso } : {}),
      ...(extra.cupon ? { cupon: true } : {}),
      ...(extra.volverA ? { volverA: extra.volverA } : {}),
      ...((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && extra.cartel ? { cartel: extra.cartel } : {}),
      ...(real === "renovar" && s ? quienRenueva(s) : {}),
      // Ahora no a renovar no se vuelve a ofrecer por esa misma sesión hasta mañana.
      ...(real === "renovar" ? { alSaltear: () => void (s && anotarRenovarSaltado(s)) } : {}),
      // Se la pidió para saber el correo de quien entró con la huella (#557): quien espera se entera de las dos salidas.
      ...((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && extra.alTerminar ? { alSaltear: () => extra.alTerminar?.(false), alEntrar: (e: Entrada) => (alEntrar(p, e, s), extra.alTerminar?.(true)) } : {}),
      // La cuenta para sellar de otra forma, con el gesto de su botón.
      ...(real === "proveedor" ? { alProveedor: () => p.entrarConElProveedor() } : {}),
      // Y, en un aparato que puede guardar la llave, prepararlo (#694): Ahora no tiene vuelta.
      ...(real === "proveedor" && extra.conPreparar ? prepararEnLaVentana(p) : {}),
    });
    if (real === "entrar") cerrarLaDeEntrar = v.cerrar;
    if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && real === "entrar") decirEnLaDeEntrar = v.decir;
  };
  if (aPedido && real === "renovar") {
    const s = laSesion(p.red(), Date.now());
    if (!s || p.persona() !== clavePersona(s)) return;
    pedidas++;
    abrir(llaveDeLaVentana(), s);
    return;
  }
  if (real !== "renovar") {
    pedidas++;
    abrir(real === "entrar" ? llaveDeLaVentana() : null, null);
    return;
  }
  abriendo = true;
  const antes = pedidas;
  // Lo que se abre solo en la herramienta espera también a esta ventana.
  anotarLaOferta(llaveDeLaVentana()
    .then((llave) => {
      // Mientras bajaba lo de la llave: salió, entró otra persona, empezó un sorteo, se abrió otra ventana o empezó a armar la lista.
      const s = laSesion(p.red(), Date.now());
      if (!s || pedidas !== antes || p.persona() !== clavePersona(s) || enElMomento() || document.querySelector(".in-ventana, .modal-back, .cuenta-lista") || !aTiempo()) return;
      abrir(llave, s);
    })
    .finally(() => {
      abriendo = false;
    }));
}

/**
 * Con el correo o la billetera se acepta lo mismo que al seguir con Google: que cada sorteo se guarda y cualquiera lo comprueba estaba a la
 * vista, y Este sorteo cuenta no se pregunta al sellar.
 */
function conLoQueSeAcepta(f: FormasDeEntrar): FormasDeEntrar {
  const { correo, billeteras } = f;
  const queda = async (r: Promise<Salio>): Promise<Salio> => {
    if ((await r) === "entro") marcarPrimerOficial();
    return r;
  };
  return {
    ...f,
    ...(correo ? { correo: { ...correo, verificar: (codigo, m) => queda(correo.verificar(codigo, m)) } } : {}),
    ...(billeteras ? { billeteras: async () => (await billeteras()).map((b) => ({ ...b, entrar: (m) => queda(b.entrar(m)) })) } : {}),
  };
}

/** El personaje de quien renueva, que espera en el medio con su nombre. */
function quienRenueva(s: SesionPropia): { quien?: { de: Clave; nombre: string } } {
  const de = clave(s.nombre || clavePersona(s));
  return de ? { quien: { de, nombre: s.nombre } } : {};
}

/** Preparar este aparato desde la ventana del proveedor, si se le ofrece a quien está adentro (#694): la pantalla de preparar de la tecla. */
function prepararEnLaVentana(p: PuenteDelSitio): { preparar?: { aparato: "celular" | "compu"; alTocar: () => void } } {
  const aparato = prepararAManoPara(p.red(), p.persona());
  if (!aparato) return {};
  return { preparar: { aparato, alTocar: () => void conLaLlave((ls, lp) => (enElMomento() ? undefined : lp.abrirAparato(accionesDeLaTecla(ls, p)))) } };
}

/**
 * Si ya se sabe, sin preguntarle a nadie, que al abrir la herramienta no hay nada que ofrecerle (`ofrecerAlAbrir`): ni un cupón, ni
 * renovar la sesión, ni preparar el aparato. Lo que espera a que se le ofrezca sigue enseguida.
 */
function nadaQueOfrecer(red: RedDelIngreso, s: SesionPropia, ahora: number): boolean {
  if (cuponGuardado() !== null || hayPedidoDePasoDelCupon() || (porVencer(s, ahora) && !renovarSaltado(s, ahora))) return false;
  const persona = clavePersona(s);
  return hayCuentaGuardada(red, almacen(), persona) || ahoraNoVigente(red, ahora, persona, almacen());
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
  const nada = opciones.sinOfrecer === true || (import.meta.env.VITE_PERMISO !== "1" && nadaQueOfrecer(p.red(), s, Date.now()));
  const ofrecido = despuesDeEntrar(p, s, false, "", opciones.sinOfrecer === true);
  anotarLaOferta(nada ? Promise.resolve() : ofrecido);
  if (import.meta.env.VITE_PRECIO_EMPRESA === "1" || import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") mientrasSeOfrece(ofrecido);
  return true;
}

/**
 * Salir: la sesión del ingreso propio se olvida en las dos redes, y lo que se leyó de la persona también. La llave queda en el aparato.
 * `soloEstaPagina`: la persona ya salió en otra pestaña y otra entró: lo guardado es de la que entró, y no se borra.
 */
export function salir(soloEstaPagina = false): void {
  if (!soloEstaPagina) olvidarSesionesPropias();
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && !soloEstaPagina) alSalir(Date.now());
  deEstaPagina = null;
  olvidarLecturas();
  olvidarLoDeAntes();
}

/** El idioma de la página, para quien arma textos afuera. */
export const idioma = (): "es" | "en" => (getLang() === "en" ? "en" : "es");
