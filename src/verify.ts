// Lo mismo que las páginas de lectura: los estilos, los textos, el tema de
// `?theme=`, la cuenta en la cabecera, el menú, el idioma y el contador. Esta
// página lo hacía a mano y se había quedado sin el tema: con `?theme=light`
// salía oscura igual (revisión visual, 21 de octubre de 2026).
import "./pagina";
import "./version-nueva";
import "./al-imprimir";
import { $, esc } from "./dom";
import { anotarQueVioElShow, claveDelShow } from "./shows-vistos";
import { debajoDeLaEscena, elShowDe, elShowDeLaCasa, ponerVerElShow } from "./ui/ofrecer-repeticion";
import { DE_LA_CASA } from "./ui/repeticion-enlace";
import type { SorteoAVer } from "./ui/reproducir-show";
import { repartir, type Reparto } from "./suplentes";
import { separarShow } from "./ui/separar-show";
import { filaVisible, htmlDeLosGanadores, lugarDeLaLista } from "./ui/ganadores-de-la-verificacion";
import { formaDeLista, hayLineasDePersona } from "./campana/forma-de-lista";
import { esLineaDePersona } from "./campana/forma-persona";
import { alCopiarOrden, htmlDeTurnos } from "./ui/lista-de-turnos";
import { cercanosParaAvisar } from "./cercanos";
import { isSecretSanta, isSecretSantaPrize } from "./modos/amigo";
import { isTurnOrder, isTurnPrize } from "./modos/turnos";
import { getLang, onLangChange, texto as t, textos } from "./idioma";
import { contarLaListaCerrada } from "./lista-cerrada";
import { avatar, instantMode, PACES, type Game, type Pace } from "./state";
import { HUELLAS_DE_EJEMPLO } from "./ejemplo";
import { empiezaElCodigo, esCodigo, esElCodigo, tieneCodigos } from "./forma-de-codigo";
import { QUICKNET, fetchRound, roundTime, roundUrl } from "./protocol/quicknet";
import { prepararFirma, verifyRoundAsync } from "./protocol/firma";
import { decodeFragment, decodeProof, type Proof } from "./protocol/proof";
import { anclaDe, premioDe, revisarComprobante, type Revision, type Sello } from "./protocol/verificacion";
import { contratoV3Activo } from "./stellar/v3/bandera";
import { hayModoOficial, network, shortAddress, txUrl, urlForMode } from "./stellar/config";
import { cargaOpcional } from "./carga-opcional";
import { mandandoConFicha } from "./ui/marca-del-camino";
import { crearLectorDeHistorial, type SelloDelHistorial } from "./stellar/historial";
import { leerRegistroConRespaldo } from "./registro-con-respaldo";
import { PLAZO_DEL_RELAY_MS, conPlazo } from "./pedido-con-plazo";
import { preguntarYa, todaviaNo } from "./numero-recien";
import { alFinalHayShow, contarParaAtras, cuidarElTelon, decirAntes, decirQueEs, decirQueNoLlego, decirQueSigue, dejarDeDecirlo, elShowLlego, fallaronDosSeguidas, llevarAQuienGano, noHayShow, ofrecerOtraVez, pideElShow, ponerElTelon, prometerElShow, quedoAMedias, sacarElTelon, SE_LEE_MS, soltarElTope, yaDibuja, yaNoLoPide } from "./en-marcha";
import { alGastarse, plazoALaVista, type Plazo } from "./a-la-vista";
import { ES_CUENTA } from "./equipos/modelo";
import type { ChainHistory, ChainRaffle } from "./stellar/seals";
import { detalleDeLaRed, rotuloDelModo, rotuloDelVeredicto } from "./verificacion-modo";
import { codigoDelSello, detalleDelHistorial, detalleSinHistorial, detalleTecnico, porQueDelHistorial, porQueNoCuadra, porQueSinHistorial, queHacer } from "./verificacion-textos";
import { buscar, vecesExacto } from "./buscar";
import { agruparPorPersona, cierraComoReparto, contar as contarPersonas, nombreDePersona, seCuentaPorPersona } from "./participaciones";
import { modesFlagOn, requestedMode, withMode } from "./modos/bandera";
import { fechaLarga } from "./ui/agrupar";
// Estático, no con import(): así las claves de compartir entran en los textos de esta página.
import { abrirSorteo } from "./ui/compartir";
import { tomarLogoEntrante } from "./enlace-corto";
import { montarConfianza } from "./ui/confianza";
import { contarApertura, contarVeredicto, quitarMarca, refDe, viaDe } from "./contar";
import type { PropsDe, Ref } from "../workers/enlaces/src/conteo";
// Solo la bandera: el panel de ganadores y sus textos se cargan únicamente si está prendida.
import { pagosActivos } from "./stellar/pagos-bandera";
import { htmlDeLosPremios } from "./ui/premios-del-comprobante";
import { cuantosGanaron } from "./ui/varios-sin-sello";
import { botonDelOtro, enlaceDelOtro, hastaDondeSeMiro, queSeSorteo } from "./otro-sorteo";
import { sorteoQueDiceSer } from "./sorteo-que-dice-ser";
import { queEsSinGuardar, type SinGuardar } from "./sin-guardar";
import { antesEnLaOtraRed } from "./otra-red";
import { avisarError } from "./errores/aviso";
import type { LaNoche, LineaDeLaNoche, Noche } from "./noche-pagina";
import type { TandaHermana } from "./protocol/noche";
import { esDeUnaParte, nocheALaVista } from "./noche-bandera";
import type { Logo } from "./logo";
import { guardarElLugar } from "./ui/video/lugar";
import { hayVideo } from "./ui/video/puerta";
import { sePuede, tieneVideo, yaSePuede } from "./ui/video/se-puede";
import { abrirElSonido, cerrarElSonido } from "./video-camino";
import { conSalida, conTodosSusEstilos } from "./carga-con-salida";
import { laPersonaLoPidio, recargarSolo } from "./sin-vueltas";
import { sabeDescomprimir } from "./sabe-descomprimir";
import { recargarPagina } from "./se-va";

/**
 * Página de verificación.
 *
 * Solo lectura y sin wallet. Toma el comprobante del fragmento de la URL,
 * rehace el sorteo desde cero y compara. Si el sorteo está anclado, lee el
 * registro del contrato y comprueba que coincida con lo recomputado. Lo que se
 * compara y en qué orden vive en `protocol/verificacion.ts`, el mismo que usa la
 * página de evento: acá solo se cuenta.
 *
 * Todo pasa en el navegador de quien abre el enlace. Los nombres no viajan a
 * ningún servidor: el fragmento de una URL no se envía.
 *
 * Muestra también la noche completa: qué tanda es y los otros sorteos de la misma cuenta esa noche, sin cambiar el veredicto.
 * Apagada con `?noche=0` (`noche-bandera.ts`), la página es la de antes: no lee la noche, no la pinta, y las tandas hermanas
 * que traiga el comprobante se ignoran.
 */

/** La noche completa a la vista, salvo con `?noche=0` (`noche-bandera.ts`). */
const conNoche = nocheALaVista();
// Describe el alcance del texto, nunca decide el resultado ni el color.
const enParte = conNoche && esDeUnaParte(location.search);
/** El código y los textos de la noche (`noche-pagina.ts`), ya bajados. `null` con la noche apagada, o mientras no llegan. */
let laNoche: LaNoche | null = null;
/**
 * La bajada de ese código: con la noche apagada la página no pide nada de ella. Si no se pudo bajar, `null`, y la página sigue
 * igual que con la noche apagada.
 */
const cargaDeLaNoche: Promise<LaNoche | null> | null = conNoche
  ? conSalida(
      import("./noche-pagina"),
      (m) => (laNoche = m),
      () => null,
    )
  : null;

type State = "ok" | "bad" | "pending" | "working";

interface Check {
  key: string;
  state: State;
  detail?: string;
}

const checks: Check[] = [];

// Por dónde llegó (el QR, el enlace corto o el largo), para el contador del
// embudo (src/contar.ts). La marca se saca de la dirección enseguida: si alguien
// copia el enlace de la barra, no viaja con él.
const via = viaDe(location.search);
quitarMarca();
/** La referencia pública del sorteo, si está anclado: sin ella no se cuenta nada. */
let ref: Ref | undefined;

/** El modo que trae el enlace, si trae uno válido: la página cuenta el sorteo en la forma en que se hizo. */
const modoDelEnlace = requestedMode();

/**
 * ¿La lista sellada se agrupa por persona? Como siempre cuando es un reparto entero, y con el modo de varias
 * participaciones en el enlace (o la bandera de construcción prendida) cuando la lista cierra como reparto:
 * cada grupo coherente, las líneas sin sufijo como personas de una sola, y alguien con más de una. Con el
 * parámetro sobre una lista que no cierra no se agrupa: línea por línea. No cambia el veredicto ni quién ganó,
 * solo cómo se muestra la lista sellada y su cuenta.
 */
function repartoParaVerificacion(nombres: readonly string[]): boolean {
  // La misma regla que la herramienta después del sello (`seCuentaPorPersona`): así las dos cuentan igual. Cualquier
  // modo del enlace cuenta como modos a la vista: un orden con varias participaciones lleva solo `?modo=turnos`
  // (el enlace guarda un modo), y en la herramienta ese orden ya se contaba por persona. Sin los modos a la vista
  // la herramienta no le pone modo a ningún enlace, tampoco al de un orden (`modoDelComprobante`).
  return seCuentaPorPersona(nombres, modoDelEnlace === "varias" || modoDelEnlace === "turnos" || modesFlagOn());
}

/**
 * Cómo terminó la verificación, para el contador: verde, amarillo, rojo, o que
 * no se pudo terminar. Lo decide la verificación estricta (`src/protocol/verificacion.ts`):
 * su verde ya exige un contrato oficial. El contador del sitio no manda nada de un
 * sorteo de otro contrato (un comprobante de un contrato anterior), que el Worker
 * rechazaría (`contar.ts`). Se cuenta una sola vez, apenas la revisión es definitiva: antes del show, aunque la persona lo cierre a la
 * mitad (`laFuncion`). No dice que haya visto el resultado. A quien espera en la página el cartel le cambia solo cuando el resultado se
 * graba, y sigue siendo una verificación.
 */
let finContado = false;
function contarFin(verdict: PropsDe<"proof_verdict">["verdict"]): void {
  if (ref && !finContado) contarVeredicto(verdict, ref);
  finContado = true;
}

function paint(): void {
  $("checks").innerHTML = checks
    .map(
      (c) =>
        `<li class="check ${c.state}"><b>${esc(t(c.key))}</b>${
          c.detail ? `<span class="mono">${esc(c.detail)}</span>` : ""
        }</li>`,
    )
    .join("");
}

/** `detail` puede ser una función: así se vuelve a escribir en el idioma nuevo. */
type Detalle = string | (() => string);
const detalles = new Map<string, Detalle>();

function set(key: string, state: State, detail?: Detalle): void {
  if (detail !== undefined) detalles.set(key, detail);
  const d = detalles.get(key);
  const texto = typeof d === "function" ? d() : d;
  const found = checks.find((c) => c.key === key);
  if (found) {
    found.state = state;
    if (texto !== undefined) found.detail = texto;
  } else {
    checks.push({ key, state, ...(texto !== undefined ? { detail: texto } : {}) });
  }
  paint();
}

/** Vuelve a escribir los detalles que dependen del idioma. */
function repintarDetalles(): void {
  for (const c of checks) {
    const d = detalles.get(c.key);
    if (typeof d === "function") c.detail = d();
  }
  paint();
}

/**
 * Tres veredictos, no dos.
 *
 * `ok` solo cuando algo externo atestigua la lista: el contrato guarda su
 * huella, así que cambiar un nombre se detecta. De uno sin guardar no hay nadie
 * afuera que lo atestigüe: se dice primero, en amarillo, y no nombra a nadie
 * (`sin-guardar.ts`).
 */
/** El ancla del comprobante que se está revisando, para decir en el veredicto si es de Prueba. */
let anclaDelVeredicto: ReturnType<typeof anclaDe> | null = null;
/** Si el comprobante no dice estar guardado, qué es. `null` en los demás. */
let sinGuardar: SinGuardar | null = null;
/** La persona tocó Ver igual: desde ahí uno de antes se ve como cualquiera, con el aviso puesto todo el tiempo. */
let verIgual = false;
/**
 * De uno sin guardar no se nombra a nadie, ni en la lista: pudo armarlo cualquiera. Uno de antes, hasta que la persona elige verlo igual, y uno de
 * después del corte, nunca. El ejemplo del sitio no es un sorteo y corre su show diciendo que lo es.
 */
const noNombra = (): boolean => sinGuardar === "no-es-nuestro" || (sinGuardar === "viejo" && !verIgual);

function verdict(state: "ok" | "partial" | "bad" | "working", titleKey: string, detail: string): void {
  // El logo de quien armó el enlace corto, debajo del veredicto y solo en verde o amarillo: nunca decide nada.
  estadoDelVeredicto = state;
  franjaDelLogo();
  const box = $("verdict");
  box.className = `verdict ${state}`;
  const rotulo = t(
    state === "ok"
      ? "vVerdictOkKicker"
      : state === "partial"
        ? (sinGuardar === null ? "vVerdictPartialKicker" : sinGuardar === "ejemplo" ? "etqEjemplo" : "vSinGuardar")
        : state === "bad"
          ? "vVerdictBadKicker"
          : // Lo que terminó sin poder saberse no sigue en Un segundo.
            titleKey === "vWorking" || titleKey === "otroBuscando" ? "vWorkingKicker" : "vEventoRotulo",
  );
  const modo = rotuloDelVeredicto(anclaDelVeredicto, rotulo, hayModoOficial, t);
  $("verdict-kicker").textContent = modo.texto;
  $("verdict-kicker").classList.toggle("marca-prueba", modo.marca);
  $("verdict-title").textContent = t(titleKey);
  $("verdict-detail").textContent = detail;
}

function fail(messageKey: string, detail = ""): void {
  verdict("bad", messageKey, detail);
}

/** Lo técnico de un veredicto rojo, plegado debajo de la explicación. */
function pintarTecnico(lineas: string[]): void {
  const caja = $("verdict-tech");
  caja.style.display = lineas.length ? "" : "none";
  $("verdict-tech-body").textContent = lineas.join("\n");
}

/** La hora ya pasó en este aparato y las fuentes contestan que el número todavía no salió: su reloj va adelantado. */
let relojAdelantado = false;

/**
 * Lo de afuera que necesita la revisión: el faro, la firma, la cadena y el
 * historial de transacciones. Este último es lo que deja comprobar un sorteo cuando
 * el contrato ya no lo guarda (vence): se pide solo si el comprobante trae el hash
 * de la transacción del sello, y el SDK de Stellar se baja recién entonces.
 */
const DEPENDENCIAS = {
  verificarFirma: verifyRoundAsync,
  // Con plazo por pedido: un relay colgado cuenta como uno que falló, y se pasa al siguiente (`pedido-con-plazo.ts`).
  traerFirma: async (round: number): Promise<string> => {
    relojAdelantado = false;
    if (roundTime(round) > Date.now() / 1000) return (await preguntarYa(round)).signature;
    try {
      return (await fetchRound(round, { attempts: 6, delayMs: 1500, fetchFn: conPlazo(fetch, PLAZO_DEL_RELAY_MS) })).signature;
    } catch (e) {
      relojAdelantado = todaviaNo(e);
      throw e;
    }
  },
  // Si el servicio de lectura no contesta, el otro de su lista (`registro-con-respaldo.ts`).
  leerRegistro: leerRegistroConRespaldo,
  leerHistorial: crearLectorDeHistorial(),
};

/** El enlace tal como se verificó: compartir manda este, aunque después cambie el fragmento. */
let enlaceVerificado = "";
/**
 * El logo que trajo el enlace corto (`c.ts` lo dejó para esta ruta), si trajo
 * uno. Un enlace largo, o uno corto sin logo, abre sin él, con el mismo veredicto.
 */
const logoDelEnlace = tomarLogoEntrante(location.pathname + location.hash);
/** El último estado del veredicto: compartir lleva el logo solo en verde o amarillo, como la franja. */
let estadoDelVeredicto: "ok" | "partial" | "bad" | "working" = "working";
/**
 * La franja del logo (src/ui/logo-franja.ts) baja aparte y solo si el enlace trajo un logo: esta es la página que abren todos
 * con el QR a la vez, y un comprobante sin logo no carga su código. Pinta con el último veredicto, aunque el trozo llegue
 * después de otro cambio. Si no baja, la franja queda escondida, como en el HTML: el veredicto no depende de ella.
 */
function franjaDelLogo(): void {
  if (!logoDelEnlace) return;
  void import("./ui/logo-franja").then((m) => m.pintarFranja(logoDelEnlace, estadoDelVeredicto)).catch(() => undefined);
}
/** Lo que se está mostrando, para volver a contarlo en otro idioma o cuando llegan los otros sellos. */
let actual: { proof: Proof; r: Revision } | null = null;

export { cercanosParaAvisar };

/**
 * El fragmento cambió con la página abierta. Si el nuevo es público o un comprobante (empieza con `#z` o `#r`, como los arma
 * `encodeFragment`), lo que se ve ya no es lo que dice el enlace: se vuelve a verificar desde cero. Cualquier otro
 * fragmento no trae un sorteo, y recargar con él mostraba en rojo Algo no cuadra.
 */
export function alCambiarElFragmento(hash: string, recargar: () => void): void {
  if (/^#[zr]./.test(hash) || hash.startsWith("#publico/")) recargar();
}

/**
 * ¿El enlace trae el recibo de un evento con varios sorteos (docs/recibo-v3.md)? Se reconoce por su versión, sin mirar ninguna
 * bandera. Un comprobante de un sorteo nunca llega acá: se pregunta solo si no se pudo leer como uno.
 */
async function traeUnEvento(fragmento: string): Promise<boolean> {
  // Sin poder descomprimir no se sabe qué trae. Lo que comprueba un evento ya dice que el navegador es viejo.
  if (/^#?z./.test(fragmento) && !sabeDescomprimir()) return true;
  try {
    const { v } = (await decodeFragment(fragmento)) as { v?: unknown };
    return typeof v === "number" && v >= 3;
  } catch {
    return false;
  }
}

/** Lo que comprueba un evento baja aparte (`verify-v3.ts`): quien abre el comprobante de un sorteo no baja nada de eso. */
function abrirElEvento(): Promise<void> {
  return conSalida(
    import("./verify-v3"),
    (m) => m.abrirEvento(location.hash, enlaceVerificado),
    () => {
      // Ya terminó, sin poder mirar: no queda nada en curso, ni se sabe nada de la lista.
      document.body.dataset.evento = "listo";
      verdict("partial", "vCannotFinish", t("vEventoSinBajar"));
      $("verdict-kicker").textContent = t("vEventoRotulo");
    },
  );
}

/**
 * Sin ningún enlace no hay nada que comprobar, y quien tiene la foto de un evento lo puede buscar por su número. Solo con la
 * bandera que prende esos eventos: sin ella nadie tiene un número que buscar.
 */
function ofrecerLaSala(): void {
  if (contratoV3Activo(network.name) && location.hash.length < 2) void conSalida(import("./verify-v3"), (m) => m.ofrecerLaSala(), () => undefined);
}

/** La página del enlace sin nombres no bajó: el cartel de Comprobar lo dice, con la tecla para mirar otra vez. */
function noBajoSinNombres(): void {
  const otraVez = document.createElement("button");
  otraVez.type = "button";
  otraVez.className = document.querySelector("main .s-fiesta") ? "s-tecla" : "primary cta";
  otraVez.addEventListener("click", () => {
    laPersonaLoPidio();
    recargarPagina();
  });
  const decirlo = (): void => {
    const es = getLang() !== "en";
    verdict("partial", "vCannotFinish", es ? "Fijate si tenés internet." : "Check your internet connection.");
    $("verdict-kicker").textContent = t("vEventoRotulo");
    otraVez.textContent = es ? "Probar de nuevo" : "Try again";
  };
  decirlo();
  onLangChange(decirlo);
  $("verdict").append(otraVez);
}

/** `?instant=1` muestra el resultado sin su show: vale para los controles automáticos y para el sitio armado en esta compu, y para nadie más. */
export const seSalteaElShow = (automatico: boolean, donde: string): boolean => automatico || ["localhost", "127.0.0.1"].includes(donde);

async function main(): Promise<void> {
  const fragmento = location.hash;
  if (instantMode && !seSalteaElShow(navigator.webdriver, location.hostname)) {
    quitarMarca("instant");
    // Se lee al cargar: la página arranca de nuevo, ya sin eso.
    return recargarSolo();
  }
  // Sin un sorteo que mostrar no hay show que esperar.
  if (instantMode || !/^#[zr]./.test(fragmento)) sacarElTelon();
  else cuidarElTelon();
  if (fragmento.startsWith("#publico/")) {
    // Sin la lista no hay dónde buscarse ni lista que marcar: mientras se consulta, eso no aparece (`sitio/comprobar.css`). Ni gente que
    // espere un show, que este enlace no tiene.
    noHayShow();
    document.body.classList.add("s-sin-nombres");
    window.addEventListener("hashchange", () => recargarSolo());
    return conSalida(import("./redes"), (m) => m.abrirRedes(fragmento), noBajoSinNombres);
  }
  let proof: Proof | null = null;
  // Esa noche aparece vacía antes de que llegue lo que dice: así el lector de pantalla la anuncia cuando cambia.
  if (conNoche) $("v-noche").hidden = false;
  // Los textos, el tema, la cabecera y el idioma ya los puso `pagina.ts`. Las
  // comprobaciones no viven en `data-i`: se repintan al cambiar de idioma.
  const pintarLaLeyenda = (): void => {
    const id = new URLSearchParams(location.search).get("juego");
    if (id) void import("./ui/leyenda").then(m => m.pintarLeyenda($("leyenda-box"), id, getLang(), { titulo: t("leyendaTitulo"), fuente: t("leyendaFuente") })).catch(() => undefined);
  };
  onLangChange(() => {
    pintarLaLeyenda();
    repintarDetalles();
    if (actual) contar(actual.proof, actual.r);
    else pintarLaEspera?.();
    pintarSellos();
    pintarNoche();
  });
  // Si el fragmento cambia con la página abierta (un sitio que abrió esta pestaña
  // se lo puede cambiar sin recargarla), lo que se ve ya no es lo que dice el
  // enlace, y "Compartir" mandaba el nuevo con el ganador del viejo: se vuelve a
  // verificar desde cero.
  // Solo si el fragmento nuevo es un comprobante: uno que no lo es no puede mostrar otro ganador, y
  // "Compartir" manda siempre el enlace que se verificó.
  window.addEventListener("hashchange", () => alCambiarElFragmento(location.hash, recargarSolo));
  // Quiero comprobarlo lleva a las comprobaciones sin tocar el enlace. Como enlace a `#sec-checks`, el
  // cambio de fragmento recargaba la página, y la recarga leía `#sec-checks` como comprobante: salía en rojo.
  document.getElementById("btn-comprobar")?.addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById("sec-checks")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  enlaceVerificado = withMode(location.origin + location.pathname + location.hash, modoDelEnlace);

  try {
    ({ proof, show: showDelEnlace, ritmo: ritmoDelEnlace } = separarShow(await decodeProof(location.hash, conNoche)));
  } catch {
    sacarElTelon();
    if (await traeUnEvento(location.hash)) return abrirElEvento();
    // Una dirección escrita a mano no trae ningún enlace: no se le dice que se cortó. Uno que llegó cortado no es una trampa: falta una parte.
    const sinEnlace = location.hash.length < 2;
    const decirlo = (): void => {
      if (sinEnlace) verdict("partial", "vSinEnlace", t("vSinEnlaceDetail"));
      else verdict("partial", "vNoProof", t("vNoProofDetail"));
      $("verdict-kicker").textContent = t("vEventoRotulo");
    };
    decirlo();
    onLangChange(decirlo);
    ofrecerLaSala();
    return;
  }
  // Un comprobante anclado: se abrió. Uno sin anclar (la demo, el modo libre) no es un sorteo y no se cuenta.
  ref = refDe(proof);
  if (ref) contarApertura(via, ref);
  // El worker que verifica la firma se levanta ya: baja la curva mientras se
  // lee la cadena, y el cálculo no traba la página.
  prepararFirma();
  // Si el aparato puede armar el video se pregunta ahora: para cuando salga el veredicto ya se sabe.
  if (import.meta.env.VITE_VIDEO_DESCARGA !== "0" && hayVideo()) void sePuede();

  anclaDelVeredicto = anclaDe(proof);
  if (anclaDelVeredicto.tipo === "libre") sinGuardar = queEsSinGuardar(proof);
  const hayGente = !instantMode && !noNombra() && hayGenteParaElShow(proof);
  if (!hayGente) noHayShow();
  // No está guardado: se sabe sin comprobar nada, y es lo primero que se dice.
  if (noNombra()) {
    pintarLaEspera = () => decirQueNoSePuede(proof);
    pintarLaEspera();
    if (sinGuardar === "no-es-nuestro") return;
  } else {
    verdict("working", "vWorking", "");
    // El telón no se lee, y mientras se comprueba no hay otra señal: quien no lo ve se entera igual de que algo está pasando.
    const voz = document.getElementById("s-anuncio");
    if (voz) voz.textContent = t("vWorking");
    renderList(proof);
    if (sinGuardar === "ejemplo") decirQueEs("demoBanner");
    else if (hayModoOficial && anclaDelVeredicto.tipo === "oficial" && anclaDelVeredicto.contrato.red === "testnet") decirQueEsDePrueba();
  }
  // El show baja a la vez que se comprueba, no después: para cuando la cuenta cierra ya está.
  const parte = instantMode ? Promise.resolve(null) : conSalida(import("./mirar-sorteo"), (m) => m, () => null);
  if (hayGente) void parte.then((m) => m?.adelantarElShow(proof.names, elJuegoQueViene(proof), cuantosGanaron(proof)));

  // El orden de la lista de comprobaciones es el orden en que aparecen.
  const anclado = anclaDelVeredicto.tipo !== "libre";
  if (!noNombra()) {
    set("vCheckList", "working");
    if (anclado) {
      set("vCheckOfficial", "working");
      set("vCheckChain", "working");
    }
    set("vCheckRound", "working");
  }

  // Cuántos ganaron un sorteo sin sello (protocolo §8). Con sello manda lo sellado y esto no se mira.
  const leido = proof, revisar = (): Promise<Revision> => revisarComprobante(leido, DEPENDENCIAS, { k: cuantosGanaron(leido) });
  const mostrar = ({ revision, seguir, enLaPagina }: Awaited<ReturnType<typeof laFuncion>>): void => {
    pintarLaEspera = null;
    actual = { proof: leido, r: revision };
    pintarComprobaciones(leido, revision);
    contar(leido, revision);
    if (enLaPagina) llevarAQuienGano();
    seguir?.();
    preguntarSiConfio(revision);
    // Después del resultado y de las comprobaciones, la leyenda del juego (si el enlace trae `?juego=`).
    pintarLaLeyenda();
  };
  const revisado = await revisar();
  if (!noNombra()) return mostrar(await laFuncion(proof, revisado, revisar, parte));
  // Uno sin guardar que además no cuadra lo dice, y sigue sin nombrar a nadie.
  if (revisado.veredicto === "mal") {
    delete document.body.dataset.sinGuardar;
    renderList(proof);
    return mostrar({ revision: revisado });
  }
  // Sin el número no hay ningún show que mostrar: lo que ya se dijo no cambia, y se puede pedir otra vez.
  if (revisado.veredicto !== "libre") return void ofrecerOtraVez(() => (laPersonaLoPidio(), recargarPagina()));
  ofrecerVerIgual((sonido) => {
    verIgual = true;
    alFinalHayShow();
    decirQueEs("vNoSePuede");
    renderList(leido);
    if (!instantMode) void parte.then((m) => m?.adelantarElShow(leido.names, elJuegoQueViene(leido), cuantosGanaron(leido)));
    void laFuncion(leido, revisado, revisar, parte, sonido).then(mostrar);
  });
}

/** Uno de Prueba lleva su rótulo desde antes del show y hasta el final, con la línea que dice qué es eso: en el telón, en el show y en el cartel. */
function decirQueEsDePrueba(): void {
  decirQueEs("msgPrueba", "pruebaGratis");
  const linea = document.createElement("p");
  linea.className = "note v-de-prueba";
  linea.dataset.i = "pruebaGratis";
  linea.textContent = t("pruebaGratis");
  $("verdict-detail").after(linea);
}

/** No quedó guardado: eso es lo que dice el cartel, antes y después de verlo. De uno de después del corte, que no es de acá. */
function decirQueNoSePuede(proof: Proof): void {
  document.body.dataset.sinGuardar = sinGuardar ?? "";
  verdict("partial", "vVerdictPartial", sinGuardar === "no-es-nuestro" ? t("vSinGuardarNuevo") : t("vVerdictPartialDetail").replace("{f}", fechaLarga(roundTime(proof.round), getLang())));
}

/** Los enlaces de antes se siguen abriendo: el show queda a un toque, con el aviso puesto. */
function ofrecerVerIgual(alTocar: (sonido: AudioContext | null) => void): void {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.id = "v-ver-igual";
  boton.className = conCaraNueva() ? "s-tecla" : "primary cta";
  boton.dataset.i = "vVerIgual";
  boton.textContent = t("vVerIgual");
  boton.addEventListener("click", () => {
    boton.remove();
    // El teléfono deja sonar solo lo que se abrió adentro del toque, y el show todavía tiene que bajar.
    const sonido = instantMode ? null : abrirElSonido();
    void sonido?.resume().catch(() => undefined);
    alTocar(sonido);
  }, { once: true });
  $("verdict").append(boton);
}

/** Pasada la hora del número, los segundos que se lo sigue esperando. */
const PACIENCIA_S = 60;
/** Con el reloj del aparato adelantado, cuántas veces se renueva esa paciencia: cinco minutos en total. */
const VECES_CON_EL_RELOJ_ADELANTADO = 5;
/** Con más que esto por delante, la espera dice a qué hora sale (`mirar-sorteo.ts`). */
const LEJOS_S = 300;
/** Lo más que se espera, con la página a la vista, a que baje lo que muestra el show. */
const LLEGADA_MS = 15_000;
/** Un número que salió hace menos que esto puede estar grabándose todavía. */
const SE_GRABA_EN_S = 180;

/**
 * Lo más que Finalizar va antes que el show, con la página a la vista. Es por reloj y no por vueltas: con la red lenta cada vuelta se
 * alarga, y abrir el enlace tiene que terminar en su show.
 */
const PARA_TERMINAR_MS = 12_000;

/** Lo que se dice mientras se espera el número, para volver a decirlo en otro idioma. */
let pintarLaEspera: (() => void) | null = null;

/** Las veces que se vuelve a mirar si el resultado ya quedó grabado, y a cuántas se ofrece cómo terminarlo. */
const VECES_QUE_SE_MIRA = 20;
const VECES_ANTES_DE_OFRECER = 5;
/** Recién salió el número y se está grabando: cómo terminarlo a mano se ofrece solo si tarda (`seguirHastaQueSeGrabe`). */
let seVaAGrabar = false;

/** Cada cuánto se pregunta si salió el número cuando lo que lo espera no bajó: lejos de su hora, y pasada. */
const SIN_ESO_LEJOS_S = 60, SIN_ESO_CERCA_S = 3;
/**
 * Lo que espera el número (`mirar-sorteo.ts`) no bajó, o tarda. La hora de la espera ya se sabía: no se va, y la persona puede pedir la
 * página de nuevo. Si llega tarde, sigue como siempre. Si no llega y el número sale, contestó internet: la página se carga sola y el show
 * arranca, como dice la espera.
 */
async function esperarSinEso(ronda: number, parte: Promise<typeof import("./mirar-sorteo") | null>, otraVez: () => void): Promise<typeof import("./mirar-sorteo")> {
  const sacar = ofrecerOtraVez(otraVez), desde = performance.now();
  let llego = false, fallo = false;
  void (async () => {
    for (;;) {
      const falta = roundTime(ronda) - Date.now() / 1000;
      await new Promise((ya) => setTimeout(ya, Math.min(SIN_ESO_LEJOS_S, Math.max(SIN_ESO_CERCA_S, falta)) * 1000));
      if (llego) return;
      if (!(await preguntarYa(ronda).then(() => true, () => false))) continue;
      // Si hace poco que baja puede estar terminando: un rato más, que cargar la página de nuevo tiraría lo que ya bajó.
      if (!fallo && performance.now() - desde < PACIENCIA_S * 1000) await new Promise((ya) => setTimeout(ya, LLEGADA_MS));
      if (!llego) recargarSolo();
      return;
    }
  })();
  const m = await new Promise<typeof import("./mirar-sorteo")>((ya) => void parte.then((x) => (x ? ya(x) : (fallo = true))));
  llego = true;
  sacar();
  return m;
}

/**
 * Abrir un sorteo es ver su show, siempre (docs/ux.md, principio 12). Hasta que el show corona, acá no se escribe quién ganó en ningún lado:
 * la página se pinta recién cuando esto termina. Uno que está por salir se espera en la página, y el show arranca solo.
 *
 * Si el show no llega, o se cuelga, quién ganó no se dice: la página ofrece pedirlo de nuevo. Desde la segunda vez seguida muestra además lo que
 * se comprobó, sin nombrar a nadie, y deja saberlo sin el show, con un toque y una cuenta. Sin ningún juego que pueda con ese sorteo, sale con una
 * cuenta y su festejo. Lo que no se festeja sigue de largo: uno que no cuadra o que no se pudo mirar, un orden de turnos y un Amigo secreto.
 *
 * Uno de antes sin guardar entra acá recién cuando la persona toca Ver igual. `delToque` es el sonido que abrió ese toque.
 */
async function laFuncion(proof: Proof, revision: Revision, revisar: () => Promise<Revision>, parte: Promise<typeof import("./mirar-sorteo") | null>, delToque: AudioContext | null = null): Promise<{ revision: Revision; seguir?: () => void; enLaPagina?: boolean }> {
  soltarElTope();
  const paso = Date.now() / 1000 - roundTime(revision.ronda), sello = revision.registro?.sello;
  const espera = revision.veredicto === "sin-red" && revision.falta === "sin-ronda" && !!sello && !sello.drawn && (paso < PACIENCIA_S || relojAdelantado);
  if (instantMode || (!espera && !seFesteja(proof, revision))) {
    sacarElTelon();
    cerrarElSonido(delToque);
    return { revision };
  }
  const decir = (titulo: string, detalle: () => string): void => {
    pintarLaEspera = () => verdict("partial", titulo, detalle());
    pintarLaEspera();
  };
  let r = revision;
  /** Lo que hay que saber antes del show, si ya se dijo en la espera: qué, y lo que falta para que se haya leído. */
  let aviso: Aviso | null = null, dicho: Plazo | null = null;
  const enLaEspera = (falta: "lejos" | "poco" | "casi", adelantado = false): void => {
    if (falta === "lejos") return decir("vVerdictWaiting", () => laHoraEnQueSale(r, "vEsperaLejos"));
    decir(falta === "poco" || adelantado ? "espMomento" : "cortinaNumero", () => {
      if (aviso) dicho ??= plazoALaVista(SE_LEE_MS);
      return t(aviso ?? (habra ? "vEsperaSola" : "vEsperaSinShow"));
    });
  };
  const otraVez = (): void => (laPersonaLoPidio(), recargarPagina());
  const este = `${r.ronda} ${r.huella}`, fallaronDos = !espera && quedoAMedias(este);
  if (!espera) {
    if (!fallaronDos) prometerElShow();
    // Terminar de grabarlo va antes, y a la vista: irse de ahí no es un show que falló.
    if (!paraTerminar) pideElShow(este);
  }
  const habra = espera && habraShow(proof, r, sello.numWinners);
  if (espera) {
    // La página queda a la vista aunque lo que muestra el show no termine de bajar: el telón no dice cuánto falta.
    pintarComprobaciones(proof, r);
    document.body.dataset.funcion = "espera";
    enLaEspera(paso < -LEJOS_S ? "lejos" : "poco");
    sacarElTelon();
    // Se pregunta ahora, y no cuando salga el número: ahí demoraría el show.
    void loQueHayQueSaber(proof, r).then((a) => {
      aviso = a;
      if (a && document.body.dataset.funcion === "espera") pintarLaEspera?.();
    });
  }
  let m = await plazoALaVista(LLEGADA_MS).dentro(parte, null);
  if (espera) m ??= await esperarSinEso(r.ronda, parte, otraVez);
  let sonido = delToque;
  if (m && paraTerminar && r.veredicto === "pendiente" && (await puedeTerminarloAca(proof, r))) {
    // Quien organiza ya vio su show y viene a terminar de grabarlo: eso va primero, sin decir quién ganó. Al quedar grabado, su show. Si no
    // toca Finalizar en unos segundos, o lo tocó y no salió, el show va igual, y Finalizar lo espera al terminar. Solo un envío en curso lo
    // retiene.
    decir("vVerdictPending", () => "");
    pintarComprobaciones(proof, r, false);
    sacarElTelon();
    let van = 0, toco = false, cortar = (): void => undefined;
    const seCorto = new Promise<void>((ya) => (cortar = ya)), envio: AntesDelShow = {
      va: false, salio: false, sonido: null,
      termino(salio) {
        toco = true;
        envio.va = false;
        envio.salio = salio;
        // Si no salió, el motivo se alcanza a leer, y se puede probar otra vez.
        if (salio) cortar();
        else setTimeout(() => envio.va || cortar(), SE_LEE_MS);
      },
    };
    antesDelShow = envio;
    void offerToFinish(proof, r).catch(() => undefined);
    const grabado = m.esperarQueSeGrabe(r, revisar, () => antesDelShow === envio), pendiente = r;
    void alGastarse(plazoALaVista(PARA_TERMINAR_MS)).then(() => envio.va || toco || cortar());
    r = await Promise.race([grabado, seCorto.then(() => pendiente)]);
    antesDelShow = null;
    // Salió: le falta solo leerse. El show arranca acá mismo, con el sonido que ese toque dejó abierto.
    if (envio.salio && r.veredicto === "pendiente") r = await m.esperarQueSeGrabe(r, revisar, () => van++ < VECES_QUE_SE_MIRA);
    ({ sonido } = envio);
    $("finish-box").style.display = "none";
  }
  if (espera && m) {
    // Lo que ya se probó al abrir, si fue pasada la hora, cuenta.
    let paciencia = PACIENCIA_S - Math.max(0, Math.min(paso, performance.now() / 1000, m.VUELTA_LARGA_S)), van = 0;
    do {
      // Con el reloj adelantado no se sabe cuánto falta: no dice Ya casi.
      const adelantado = relojAdelantado && (van > 0 || paso >= PACIENCIA_S);
      r = await m.esperarElNumero(r, paciencia, revisar, (falta) => enLaEspera(falta, adelantado));
      paciencia = PACIENCIA_S;
    } while (relojAdelantado && r.veredicto === "sin-red" && ++van < VECES_CON_EL_RELOJ_ADELANTADO);
    // En la espera pudo sellarse otro con la misma lista: lo leído ya es viejo.
    pedidos = null;
  }
  let termino = false, enLaPagina = false;
  if (seFesteja(proof, r)) {
    if (espera) prometerElShow();
    // Quien se va con quién ganó tiene que haberse enterado antes de que con esa lista hay otro sorteo. Se pregunta mientras el show baja.
    // El plazo corta la espera y no lo que ya se sabe: si contestó mientras el show terminaba de bajar, vale. A quien esperó no se lo demora.
    const queSaber = loQueHayQueSaber(proof, r), plazo = plazoALaVista(espera ? 0 : ANTES_DEL_SHOW_MS);
    // La revisión ya es definitiva: se cuenta ahora, sin pintar nada. Quien cierra el show a la mitad también lo comprobó.
    const contarYa = ({ veredicto }: Revision): void => {
      if (veredicto === "verde" || veredicto === "libre") void queSaber.then((hay) => contarFin(veredicto === "verde" && !hay ? "green" : "yellow"));
    };
    contarYa(r);
    const antes = async (): Promise<void> => {
      const hay = await plazo.dentro(queSaber, loQueDiceSuSello(r));
      if (!hay) return;
      // Quien esperó ya lo leyó en la página: a lo sumo le falta un momento.
      if (hay === aviso && dicho) return alGastarse(dicho);
      decir(hay, () => "");
      await decirAntes(hay);
    };
    // Mientras dura el show, el resultado casi siempre termina de grabarse: al cerrarlo ya se sabe, y no hay otra espera.
    if (paso < SE_GRABA_EN_S) void m?.esperarQueSeGrabe(r, revisar, () => !termino, (ahora) => void (termino || contarYa((r = ahora))));
    // Mientras duró el show pudo sellarse otro con la misma lista: se vuelve a mirar mientras se ve a quien ganó.
    const leerOtraVez = (): void => {
      pedidos = null;
      void loQueHayQueSaber(proof, r);
    };
    const elShow = elShowDelEnlace(proof, r);
    if (elShow && !fallaronDos) pideElShow(este);
    // El que ningún show va a tomar.
    if (!elShow || !m || fallaronDos) cerrarElSonido(sonido);
    const vio = !!elShow && !!m && !fallaronDos && (await m.verElShow(elShow, { pedida: verIgual, antes, alTapar: ponerElTelon, alAbrir: sacarElTelon, alAchicar: (volver) => ((pintarLaEspera = null), decirQueSigue(volver)), alVolver: () => void dejarDeDecirlo(), alDibujar: yaDibuja, alCoronar: leerOtraVez }, sonido).catch(() => false));
    termino = true;
    pintarLaEspera = null;
    yaNoLoPide();
    if (vio) elShowLlego();
    // No llegó: quién ganó sigue sin decirse, y se lo vuelve a pedir con un toque. La segunda vez seguida, además, se puede elegir saberlo.
    else if (elShow) {
      const seguidas = fallaronDos || fallaronDosSeguidas(este);
      if (seguidas) pintarComprobaciones(proof, r, false);
      await new Promise<void>((verQuien) => decirQueNoLlego(otraVez, seguidas ? verQuien : undefined));
      leerOtraVez();
    }
    enLaPagina = dejarDeDecirlo() || !vio;
    if (!vio) await contarParaAtras();
  } else cerrarElSonido(sonido);
  sacarElTelon();
  delete document.body.dataset.funcion;
  seVaAGrabar = !!m && r.veredicto === "pendiente" && paso < SE_GRABA_EN_S;
  return { revision: r, enLaPagina, ...(m && seVaAGrabar ? { seguir: () => seguirHastaQueSeGrabe(m, proof, r, revisar) } : {}) };
}

/** Finalizar, ofrecido antes del show. `va`: hay un envío en curso. `salio`: quedó mandado. `sonido`: el que abrió ese toque. */
interface AntesDelShow { va: boolean; salio: boolean; sonido: AudioContext | null; termino(salio: boolean): void }
let antesDelShow: AntesDelShow | null = null;

/** Lo más que el show espera esa respuesta. Corre mientras baja, así que casi nunca se nota. */
const ANTES_DEL_SHOW_MS = 5000;
type Aviso = "vVerdictSealedAgain" | "otraRedOficial" | "otroNoEsElPrimero";
/** El sello del sorteo, del contrato o del historial. En uno sin sello no hay qué avisar. */
const suSello = (r: Revision): Sello | SelloDelHistorial | null => (r.veredicto === "libre" ? null : (r.registro?.sello ?? (r.fuente === "historial" && r.historial?.ok ? r.historial.sello : null)));
/** Lo que ya se sabe sin preguntar nada: su propio sello puede decir que no es el primero. */
function loQueDiceSuSello(r: Revision): Aviso | null {
  const suyo = suSello(r);
  return suyo && sorteoQueDiceSer(suyo.meta) !== null ? "otroNoEsElPrimero" : null;
}
/** Lo que se sabe de la misma lista en otro sorteo, si hay que decirlo antes del show. Si no contesta a tiempo, el show no espera: lo dice el cartel al terminar. */
async function loQueHayQueSaber(proof: Proof, r: Revision): Promise<Aviso | null> {
  const sello = r.registro?.sello, suyo = suSello(r);
  if (!suyo) return null;
  // Las dos redes se preguntan a la vez.
  const pedido = sello ? sellosDe(proof, sello) : sellosDelHistorial(proof, suyo as SelloDelHistorial), enOficial = esDePrueba(r) ? enLaOtraRed(r) : null;
  const hay = HUELLAS_DE_EJEMPLO.has(suyo.listHash) ? null : await pedido.catch(() => null);
  const suNumero = sello ? sello.id : hay?.suNumero;
  if (hay && (hay.elsewhere?.length || hay.raffles.some((x) => x.id !== suNumero && x.listHash === suyo.listHash))) {
    conOtro = hay;
    return "vVerdictSealedAgain";
  }
  return (await enOficial)?.length ? "otraRedOficial" : loQueDiceSuSello(r);
}

/** Un orden de turnos muestra a todos y un Amigo secreto no se cuenta: quedan sin show, como en la herramienta. */
const sinShow = (n: number, k: number, premio: string): boolean => isTurnOrder(n, k, premio) || isSecretSanta(n, k, premio);
/** Cuadra y hay a quién festejar. Uno sin guardar no, salvo el ejemplo del sitio, o uno de antes que la persona eligió ver igual. */
const seFesteja = (proof: Proof, r: Revision): boolean =>
  !noNombra() && (r.veredicto === "verde" || r.veredicto === "libre" || r.veredicto === "pendiente") && r.semilla !== null && r.ganadores.length > 0 && !sinShow(r.nombres.length, r.ganadores.length, elPremio(proof, r));
/**
 * Si se puede prometer el show e ir bajándolo, sin haber comprobado nada todavía. Un comprobante sellado no dice cuántos ganaron: ahí alcanza
 * con que se llame como un orden de turnos o un Amigo secreto. Si al final no lo era, su show arranca igual.
 */
const hayGenteParaElShow = (proof: Proof): boolean => Array.isArray(proof.names) && proof.names.length > 1 && !isTurnPrize(proof.prize ?? "") && !isSecretSantaPrize(proof.prize ?? "");
/** Con qué juego empieza, si el enlace lo dice. Es solo para ir bajándolo: cuál se juega se decide con lo comprobado. */
function elJuegoQueViene(proof: Proof): Game | null {
  const id = typeof showDelEnlace === "string" ? /^1:([a-z]+)/.exec(showDelEnlace)?.[1] : esParaMirar(proof) ? elJuegoPedido() : null;
  return DE_LA_CASA.find((j) => j === id) ?? null;
}

/** Quién ganó ya está a la vista, sin esperar a que quede grabado. Apenas se graba, el cartel lo dice en su lugar, sin recargar. */
function seguirHastaQueSeGrabe(m: typeof import("./mirar-sorteo"), proof: Proof, r: Revision, revisar: () => Promise<Revision>): void {
  let van = 0;
  void m.esperarQueSeGrabe(r, revisar, () => {
    if (van === VECES_ANTES_DE_OFRECER) void offerToFinish(proof, r).catch(() => undefined);
    return van++ < VECES_QUE_SE_MIRA;
  }, (ahora) => {
    if (ahora.veredicto === "mal") return recargarSolo();
    if (ahora.veredicto !== "verde") return;
    actual = { proof, r: ahora };
    $("finish-box").style.display = "none";
    pintarComprobaciones(proof, ahora);
    contar(proof, ahora);
    // Lo que con el resultado sin grabar no se podía decir.
    pintarPrueba(ahora);
    pintarPagos(ahora, elPremio(proof, ahora));
    preguntarSiConfio(ahora);
  });
}

/**
 * Los motivos de un rojo que dicen que el comprobante no apunta a un sorteo oficial que exista: el contrato no es el de
 * Tinkazo, el número nunca se dio, o lo que cita no es el sello de ese sorteo. Ahí no hay un resultado de este sorteo
 * sobre el que opinar.
 */
const SIN_ESTE_SORTEO: ReadonlySet<Revision["motivos"][number]> = new Set([
  "contrato-ajeno",
  "codigo-ajeno",
  "contrato-retirado",
  "sello-invalido",
  "historial-distinto",
  "ancla-deforme",
  "numero-inexistente",
  "registro-incoherente",
]);

/**
 * La pregunta ¿Confiaste en el resultado? va solo si hay un resultado sobre el que opinar. En verde, siempre. En rojo,
 * solo si el sorteo se hizo de verdad: el contrato oficial tiene grabado el resultado de ese número y lo que no cuadra
 * es el comprobante. Un rojo de un sorteo que todavía no se hizo, de un número que nunca existió o de un contrato que
 * no es el de Tinkazo no la muestra. Tampoco va mientras se espera el sorteo (la ronda no salió o el resultado no se
 * grabó), si no se pudo leer la cadena o si la ronda no llega: no aparece ni se manda nada, y aparece cuando se vuelve
 * a abrir con el resultado.
 */
export function preguntaConResultado(r: Pick<Revision, "veredicto" | "motivos" | "registro">): boolean {
  if (r.veredicto === "verde") return true;
  if (r.veredicto !== "mal") return false;
  const seHizo = r.registro !== null && r.registro.resultado !== null;
  return seHizo && !r.motivos.some((m) => SIN_ESTE_SORTEO.has(m));
}

/** La monta una sola vez, con el primer resultado sobre el que se puede opinar. */
function preguntarSiConfio(revision: Revision): void {
  if (ref && preguntaConResultado(revision)) montarConfianza($("confianza"), ref);
}

/** Con la red cortada, sin nadie que atestigüe el sorteo, o si no cuadra, el cartel no dice quién ganó, y nada de lo demás tampoco. */
const seDiceQuien = ({ veredicto }: Revision): boolean => veredicto !== "sin-red" && veredicto !== "falta" && veredicto !== "mal" && !noNombra();
/** Cada comprobación, con lo que se vio. Los nombres de quienes ganaron van solo si el cartel también los muestra. */
export function pintarComprobaciones(proof: Proof, r: Revision, conNombres = seDiceQuien(r)): void {
  const tiene = (...m: Revision["motivos"]): boolean => m.some((x) => r.motivos.includes(x));
  const sello = r.registro?.sello ?? null;
  const resultado = r.registro?.resultado ?? null;
  // El sello de la transacción, si es el testigo porque el contrato ya no guarda el sorteo.
  const delHistorial = r.fuente === "historial" && r.historial?.ok ? r.historial.sello : null;

  // ---------------------------------------------------- 1. la lista y su huella
  // Con registro en la cadena se compara contra el testigo, que es lo que
  // detecta un nombre cambiado. Sin registro, lo único comprobable es que el
  // comprobante no viene deformado, y el veredicto lo dice sin adornos.
  // Anclado y sin el sello leído (ni del contrato ni de su transacción), la lista
  // no se pudo comparar con nada: queda pendiente.
  set(
    "vCheckList",
    tiene("lista-deforme", "lista-cambiada", "cantidad") ? "bad" : r.ancla.tipo !== "libre" && !sello && !delHistorial ? "pending" : "ok",
    `${r.nombres.length}, ${r.huella.slice(0, 16)}…`,
  );
  $("v-hash").textContent = `list_hash = ${r.huella}`;

  // --------------------------------------- 2. de quién es el registro, y qué dice
  if (r.ancla.tipo !== "libre") {
    const contrato = typeof proof.contract === "string" ? shortAddress(proof.contract) : "—";
    if (r.ancla.tipo === "deforme") set("vCheckOfficial", "bad", () => t("vAnchorBrokenShort"));
    else if (r.ancla.tipo === "ajeno" || tiene("codigo-ajeno", "contrato-ajeno")) {
      set("vCheckOfficial", "bad", () => `${contrato}, ${t("vNotOfficialShort")}`);
    } else if (r.registro?.wasm) set("vCheckOfficial", "ok", `${contrato}, ${r.registro.wasm.slice(0, 12)}…`);
    // Sin el contrato en la cadena no se lee su código: queda la dirección, que es de la lista oficial.
    else if (delHistorial) set("vCheckOfficial", "ok", () => `${contrato}, ${t("vOfficialAddress")}`);
    else set("vCheckOfficial", "pending", () => `${contrato}, ${t(r.falta === "sin-cadena" ? "vChainUnreachable" : "vChainMissing")}`);

    // El código va junto al veredicto, salvo que además haya algo que no cuadra: ahí el veredicto habla de eso.
    const donde = r.veredicto === "sin-red" ? "#verdict-detail" : null;
    if (r.ancla.tipo !== "oficial" || tiene("codigo-ajeno")) set("vCheckChain", "bad", () => t("vNotOfficialShort"));
    else if (r.falta === "sin-cadena") {
      // No es que el sorteo no esté anclado: es que no llegamos a leerlo.
      // Confundir las dos cosas acusaría al organizador por culpa del wifi.
      set("vCheckChain", "pending", () => t("vChainUnreachable"));
      avisarError("VER-01", "verificar", undefined, donde);
    } else if (tiene("numero-inexistente")) set("vCheckChain", "bad", () => t("vChainNever"));
    else if (r.falta === "sin-historial") {
      // El contrato ya no guarda el sorteo y el historial no pudo confirmarlo: no es "no está", es "no se pudo".
      set("vCheckChain", "pending", () => t("vChainNotConfirmed"));
      avisarError("vChainNotConfirmed", "verificar", undefined, donde);
    } else if (r.falta === "sin-contrato" || r.falta === "sin-sello" || r.falta === "sin-resultado") {
      // Una red de pruebas borrada, un registro archivado: el contrato contestó, y no lo tiene.
      set("vCheckChain", "bad", () => t("vChainMissing"));
    } else if (tiene("registro-incoherente")) set("vCheckChain", "bad", () => t("vRecordOdd"));
    // El contrato ya no guarda el sorteo y lo respalda su transacción. El número del sorteo no viaja
    // en ella, así que no se afirma: se dice de dónde sale el sello y con qué código se lo reconoce.
    else if (delHistorial) set("vCheckChain", r.motivos.length ? "bad" : "ok", () => `${t("vChainFromHistory")}, ${codigoDelSello(delHistorial)}`);
    else if (sello && !resultado) set("vCheckChain", "pending", () => t("vNotDrawnYet"));
    else set("vCheckChain", r.motivos.length ? "bad" : "ok", () => detalleDeLaRed(proof, hayModoOficial, t));

    // La ronda tiene que haber nacido después del sello, con la hora de la cadena.
    const alSellar = sello ? { round: sello.round, en: sello.sealedAt } : delHistorial ? { round: delHistorial.round, en: delHistorial.closedAt } : null;
    if (alSellar) {
      set(
        "vCheckSealedFirst",
        tiene("ronda-temprana") ? "bad" : "ok",
        () => t("vSealedFirstDetail").replace("{s}", String(roundTime(alSellar.round) - alSellar.en)),
      );
    }
  }

  // ------------------------------------------------- 3. la ronda y su firma
  // Sin poder traer el número no se sabe nada de él: queda pendiente, aunque el veredicto sea rojo por otra cosa.
  if (r.firma === null) {
    const cambiado = tiene("firma", "ronda");
    set("vCheckRound", cambiado ? "bad" : "pending", () => t(cambiado ? "vBadSignature" : "vRoundUnreachable"));
  }
  else {
    const rondaBien = r.firmaOk && !tiene("ronda", "firma-registro");
    set("vCheckRound", rondaBien ? "ok" : "bad", `${proof.round}, ${r.firma.slice(0, 16)}…`);
  }

  // ------------------------------------------------------------ 4. la semilla
  // La semilla se deriva de la firma. Si la firma no era válida, esto no
  // comprueba nada: un visto bueno acá sería inflar la cuenta.
  if (r.semilla !== null) set("vCheckSeed", tiene("semilla", "firma-registro") ? "bad" : "ok", r.semilla.slice(0, 24) + "…");
  else if (r.firma !== null) set("vCheckSeed", "bad");

  // --------------------------------------------- 5. el ganador, recomputado
  if (r.semilla !== null) {
    const bien = r.ganadores.length > 0 && !tiene("ganadores", "lista-deforme", "lista-cambiada", "cantidad");
    // Dice estar guardado y no se leyó su sello (ni del contrato ni de su transacción, o el contrato no es de acá): cuántos ganadores había no se sabe: lo que se
    // rehizo es un solo nombre y no está atestiguado, así que no lleva el visto bueno (queda pendiente, como la lista).
    const sinSello = r.ancla.tipo !== "libre" && !sello && !delHistorial;
    // Un orden de turnos no tiene ganador: lo que se rehizo es el orden. Solo lo decide lo sellado
    // (`isTurnOrder`): el parámetro del enlace por sí solo no convierte un sorteo común en un orden.
    const conLineas = hayLineasDePersona(r.nombres);
    const turnos = !conLineas && isTurnOrder(r.nombres.length, r.ganadores.length, proof.prize ?? "");
    // Una línea de persona no se muestra nunca: cada ganadora con una es su lugar en la lista.
    set(turnos ? "vCheckOrden" : "vCheckWinner", bien ? (sinSello ? "pending" : "ok") : "bad", conNombres ? repartoDe(r).ganan.map((i) => (esLineaDePersona(r.nombres[i]) ? lugarDeLaLista(i) : r.nombres[i])).join(", ") : undefined);
  }

  // Sin registro externo, la cuenta cierra pero la lista no está atestiguada.
  if (!r.motivos.length && (r.veredicto === "libre" || r.veredicto === "falta")) set("vCheckWitness", "pending", () => t("vNoWitnessShort"));
}

let contado = false;
/**
 * El verde espera a saber si con la misma lista se hizo otro sorteo, tarde lo que tarde: si salía antes, a los segundos se desdecía, y
 * quien miraba un momento se quedaba con el verde. Pasado este rato, el cartel cuenta lo que ya se sabe y que todavía se busca.
 */
const ESPERA_DE_LOS_SELLOS_MS = 2500;
/** Ya se puede decir el verde: se terminó de mirar, o no se pudo. */
let verdeListo = false;

/** La búsqueda se alarga: el cartel dice lo que ya se sabe, sin dar el verde. */
function decirQueSeBusca(): void {
  if (verdeListo) return;
  document.body.dataset.sellos = "vencidos";
  if (actual?.r.veredicto === "verde") contar(actual.proof, actual.r);
}

/** Se terminó de mirar: el cartel dice lo suyo. */
function decirElVerde(): void {
  if (verdeListo) return;
  verdeListo = true;
  if (actual?.r.veredicto === "verde" && !sellosRepetidos) contar(actual.proof, actual.r);
}

/** El sello de Prueba es de una red donde sortear no cuesta nada: con esa lista ya cerrada en Oficial, hay que saberlo. */
const esDePrueba = ({ ancla }: Revision): boolean => ancla.tipo === "oficial" && ancla.contrato.red === "testnet";
/** El último sorteo que se cerró con esta misma lista en Oficial, antes que este de Prueba: el cartel baja a amarillo. */
let antesEnOficial: ChainRaffle | null = null;
/** Con esta lista se practicó antes en Prueba: se dice sin color, que es lo normal. */
let seProboAntes = false;
/** Oficial no contestó, y este es de Prueba. */
let oficialSinMirar = false;
/** Lo de la otra red, pedido una vez. Solo importa lo que se cerró antes, así que no cambia mientras dura el show. Si no contestó, se pide de nuevo. */
let pedidoALaOtra: Promise<ChainRaffle[] | null> | null = null;
function enLaOtraRed(r: Revision): Promise<ChainRaffle[] | null> {
  const suyo = suSello(r);
  if (r.ancla.tipo !== "oficial" || !suyo) return Promise.resolve([]);
  const { organizer, listHash, count, round } = suyo;
  return (pedidoALaOtra ??= antesEnLaOtraRed(r.ancla.contrato.red, { organizer, listHash, count, round, sealedAt: "closedAt" in suyo ? suyo.closedAt : suyo.sealedAt }).catch(() => null).then((hay) => {
    if (!hay) pedidoALaOtra = null;
    return hay;
  }));
}
async function mirarLaOtraRed(r: Revision): Promise<void> {
  const hay = await enLaOtraRed(r), dePrueba = esDePrueba(r);
  oficialSinMirar = dePrueba && hay === null;
  antesEnOficial = (dePrueba && hay?.[0]) || null;
  seProboAntes = !dePrueba && !!hay?.length;
  pintarOtros();
}

/**
 * El texto que se sella cuando no se escribe premio: no es un premio. Entre
 * comillas a propósito: así entra en los textos de esta página (`vite.config.ts`
 * junta las claves que el código nombra entre comillas). Como `textos("es").defaultMeta`
 * no entraba, y un sorteo sin premio salía "Se lleva: Sorteo de comunidad".
 */
const META_POR_DEFECTO = "defaultMeta";

/** A qué hora sale el número. "05:49 p. m." ya trae su punto: la oración cierra con uno solo. */
const laHoraEnQueSale = (r: Revision, frase: "vVerdictWaitingDetail" | "vEsperaLejos" = "vVerdictWaitingDetail"): string => t(frase).replace("{h}", hora(roundTime(r.ronda)).replace(/\.$/, ""));

/** La hora de un instante (segundos), en el idioma de la página. */
const hora = (s: number): string =>
  new Date(s * 1000).toLocaleTimeString(getLang() === "es" ? "es-BO" : "en-US", { hour: "2-digit", minute: "2-digit" });

/**
 * Pinta el modo del comprobante en el rótulo, con la marca naranja si es de Prueba. El modo sale del contrato de la
 * lista oficial que reconoce el comprobante, no del `net` del enlace ni del de esta pestaña, y no la cambia
 * (`verificacion-modo.ts`).
 */
function pintarModo(proof: Proof, resto: string): void {
  const el = $("v-net");
  const r = rotuloDelModo(anclaDe(proof), proof.net, resto, hayModoOficial, t);
  el.textContent = r.texto;
  el.classList.toggle("marca-prueba", r.marca);
}

/**
 * El rótulo de arriba de las comprobaciones: la red y cómo se reconoce el sorteo. Con el sello que
 * sale del historial, el número del enlace no se comprueba (la transacción no lo trae y el mismo sello
 * pasa con cualquier número): el sorteo se reconoce por el código del sello, junto con la fecha en que
 * cerró, y el número va aparte, en lo técnico, como el que figura en el comprobante.
 */
function pintarIdentidad(proof: Proof, delHistorial: SelloDelHistorial | null): void {
  if (!delHistorial) return;
  pintarModo(proof, t("vSelloCodigo").replace("{c}", codigoDelSello(delHistorial)));
}

/** El veredicto, el resultado y lo que se puede hacer. Se vuelve a llamar al cambiar de idioma. */
function contar(proof: Proof, r: Revision): void {
  const primeraVez = !contado;
  contado = true;
  if (primeraVez) delete document.body.dataset.sellos;
  const sello = r.registro?.sello ?? null;
  // El sello de la transacción, si es el testigo porque el contrato ya no guarda el sorteo.
  const delHistorial = r.fuente === "historial" && r.historial?.ok ? r.historial.sello : null;
  pintarTecnico([]);
  pintarIdentidad(proof, delHistorial);
  pintarPremios(r);
  // La lista se llama "sellada" solo si la cadena atestiguó que lo es.
  const atestiguado = r.veredicto === "verde" || r.veredicto === "pendiente";
  const cabeza = $("v-list-h");
  cabeza.dataset.i = atestiguado ? "vList" : "vListLink";
  cabeza.textContent = t(cabeza.dataset.i);
  // Los pasos se muestran siempre que haya semilla: son los que dejan rehacer la
  // cuenta a mano y ver dónde se rompe. La tarjeta de ganador, en cambio, solo si cuadra.
  if (r.semilla !== null && primeraVez) renderSteps(r.ronda, r.huella, r.semilla, r.nombres.length, seDiceQuien(r) ? r.ganadores : null, formaDeLista(r.nombres) === "persona");

  if (r.veredicto === "mal") {
    // Nunca un ganador sobre un veredicto rojo: esa tarjeta se saca de pantalla
    // y se comparte, y sería indistinguible de la de un sorteo de verdad.
    const { titulo, detalle } = porQueNoCuadra(r);
    fail(titulo, `${t(detalle)} ${t(queHacer(r))}`);
    if (primeraVez) contarFin("red");
    pintarTecnico(detalleTecnico(r, proof));
    return;
  }

  if (r.veredicto === "falta") {
    // Dice estar en la cadena y la cadena no lo tiene, y no hay a quién preguntar más (el
    // comprobante no trae el hash del sello): la cuenta cierra, pero nadie atestigua la lista.
    // Sin tarjeta de ganador, que se comparte sola. Con el hash del sello y el historial
    // que no contesta no se llega acá: eso es "no pude comprobarlo" (`sin-red`).
    verdict("partial", "vVerdictMissing", t("vVerdictMissingDetail"));
    if (primeraVez) contarFin("yellow");
    return;
  }

  if (r.veredicto === "sin-red") {
    if (r.falta === "sin-ronda") {
      // Sin la ronda no hay ganador que mostrar. Si todavía no salió, se dice a
      // qué hora sale; si salió y no llega, es la conexión. Ninguna de las dos
      // cosas es culpa del organizador: nada de "Algo no cuadra".
      const sale = roundTime(r.ronda);
      if (Number.isFinite(sale) && sale > Math.floor(Date.now() / 1000)) {
        verdict("partial", "vVerdictWaiting", laHoraEnQueSale(r));
        if (primeraVez) contarFin("yellow");
      } else {
        verdict("working", "vCannotFinish", t("vRoundUnreachable"));
        avisarError("drandDown", "verificar", undefined, "#verdict-detail");
        if (primeraVez) contarFin("error");
      }
      return;
    }
    // El contrato ya no guarda el sorteo y el historial de transacciones no pudo confirmarlo (sin
    // red, una respuesta rara, una fuente que ya no guarda algo tan antiguo o que no conoce la
    // transacción). Se dice por qué, en simple, y que eso no prueba que el sorteo no exista.
    if (r.falta === "sin-historial") {
      verdict("working", "vVerdictUnknown", t(porQueSinHistorial(r)));
      // Dónde mirar la transacción del sello sin pasar por acá: un explorador y los archivos de historia.
      pintarTecnico(detalleSinHistorial(r, proof));
      if (primeraVez) contarFin("error");
      return;
    }
    // Dice estar anclado y no se pudo leer la cadena. No se le imputa nada al
    // organizador, pero tampoco se muestra un ganador que nadie atestiguó: con la
    // red cortada (el wifi del evento), un comprobante inventado salía con su
    // tarjeta, su premio y el botón de compartir (escépticos, 22 de octubre de 2026).
    // Si el comprobante trae el hash del sello, tampoco el historial contestó (si no, sería verde).
    verdict("working", "vVerdictUnknown", t("vVerdictUnknownDetail"));
    pintarTecnico(detalleSinHistorial(r, proof));
    if (primeraVez) contarFin("error");
    return;
  }

  if (r.firma === null || r.semilla === null) {
    fail("vCannotFinish", t("vRoundUnreachable"));
    if (primeraVez) contarFin("error");
    return;
  }

  // Lo que se muestra del sorteo sale del sello cuando se leyó: el premio y la
  // fecha del enlace se pueden cambiar a mano (QA del 16 de octubre de 2026: un
  // comprobante verde decía "Se lleva: un auto 0 km"). El número del sorteo y la
  // red van en la foto solo si la cadena los atestiguó; con el sello del historial, el
  // número no viaja en la transacción y no se afirma (la red sí: es la de su hash).
  const premio = elPremio(proof, r);
  const fecha = sello?.sealedAt ?? delHistorial?.closedAt ?? (r.veredicto === "libre" ? proof.sealedAt : undefined);
  if (primeraVez) {
    renderResult(proof, r, premio, {
      fromChain: r.veredicto === "verde",
      ...(fecha ? { fecha } : {}),
      ...(atestiguado && proof.id && proof.net && !delHistorial ? { numero: proof.id, red: proof.net } : {}),
      ...(delHistorial && proof.net ? { red: proof.net } : {}),
    });
    pintarPagos(r, premio);
    // Los otros sellos se traen al final y sin bloquear. Si muestran la misma
    // lista sellada más de una vez, el verde baja a amarillo (`pintarSellos`).
    // Con el sello del historial también se buscan: el contrato puede guardar otro con la misma lista.
    // Terminado de mirar, haya otros o no, lo oye la cara de la página (`sitio/comprobar.ts`), que no festeja antes.
    const mirados = (): void => {
      if (actual?.proof !== proof) return;
      document.body.dataset.sellos = "mirados";
      decirElVerde();
    };
    verdeListo = !atestiguado;
    if (!verdeListo) {
      document.body.dataset.sellos = "mirando";
      setTimeout(decirQueSeBusca, ESPERA_DE_LOS_SELLOS_MS);
    }
    if (atestiguado) {
      const enLaOtra = mirarLaOtraRed(r);
      // Uno de Prueba espera también lo de Oficial, que le saca el verde. Que uno de Oficial se haya probado antes no cambia nada: llega cuando llega.
      void Promise.allSettled([delHistorial ? cargarSellosDelHistorial(proof, delHistorial) : cargarSellos(proof, sello), ...(esDePrueba(r) ? [enLaOtra] : [])]).then(mirados);
    } else mirados();
    // Con el sello del historial, la noche sale del historial de la red: el contrato ya no la guarda. Son muchos
    // pedidos, así que solo para un comprobante que dice ser una tanda de un evento (trae sus hermanas).
    if (atestiguado && delHistorial && proof.noche) void cargarNoche(proof, r, null);
    if (r.veredicto === "pendiente" && !seVaAGrabar) void offerToFinish(proof, r).catch(() => undefined);
  }
  // Quién ganó ya está escrito acá: la página de su evento no se lo vuelve a esconder.
  if (!instantMode) anotarQueVioElShow(claveDelShow(r));

  if (r.veredicto === "verde") {
    // Lo que se cerró con la lista puede decir que no es el primer sorteo, aunque el otro no se encuentre.
    const numero = sorteoQueDiceSer(sello?.meta ?? delHistorial?.meta ?? "");
    if (sellosRepetidos || antesEnOficial) {
      // De lo que se cerró en la otra red se dice cuándo fue y para cuántos, sin su premio ni un botón: es de otra cuenta.
      const enOficial = antesEnOficial ? queSeSorteo(antesEnOficial, t, getLang(), true) : "";
      if (sellosRepetidos) {
        verdict("partial", "vVerdictSealedAgain", [t("vVerdictSealedAgainDetail").replace("{otro}", () => otrosConLaLista()), ...(enOficial ? [t("otraRedOficial"), enOficial] : [])].join(" "));
        void ofrecerLosOtros(proof);
      } else verdict("partial", "otraRedOficial", enOficial);
      if (delHistorial) pintarTecnico(detalleDelHistorial(r, proof));
    } else if (!verdeListo) {
      if (document.body.dataset.sellos === "vencidos") verdict("working", "otroBuscando", t("otroBuscandoDetalle"));
      else verdict("working", "vWorking", t("vMirandoOtros"));
      // El resultado y sus botones ya están a la vista: Ver el video entra con ellos, así nada se corre cuando llega el verde.
      if (primeraVez) ofrecerElVideo(proof, r, premio);
      return;
    } else if (numero !== null) {
      verdict("partial", "otroNoEsElPrimero", t("otroNoEsElPrimeroDetalle").replace("{n}", String(numero)));
      if (delHistorial) pintarTecnico(detalleDelHistorial(r, proof));
    } else if (delHistorial) {
      // El contrato ya no guarda el sorteo: lo respalda la transacción del sello, en el historial
      // público. Lo técnico (cuál, en qué ledger) va plegado debajo.
      verdict(
        "ok",
        "vVerdictOkChain",
        t(proof.net === "testnet" ? "vVerdictOkHistoryDetailTest" : "vVerdictOkHistoryDetail")
          .replace("{m}", t(porQueDelHistorial(r)))
          .replace("{f}", fechaLarga(delHistorial.closedAt, getLang()))
          .replace("{c}", codigoDelSello(delHistorial)),
      );
      pintarTecnico(detalleDelHistorial(r, proof));
    }
    // En testnet se dice: Stellar la borra entera cada tanto.
    else {
      verdict("ok", "vVerdictOkChain", t(proof.net === "testnet" ? "vVerdictOkChainDetailTest" : "vVerdictOkChainDetail"));
      ofrecerElEnlaceSinNombres(r, premio);
    }
    contarFin(sellosRepetidos || antesEnOficial || numero !== null ? "yellow" : "green");
  } else if (r.veredicto === "pendiente") {
    // Un solo texto, se pueda o no terminar en esta página: eso se sabe después, y el veredicto no cambia de idea a la vista
    // (issue 701). Quién lo termina lo dicen el botón o la línea de abajo.
    verdict("partial", "vVerdictPending", t("vVerdictPendingDetailOrganiza"));
    if (primeraVez) contarFin("yellow");
  } else {
    // Ya se vio: lo que se dijo primero sigue siendo lo que dice el cartel. El ejemplo del sitio dice que lo era.
    if (sinGuardar === "ejemplo") verdict("partial", "ensFinT", "");
    else decirQueNoSePuede(proof);
    document.body.dataset.loVio = "";
    if (primeraVez) contarFin("yellow");
  }
  if (primeraVez) ofrecerElVideo(proof, r, premio);
}

let sinNombresOfrecido = false;
/**
 * El enlace sin nombres, recién con el verde dicho: ya se miró si con la misma lista se hizo otro sorteo. Con uno en amarillo no se ofrece,
 * así nadie reparte limpio el resultado que le convino. En un orden de turnos salen todos los lugares, y sin los nombres no se entiende.
 */
function ofrecerElEnlaceSinNombres(r: Revision, premio: string): void {
  const { ancla } = r, sello = r.registro?.sello;
  if (sinNombresOfrecido || r.fuente !== "estado" || ancla.tipo !== "oficial" || !r.registro?.resultado || !sello ||
      isTurnOrder(sello.count, sello.numWinners, sello.meta) || isSecretSanta(sello.count, sello.numWinners, sello.meta) || isSecretSanta(r.nombres.length, r.ganadores.length, premio)) return;
  sinNombresOfrecido = true;
  void conSalida(import("./redes"), (m) => m.ofrecerRedes(debajoDeLaEscena($("btn-compartir")), ancla), () => undefined);
}

/** Con qué juego se vio y cuánto duró, si el enlace lo dice. Es presentación: no entra en lo que se comprueba. */
let showDelEnlace: unknown, ritmoDelEnlace: unknown;
/** El enlace que abre la herramienta cuando no pudo grabar el resultado (`enlaceDelComprobante` en `ui/draw.ts`). Sale de la dirección: quien la copia manda el sorteo. */
const paraTerminar = new URLSearchParams(location.search).has("terminar");
quitarMarca("terminar");

/** Quiénes ganaron y quiénes quedaron de suplentes. Lo decide lo sellado, nunca el enlace: sin sello leído, todos ganaron. */
function repartoDe(r: Pick<Revision, "ganadores"> & Partial<Revision>): Reparto {
  return repartir(r.registro?.sello?.meta ?? (r.historial?.ok ? r.historial.sello.meta : ""), r.ganadores);
}
/** Qué se sorteaba, sin la regla de los suplentes. */
function elPremio(proof: Proof, r: Revision): string {
  const { suplentes, que } = repartoDe(r), porDefecto = (["es", "en"] as const).map((l) => textos(l)[META_POR_DEFECTO]).filter((x): x is string => typeof x === "string");
  return suplentes.length ? que : premioDe(r, proof.prize, porDefecto);
}

/** El enlace se hizo antes de que saliera el número (no trae su firma) y dice con qué juego verlo. */
const esParaMirar = (proof: Proof): boolean => anclaDe(proof).tipo === "oficial" && !proof.signature && (!!showDelEnlace || !!elJuegoPedido());
const elJuegoPedido = (): string | null => /^[a-z]+$/.exec(new URLSearchParams(location.search).get("juego") ?? "")?.[0] ?? null;
/** En el juego, a quien no se le puede leer el nombre se lo llama como en la lista de la página, y a una cuenta, corta. */
const comoSeVe = (nombre: string, i: number): string => (ES_CUENTA.test(nombre) ? shortAddress(nombre) : filaVisible(nombre, i));
/** El show que dice el enlace. Uno para mirar puede traer solo el juego (`?juego=`): ahí salen todos juntos. Si no dice ninguno que sirva, uno de la casa. */
function elShowDelEnlace(proof: Proof, r: Revision): SorteoAVer | null {
  const { ganan, suplentes } = repartoDe(r), mirar = esParaMirar(proof), premio = elPremio(proof, r), paraElShow = { ...r, ganadores: ganan, nombres: r.nombres.map(comoSeVe) };
  const show = elShowDe(paraElShow, showDelEnlace ?? (mirar ? `1:${[elJuegoPedido(), ...ganan.keys()].join(".")}` : undefined), premio, true) ?? elShowDeLaCasa(paraElShow, premio);
  const ritmo = Object.keys(PACES).find((p) => p === ritmoDelEnlace) as Pace | undefined;
  return show && { ...show, ...(suplentes.length ? { suplentes } : {}), ...(ritmo ? { ritmo } : {}), ...(logoDelEnlace ? { logo: logoDelEnlace } : {}) };
}

/** Si al salir el número va a haber show. Falta saber quién gana, y eso no cambia si se puede mostrar. */
const habraShow = (proof: Proof, r: Revision, k: number): boolean =>
  !!elShowDelEnlace(proof, { ...r, veredicto: "pendiente", firmaOk: true, firma: "-", semilla: "-", ganadores: Array.from({ length: k }, (_, i) => i) });

/** Lo de Compartir, con lo que se comprobó. Con `true`, abre directo en el video (#748). Lo pone `renderResult`. */
let mandarLoComprobado: ((enVideo: boolean) => void) | null = null;

/**
 * Ver el video (#748), con los botones de un sorteo que cerró. El premio es el del sello: el del enlace se puede cambiar a mano. Su lugar
 * se guarda en este mismo paso, con el resultado: el botón baja después, y lo de abajo no se corre.
 *
 * Si el enlace dice con qué juego se vio, ese lugar es de Ver el show, y el video va en el renglón de abajo de la escena.
 */
function ofrecerElVideo(proof: Proof, r: Revision, premio: string): void {
  const boton = $("btn-compartir"), elShow = elShowDelEnlace(proof, r);
  if (elShow && boton.parentElement) ponerVerElShow(guardarElLugar(boton.parentElement), [elShow]);
  // Uno sin guardar no tiene video: ahí no hay dónde dejar el aviso puesto.
  if (import.meta.env.VITE_VIDEO_DESCARGA === "0" || !hayVideo() || sinGuardar !== null) return;
  const visto = { ...proof, names: r.nombres, ganadores: repartoDe(r).ganan.map((i) => r.nombres[i] ?? ""), prize: premio, signature: r.firma };
  const compartir = $("btn-compartir"), fila = compartir.parentElement;
  if (!fila || !visto.signature || !tieneVideo(visto)) return;
  const poner = (): void => {
    const lugar = guardarElLugar(elShow ? debajoDeLaEscena(compartir) : fila);
    void conTodosSusEstilos(import("./ui/video/en-las-paginas")).then((m) => m.ofrecerEnElComprobante(compartir, lugar, visto, () => mandarLoComprobado?.(true))).catch(() => undefined);
  };
  if (yaSePuede()) poner();
  else void sePuede().then((si) => si && poner());
}

/**
 * El panel de ganadores con el estado de cada premio, leído de la red (src/ui/pagos-comprobante.ts). Detrás de la
 * bandera: apagada, esta página no baja nada de eso.
 */
function pintarPagos(r: Revision, premio: string): void {
  if (!pagosActivos()) return;
  void import("./ui/pagos-comprobante").then((m) => m.mostrarPagosDelComprobante(r, premio)).catch(() => undefined);
}

/**
 * La sección de premios de un comprobante de campaña (`src/ui/premios-del-comprobante.ts`): el depósito, la
 * huella de las bases y de la lista y el pago de cada premio, tal como los guardó el contrato de premios que
 * selló. Un sorteo sin premio no la tiene: no se crea ni un marco vacío. La página no trae el contenedor en el
 * HTML (el comprobante de una campaña es nuevo y el de siempre no lo usa): lo pone acá la primera vez.
 */
function pintarPremios(r: Revision): void {
  const html = htmlDeLosPremios(r, getLang());
  const caja = document.getElementById("sec-premios");
  if (!html) {
    if (caja) caja.innerHTML = "";
    return;
  }
  const seccion = caja ?? document.createElement("section");
  if (!caja) {
    seccion.id = "sec-premios";
    seccion.className = "block";
    (document.getElementById("sec-pagos") ?? document.getElementById("sec-result"))?.after(seccion);
  }
  seccion.innerHTML = html;
}

/** Cuántos sellos se listan como mucho. Los que repiten la lista entran siempre. */
const SEALS_SHOWN = 100;

/**
 * Los otros sellos que se leyeron, para volver a pintarlos en otro idioma, y cuál es el de este comprobante. El del historial puede no
 * estar entre ellos, y su número es el que tiene en el contrato y no el del enlace, que ahí no se comprueba. Vacío si ya no está.
 */
let sellos: { proof: Proof; found: ChainHistory; propio: Pick<ChainRaffle, "id" | "listHash" | "count">; tope: number } | null = null;
/** No se pudieron leer: se dice en su línea, sin tocar el veredicto. */
let sellosSinMirar = false;
/** La lista tiene códigos, aunque sea uno: que esta gente no estuvo en otro sorteo no se puede saber, y no se dice (docs/lista-con-codigos.md, sección 7). */
let conCodigos = false;
/** Lo que se dice de otros sorteos a la vista, afuera de la sección, que en la cara nueva está plegada. */
function pintarOtros(): void {
  // Que no se pudo mirar vale también con códigos: la misma lista la puede sellar otra vez quien los guardó.
  const claves = [...((sellosSinMirar && !sellos) || oficialSinMirar ? ["otroSinMirar"] : []), ...(seProboAntes ? ["otraRedPrueba"] : []), ...(conCodigos ? ["otroConCodigos"] : [])];
  const donde = document.getElementById("v-otros");
  if (!donde) return;
  donde.textContent = claves.map((c) => t(c)).join(" ");
  donde.hidden = !claves.length;
}
/** La misma lista, sellada más de una vez (por la misma cuenta o por otra): el verde baja a amarillo. */
let sellosRepetidos = false;

/** Los otros sorteos que se hicieron con esta misma lista, desde esta cuenta o desde otra. */
function losOtros(): ChainRaffle[] {
  if (!sellos) return [];
  const { found, propio } = sellos;
  return [...found.raffles.filter((r) => r.id !== propio?.id && r.listHash === propio?.listHash), ...(found.elsewhere ?? [])];
}

/** Lo que dice el cartel de esos otros sorteos: si es uno, qué se sorteó y cuándo. Si son varios, cuántos. */
function otrosConLaLista(): string {
  const otros = losOtros(), [x] = otros;
  if (!x) return "";
  if (otros.length > 1) return t("otroVarios").replace("{n}", String(otros.length));
  const ajeno = esDeOtraCuenta(x);
  return `${t(ajeno ? "otroAjeno" : "otroUno").replace("{id}", x.id)} ${queSeSorteo(x, t, getLang(), ajeno)}`;
}

/** Lo selló otra cuenta: su premio lo escribió cualquiera y no entra en el cartel. */
const esDeOtraCuenta = (x: ChainRaffle): boolean => !!sellos?.found.elsewhere?.includes(x);

/** El botón para verlos, en el mismo cartel: el comprobante del otro si es uno, o la lista de todos, que está plegada más abajo. */
async function ofrecerLosOtros(proof: Proof): Promise<void> {
  const otros = losOtros(), [x] = otros;
  let caja = document.getElementById("verdict-otros");
  if (!x) return;
  const enlace = otros.length === 1 ? await enlaceDelOtro(proof, x, esDeOtraCuenta(x)) : null;
  if (!caja) {
    caja = document.createElement("p");
    caja.id = "verdict-otros";
    $("verdict").append(caja);
  }
  if (enlace) return caja.replaceChildren(botonDelOtro(enlace, t("otroVer").replace("{id}", x.id)));
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ghost";
  b.textContent = otros.length === 1 ? t("otroVerDatos").replace("{id}", x.id) : t("otroVerTodos");
  b.addEventListener("click", () => {
    const donde = $("sec-seals");
    donde.closest("details")?.setAttribute("open", "");
    donde.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  });
  caja.replaceChildren(b);
}

/**
 * Trae todos los sellos del mismo organizador que siguen en la cadena.
 *
 * Es la defensa contra el único ataque conocido que sigue abierto: sellar la
 * misma lista varias veces y publicar solo el resultado que conviene. La
 * defensa siempre existió ·los sellos son públicos· pero dependía de saber
 * buscarlos en un explorador, y eso no es una defensa. Acá están al lado del
 * veredicto, y la señal fuerte se marca sola: otro sello con la misma huella
 * de lista que este.
 *
 * No afirma nada que no pueda comprobar. Si el RPC no contesta, la sección dice
 * que no se pudo mirar: callar parecería que se miró y no había nada.
 * Solo se llama con un contrato oficial (`contar`): de uno ajeno no se lee nada.
 */
async function cargarSellos(proof: Proof, sello: Sello | null): Promise<void> {
  try {
    if (!sello) return nocheSinMirar();
    const { SCAN_MAX } = await import("./stellar/seals"), found = await sellosDe(proof, sello);
    if (!found) throw new Error("sin leer");
    // Sin ninguno de la cuenta, ni el suyo, solo hay algo que decir si la lectura quedó cortada o si hay uno de otra.
    if (!found.raffles.length && !found.truncated && !found.elsewhere?.length && !found.despues?.length) return nocheSinMirar();
    // Contra el sello que ya se leyó para el veredicto: el suyo puede ser más viejo que lo que trae esta lectura.
    sellos = { proof, found, propio: sello, tope: SCAN_MAX };
    // El texto de por qué se muestran los sellos es el de la noche: se espera a que bajen sus textos.
    if (cargaDeLaNoche) await cargaDeLaNoche;
    pintarSellos();
    if (!found.raffles.length) nocheSinMirar();
    else if (actual) void cargarNoche(proof, actual.r, { todos: found.raffles, truncated: found.truncated });
  } catch {
    decirQueNoSeMiro(sello?.listHash);
    nocheSinMirar();
  }
}

/**
 * Los otros sellos de la misma lista, para un sorteo que atestigua el historial de su transacción. El contrato ya no guarda el suyo, pero
 * puede guardar otro: el que se selló después o el de otra cuenta. Y el número del enlace lo escribe quien lo manda: con uno que todavía
 * no existe, un sorteo de hoy también pasa por acá, y sin mirar esto el segundo sello no se veía. Si no aparece nada no se dice nada: lo
 * que el contrato ya no guarda no se ve.
 */
async function cargarSellosDelHistorial(proof: Proof, h: SelloDelHistorial): Promise<void> {
  if (HUELLAS_DE_EJEMPLO.has(h.listHash)) return;
  try {
    const { SCAN_MAX } = await import("./stellar/seals"), found = await sellosDelHistorial(proof, h);
    if (!found) throw new Error("sin leer");
    const repetida = found.raffles.some((r) => r.listHash === h.listHash && r.id !== found.suNumero);
    if (!repetida && !found.truncated && !found.elsewhere?.length && !found.despues?.length && !cercanosParaAvisar(found.cercanos ?? []).length) return;
    sellos = { proof, found, propio: { id: found.suNumero ?? "", listHash: h.listHash, count: h.count }, tope: SCAN_MAX };
    if (cargaDeLaNoche) await cargaDeLaNoche;
    pintarSellos();
  } catch {
    decirQueNoSeMiro(h.listHash);
  }
}

let pedidos: Promise<ChainHistory | null> | null = null;
const sellosDe = async (proof: Proof, sello: Sello): Promise<ChainHistory | null> => {
  const { sealsOf } = await import("./stellar/seals");
  return unaVez(() => sealsOf(proof, sello));
};
const sellosDelHistorial = async (proof: Proof, h: SelloDelHistorial): Promise<ChainHistory | null> => {
  const { sealsDelHistorial } = await import("./stellar/seals");
  return unaVez(() => sealsDelHistorial(h, String(proof.net)));
};
/** La última lectura que mostró otro sorteo con esta lista. Un sello no se borra: aunque después no se pueda volver a leer, el otro existe. */
let conOtro: ChainHistory | null = null;
/**
 * Los otros sellos se leen antes del show, y otra vez cuando corona. Si no se pudieron leer, se piden de nuevo, y mientras tanto vale lo que ya
 * se vio solo si había otro: que antes no hubiera ninguno no dice nada de ahora.
 */
async function unaVez(pedir: () => Promise<ChainHistory | null>): Promise<ChainHistory | null> {
  const este = (pedidos ??= pedir()), olvidar = (): void => void (pedidos === este && (pedidos = null));
  try {
    const found = await este;
    if (!found) olvidar();
    return found ?? conOtro;
  } catch (e) {
    olvidar();
    if (conOtro) return conOtro;
    throw e;
  }
}

/** No se pudo leer el contrato: queda lo comprobado y se dice que esto no se miró. De la lista de ejemplo no hacía falta mirar nada. */
function decirQueNoSeMiro(listHash: string | undefined): void {
  if (sellos || (listHash !== undefined && HUELLAS_DE_EJEMPLO.has(listHash))) return;
  sellosSinMirar = true;
  pintarSellos();
}

/**
 * La noche del comprobante, para volver a pintarla en otro idioma. `sinMirar`: había una noche que mirar y no se pudo
 * leer, y se dice en vez de callar.
 */
let nocheVista: { noche: Noche; conEvento: boolean; tanda: { i: number; n: number; ajenas: number; sinVer?: number } | null } | { sinMirar: true } | null = null;
/** Se está mirando la noche: debajo del veredicto se dice. */
let mirandoLaNoche = false;
/** Lo último que se pintó en Esa noche: no se reescribe igual, así el lector de pantalla no lo repite. */
let nocheHtml = "";

/**
 * No se pudo leer la noche de un sorteo atestiguado: se dice en su línea, sin color. Solo si el comprobante dice ser
 * una tanda de un evento: de un sorteo suelto no se esperaba nada de la noche, y callar es como antes. Con la noche apagada, nada.
 */
function nocheSinMirar(): void {
  if (!cargaDeLaNoche) return;
  void cargaDeLaNoche.then((N) => {
    if (!N || !actual || !N.hayNocheQueDecir(actual.proof, actual.r)) return;
    nocheVista = { sinMirar: true };
    pintarNoche();
  });
}

/**
 * La noche de este sorteo: los sellos de la misma cuenta alrededor del suyo, de lo que ya se leyó del contrato o del
 * historial de la red (`noche-buscar.ts`). Si el comprobante trae sus tandas hermanas, dice qué tanda es contando solo
 * las que son de verdad de esa cuenta. Todo sin color y sin tocar el veredicto: las hermanas las escribe quien arma el
 * enlace y nada las ata, así que no pueden poner ni sacar un amarillo (`lineasDeLaNoche`). El amarillo de un sorteo
 * que falta es de la página del evento. Si no se pudo leer, se dice. Apagada no lee nada: las tandas hermanas
 * que traiga el comprobante se ignoran.
 */
async function cargarNoche(proof: Proof, r: Revision, delContrato: { todos: ChainRaffle[]; truncated: boolean } | null): Promise<void> {
  const N = cargaDeLaNoche ? await cargaDeLaNoche : null;
  if (!N) return;
  try {
    const ancla = N.anclaDeLaNoche(r);
    if (!ancla) return;
    // Mirando y No se pudo mirar, solo para una tanda de un evento: un sorteo suelto no esperaba nada de la noche.
    const decir = N.hayNocheQueDecir(proof, r);
    mirandoLaNoche = decir;
    pintarNoche();
    const hermanas = proof.noche?.t ?? [];
    const { noches, vistas } = await N.nochesDe(
      [ancla],
      {
        delContrato: () => delContrato,
        historial: async (op) => (await import("./stellar/historial-noche")).nocheDeLaCuentaEnElHistorial(op),
        porHash: async (red, stx) => {
          const l = await (await import("./stellar/historial")).leerHistorial(red, stx);
          return l.ok ? N.selloDelHistorial(l.sello) : null;
        },
      },
      { ignorar: HUELLAS_DE_EJEMPLO, hermanas },
    );
    const sola = noches[0];
    if (!sola) {
      nocheVista = decir ? { sinMirar: true } : null;
      return;
    }
    const contrato = ancla.sello.contract;
    const noche = hermanas.length ? N.conHermanas(sola, contrato, hermanas) : sola;
    // Del historial no se lee todo: una hermana que no se pudo pedir por su hash no se toma por ajena.
    const vista = ancla.delHistorial ? { vista: (h: TandaHermana): boolean => !!h.stx && !!vistas?.has(h.stx) } : {};
    const tanda = hermanas.length ? N.tandaDelComprobante(ancla.sello, contrato, hermanas, N.sellosDeLaNoche(noche), vista) : null;
    // Sin el propio entre sus hermanas, el enlace no dice ser una tanda de esta noche: se cuenta como un sorteo suelto.
    const conEvento = tanda !== null;
    nocheVista = { noche: conEvento ? noche : sola, conEvento, tanda };
  } catch {
    nocheVista = N.hayNocheQueDecir(proof, r) ? { sinMirar: true } : null;
  } finally {
    mirandoLaNoche = false;
    pintarNoche();
  }
}

/** Escribe Esa noche solo si cambió, así el lector de pantalla no repite lo mismo. */
function ponerNoche(caja: HTMLElement, html: string): void {
  if (html === nocheHtml) return;
  nocheHtml = html;
  caja.innerHTML = html;
}

/** Pinta la noche: la tanda, si es una, y lo que hizo la misma cuenta esa noche. Con la noche apagada, nada. */
function pintarNoche(): void {
  const N = laNoche;
  if (!N) return;
  const caja = document.getElementById("v-noche");
  if (!caja) return;
  if (!nocheVista) {
    ponerNoche(caja, mirandoLaNoche ? N.htmlDeLaNoche([{ tipo: "neutral", texto: t("nocheMirando") }], t("nocheTitulo")) : "");
    return;
  }
  if ("sinMirar" in nocheVista) {
    ponerNoche(caja, N.htmlDeLaNoche([{ tipo: "neutral", texto: t("nocheSinMirar") }], t("nocheTitulo")));
    return;
  }
  const { noche, conEvento, tanda } = nocheVista;
  const hora = N.horaDeLaNoche(noche, getLang(), t);
  const lineas: LineaDeLaNoche[] = [];
  if (tanda) {
    lineas.push({ tipo: "neutral", texto: N.textoDeTanda(tanda.i, tanda.n, t, enParte) });
    if (tanda.ajenas === 1) lineas.push({ tipo: "neutral", texto: t("nocheTandaAjenaUna") });
    else if (tanda.ajenas > 1) lineas.push({ tipo: "neutral", texto: t("nocheTandaAjenas").replace("{n}", String(tanda.ajenas)) });
    if (tanda.sinVer === 1) lineas.push({ tipo: "neutral", texto: t("nocheTandaSinVerUna") });
    else if (tanda.sinVer) lineas.push({ tipo: "neutral", texto: t("nocheTandaSinVer").replace("{n}", String(tanda.sinVer)) });
  }
  // Comprobar muestra un solo sorteo: las tandas que nombra el enlace no se ven acá, y nunca se dice que están todos.
  lineas.push(...N.lineasDeLaNoche(noche, { conEvento, comprobante: true, hora, t }));
  ponerNoche(caja, N.htmlDeLaNoche(lineas, t("nocheTitulo"), t("nocheOjo")));
}

/** Pinta los otros sellos. Se vuelve a llamar al cambiar de idioma: antes el aviso volvía al texto por defecto. */
function pintarSellos(): void {
  const box = $("sec-seals");
  pintarOtros();
  if (!sellos) return;
  const { found, propio: self, tope } = sellos;
  const mine = self.id;
  // La lista de ejemplo la sella cualquiera que prueba el sitio con su
  // cuenta: que se repita no dice nada, y alarmar por eso sería mentir.
  if (HUELLAS_DE_EJEMPLO.has(self.listHash)) {
    $("v-seals-since").textContent = t("vSealsAll");
    $("v-seals-list").innerHTML = "";
    $("v-seals-why").textContent = t("vSealsEjemplo");
    box.style.display = "block";
    return;
  }
  // Dos señales, de distinta fuerza. La misma huella es la misma lista con
  // el mismo orden: no tiene otra lectura. La misma cantidad de gente es más
  // débil, porque puede ser otro sorteo del mismo evento, pero es también lo
  // que queda si alguien reordena los nombres para cambiar la huella: el
  // protocolo no ordena la lista (protocolo.md §1), así que eso alcanza.
  const again = (id: string, listHash: string): boolean => id !== mine && listHash === self.listHash;
  const sameCount = (id: string, listHash: string, count: number): boolean =>
    id !== mine && listHash !== self.listHash && count === self.count;
  const flagged = (r: { id: string; listHash: string; count: number }): boolean =>
    again(r.id, r.listHash) || sameCount(r.id, r.listHash, r.count);
  const shown = found.raffles.filter((r, i) => i < SEALS_SHOWN || r.id === mine || flagged(r));
  const repeats = found.raffles.filter((r) => again(r.id, r.listHash)).length;
  const alike = found.raffles.filter((r) => sameCount(r.id, r.listHash, r.count)).length;

  $("v-seals-since").textContent =
    found.truncated || shown.length < found.raffles.length ? t("vSealsMany") : t("vSealsAll");
  // La misma lista, sellada antes por otra cuenta: va primero y en rojo. Después,
  // otra cuenta con la misma cantidad de gente casi a la misma hora: la misma jugada
  // con la lista reordenada. Y la misma lista sellada después por otra cuenta es una
  // sola línea sin color, sean cuantos sean: eso lo puede hacer cualquiera.
  const fuera = found.elsewhere ?? [];
  const cerca = cercanosParaAvisar(found.cercanos ?? []);
  const ajena = (r: ChainRaffle, clave: string, fuerte: boolean): string =>
    `<p class="entity" style="font-weight:800${fuerte ? ";color:var(--magenta-ink)" : ""}">⚠ #${esc(r.id)}: ${esc(t(clave))}, ` +
    `${esc(r.organizer.slice(0, 4))}…${esc(r.organizer.slice(-4))}, ${esc(t("vSealsRound"))} ${r.round}</p>`;
  const fueraHtml = fuera.map((r) => ajena(r, "vSealsElsewhere", true)).join("") + cerca.map((r) => ajena(r, "vSealsNear", false)).join("") +
    (found.despues?.length ? `<p class="note">${esc(t("otroDespues"))}</p>` : "");
  $("v-seals-list").innerHTML = fueraHtml + shown
    .map((r) => {
      const yo = r.id === mine;
      const rep = again(r.id, r.listHash);
      const like = sameCount(r.id, r.listHash, r.count);
      const when = r.sealedAt
        ? new Date(r.sealedAt * 1000).toLocaleString(getLang() === "es" ? "es-BO" : "en-US")
        : "";
      const mark = rep ? `, ${esc(t("vSealsAgain"))}` : like ? `, ${esc(t("vSealsSameCount"))}` : "";
      return (
        `<p class="entity"${yo || rep ? ' style="font-weight:800"' : ""}>` +
        `#${esc(r.id)}${yo ? `, ${esc(t("vSealsThis"))}` : ""}${mark}: ` +
        `${r.count} ${esc(t("vSealsPeople"))}, ${esc(t("vSealsRound"))} ${r.round}, ` +
        `${esc(when)}, ${esc(r.listHash.slice(0, 16))}…</p>` +
        // De otro sorteo con la misma lista, además, qué se sorteó.
        (rep ? `<p class="note">${esc(queSeSorteo(r, t, getLang()))}</p>` : "")
      );
    })
    .join("");
  // Con un solo sello no hay nada que sospechar, y conviene decirlo. Y si la
  // lista se repite, eso va primero. Con la noche a la vista, el texto de siempre
  // promete también la noche. Con la noche apagada, el de siempre.
  const porQue = laNoche ? "vSealsWhyNoche" : "vSealsWhy";
  // Con la lectura cortada no se dice que están todos: se dice hasta dónde se miró. La calla solo una repetición con su aviso. Un sello
  // posterior de otra cuenta, que puede poner cualquiera, no la calla: ahí dice entre cuáles se buscó y no que la lista no se repite.
  const despues = !!found.despues?.length;
  const mirados = found.truncated && !fuera.length && !repeats ? hastaDondeSeMiro(despues || conCodigos ? "otroMiradosAlgunas" : "otroMirados", tope, t, getLang()) : "";
  // Los textos de `porQue` dicen que ninguno repite la lista: con uno posterior de otra cuenta a la vista, se dice solo de los suyos.
  const otrosSuyos = found.raffles.some((r) => r.id !== mine);
  const aviso = fuera.length
    ? t("vSealsElsewhereWhy")
    : repeats
      ? t("vSealsAgainWhy")
      : cerca.length
        ? t("vSealsNearWhy")
        : alike
          ? t("vSealsSameCountWhy")
          : conCodigos || found.truncated // Con códigos no se afirma que nada se repite: que no se puede saber está a la vista (`pintarOtros`).
            ? ""
            : t(!otrosSuyos ? "vSealsOnly" : despues ? "otroSuyos" : porQue);
  $("v-seals-why").textContent = [aviso, mirados].filter(Boolean).join(" ");
  box.style.display = "block";
  // La misma lista sellada otra vez es la forma directa de quedarse con el
  // resultado que conviene: el verde no puede quedar como si nada.
  if ((fuera.length || repeats) && !sellosRepetidos) {
    sellosRepetidos = true;
    if (actual) contar(actual.proof, actual.r);
  }
}

/**
 * Manda el sorteo que quedó sellado sin sortear y cuenta cada paso en `note`. Con el sorteo por el servicio prendido, este
 * envío también deja su ficha (`marca-del-camino.ts`), antes de que la transacción pueda estar en la red (en el paso de mandar
 * o, con Pollar, justo antes de que firme y mande): otra pestaña que guarde el mismo sorteo mientras vuela no se lo pide al
 * servicio. Apagado en el build, no se escribe nada. Exportada para probar el cableado sin montar la página.
 */
export function mandarElSorteoPendiente(
  anchor: Pick<typeof import("./ui/anchor"), "drawOnChain" | "stepLabel">,
  id: bigint,
  g1: Uint8Array,
  note: { textContent: string | null },
  conServicio: boolean = import.meta.env.VITE_SORTEO_SERVIDOR === "1",
): Promise<unknown> {
  const mandar = (ganchos: { alPaso: (step: string) => void; alMandar: () => void }): Promise<unknown> =>
    anchor.drawOnChain(
      id,
      g1,
      (step) => {
        ganchos.alPaso(step);
        note.textContent = anchor.stepLabel(step);
      },
      { alMandar: ganchos.alMandar },
    );
  return conServicio ? mandandoConFicha(id, mandar) : mandar({ alPaso: () => undefined, alMandar: () => undefined });
}

/** Lo que hace falta para saber si este navegador puede terminar el sorteo: Varial o la cuenta de prueba. */
type ConsultaDeTerminar = Pick<typeof import("./stellar/wallet-lite"), "freighterInstalled" | "guestAvailable">;

/**
 * La línea que va en lugar del botón cuando este navegador no puede terminar el sorteo: quien organizó lo termina desde su
 * Tinkazo, en Mis sorteos, con la acción que la lleva ahí (docs/ux.md, principio 10). La herramienta sí lo termina: vuelve
 * a probar con el servicio primero (`draw.ts`, `history.ts`), así que no hay ida y vuelta. Con `data-i`, el cambio de
 * idioma la repinta como a los demás textos.
 */
function mostrarLaLineaDeQuienOrganiza(box: HTMLElement, btn: HTMLElement, note: HTMLElement): void {
  btn.style.display = "none";
  note.dataset.i = "vFinishOrganiza";
  note.textContent = t("vFinishOrganiza");
  let mis = document.getElementById("finish-mis");
  if (!(mis instanceof HTMLAnchorElement)) {
    const a = document.createElement("a");
    a.id = "finish-mis";
    a.className = "ghost mini";
    a.dataset.i = "vFinishAbrirMis";
    a.href = urlForMode("/#mis-sorteos", network.name);
    box.append(a);
    mis = a;
  }
  mis.textContent = t("vFinishAbrirMis");
  mis.style.display = "";
  box.style.display = "flex";
}

/**
 * Si este navegador puede terminar acá un sorteo sin guardar: con Varial instalada (en cualquier red) o, en testnet, con la
 * cuenta de prueba que arma el navegador. Acá no hay sesión de Google ni de correo, y la sorteadora del servicio solo atiende
 * a la cuenta de quien organizó: sin ninguna de las dos, quien organizó lo termina desde su Tinkazo. Las fuentes entran
 * por parámetro para probarla sin la extensión.
 */
export async function sePuedeTerminarAca(f: { varial: () => Promise<boolean>; prueba: () => boolean }): Promise<boolean> {
  if (f.prueba()) return true;
  try {
    return await f.varial();
  } catch {
    return false;
  }
}

/**
 * Solo si el sorteo es del contrato con el que habla este sitio, y su número ya salió: el botón sortea en `network.contractId`, y con otro
 * contrato (uno anterior, otra red) cerraría otro sorteo con el mismo número.
 */
const esParaTerminar = ({ ancla, ronda }: Revision): boolean =>
  ancla.tipo === "oficial" && ancla.contrato.red === network.name && ancla.contrato.contractId === network.contractId && roundTime(ronda) <= Math.floor(Date.now() / 1000);

/** Lo más que se espera a saberlo antes del show. La extensión tarda hasta dos segundos en decir que no. */
const SE_SABE_EN_MS = 2500;
/** Si este navegador puede terminarlo, sin mostrar nada. En duda, no: arranca el show, y Finalizar se ofrece al terminar. */
async function puedeTerminarloAca(proof: Proof, r: Revision): Promise<boolean> {
  if (esParaMirar(proof) || !esParaTerminar(r)) return false;
  // Con la red trabada no baja ni falla: el show no lo espera, y Finalizar se ofrece al terminar.
  const lite = await plazoALaVista(ANTES_DEL_SHOW_MS).dentro(cargaOpcional(import("./stellar/wallet-lite")), undefined);
  return !!lite && new Promise((ya) => {
    setTimeout(() => ya(false), SE_SABE_EN_MS);
    void preguntarHastaPoder(() => sePuedeTerminarAca({ varial: lite.freighterInstalled, prueba: lite.guestAvailable }), [300, 700, 1200], () => ya(true));
  });
}

/** Cuándo se pregunta si este navegador puede terminarlo, y cuánto se espera callado. En milisegundos. */
interface TiemposDeLaConsulta {
  /** Las preguntas que siguen a la primera, contadas desde ella. */
  otraVez: readonly number[];
  /** Hasta cuándo no se ve ni el botón ni la línea. Pasado eso sin una respuesta, se ve la línea. */
  callada: number;
}

/**
 * La extensión puede tardar en arrancar en una página recién abierta (por ejemplo al llegar por el QR), y un no por esa demora no
 * puede dejar a quien la tiene sin el botón. Se pregunta seguido al principio, que es cuando casi siempre arranca, y cada tanto
 * hasta los 20 segundos. Con la extensión lista contesta en el acto, así que en la espera callada entra casi todo el mundo.
 */
export const TIEMPOS_DE_LA_CONSULTA: TiemposDeLaConsulta = {
  otraVez: [300, 700, 1200, 1800, 2500, 3500, 5000, 7000, 10_000, 15_000, 20_000],
  callada: 1200,
};

/**
 * Un sorteo puede quedar sellado sin sortear si al organizador se le cortó la
 * luz a mitad del evento. `draw` no pide permiso a nadie, así que cualquiera
 * que abra el comprobante puede cerrarlo, y el resultado es el mismo: lo fija
 * la ronda del faro, no quien apriete el botón.
 *
 * El botón aparece solo si este navegador puede terminarlo (`sePuedeTerminarAca`). Si no, en su lugar va una línea que
 * dice que quien organizó lo termina desde su Tinkazo, con la acción que lleva a Mis sorteos: un botón que siempre falla
 * no lleva a ningún lado (issue 588). `cargarLaConsulta` y `tiempos` entran por parámetro para probar una carga que falla y las
 * esperas sin esperar.
 *
 * El lugar se toma en el mismo paso que el resultado, con el alto del más alto de los dos, y nada se corre después. Mientras no
 * se sabe no se ve ninguno (`callada`): sale directo el que corresponde, y no la línea que al rato se vuelve botón (issue 701).
 */
export async function offerToFinish(
  proof: Proof,
  r: Revision,
  cargarLaConsulta: () => Promise<ConsultaDeTerminar> = () => import("./stellar/wallet-lite"),
  tiempos: TiemposDeLaConsulta = TIEMPOS_DE_LA_CONSULTA,
): Promise<void> {
  if (!esParaTerminar(r)) return;

  const box = $("finish-box");
  const btn = $<HTMLButtonElement>("btn-finish");
  const note = $("finish-note");
  box.style.visibility = "hidden";
  box.style.display = "flex";
  const altoDelBoton = box.offsetHeight;
  mostrarLaLineaDeQuienOrganiza(box, btn, note);
  // Quien vino a mirar nunca lo termina: le queda la línea, con a dónde ir si es quien lo organizó.
  if (esParaMirar(proof)) return void (box.style.visibility = "");
  const alto = Math.max(altoDelBoton, box.offsetHeight);
  if (alto > 0) box.style.minHeight = `${alto}px`;
  const mostrar = (): void => {
    box.style.visibility = "";
  };
  const callada = setTimeout(mostrar, tiempos.callada);
  // Uno solo, aunque se lo ofrezca antes del show y otra vez después.
  if (!btn.dataset.oye) btn.addEventListener("click", async () => {
    // Tocado antes del show, él espera a saber cómo salió. El sonido se abre adentro del toque: después el teléfono no lo deja.
    const antes = antesDelShow;
    if (antes) {
      antes.va = true;
      antes.sonido ??= abrirElSonido();
      void antes.sonido?.resume().catch(() => undefined);
    }
    btn.disabled = true;
    delete note.dataset.i;
    try {
      const [{ guestAvailable, guestWallet, freighterInstalled, freighterWallet, setActiveWallet }, anchor, drand] =
        await Promise.all([
          import("./stellar/wallet"),
          import("./ui/anchor"),
          import("./protocol/drand"),
        ]);
      // Con quién pagar el fee: la wallet del navegador si está, y si no, una
      // cuenta de prueba que el navegador arma en el momento.
      const wallet = (await freighterInstalled())
        ? freighterWallet
        : guestAvailable()
          ? guestWallet
          : null;
      if (!wallet) {
        btn.disabled = false;
        mostrarLaLineaDeQuienOrganiza(box, btn, note);
        antes?.termino(false);
        return;
      }
      note.textContent = t("connecting");
      await wallet.connect();
      setActiveWallet(wallet);

      note.textContent = t("fetching");
      const { signature } = await drand.fetchRound(r.ronda, { attempts: 8, delayMs: 1500, fetchFn: conPlazo(fetch, PLAZO_DEL_RELAY_MS) });
      await mandarElSorteoPendiente(anchor, BigInt(proof.id as string), drand.decompressG1(signature), note);
      note.textContent = t("vFinishDone");
      // Con el resultado a la vista se vuelve a cargar. Antes del show no: arranca ahí mismo.
      if (antes) antes.termino(true);
      else setTimeout(recargarPagina, 1200);
    } catch (e) {
      btn.disabled = false;
      antes?.termino(false);
      const { anchorErrorText } = await import("./ui/anchor");
      note.textContent = await anchorErrorText(e);
    }
  });
  btn.dataset.oye = "1";

  // Si el módulo no baja (el wifi flojo, una versión nueva publicada), es que acá no se puede: queda la línea, sin el aviso
  // de error del sitio.
  const lite = await cargaOpcional(cargarLaConsulta());
  if (!lite) {
    clearTimeout(callada);
    mostrar();
    return;
  }
  await preguntarHastaPoder(() => sePuedeTerminarAca({ varial: lite.freighterInstalled, prueba: lite.guestAvailable }), tiempos.otraVez, () => {
    clearTimeout(callada);
    const mis = document.getElementById("finish-mis");
    const teniaElFoco = !!mis && document.activeElement === mis;
    delete note.dataset.i;
    note.textContent = "";
    if (mis) mis.style.display = "none";
    btn.style.display = "";
    mostrar();
    // La línea ya estaba a la vista y alguien estaba parado en su acción: sigue en la que la reemplaza.
    if (teniaElFoco) btn.focus({ preventScroll: true });
  });
}

/**
 * Pregunta ya, otra vez en cada uno de `otraVez` (milisegundos desde ahora) y cada vez que se vuelve a la pestaña, hasta que
 * contesten que sí: ahí llama a `alPoder`, una sola vez, y deja de preguntar. Una pregunta no espera a la anterior: a la extensión
 * que todavía no arrancó se le pierde el mensaje, y la respuesta de ese intento tarda dos segundos en ser un no. Se cumple con la
 * respuesta de la primera.
 */
async function preguntarHastaPoder(preguntar: () => Promise<boolean>, otraVez: readonly number[], alPoder: () => void): Promise<void> {
  let termino = false;
  const relojes: ReturnType<typeof setTimeout>[] = [];
  const una = async (): Promise<void> => {
    if (termino || !(await preguntar()) || termino) return;
    termino = true;
    for (const reloj of relojes) clearTimeout(reloj);
    document.removeEventListener("visibilitychange", alVolver);
    window.removeEventListener("pageshow", alVolver);
    alPoder();
  };
  function alVolver(): void {
    if (document.visibilityState !== "hidden") void una();
  }
  for (const ms of otraVez) relojes.push(setTimeout(() => void una(), ms));
  document.addEventListener("visibilitychange", alVolver);
  window.addEventListener("pageshow", alVolver);
  await una();
}

/** El sitio con la cara nueva: la página ya viene armada con la suya (`sitio/paginas/comprobar.ts`). */
const conCaraNueva = (): boolean => document.body.classList.contains("s-comprobar");

export function renderList(proof: Proof): void {
  // Una línea de persona nunca se ve tal cual: la lista, la cara y la cuenta trabajan con su lugar.
  const sellada = Array.isArray(proof.names) ? proof.names.map(String) : [];
  const names = sellada.map((n, p) => filaVisible(n, p));
  const hayLineas = hayLineasDePersona(sellada);
  // Con un modo en el enlace (o la bandera prendida), la lista se lee por persona
  // cuando cierra como reparto: quien tiene una sola queda sin sufijo. Sin ese dato, esta página agrupa solo
  // cuando la lista ENTERA es un reparto coherente (cada línea con sufijo, cada persona con todos los suyos
  // del 1/m al m/m, y alguna con más de una participación). Cualquier otra lista se muestra tal cual, como
  // siempre: un nombre como «Grupo (1/2)» puede ser solo un nombre.
  const reparto = repartoParaVerificacion(names);
  const { personas, participaciones } = contarPersonas(names, reparto);
  // El renglón dice lo que hace esta página con las líneas de persona, y solo aparece si la lista trae alguna.
  // Un script nuevo puede abrirse con un HTML viejo de la caché que todavía no trae el renglón: sin él no hay nada que mostrar.
  const renglonDePersonas = document.getElementById("v-personas");
  if (renglonDePersonas) renglonDePersonas.style.display = hayLineas ? "" : "none";
  $("v-count").textContent =
    personas === participaciones
      ? `${names.length} ${t("kEntries")}`
      : t("vCuentaPart").replace("{n}", String(personas)).replace("{k}", String(participaciones));
  // Con la cara nueva, el lugar de su personaje: lo dibuja `sitio/comprobar.ts`, que lo saca de la lista tal como se selló.
  contarLaListaCerrada(() => sellada);
  const cara = (n: string): string => (conCaraNueva() ? `<span class="s-carita" aria-hidden="true"></span>` : `<img src="${avatar(n, 44)}" alt="" loading="lazy" />`);
  const fila = (p: number): string =>
    `<i data-p="${p + 1}">${cara(names[p] ?? "")}${esc(names[p] ?? "")}</i>`;
  // Quien tiene varias participaciones aparece una sola vez, con todas las suyas juntas (los sufijos
  // «(1/3)» se agrupan por persona) y con cuántas tiene. Si la lista no es un reparto entero, no se
  // inventa nada: cada línea queda tal cual, como llegó en la lista sellada.
  $("v-names").innerHTML = (
    reparto
      ? agruparPorPersona(names).flatMap((g) =>
          g.coherente && g.puestos.length > 1
            ? [
                `<i data-p="${g.puestos.map((p) => p + 1).join(" ")}">${cara(g.nombre)}${esc(g.nombre)} ` +
                  `<small>${esc(t("vEntriesDe").replace("{k}", String(g.puestos.length)))}</small></i>`,
              ]
            : g.puestos.map((p) => fila(p)),
        )
      : names.map((_, p) => fila(p))
  ).join("");
  // Cada uno se busca: "estás en el puesto 37 de 120". El que está dos veces
  // o el que falta se descubre solo, que es la defensa contra inflar la lista.
  const input = $<HTMLInputElement>("v-buscar");
  // Con líneas de persona la lista dice Lugar n y no hay nombres que buscar. El buscador no se muestra: a quien sí está y
  // escribe su nombre le diría que no aparece nadie, y eso la página no lo sabe.
  for (const parte of [document.querySelector<HTMLElement>('label[for="v-buscar"]'), input, $("v-buscar-out")]) {
    if (parte) parte.style.display = hayLineas ? "none" : "";
  }
  // Con códigos se busca el código: a quien escribe su nombre, y participó o hasta ganó, no se le puede decir que no aparece.
  // Si entre los códigos hay nombres, se puede buscar por los dos, y decir que no se puede sería falso.
  conCodigos = tieneCodigos(names);
  const soloCodigos = names.every(esCodigo);
  input.dataset.iPh = soloCodigos ? "codigoPh" : "buscatePh";
  input.placeholder = t(input.dataset.iPh);
  pintarOtros();
  if (hayLineas) {
    input.value = "";
    $("v-buscar-out").textContent = "";
  }
  const buscarAhora = (): void => {
    const q = input.value;
    const out = $("v-buscar-out");
    document.querySelectorAll("#v-names i.match").forEach((el) => el.classList.remove("match"));
    if (!q.trim()) {
      out.textContent = "";
      return;
    }
    // Un código se encuentra entero o por su comienzo. Un nombre corto está escrito por azar adentro del de cualquiera.
    const porNombre = buscar(names, q);
    const puestos = conCodigos ? names.flatMap((n, i) => ((esCodigo(n) ? esElCodigo(n, q) : porNombre.includes(i + 1)) ? [i + 1] : [])) : porNombre;
    for (const p of puestos) document.querySelector(`#v-names i[data-p~="${p}"]`)?.classList.add("match");
    if (!puestos.length) {
      // Quien todavía está escribiendo el suyo no lee en cada letra que no está.
      const escribiendo = conCodigos && names.some((n) => esCodigo(n) && empiezaElCodigo(n, q));
      out.textContent = escribiendo ? "" : t(soloCodigos ? "codigoNada" : "buscateNada");
      return;
    }
    let texto =
      puestos.length === 1
        ? t("buscateUno").replace("{p}", String(puestos[0])).replace("{n}", String(names.length))
        : t("buscateVarios").replace("{k}", String(puestos.length)).replace("{p}", puestos.slice(0, 12).join(", "));
    const exacto = vecesExacto(names, q);
    if (exacto > 1) texto += t("buscateDos").replace("{k}", String(exacto));
    out.textContent = texto;
  };
  // Un solo buscador a la vez, el de la lista que se está viendo: el de una lista anterior no contesta sobre esta.
  input.oninput = hayLineas ? null : buscarAhora;
  // Lo que dice el enlace, con el modo de su comprobante: si no es de Tinkazo, lo dice el veredicto.
  if (anclaDe(proof).tipo !== "libre") pintarModo(proof, `#${String(proof.id ?? "")}`);
  else $("v-net").textContent = t("noAnchor");
}

/** El resultado en una línea, en lo técnico, y si salió del contrato. */
function pintarPrueba(r: Revision, delContrato = r.veredicto === "verde"): void {
  $("v-proof").textContent =
    `round=${r.ronda}, signature=${(r.firma ?? "").slice(0, 20)}…, randomness=${(r.semilla ?? "").slice(0, 20)}…, winners=[${r.ganadores.join(",")}]${delContrato ? ", on-chain ✓" : ""}`;
}

export function renderResult(
  proof: Proof,
  r: Revision,
  premio: string,
  extra: { fromChain: boolean; fecha?: number; numero?: string; red?: string },
): void {
  const names = r.nombres;
  const { ganan: winners, suplentes } = repartoDe(r);
  const signature = r.firma ?? "";
  $("sec-result").style.display = "block";
  $("v-round").textContent = `${t("seed")} ${r.ronda}`;
  // Un orden de turnos (ganan tantas personas como hay en la lista y el nombre empieza con «Turnos») se muestra con la misma
  // lista que la herramienta: «Turno 1 ... Turno N», y no una tarjeta por persona con «Se lleva» (con 300 son decenas de miles
  // de píxeles). El comprobante es el de siempre: se reconoce por la cantidad y el nombre que ya trae.
  // Una lista con líneas de persona nunca es un orden de turnos: las tarjetas dicen el lugar de cada ganadora.
  const conLineas = hayLineasDePersona(names);
  const turnos = !conLineas && isTurnOrder(names.length, winners.length, premio);
  const encabezado = document.getElementById("v-result-t");
  if (encabezado) {
    encabezado.dataset.i = turnos ? "turnsResultTitle" : "vResult";
    encabezado.textContent = t(encabezado.dataset.i);
  }
  $("v-winners").onclick = turnos ? (e) => void alCopiarOrden(e) : null;
  // Un orden repartido muestra el nombre de cada persona sin el sufijo de la línea, como el resultado en la herramienta;
  // solo cuando la lista sellada se cuenta por persona en esta página. Si no, cada línea tal cual se selló.
  const reparto = repartoParaVerificacion(names);
  // Las tarjetas nombran a la persona, sin la marca de la línea sellada, cuando la lista cierra como reparto.
  const mostrar = (linea: string, i: number): string => (esLineaDePersona(linea) ? lugarDeLaLista(i) : reparto && cierraComoReparto(names) ? nombreDePersona(linea) : linea);
  $("v-winners").innerHTML = turnos
    ? htmlDeTurnos(names, winners, { titulo: false, sinSufijos: reparto })
    : htmlDeLosGanadores(names, winners, premio, conCaraNueva() ? null : avatar, reparto);
  // Con los nombres va el aviso, también en una foto de la pantalla.
  if (sinGuardar !== null) {
    const aviso = document.createElement("p");
    aviso.className = "sin-sello";
    aviso.dataset.i = sinGuardar === "ejemplo" ? "demoBanner" : "vNoSePuede";
    aviso.textContent = t(aviso.dataset.i);
    $("v-winners").prepend(aviso);
  }
  if (suplentes.length) {
    const renglon = document.createElement("p"), rotulo = document.createElement("b");
    renglon.className = "v-suplentes";
    rotulo.dataset.i = suplentes.length === 1 ? "vSuplente" : "vSuplentes";
    rotulo.textContent = t(rotulo.dataset.i);
    renglon.append(rotulo, " ", suplentes.map((i) => mostrar(names[i] ?? "", i)).join(", "));
    $("v-winners").append(renglon);
  }
  pintarPrueba(r, extra.fromChain);
  $<HTMLAnchorElement>("v-drand").href = roundUrl(r.ronda);
  // Compartir otra vez: el enlace de esta página es el comprobante, tal como llegó
  // (sin la consulta: el idioma o el tema de quien lo mira no viajan); el mensaje y
  // la foto salen de lo que la página acaba de rehacer. Si llegó por un enlace
  // corto, ese mismo se vuelve a compartir.
  const compartir = $<HTMLButtonElement>("btn-compartir");
  // Un Amigo secreto no: salen todas las personas y el orden es el reparto. Una foto de que ganaron todos no diría la verdad, y el
  // enlace cuenta quién le regala a quién. Lo mismo hacen Mis sorteos y el celular de quien mira.
  compartir.style.display = isSecretSanta(names.length, winners.length, premio) ? "none" : "";
  if (enParte && proof.noche) {
    const url = new URL(enlaceVerificado);
    url.searchParams.set("parte", "1");
    enlaceVerificado = url.href;
  }
  const personas = contarPersonas(names, reparto).personas;
  const { net: _delEnlace, ...sinLaRed } = proof;
  // El logo del enlace, para la foto, el video y el mismo corto (src/logo.ts).
  // También mientras un verde espera a los otros sellos: haya otro o no, el logo va.
  const suLogo = (): Logo | null => (estadoDelVeredicto === "ok" || estadoDelVeredicto === "partial" || (estadoDelVeredicto === "working" && r.veredicto === "verde") ? logoDelEnlace : null);
  mandarLoComprobado = (enVideo) => {
    const logo = suLogo();
    abrirSorteo({
      enlace: enlaceVerificado,
      ganadores: winners.map((i) => mostrar(names[i] ?? "", i)),
      total: names.length,
      gente: names.map(mostrar),
      // Con varias participaciones por persona, el mensaje y la foto dicen las dos cuentas: cuando la lista
      // sellada agrupa por persona en esta página, nunca por el parámetro del enlace solo.
      personas,
      premio,
      ...(extra.fecha ? { fecha: extra.fecha } : {}),
      ...(extra.numero ? { numero: extra.numero } : {}),
      ...(extra.red ? { red: extra.red } : {}),
      // Para el contador, la referencia del sorteo solo si la cadena lo atestiguó (la verificación estricta).
      ...(extra.numero && extra.red ? { ref: refDe(proof) } : {}),
      // Mandarlo otra vez no lo vuelve comprobable: el mensaje y la foto dicen que no quedó guardado.
      ...(r.ancla.tipo === "libre" ? { sinSello: true } : {}),
      ...(logo ? { logo } : {}),
    }, undefined, enVideo ? {
      alAbrir: "video",
      // Oficial solo si la cadena atestiguó la red, y el premio del sello, como en la foto.
      video: (m) => m.conLaMarca(m.videosDelComprobante({ ...sinLaRed, names, round: r.ronda, signature, prize: premio, ...(extra.red ? { net: extra.red as "testnet" | "mainnet" } : {}) }, winners.map((i) => names[i] ?? ""), { mostrar: (linea) => mostrar(linea, 0), personas }), logo),
    } : {});
  };
  compartir.onclick = () => mandarLoComprobado?.(false);
  // El contrato, solo si es uno de Tinkazo: el enlace a uno ajeno sería darle crédito.
  if (r.ancla.tipo === "oficial") {
    const a = $<HTMLAnchorElement>("v-contract");
    a.style.display = "inline-block";
    a.href = `https://stellar.expert/explorer/${r.ancla.contrato.red === "mainnet" ? "public" : "testnet"}/contract/${r.ancla.contrato.contractId}`;
  }
  // La transacción del sello, en el explorador de la red del comprobante: solo si el historial
  // la leyó y es un sello de este sorteo (el enlace a una transacción que nadie comprobó no se da).
  const tx = $<HTMLAnchorElement>("v-tx");
  if (r.ancla.tipo === "oficial" && r.historial?.ok) {
    tx.style.display = "inline-block";
    tx.href = txUrl(r.historial.sello.hash, r.ancla.contrato.red);
  } else {
    tx.style.display = "none";
  }
}

/**
 * Los pasos con los valores concretos, para rehacerlo con otras herramientas.
 *
 * Los comentarios van en el idioma de quien abre el enlace. Los comandos no se
 * traducen: son comandos.
 */
export function renderSteps(
  round: number,
  hash: string,
  randomness: string,
  count: number,
  /** `null` si nadie lo atestigua: el paso se puede rehacer, y a quién le tocó no se dice. */
  winners: readonly number[] | null,
  /** Si TODAS las filas de la lista sellada son líneas de persona: esa lista no se baja desde la página y el paso no pide
   * su archivo. Con una lista mezclada o de cuentas o nombres, el paso sigue con el comando de la huella. */
  listaDePersonas = false,
): void {
  $("v-steps").textContent = [
    `# 1. ${t("vStep1")}`,
    listaDePersonas ? `# ${t("vStep1Personas")}` : `printf '%s' "$(cat lista.txt)" | sha256sum`,
    `  → ${hash}`,
    ``,
    `# 2. ${t("vStep2")}`,
    `curl ${QUICKNET.relays[0]}/v2/chains/${QUICKNET.chainHash}/rounds/${round}`,
    `  ${t("vStepPublished")} ${new Date(roundTime(round) * 1000).toISOString()}`,
    ``,
    `# 3. ${t("vStep3")}`,
    `randomness = sha256(${t("vStepSig")})`,
    `  → ${randomness}`,
    ``,
    `# 4. ${t("vStep4")}`,
    `idx = be64(sha256(randomness ‖ list_hash ‖ be32(${t("vStepCounter")}))[0..8]) mod ${count}`,
    ...(winners ? [`  → [${winners.join(", ")}]`] : []),
  ].join("\n");
}

void main();
