/**
 * La llave de quien organiza en el botón de sellar (paquete F). Solo la usa `freeze.ts`, siempre detrás del literal de
 * `import.meta.env.VITE_LLAVE`: sin la bandera el armado borra esas llamadas y este archivo no viaja.
 *
 * - `sellarConLlave`: lo que hace el clic de Sellar la lista con el camino de la llave. Con la cuenta de este aparato y la
 *   revisión al día, el desbloqueo es lo primero que espera algo (`tocarSellar`), y la pantalla completa se pide justo después
 *   de pedirlo, en el mismo turno. Con el camino de preparar el aparato abre esa parte (P0a y lo que sigue), y dentro de una
 *   app, F2a. Con el camino de hoy devuelve null y `freeze` sigue como siempre.
 * - `caminoDelBoton` y `pintarElBoton`: el camino del botón de sellar (con el de la llave, la caja de la red de hoy no lo
 *   toma), lo de fondo (mirar el aparato, bajar el módulo, la revisión previa) y Revisando… mientras corre la revisión (P4).
 *
 * Lo que es de `freeze.ts` (la lista, el premio, cerrar la lista, la espera en grande, lo que pasa al quedar sellada) llega en
 * `PaginaDelSello`, así no se repite nada de lo que ya hace el camino de hoy.
 */
import { getLang, t } from "../i18n";
import { armadoDeLlave, redDeLaLlave } from "../llave/bandera";
import { cargarLlave, llaveCargada, precargarLlave } from "../llave/carga";
import { APARATO_QUE_SIRVE, caminoDeSello, seOfreceEnTuCuenta, type Camino, type DatosDelCamino, type Ingreso } from "../llave/camino";
import { preguntarLaBolsaUnica } from "./bolsa-del-portero";
import { activadaAntes, anotarActivada } from "../llave/activada";
import { revisarAparato, type Aparato } from "../llave/dispositivo";
import { lineaDeLaEspera } from "../llave/espera";
import { rpDeLaLlave } from "../llave/rp";
import type { AccionesDeLaPagina, DatosDeLaPagina, LlaveDeLaPagina } from "../llave/pagina";
import { ID_DE_LA_LINEA } from "./sello-sin-internet";
import { bytesToHex } from "../protocol/quicknet";
import { listHash } from "../protocol/canonical";
import { campanaQueCierraConSuCuenta, empresaPropiaActiva, tieneSuCampana } from "../campana/con-su-cuenta";
import { esListaDeCampana, listaCambiadaDeLaCampana } from "../campana/en-curso";
import { avisarError } from "../errores/aviso";
import { contar as contarEnElEmbudo, errorContable } from "../contar";
import { medirSello } from "./medir-sello";
import { leerPendiente as pendienteDelCaminoDeHoy } from "./sello-seguro";
import { pedirPantallaCompleta } from "./pantalla-completa";
import { sinGrabar } from "../ensayo-modo";
import { network } from "../stellar/config";
import { cuponGuardado } from "../stellar/cupon-guardado";
import { configDelPortero } from "../stellar/patrocinio-config";
import { ahoraEnLaRed, anotarLaHora, correccionDelReloj, seSabeLaHora } from "../stellar/hora-de-la-red";
import { hideTxStatus, resolverSelloEnLaRed, showTxStatus, stepLabel, type AnchorStep } from "./anchor";
import { viaDe } from "./cuenta-abierta";
import { haceFaltaConfirmar, marcarPrimerOficial, pasarAModo, puedeCambiarDeModo, yaConfirmoPrimerOficial } from "./modo-ui";
import { laMesaManda } from "./momentos/en-la-mesa";
import { abrirDialogo, botonPrincipal } from "./dialogo";
import { claveDeLoQueFalta, textoDeLaTecla } from "./boton-de-sellar";
import { cerrarSesion, claveDeSellar, currentSession } from "./wallet-ui";
import { cerrarLista, listaBloqueada, parseNames } from "./participants";
import { amigoRepetido, ordenNoCabe } from "./turnos";
import { contar } from "../participaciones";
import { modesVisible } from "../modos/bandera";
import { app } from "../state";
import { alCambiarLaEsperaDelToque, esperaALaRed, hayToqueQueEspera, marcarToqueQueEspera } from "./toque-que-espera";
import { alCambiarElToqueDeSellar, sorteoSinTerminar } from "./logo-a-tiempo";
import { enPlenoMomento } from "../ingreso/resultado-cerrado";
import { AVISO_QUIETA, ETIQUETA_PROPIA, ajustarLaLineaDePerdida, anotarToqueQueEspera, darPorDichaLaPerdida, decirJuntoALaTecla, decirLaPerdida, enElMomento, hacerDeLaTecla, ingresoPropioEn, olvidarQueSeDijoLaPerdida, seEstaArmandoLaLista, tocoSellar } from "../ingreso/tecla";
import { porElProveedor } from "../ingreso/por-el-proveedor";
import { clavePersona, hastaCuandoCreaConLaSesion, sesionPropia, tomarLaSesionDeCrear } from "../ingreso/sesion-propia";
import { conSalida } from "../carga-con-salida";
import { alCerrarElAnuncio } from "./al-cerrar-el-anuncio";
import "./aparatos.css";
import "../premios-vivos/premios-vivos.css";
import { premioSvg } from "../premios-vivos/svg";
import { acompanarLaHuella, anotarHuellaUsada, avisarLaHuella, dibujoDelPermiso } from "./huella";
import { ponerElDelResultado, sacarElDelResultado } from "./huella-despues";
import { llego, mirarLaLlegada, recienLlego, yaEmpezo } from "./recien-llegada";
import { TECLA_QUE_NO_SELLA } from "./siguiente-huella";
import { laSalaMira } from "./tapa-la-sala";
import { VIDA_DEL_PENDIENTE_MS, VIDA_DE_LO_QUE_ATIENDE_MS, ahoraNoVigente, anotarMisCuentas, bolsaUnicaRecordada, recordarBolsaUnica, unidaPorLaBolsa, unionPendiente, anotarSelladoConLlave, claveDeLasCuentas, claveDeMisSorteos, claveDePermisosCortados, claveDelPermisoCerrado, enDescanso, filaDeLaLlave, hayAlgoSinResolver, hayCuentaGuardada, pestanaGuardada, selladoConLlave } from "../llave/sin-resolver";

/** Lo que `freeze.ts` le da a la llave: lo que sabe de la lista y lo que sabe hacer con ella. */
export interface PaginaDelSello {
  /** Hay con qué sellar ahora (`puedeSellar`). */
  puedeSellar(): boolean;
  nombres(): string[];
  /** El nombre del premio como se sella (con los turnos, el de los turnos). */
  premio(): string;
  ganadores(cuantos: number): number;
  cerrarLista(cerrada: boolean): void;
  marcarSellado(v: boolean): void;
  marcarMandando(v: boolean): void;
  /** Suelta la pantalla completa y la espera en grande que se hubieran pedido. */
  soltarLoPedido(): void;
  /**
   * Al pedir el desbloqueo (y después, si no quedó puesta): la espera en grande se abre al quedar sellada y, si el toque todavía
   * vale, la pantalla completa. Devuelve si la página la quiere (la misma condición del camino de hoy: no en el stand, el ensayo
   * ni con la grande apagada). Si no la quiere, no pide nada.
   */
  pedirLaGrande(conActivacion: boolean): boolean;
  /** Sellar en un toque nuevo (otro clic): `freeze()`. Con `sinLlave`, por el camino de hoy, y con `cupon`, con su caja. */
  sellar(o?: { sinLlave?: boolean; cupon?: boolean }): void;
  /** Un sello retomado quedó con su premio y su cantidad de ganadores: los campos vuelven a eso (como en el camino de hoy). */
  reponerCampos(premio: string, ganadores: number): void;
  /**
   * La lista quedó sellada con la llave: lo mismo que el camino de hoy hace al final. `cuenta` es la cuenta de sellar (la C que
   * figura en el contrato): su fila de Mis sorteos la guarda, y con ella se sabe siempre que se selló así. `quien` es quien lo
   * pidió: si mientras se mandaba cerró sesión y entró otra persona, el sorteo no queda a nombre de la segunda. Con `soloAnotar` es eso
   * lo que pasó: se anota en Mis sorteos de quien lo pidió, y la pantalla de la otra persona no cambia.
   */
  alQuedarSellada(d: { names: string[]; hash: string; prize: string; numWinners: number; round: number; ts: number; raffleId: bigint; sealTx?: string; cuenta?: string; quien?: string; soloAnotar?: boolean }): void;
  /** Esta lista quedó sellada en otra pestaña y sin sortear: la página la retoma como Mis sorteos (`resumeFrozen`). */
  retomarSellada(e: SelladaEnMisSorteos): void;
  /**
   * No se sabe si el sello entró: si internet se había cortado, la página espera a que vuelva y pregunta sola. Con un sí, la pantalla del
   * fallo no sale: taparía a la gente con un Probar de nuevo que todavía no puede hacer nada. Mientras contesta, el toque sigue en curso.
   */
  esperaInternet?: () => Promise<boolean>;
}

/** Un sorteo de Mis sorteos con su lista, lo que hace falta para retomarlo. */
export type SelladaEnMisSorteos = import("./history").Entry & { names: string[] };

/**
 * `yaSello`: si cada persona ya selló con la cuenta del proveedor. Sin su dato, todavía no se leyó. Un sí no se borra. `activa`: si su
 * cuenta del proveedor está activada, solo cuando se supo (sin su dato, todavía no se leyó o no se pudo saber). `leyendo`, `fallas` y
 * `proxima`: la lectura de la activación en curso, cuántas veces no se supo y desde cuándo se puede volver a leer.
 */
const cache: {
  aparato: Aparato | null;
  mirando: boolean;
  activa: Map<string, boolean>;
  yaSello: Map<string, boolean>;
  leyendo: Set<string>;
  fallas: Map<string, number>;
  proxima: Map<string, number>;
} = { aparato: null, mirando: false, activa: new Map(), yaSello: new Map(), leyendo: new Set(), fallas: new Map(), proxima: new Map() };

/** Un sello con la llave en curso (desde el toque hasta saber en qué quedó): el botón es de él y lo de fondo no lo pinta. */
let selloEnCurso = false;

/** Cómo entró la persona, por la etiqueta de la sesión. */
function ingresoDe(label: string): Ingreso {
  // El auditor del armado local puede pedir el camino de Google con la cuenta de prueba: solo con `VITE_LLAVE=prueba` y en
  // localhost. Con cualquier otro armado este bloque no existe (la revisión de `dist` exige que la marca no esté en el código).
  if (import.meta.env.VITE_LLAVE === "prueba" && typeof location !== "undefined" && location.hostname === "localhost") {
    try {
      if (sessionStorage.getItem("tinkazo.llave.prueba.ingreso") === "google") return "google";
    } catch {
      /* sin almacén de la pestaña */
    }
  }
  // La sesión del ingreso propio entró con el Google de Tinkazo.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && label === ETIQUETA_PROPIA) return "google";
  const via = viaDe(label);
  return via === "google" ? "google" : via === "email" ? "correo" : via === "freighter" ? "varial" : "prueba";
}

/** Quién está adentro (la dirección de su sesión), o null sin nadie: lo guardado en este aparato se usa solo si es suyo. */
const persona = (): string | null => currentSession()?.address ?? null;

/**
 * El correo de la cuenta de Google con la que entró, o null si la sesión todavía no lo trae: con él se mira que en la confirmación
 * elija la misma cuenta (`ingreso.ts`). La cuenta de prueba del auditor no tiene correo: en el armado local dice cuál es.
 */
function correoDeLaSesion(): string | null {
  if (import.meta.env.VITE_LLAVE === "prueba" && typeof location !== "undefined" && location.hostname === "localhost") {
    try {
      const delAuditor = sessionStorage.getItem("tinkazo.llave.prueba.correo");
      if (delAuditor) return delAuditor;
    } catch {
      /* sin almacén de la pestaña */
    }
  }
  return currentSession()?.mail || null;
}

/**
 * Lo que sabe la página de quien está adentro, o null sin sesión. Lo que todavía no se leyó cuenta para el lado prudente:
 * la cuenta del proveedor como activada y la persona como que ya selló con ella (no se ofrece preparar el aparato a ciegas).
 */
function datosDeLaPagina(): DatosDeLaPagina | null {
  const s = currentSession();
  // Con la lista sellada (la espera y el sorteo) no hay nada que sellar: la revisión y su reloj se paran.
  if (!s || sinGrabar() || app.frozen) return null;
  const red = network.name === "mainnet" ? "mainnet" : "testnet";
  const ingreso = ingresoDe(s.label);
  // Con el ingreso propio no hay cuenta del proveedor que mirar: el camino no la espera.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && s.label === ETIQUETA_PROPIA) return { ingreso, redDeLaPagina: red, cuentaDelProveedorActiva: false, yaSello: false };
  return {
    ingreso,
    redDeLaPagina: red,
    // En la red de prueba la cuenta del proveedor no se activa: nunca cuenta como activada.
    cuentaDelProveedorActiva: red === "mainnet" ? (cache.activa.get(s.address) ?? true) : false,
    yaSello: cache.yaSello.get(s.address) ?? true,
    // Con el portero que junta en una bolsa lo de la llave y lo de la cuenta del proveedor (#570), la llave se ofrece también a
    // quien ya la usa. Sin el aviso, todavía no se sabe o es el portero de antes: como antes.
    bolsaUnica: bolsaUnicaRecordada(red, Date.now(), almacenDelNavegador()),
  };
}

/** Desde cuándo se puede volver a preguntar si el portero tiene la bolsa única (`preguntarLaBolsa`). */
let bolsaOtraVezDesde = 0;
/** Si el portero no contestó: se prueba otra vez en una pintada de 2 minutos después. */
const BOLSA_OTRA_VEZ_MS = 2 * 60_000;
/**
 * Con una respuesta, cada cuánto se vuelve a preguntar. El aviso no se apaga mientras tanto (`bolsaUnicaRecordada`): solo con un no
 * del portero, así la oferta no aparece y desaparece en una pestaña quieta o con el portero lento.
 */
const BOLSA_OTRA_VEZ_CON_RESPUESTA_MS = VIDA_DE_LO_QUE_ATIENDE_MS - 60_000;

/**
 * Pregunta de fondo si el portero junta en una bolsa lo de la llave y lo de la cuenta del proveedor (#570), sin bajar el módulo de
 * la llave (`bolsa-del-portero.ts`): así, con el portero de antes, quien ya usa la cuenta del proveedor no baja nada. Solo en la red
 * principal, donde la cuenta del proveedor se activa, y solo la llama `caminoDelBoton` para quien el aviso cambiaría la oferta. La
 * respuesta queda en el navegador (`recordarBolsaUnica`) y, si cambió lo que se sabía, el botón se vuelve a pintar (con el aviso, la
 * precarga baja el módulo). Se vuelve a preguntar a los 9 minutos, o a los 2 si no se supo: mientras no contesta, vale lo último que
 * dijo. Nunca lanza.
 */
function preguntarLaBolsa(alCambiar: () => void): void {
  if (Date.now() < bolsaOtraVezDesde || network.name !== "mainnet") return;
  try {
    const base = configDelPortero({ red: "mainnet" }).url;
    if (!base) return;
    bolsaOtraVezDesde = Number.POSITIVE_INFINITY;
    const red = network.name;
    const antes = bolsaUnicaRecordada(red, Date.now(), almacenDelNavegador());
    void preguntarLaBolsaUnica(base).then((r) => {
      if (r === "no-se-sabe") {
        bolsaOtraVezDesde = Date.now() + BOLSA_OTRA_VEZ_MS;
        return;
      }
      bolsaOtraVezDesde = Date.now() + BOLSA_OTRA_VEZ_CON_RESPUESTA_MS;
      recordarBolsaUnica(red, r, Date.now(), almacenDelNavegador());
      if (bolsaUnicaRecordada(red, Date.now(), almacenDelNavegador()) !== antes) alCambiar();
    });
  } catch {
    bolsaOtraVezDesde = Date.now() + BOLSA_OTRA_VEZ_MS;
  }
}

/** Mis sorteos, ya bajado: con él, si la persona ya selló con la cuenta del proveedor se mira en cada pintada (una lectura del almacén). */
let historia: typeof import("./history") | null = null;
let bajandoHistoria = false;

/**
 * Si esa fila de Mis sorteos se selló con la cuenta del proveedor. No cuenta la que se selló con la llave, en este aparato o en otro
 * (lo dice la fila, o lo que la llave anotó en este navegador al sellar): quien ya usa la llave en el celular tiene que poder preparar
 * también la compu, aunque acá vea los sorteos del celular.
 */
const selladaConElProveedor = (e: import("./history").Entry): boolean =>
  !e.sinSello && !filaDeLaLlave(e) && !(e.id && e.contract && selladoConLlave(network.name === "mainnet" ? "mainnet" : "testnet", e.contract, e.id, Date.now(), almacenDelNavegador()));

/** Mira en Mis sorteos, si ya bajó, si quien está adentro selló con la cuenta del proveedor. */
function mirarMisSorteos(): void {
  const quien = persona();
  if (!historia || quien === null || cache.yaSello.get(quien)) return;
  cache.yaSello.set(quien, historia.historyOf(quien).some(selladaConElProveedor));
}

/**
 * Un sello terminó (`tinkazo:sellado`). Por el camino de hoy: la persona ya selló con la cuenta del proveedor, y su activación se
 * vuelve a leer. Sin esto, en el premio siguiente se volvía a ofrecer preparar el aparato. Con la llave no cambia nada de eso. Y si
 * otra pestaña anota un sorteo, se vuelve a mirar Mis sorteos: el toque de acá no ofrece lo que la otra ya cerró.
 */
let oyendoSellos = false;
function oirSellos(alCambiar: () => void): void {
  if (oyendoSellos || typeof document === "undefined") return;
  oyendoSellos = true;
  document.addEventListener("tinkazo:sellado", () => {
    const s = currentSession();
    if (s && !app.frozen?.selladaConLlave) {
      cache.yaSello.set(s.address, true);
      cache.activa.delete(s.address);
    }
    alCambiar();
  });
  window.addEventListener("storage", (e) => {
    // Otra pestaña cambió las cuentas de sellar de este aparato (olvidó una perdida, o preparó otra): la tecla de esta se vuelve a
    // pintar, así nunca dice Sellar con un toque que haría otra cosa.
    if (e.key === claveDeLasCuentas(network.name === "mainnet" ? "mainnet" : "testnet")) {
      seFueLaCuentaEnOtraPestana(e.oldValue, alCambiar);
      return;
    }
    // Otra pestaña cortó el permiso por horas (issue 850): la tecla de esta vuelve a avisar la huella antes del toque.
    const red = network.name === "mainnet" ? "mainnet" : "testnet";
    if (import.meta.env.VITE_PERMISO === "1" && (e.key === claveDePermisosCortados(red) || e.key === claveDelPermisoCerrado(red))) return alCambiar();
    if (e.key !== claveDeMisSorteos(network.name)) return;
    mirarMisSorteos();
    alCambiar();
  });
}

/**
 * Las cuentas de sellar cambiaron en otra pestaña. La tecla se vuelve a pintar y, con el ingreso propio y la página quieta, si la de
 * quien está adentro ya no está, la línea junto a ella dice por qué, con lo que la tecla ofrece ahora.
 */
function seFueLaCuentaEnOtraPestana(antes: string | null, alCambiar: () => void): void {
  const red = network.name === "mainnet" ? "mainnet" : "testnet";
  const quien = persona();
  const tenia = hayCuentaGuardada(red, { getItem: () => antes }, quien);
  alCambiar();
  if (tenia) decirQueSePerdio();
}

/**
 * La cuenta de quien está adentro ya no está en este aparato, y la tecla ya se pintó: con el ingreso propio, la línea junto a ella dice
 * por qué. Nunca en el momento del sorteo ni con la portada a la vista: ahí la dice la lectura siguiente, por la marca que quedó.
 */
function decirQueSePerdio(): void {
  if (!(import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return;
  const quien = persona();
  if (quien === null) return;
  /** La tecla del ingreso propio, o la suya apagada porque faltan nombres. */
  const esSuTecla = (): boolean => {
    const btn = document.getElementById("btn-freeze") as HTMLButtonElement | null;
    return btn !== null && (btn.dataset.momento !== undefined || (btn.disabled && currentSession()?.label === ETIQUETA_PROPIA));
  };
  const sePuede = (): boolean =>
    persona() === quien &&
    document.body.dataset.vista !== "portada" &&
    !hayCuentaGuardada(network.name === "mainnet" ? "mainnet" : "testnet", almacenDelNavegador(), quien) &&
    !conservarLaCuenta() &&
    !enElMomento() &&
    esSuTecla();
  if (!sePuede()) return;
  olvidarQueSeDijoLaPerdida(quien);
  decirLaPerdida(quien, sePuede, () => (getLang() === "en" ? "en" : "es"));
}

/**
 * Para cada persona, desde cuándo se puede volver a leer su estado en esta página para saber si la cuenta de este aparato quedó
 * perdida (#608): nunca más si la lectura salió, o pasado un rato si falló (la red floja, o la sesión de la pestaña que no estaba).
 */
const estadoLeido = new Map<string, number>();
/** Cuánto se espera para volver a leer el estado si la lectura anterior falló. */
export const REINTENTO_DEL_ESTADO_MS = 60_000;

/**
 * Con la página quieta, una vez por página y por persona (otra vez, pasado el freno, si la lectura falló): si este aparato tiene la
 * cuenta de quien está adentro, se lee su estado con la sesión de la pestaña (`refrescarMisCuentas`, sin pedir nada). Si dice que esa
 * cuenta quedó marcada perdida desde otro aparato, la llave la olvida y el botón se vuelve a pintar antes del toque (#608). A la sesión
 * propia se lo lee el ingreso al abrir la herramienta.
 */
function leerElEstadoDeLaLlave(lp: LlaveDeLaPagina): void {
  const quien = persona();
  // Un toque que espera para seguir solo tampoco es la página quieta: lo que lea no le cambia el camino a ese toque.
  if (quien === null || (estadoLeido.get(quien) ?? 0) > Date.now() || selloEnCurso || toqueEnEspera !== null || app.frozen || !lp.cuentaDeEsteAparato()) return;
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && currentSession()?.label === ETIQUETA_PROPIA) return;
  // Mientras se lee no se pide otra. Si no salió, la página quieta la vuelve a pedir pasado el freno.
  estadoLeido.set(quien, Number.POSITIVE_INFINITY);
  const fallo = (): void => void estadoLeido.set(quien, Date.now() + REINTENTO_DEL_ESTADO_MS);
  try {
    void Promise.resolve(lp.refrescarMisCuentas?.()).then((salio) => void (salio === false && fallo()), fallo);
  } catch {
    /* la lectura no arrancó: el sello la rechaza como antes, y la línea lo dice */
    fallo();
  }
}

/** Lee de fondo lo que el camino necesita y no se sabe todavía. Nunca lanza. */
function leerDeFondo(alCambiar: () => void): void {
  oirSellos(alCambiar);
  if (!cache.aparato && !cache.mirando) {
    cache.mirando = true;
    void revisarAparato().then((a) => {
      cache.aparato = a;
      alCambiar();
    });
  }
  const s = currentSession();
  if (!s) return;
  // Con Mis sorteos a mano, en cada lectura: lo anotado después de la primera vez también cuenta.
  mirarMisSorteos();
  if (!historia && !bajandoHistoria) {
    bajandoHistoria = true;
    void import("./history")
      .then((h) => {
        historia = h;
        mirarMisSorteos();
        alCambiar();
      })
      // No bajó: se vuelve a probar en la próxima pintada. Mientras tanto no se ofrece a ciegas.
      .catch(() => void (bajandoHistoria = false));
  }
  if (network.name === "mainnet" && ingresoDe(s.label) === "google" && !((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && s.label === ETIQUETA_PROPIA)) leerLaActivacion(s.address, alCambiar);
}

/** Lo más que se espera la lectura de la activación de la cuenta del proveedor: pasado eso no se sabe, y se vuelve a leer. */
export const TOPE_DE_LA_ACTIVACION_MS = 4_000;
/** Cuánto se espera para volver a leerla cuando no se supo (no contestó, o contestó que no se sabe). */
export const REINTENTO_DE_LA_ACTIVACION_MS = 3_000;
/** Las veces que se vuelve a leer sola. Después, en la pintada o el toque siguiente. */
const RELECTURAS_SOLAS = 3;

/** La billetera del proveedor, ya bajada: con ella, lo que se sabe sin red se mira al instante. */
let billetera: typeof import("../stellar/wallet-pollar") | null = null;

/** Si el kit del proveedor ya sabe, sin red, que la cuenta está activada: queda anotada y no se espera a nadie. */
function activadaSinRed(w: typeof import("../stellar/wallet-pollar"), quien: string): boolean {
  let lista = false;
  try {
    lista = w.pollarWallet.estadoOficialLocal?.().activacion === "lista";
  } catch {
    lista = false;
  }
  if (lista) anotarLaActivada(quien);
  return lista;
}

/** La cuenta del proveedor de `quien` está activada: queda en la página y en este navegador (`activada.ts`), que no la vuelve a esperar. */
function anotarLaActivada(quien: string): void {
  cache.activa.set(quien, true);
  anotarActivada("mainnet", quien, almacenDelNavegador());
}

/** Si una lectura de antes, en este navegador, ya dijo que la cuenta del proveedor de `quien` está activada. Queda en la página. */
function activadaDeAntes(quien: string): boolean {
  if (!activadaAntes("mainnet", quien, almacenDelNavegador())) return false;
  cache.activa.set(quien, true);
  return true;
}

/**
 * Lee si la cuenta del proveedor de quien está adentro ya está activada, con tope. Mientras no se sabe, la página no la toma por
 * activada para siempre: si no contesta o contesta que no se sabe, se vuelve a leer. Lo que no se sabe cuenta para el lado prudente
 * (`datosDeLaPagina`). Nunca lanza.
 */
function leerLaActivacion(quien: string, alCambiar: () => void): void {
  if (cache.activa.has(quien) || cache.leyendo.has(quien)) return;
  // La activación no se deshace: si una lectura de antes ya lo dijo en este navegador, no se vuelve a preguntar.
  if (activadaDeAntes(quien)) return;
  if (billetera && activadaSinRed(billetera, quien)) return;
  if (Date.now() < (cache.proxima.get(quien) ?? 0)) return;
  cache.leyendo.add(quien);
  let hecho = false;
  const terminar = (e: { activacion: string } | null): void => {
    // Lo que se supo, aunque llegue después del tope, vale.
    if (e && e.activacion === "lista") anotarLaActivada(quien);
    else if (e && e.activacion !== "no-se-sabe") cache.activa.set(quien, false);
    if (hecho) {
      if (cache.activa.has(quien)) alCambiar();
      return;
    }
    hecho = true;
    clearTimeout(tope);
    cache.leyendo.delete(quien);
    if (!cache.activa.has(quien)) {
      const fallas = (cache.fallas.get(quien) ?? 0) + 1;
      cache.fallas.set(quien, fallas);
      cache.proxima.set(quien, Date.now() + REINTENTO_DE_LA_ACTIVACION_MS);
      if (fallas <= RELECTURAS_SOLAS) setTimeout(alCambiar, REINTENTO_DE_LA_ACTIVACION_MS + 10);
    }
    alCambiar();
  };
  const tope = setTimeout(() => terminar(null), TOPE_DE_LA_ACTIVACION_MS);
  // Lo que dice la billetera es de la sesión de ahora: si mientras tanto entró otra persona, no se anota a nombre de `quien`.
  const sigue = (): boolean => persona() === quien;
  void import("../stellar/wallet-pollar")
    .then((w) => {
      billetera = w;
      if (!sigue()) return null;
      return activadaSinRed(w, quien) ? { activacion: "lista" } : w.pollarWallet.estadoOficial(false);
    })
    .then((e) => terminar(e && sigue() ? e : null), () => terminar(null));
}

/**
 * La hora de la red para la llave, la misma del camino de hoy (`hora-de-la-red.ts`): con el reloj del aparato corrido, la ronda de la
 * lista y lo que falta se cuentan con ella. La revisión lee un ledger cada 20 s: solo el primero, o el de después de que el reloj
 * saltó, se usa para medir.
 */
const horaDeLaRed = {
  correccionMs: (): number => correccionDelReloj() * 1000,
  alLeerElCierre: async (cierreS: number): Promise<void> => {
    if (!seSabeLaHora()) await anotarLaHora(cierreS);
  },
};

/** La cuenta sigue siendo de esta lista también con el resultado a la vista, hasta armar la siguiente. */
const conservarLaCuenta = (): boolean => selloEnCurso || !!app.frozen || sorteoSinTerminar() || hayToqueQueEspera() || esperaALaRed();

/** Avisa una vez, cuando la cuenta deja de ser de esta lista. La llave pide una sola espera a la vez (`olvidarEnCalma`). */
function alQuedarQuieta(hacer: () => void): void {
  // Al pasar de una espera a otra se suelta primero la anterior. Mirar después de ese relevo.
  let pendiente = true;
  const mirar = (): void => queueMicrotask(() => {
    if (!pendiente || conservarLaCuenta()) return;
    pendiente = false;
    soltarToque();
    soltarEspera();
    document.removeEventListener("tinkazo:paso", mirar);
    hacer();
  });
  const soltarToque = alCambiarElToqueDeSellar(mirar);
  const soltarEspera = alCambiarLaEsperaDelToque(mirar);
  document.addEventListener("tinkazo:paso", mirar);
  mirar();
}

/**
 * La llave de esta página, si su módulo ya está cargado y se ofrece acá. Nace con el aparato que el botón ya miró: un toque que
 * esperó al módulo sigue con su camino de verdad, sin esperar otra vez la respuesta del navegador.
 */
export function laLlave(): LlaveDeLaPagina | null {
  const m = llaveCargada();
  return m ? m.laLlaveDeLaPagina(m.contextoDelArmado, { persona, correoDeLaSesion, horaDeLaRed, tokenDelProveedor, usaLaCuentaDelProveedor, enElMomento: conservarLaCuenta, alQuedarQuieta, alPerderLaCuenta: decirQueSePerdio, ...(cache.aparato ? { aparato: cache.aparato } : {}), ...((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") ? { alSesionDeCrear, sesionReciente } : {}), ...((import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") && empresaPropiaActiva() ? { otraVez: true } : {}) }) : null;
}

/**
 * Con el ingreso propio (#656): la sesión que devolvió crear la llave con el Google de crear queda como la propia, si quien está adentro
 * es la sesión propia de esa misma cuenta de Google (`tomarLaSesionDeCrear` lo comprueba con el sujeto). Nunca lanza.
 */
function alSesionDeCrear(red: "mainnet" | "testnet", s: { sesion: string; vence: number; sujeto: string; google: number }): void {
  try {
    if (persona() === clavePersona(s)) tomarLaSesionDeCrear(red, s, Date.now());
  } catch {
    /* sin almacén: la sesión de la pestaña sigue sirviendo */
  }
}

/**
 * Con el ingreso propio (#792): la sesión propia de quien está adentro, si entró hace tan poco que el servicio todavía la acepta para
 * crear la llave (`hastaCuandoCreaConLaSesion`). Nunca lanza.
 */
function sesionReciente(): { sesion: string; sujeto: string; nombre: string | null; sirveHasta: number } | null {
  try {
    const s = sesionPropia(network.name === "mainnet" ? "mainnet" : "testnet", Date.now(), undefined, false);
    if (!s || persona() !== clavePersona(s)) return null;
    const sirveHasta = hastaCuandoCreaConLaSesion(s);
    return sirveHasta > Date.now() ? { sesion: s.sesion, sujeto: s.sujeto, nombre: s.nombre || null, sirveHasta } : null;
  } catch {
    return null;
  }
}

/** Si quien está adentro ya activó su cuenta del proveedor o ya selló con ella (#570): sin el dato, como que sí. */
function usaLaCuentaDelProveedor(): boolean {
  const d = datosDeLaPagina();
  return d !== null && (d.cuentaDelProveedorActiva || d.yaSello);
}

/** Lo más que se espera el token de la sesión del proveedor al preparar el aparato: sin él, no se une nada y todo sigue. */
const TOPE_DEL_TOKEN_DEL_PROVEEDOR_MS = 2_000;

/**
 * El token de la sesión del proveedor de quien entró con Google por el proveedor (como hoy), para unir su cuenta de siempre con la
 * persona de la llave al preparar el aparato (#570, `unir-al-preparar.ts`). Solo va al portero, en el cuerpo. Sin esa sesión, null.
 */
async function tokenDelProveedor(): Promise<string | null> {
  const s = currentSession();
  if (!s || viaDe(s.label) !== "google") return null;
  const w = await import("../stellar/wallet-pollar");
  // Lo que dice la billetera es de la sesión de ahora: si mientras tanto entró otra persona, no se usa.
  const token = await w.pollarWallet.tokenDeSesion(TOPE_DEL_TOKEN_DEL_PROVEEDOR_MS);
  return currentSession()?.address === s.address ? token : null;
}

/**
 * Hay un sorteo sin terminar: no se saca ningún aparato ni se pide Google. Sin el ingreso propio su módulo no viaja en el armado, y el
 * momento es el de la lista sellada, como en `wallet-ui.ts`.
 */
const enElMomentoDelSorteo = import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto" ? enPlenoMomento : (): boolean => !!app.frozen;

/** Las salidas de una pantalla de la llave y a dónde vuelve el foco. Sin una lista de por medio, sellar no hace nada. */
export function accionesSinLista(volverA: HTMLElement | null): AccionesDeLaPagina {
  return {
    sellar: () => undefined,
    otraForma: () => undefined,
    volverA,
    modo: network.name === "mainnet" ? "main" : "test",
    salidas: {
      ...(network.name === "mainnet" ? { pasarAPrueba: () => pasarAModo("testnet"), puedePasarAPrueba: () => puedeCambiarDeModo() } : {}),
      cerrarSesion: () => cerrarSesion(),
    },
    aparatos: { dibujo: (tipo) => premioSvg(tipo === "compu" ? "laptop" : "celular"), enElMomento: enElMomentoDelSorteo },
    // El permiso por horas se pide al abrir la herramienta y también desde Tu cuenta: la misma pantalla y el mismo Listo.
    ...(import.meta.env.VITE_PERMISO === "1" ? loDelPermiso() : {}),
  };
}

/**
 * Si lo que hay para cerrar es de la campaña de empresa de quien está adentro con su cuenta de Tinkazo: su lista en el cuadro, o el cuadro
 * vacío y su campaña en marcha. Ahí ninguna pantalla ofrece la cuenta del proveedor. Cualquier otra lista se sella como siempre.
 */
export function laListaEsDeSuEmpresa(): boolean {
  if (!(import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto")) return false;
  const nombres = parseNames();
  return nombres.length === 0 ? tieneSuCampana(persona()) : campanaQueCierraConSuCuenta(bytesToHex(listHash(nombres)), persona()) !== null;
}

function accionesDe(p: PaginaDelSello): AccionesDeLaPagina {
  return {
    ...accionesSinLista(document.getElementById("btn-freeze")),
    sellar: () => p.sellar(),
    premios: () => p.ganadores(p.nombres().length),
    otraForma: (o) => (o?.cupon ? cuponDesdeElSello(p) : p.sellar({ sinLlave: true })),
    ...((import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") && campanaQueCierraConSuCuenta(bytesToHex(listHash(parseNames())), persona()) !== null ? { soloLlave: true } : {}),
  };
}

/** Usar un cupón desde F8 está averiguando si el portero lo atiende: el botón de sellar dice Revisando… y otro toque no hace nada. */
let cuponEnCamino = false;

/**
 * Lo más que Usar un cupón desde F8 averigua si el portero lo atiende, sumando bajar su trozo (`llave-comprado.ts`) y la pregunta
 * (que tiene su propio tope de un segundo y medio). Pasado eso, como antes: la caja del cupón por el camino de siempre.
 */
export const TOPE_DEL_CUPON_MS = 4_000;

/**
 * Usar un cupón desde Te quedaste sin sorteos oficiales (F8). Con el cupón con la llave en el portero (#552), el cupón va a nombre
 * de la cuenta de Tinkazo y, si sumó, se vuelve a sellar con la llave. Si el portero no lo atiende o no contestó en un segundo y
 * medio, como antes: se sella esa vez por el camino de siempre, con la caja del cupón. Mientras se averigua, el botón de sellar
 * dice Revisando… (apagado) y otro toque de Usar un cupón no arranca nada: nunca una pantalla quieta sin aviso ni dos caminos.
 * Todo lo que averigua tiene tope (`TOPE_DEL_CUPON_MS`): si el trozo no baja a tiempo, también como antes, y lo que llegue después
 * ya no abre nada.
 */
function cuponDesdeElSello(p: PaginaDelSello): void {
  if (cuponEnCamino) return;
  cuponEnCamino = true;
  const btn = document.getElementById("btn-freeze") as HTMLButtonElement | null;
  if (btn) pintarRevisando(btn, laLlave());
  let hecho = false;
  /** Termina lo que se averigua: el botón vuelve. Devuelve `false` si ya había terminado (por el tope, o por la respuesta). */
  const terminar = (): boolean => {
    if (hecho) return false;
    hecho = true;
    clearTimeout(tope);
    cuponEnCamino = false;
    if (btn) soltarRevisando(btn);
    return true;
  };
  const comoAntes = (): void => {
    if (terminar()) p.sellar({ sinLlave: true, cupon: true });
  };
  const tope = setTimeout(comoAntes, TOPE_DEL_CUPON_MS);
  void import("./llave-comprado")
    .then(async (m) => {
      if (hecho) return;
      const llave = await m.loCompradoConLaLlave(btn);
      if (!llave?.ofrece.cupon) {
        comoAntes();
        return;
      }
      if (!terminar()) return;
      if (await m.abrirCuponConLaLlave(llave)) p.sellar();
    })
    .catch(comoAntes);
}

/**
 * El módulo de la llave, para la cuenta de Tinkazo, que no sella de otra forma: se baja antes del toque con el resto del sorteo
 * (`bajar-antes.ts`), y si no baja, falla, así se ofrece recargar. Con otra cuenta no hace falta y no se pide.
 */
export async function moduloDeLaCuentaPropia(): Promise<void> {
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && currentSession()?.label === ETIQUETA_PROPIA) await cargarLlave();
}

/** Si ya se preguntó en esta página lo que el portero atiende con la llave (`adelantarLoComprado`). */
let loCompradoAdelantado = false;

/**
 * En un aparato que sella con la llave, pregunta de fondo lo que el portero atiende (el cupón y la compra), una vez por página:
 * así Tu cuenta, Sumar sorteos y Usar un cupón ya lo tienen y no esperan ni saltan. Si el módulo no bajó, se prueba en la próxima
 * pintada. Nunca lanza.
 */
function adelantarLoComprado(): void {
  if (loCompradoAdelantado) return;
  loCompradoAdelantado = true;
  void import("./llave-comprado")
    .then((m) => m.adelantarLoComprado())
    .catch(() => void (loCompradoAdelantado = false));
}

/**
 * Si a quien está adentro se le ofrece la llave en esta página: la bandera, el anfitrión, la red y que haya entrado con Google. Sin
 * mirar el aparato: Mis sorteos lo usa para ofrecer buscar los que se sellaron con otro (`llave-historia.ts`).
 */
export function laLlaveEsParaQuienEntro(): boolean {
  const s = currentSession();
  if (!s || sinGrabar() || ingresoDe(s.label) !== "google") return false;
  const red = network.name === "mainnet" ? "mainnet" : "testnet";
  return redDeLaLlave() === red && seOfreceAca();
}

/** Si la llave se ofrece en esta página: su anfitrión y su origen (`rp.ts`). */
const seOfreceAca = (): boolean => rpDeLaLlave({ armado: armadoDeLlave(), host: location.hostname, origen: location.origin, rpIdDelArmado: import.meta.env.VITE_LLAVE_RP_ID }) !== null;

/** Revisando… en los dos idiomas, para cuando el módulo todavía no llegó (el mismo texto de `llRevisando`). */
const REVISANDO = { es: "Revisando…", en: "Checking..." } as const;

/** El botón de sellar mientras la revisión previa corre (P4): apagado y con Revisando…, hasta que la llave avisa. */
function pintarRevisando(btn: HTMLButtonElement, lp: LlaveDeLaPagina | null): void {
  delete btn.dataset.i;
  btn.dataset.llave = "revisando";
  btn.disabled = true;
  btn.textContent = lp ? lp.texto("llRevisando") : REVISANDO[getLang() === "en" ? "en" : "es"];
}

/**
 * El camino con lo que la página sabe sin bajar el módulo (la puerta de la llave: bandera, anfitrión y aparato, y si este
 * aparato guarda una cuenta o eligió Ahora no). Sirve para saber si el módulo va a hacer falta: el de verdad lo decide él.
 */
function caminoPreliminar(datos: DatosDeLaPagina, aparato: Aparato | null = cache.aparato, conLaUnionHecha = false): Camino {
  return caminoDeSello(datosDelCamino(datos, aparato, conLaUnionHecha));
}

/** Lo que mira el camino (`caminoDeSello` y `seOfreceEnTuCuenta`) con lo que la página sabe sin bajar el módulo. */
function datosDelCamino(datos: DatosDeLaPagina, aparato: Aparato | null = cache.aparato, conLaUnionHecha = false): DatosDelCamino {
  const red = datos.redDeLaPagina;
  return {
    redDeLaLlave: redDeLaLlave(),
    seOfreceAca: seOfreceAca(),
    redDeLaPagina: red,
    ingreso: datos.ingreso,
    cuentaEnEsteAparato: hayCuentaGuardada(red, almacenDelNavegador(), persona()),
    aparato,
    cuentaDelProveedorActiva: datos.cuentaDelProveedorActiva,
    yaSello: datos.yaSello,
    ahoraNo: ahoraNoVigente(red, Date.now(), persona(), almacenDelNavegador()),
    bolsaUnica: datos.bolsaUnica === true,
    unionPendiente: !conLaUnionHecha && unionPendiente(red, persona(), almacenDelNavegador()),
    unidaPorLaBolsa: unidaPorLaBolsa(red, persona(), almacenDelNavegador()),
  };
}

/*
 * Un toque que llegó antes que lo de la llave (el módulo, el aparato mirado o la revisión previa): la línea de abajo del botón
 * (`src/llave/espera.ts`) dice que se está preparando y, cuando todo está, sigue sola si el navegador todavía toma ese toque como de la persona, o pide otro. Así
 * el primer toque nunca queda mudo, tampoco con el ahorro de datos prendido. Si no se pudo bajar, la línea dice que el toque
 * siguiente sella como siempre.
 */

/** El toque que espera: cómo seguir solo (`sellar` de la página) y hasta cuándo vale. `movida`: después tocó otra cosa. */
let toqueEnEspera: { sellar: () => void; hasta: number; movida: boolean } | null = null;
/** Cuánto se espera a que esté todo para seguir con ese toque: pasado eso, la línea se va y la persona toca cuando quiera. */
const TOPE_DE_LA_ESPERA_MS = 30_000;
/** Cualquier gesto después de ese toque (cambiar el premio, editar la lista): ya no se sigue solo, se pide otro toque. */
let mirandoGestos = false;
function mirarOtrosGestos(): void {
  if (mirandoGestos) return;
  mirandoGestos = true;
  for (const tipo of ["pointerdown", "keydown"])
    document.addEventListener(
      tipo,
      () => {
        if (toqueEnEspera) toqueEnEspera.movida = true;
      },
      true,
    );
}

/** La línea de ese toque, en el idioma de la página. */
const decirDeLaEspera = (cual: Parameters<typeof lineaDeLaEspera>[0]): void => lineaDeLaEspera(cual, getLang() === "en" ? "en" : "es");

/** Anota un toque que espera (lo llama también `freeze.ts`, cuando ni este archivo había bajado). */
export function esperarElToque(sellar: () => void): void {
  mirarOtrosGestos();
  toqueEnEspera = { sellar, hasta: Date.now() + TOPE_DE_LA_ESPERA_MS, movida: false };
  marcarToqueQueEspera(toqueEnEspera.hasta);
  // Con el ingreso propio, mientras este toque espera sigue siendo el momento del sorteo: el ingreso no ofrece ni cambia nada.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) anotarToqueQueEspera(toqueEnEspera.hasta);
  decirDeLaEspera("preparando");
}

/**
 * Lo mira cada pintada del botón: con todo listo, el toque que esperaba sigue solo. Con el camino de la llave, solo si el gesto
 * todavía vale (el navegador pide la huella solo dentro de un gesto). Si ya no vale, o la persona hizo otra cosa mientras tanto, la
 * línea pide otro toque.
 */
function seguirElToque(btn: HTMLButtonElement, lp: LlaveDeLaPagina): void {
  const espera = toqueEnEspera;
  // Mientras espera a las lecturas de fondo, ese toque lo sigue su espera (`esperarLasLecturas`).
  if (!espera || esperandoLecturas) return;
  if (Date.now() > espera.hasta || !laListaDejaSellar()) {
    toqueEnEspera = null;
    marcarToqueQueEspera(null);
    // Con el ingreso propio: ese toque ya no sigue, y la página quedó quieta.
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) anotarToqueQueEspera(null);
    decirDeLaEspera(null);
    return;
  }
  const conLlave = btn.dataset.llaveCamino === "llave";
  if (btn.disabled || (conLlave && lp.estadoDelBoton() !== "listo")) return;
  toqueEnEspera = null;
  if (espera.movida || (conLlave && !gestoVivo())) {
    marcarToqueQueEspera(null);
    // Con el ingreso propio: ese toque no sigue solo, y la página quedó quieta.
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) anotarToqueQueEspera(null);
    decirDeLaEspera("otraVez");
    return;
  }
  decirDeLaEspera(null);
  // En el turno siguiente: esta pintada puede venir de adentro del toque que todavía no terminó (`freeze` no admite dos a la vez).
  setTimeout(() => espera.sellar(), 0);
}

/** Cómo se vuelve a pintar el botón de sellar (`refreshFreezeLabel`), cuando ya se pintó una vez. */
let repintarElBoton: (() => void) | null = null;

/** La precarga del módulo (con la página quieta): cuando llega, el botón se vuelve a pintar (con su camino de verdad). */
let esperandoElModulo = false;
/** Lo que espera el toque que necesita el módulo (con tope): todos los que lo pidieron, que se avisan al terminar. */
let tocandoSinModulo: Array<() => void> | null = null;
/** El módulo no bajó cuando hizo falta: en esta página se sella por el camino de hoy. */
let moduloQueNoBajo = false;
/** Lo más que un toque espera al módulo: después el botón vuelve y el toque siguiente sigue por el camino de hoy. */
export const TOPE_DEL_MODULO_MS = 10_000;
function cuandoLlegueElModulo(repintar: () => void, ya: boolean, topeMs: number = TOPE_DEL_MODULO_MS): void {
  if (ya) {
    // Un toque lo necesita: se baja ya, con tope. Si no baja (sin conexión en ese momento) o se cuelga, el botón vuelve y el
    // toque siguiente sigue por el camino de hoy: nunca Revisando para siempre, haya o no una precarga en curso. Lo que llegue
    // después del tope ya no cambia el camino de esta página.
    // Si ya hay una espera en curso, este también se avisa cuando termine (nada queda sin cierre).
    if (tocandoSinModulo) {
      tocandoSinModulo.push(repintar);
      return;
    }
    const esperan: Array<() => void> = [repintar];
    tocandoSinModulo = esperan;
    let hecho = false;
    const una = (noBajo: boolean): void => {
      if (hecho) return;
      hecho = true;
      clearTimeout(tope);
      tocandoSinModulo = null;
      if (noBajo) moduloQueNoBajo = true;
      for (const f of esperan) f();
    };
    const tope = setTimeout(() => una(true), topeMs);
    void cargarLlave().then(
      () => una(false),
      () => una(true),
    );
    return;
  }
  if (esperandoElModulo) return;
  esperandoElModulo = true;
  // La precarga baja el módulo con la página quieta: se mira cada medio segundo, hasta 20 s.
  let vueltas = 0;
  const reloj = setInterval(() => {
    vueltas += 1;
    if (llaveCargada()) {
      clearInterval(reloj);
      esperandoElModulo = false;
      repintar();
    } else if (vueltas >= 40) {
      clearInterval(reloj);
      esperandoElModulo = false;
    }
  }, 500);
}

/**
 * El camino del botón de sellar, y lo de fondo (mirar el aparato, bajar el módulo, la revisión previa). Lo llama
 * `refreshFreezeLabel` antes de mirar la caja de la red: deja el camino en el botón (`data-llave-camino`, que también lee el
 * auditor) y dice si el botón va por la llave (la llave o preparar el aparato). Cuando algo de fondo cambia, `repintar` vuelve a
 * pintar el botón.
 */
export function caminoDelBoton(btn: HTMLButtonElement, repintarDeVerdad: () => void): boolean {
  // Lo de fondo avisa cuando cambia algo: con un sello en curso el botón es de ese sello, y no se pinta.
  const repintar = (): void => {
    if (!selloEnCurso) repintarDeVerdad();
  };
  repintarElBoton = repintar;
  if (selloEnCurso) return tomaElBoton();
  if (import.meta.env.VITE_PERMISO === "1") mirarLaLlegada();
  mirarLaListaDeEntrada();
  // La línea de la llave perdida se va cuando este aparato vuelve a tener su cuenta, se haya preparado por donde sea (la línea, la
  // tecla, Tu cuenta u otra pestaña), o cuando otro sello ya la reemplazó.
  if (sinHuellaDe !== null && sinHuellaDe !== listaDeAhora()) soltarLineaSinHuella();
  if (lineaDePerdida !== null && (hayCuentaGuardada(network.name === "mainnet" ? "mainnet" : "testnet", almacenDelNavegador(), persona()) || document.getElementById("seal-status")?.firstChild?.textContent !== lineaDePerdida)) soltarLineaDePerdida();
  leerDeFondo(repintar);
  const datos = datosDeLaPagina();
  if (!datos || datos.ingreso !== "google") {
    delete btn.dataset.llaveCamino;
    return false;
  }
  // Quien ya usa la cuenta del proveedor recibe la oferta en Tu cuenta si el portero tiene la bolsa única (#570): se pregunta sin el
  // módulo, y el módulo baja solo con el aviso. Lo mismo quien ya se unió por la bolsa con la cuenta de este aparato: sin el aviso, el
  // camino de siempre.
  const usaElProveedor = cache.aparato && network.name === "mainnet" && (datos.cuentaDelProveedorActiva || datos.yaSello);
  if (usaElProveedor && (seOfreceEnTuCuenta(datosDelCamino({ ...datos, bolsaUnica: true })) || (caminoPreliminar({ ...datos, bolsaUnica: true }) === "llave" && unidaPorLaBolsa(datos.redDeLaPagina, persona(), almacenDelNavegador())))) preguntarLaBolsa(repintar);
  const lp = laLlave();
  if (!lp) {
    // El módulo se baja de fondo solo si va a hacer falta: con la cuenta de este aparato, o para ofrecer prepararlo.
    const preliminar = caminoPreliminar(datos);
    if (cache.aparato && (preliminar === "llave" || preliminar === "pedir-aparato")) {
      precargarLlave({ ingreso: datos.ingreso, camino: preliminar, aparato: cache.aparato });
      cuandoLlegueElModulo(repintar, false);
    } else if (cache.aparato && seOfreceEnTuCuenta(datosDelCamino(datos))) {
      // La oferta de Tu cuenta (#570): el módulo baja con la página quieta, como con la cuenta de este aparato. El botón no cambia.
      precargarLlave({ ingreso: datos.ingreso, camino: "llave", aparato: cache.aparato });
    } else if (cache.aparato && caminoPreliminar(datos, cache.aparato, true) === "llave") {
      // La cuenta de este aparato con la unión de su cuenta de siempre pendiente (#570): sella como siempre, y el módulo baja con la
      // página quieta para pedir la unión otra vez de fondo.
      precargarLlave({ ingreso: datos.ingreso, camino: "llave", aparato: cache.aparato });
      cuandoLlegueElModulo(repintar, false);
    }
    // Dentro de una app con la cuenta de este aparato: la pantalla que dice cómo salir (F2a) es del módulo. Se baja sin esperar
    // a la página quieta (la precarga no lo baja dentro de una app, donde la llave no anda).
    if (preliminar === "salir-de-la-app" && !moduloQueNoBajo) cuandoLlegueElModulo(repintar, true);
    delete btn.dataset.llaveCamino;
    return false;
  }
  // La línea de la huella que no salió sigue el idioma de la página, como la tecla.
  const cancelada = sinHuellaDe === null ? null : document.getElementById("seal-status-motivo");
  if (cancelada && cancelada.textContent !== lp.texto(sinHuellaDice)) cancelada.textContent = lp.texto(sinHuellaDice);
  lp.vigilar(datosDeLaPagina, repintar);
  leerElEstadoDeLaLlave(lp);
  // La unión de su cuenta de siempre quedó pendiente (#570): se pide otra vez de fondo, y si sale, el camino pasa a la llave.
  if (unionPendiente(datos.redDeLaPagina, persona(), almacenDelNavegador())) void lp.reintentarLaUnion().then((unida) => void (unida && repintar()));
  // Para quien opera y para el auditor: el camino que tomaría el toque de ahora.
  btn.dataset.llaveCamino = lp.camino(datos);
  // Con el ingreso propio, a quien entró con la cuenta del proveedor preparar el aparato se le ofrece con la página quieta, y nunca
  // en el toque (`sellarConLlave`). A la sesión propia se lo ofrece el ingreso, que sabe si su llave es de una cuenta de antes.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && btn.dataset.llaveCamino === "pedir-aparato" && ingresoPropioEn(network.name) && currentSession()?.label !== ETIQUETA_PROPIA) ofrecerConCalma(lp, btn, quietaConElIngreso);
  // Con la mesa por momentos (#626) el toque tampoco lo ofrece, haya o no ingreso propio en esta red: se ofrece igual, con calma.
  else if (btn.dataset.llaveCamino === "pedir-aparato" && laMesaManda() && !((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && currentSession()?.label === ETIQUETA_PROPIA)) ofrecerConCalma(lp, btn, quietaEnLaMesa);
  if (btn.dataset.llaveCamino === "llave") adelantarLoComprado();
  if (import.meta.env.VITE_PERMISO === "1" && btn.dataset.llaveCamino === "llave") ofrecerElPermiso(lp, btn);
  return tomaElBoton();
}

/** A quién ya se le ofreció el permiso por horas en esta página. */
let permisoOfrecido: string | null = null;

/** Una pantalla encima de la página que no es una ventana de las de siempre: la sala con el QR de anotarse, la del stand. */
const hayOtraPantalla = (): boolean => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some((e) => !e.closest("[hidden]"));

/** La página está quieta para ofrecer el permiso: la herramienta abierta, ninguna otra ventana ni un cupón por usar, sin una lista a medio armar ni un sorteo. */
const quietaParaElPermiso = (): boolean =>
  document.body.dataset.vista === "app" && !document.querySelector(".in-ventana, .modal-back, .cuenta-lista, dialog[open]") && !hayOtraPantalla() && cuponGuardado() === null && app.frozen === null && app.drawn === null && quietaEnLaMesa() && quietaConElIngreso();

/**
 * El permiso por horas (issue 850): una huella al entrar o al abrir la herramienta, y ninguna al sortear. Se ofrece solo una vez por página,
 * con la página quieta y mientras la persona recién llega (`recien-llegada.ts`). Si ya tocó algo, si lo que hay que saber tardó o si ya
 * sorteó, no se le pone nada encima: sella con la huella, y queda a mano en el resultado (`ofrecerloEnElResultado`) y en Tu cuenta.
 */
function ofrecerElPermiso(lp: LlaveDeLaPagina, btn: HTMLButtonElement): void {
  const quien = persona();
  if (quien === null || permisoOfrecido === quien || !recienLlego() || !lp.permiso?.seOfrece() || !quietaParaElPermiso()) {
    // Con la portada a la vista espera a que se abra la herramienta.
    if (quien !== null && permisoOfrecido !== quien && document.body.dataset.vista !== "app") repintarAlAbrirLaHerramienta();
    return;
  }
  permisoOfrecido = quien;
  void lp.permiso.pedir(accionesSinLista(btn), () => persona() === quien && recienLlego() && quietaParaElPermiso()).then((abrio) => {
    // Todavía no tiene sorteos, o llegó tarde: la próxima vez que entre o deje listo este aparato se le ofrece.
    if (!abrio && permisoOfrecido === quien) permisoOfrecido = null;
  });
}

/** El resultado ya se vio entero y la sala dejó de mirarlo: ahí va lo que se ofrece después. */
const elResultadoEstaCerrado = (): boolean => app.frozen !== null && app.drawn !== null && !enPlenoMomento() && !laSalaMira();

/** El botón del resultado ya se tocó, y su pantalla se está preparando. */
let abriendoDesdeElResultado = false;
/** Ya se mira cuándo se cierra el resultado. */
let mirandoElResultado = false;
/** El resultado del que se espera a que la sala deje de mirarlo, y el que ya se cerró una vez, con la página quieta. */
let esperandoElDe: object | null = null;
let cerradoElDe: object | null = null;

/**
 * El permiso en el resultado, ya cerrado: a quien selló poniendo la huella, un botón para que sea la última del evento. También si el de
 * antes venció en el medio. Nada se abre solo, y con premios por mostrar o la sala mirando no está.
 */
function ofrecerloEnElResultado(): void {
  const lp = laLlave();
  const quien = persona();
  const { drawn } = app;
  if (drawn !== null && drawn !== cerradoElDe) {
    // Entre el juego y el resultado en grande hay un hueco sin nada encima: no alcanza con mirar una vez.
    if (esperandoElDe !== drawn) {
      esperandoElDe = drawn;
      alCerrarElAnuncio(() => {
        if (esperandoElDe === drawn) esperandoElDe = null;
        cerradoElDe = drawn;
        ofrecerloEnElResultado();
      });
    }
    return sacarElDelResultado();
  }
  const cerrado = app.frozen?.selladaConLlave === true && elResultadoEstaCerrado();
  if (!lp?.permiso || quien === null || !cerrado || sellaSinHuella(lp) || (!abriendoDesdeElResultado && !lp.permiso.seOfrece())) return sacarElDelResultado();
  ponerElDelResultado(lp.permiso.boton(abriendoDesdeElResultado), abriendoDesdeElResultado, () => {
    abriendoDesdeElResultado = true;
    ofrecerloEnElResultado();
    const listo = (): void => {
      abriendoDesdeElResultado = false;
      ofrecerloEnElResultado();
    };
    const acciones = accionesSinLista(document.querySelector<HTMLElement>("#huella-despues button"));
    void lp.permiso?.pedir(acciones, () => persona() === quien && elResultadoEstaCerrado()).then(listo, listo);
  });
}

/** Después de un sello con la llave: desde acá el permiso no se ofrece solo, y se mira cuándo se cierra el resultado. */
function mirarElResultado(): void {
  if (mirandoElResultado) return;
  mirandoElResultado = true;
  document.addEventListener("tinkazo:paso", ofrecerloEnElResultado);
}

/** El dibujo de su pantalla, y lo que se ve cuando la persona ya lo dio. */
function loDelPermiso(): Pick<AccionesDeLaPagina, "dibujo" | "alDarElPermiso"> {
  return {
    dibujo: dibujoDelPermiso,
    alDarElPermiso: (titulo, linea) => {
      // Si cerró la pantalla y selló antes de que el servicio contestara, no cae encima de la espera ni del show.
      if (selloEnCurso || ((app.frozen !== null || app.drawn !== null) && !elResultadoEstaCerrado())) return;
      ofrecerloEnElResultado();
      acompanarLaHuella("lista", { titulo, linea });
      anunciarEnLaPagina(`${titulo}. ${linea}`);
    },
  };
}

/** Si el toque de ahora sella con el permiso por horas: no va a aparecer ninguna ventana. */
const sellaSinHuella = (lp: LlaveDeLaPagina | null): boolean => import.meta.env.VITE_PERMISO === "1" && lp?.permiso?.sinHuella() === true;

/** Con el ingreso propio: ya se espera a que se abra la herramienta para volver a pintar la tecla. */
let esperandoLaHerramienta = false;

/** Con el ingreso propio: cuando se abra la herramienta, la tecla se vuelve a pintar, y ahí se ofrece lo que esperaba. Una sola espera. */
function repintarAlAbrirLaHerramienta(): void {
  if (esperandoLaHerramienta || typeof MutationObserver === "undefined") return;
  esperandoLaHerramienta = true;
  const cuerpo = document.body;
  const mirada = new MutationObserver(() => {
    if (cuerpo.dataset.vista !== "app") return;
    mirada.disconnect();
    esperandoLaHerramienta = false;
    repintarElBoton?.();
  });
  mirada.observe(cuerpo, { attributes: true, attributeFilter: ["data-vista"] });
}

/** Las personas a las que ya se les ofreció preparar el aparato con la página quieta, en esta página. */
let ofrecidoConCalma: Set<string> | null = null;

/**
 * Con la mesa por momentos (#626): la lista que había cuando esta persona entró, o cuando se abrió la herramienta con ella adentro. Una
 * lista recuperada, o pegada antes de entrar, no se está armando: ahí también se ofrece, igual que al entrar con el ingreso propio.
 * `tocada`: la persona ya la cambió, o ya selló. Desde ahí no se ofrece más en esta página, tampoco si la hoja vuelve a quedar vacía al
 * borrarla o con Otro sorteo: puede haber una sala mirando. Se ofrece la próxima vez que entre.
 */
let listaDeEntrada: { quien: string; lista: string; tocada: boolean } | null = null;

const listaDeLaHoja = (): string => (document.getElementById("ta") as HTMLTextAreaElement | null)?.value ?? "";

function mirarLaListaDeEntrada(): void {
  if (!laMesaManda()) return;
  const quien = persona();
  // Con la portada a la vista todavía no se abrió la herramienta: la lista de entrada es la que haya al abrirla.
  if (quien === null || document.body.dataset.vista !== "app") listaDeEntrada = null;
  else if (listaDeEntrada?.quien !== quien) listaDeEntrada = { quien, lista: listaDeLaHoja(), tocada: false };
  else if (app.frozen !== null || app.drawn !== null || listaDeEntrada.lista !== listaDeLaHoja()) listaDeEntrada.tocada = true;
}

/** Si la persona ya usó la hoja en la mesa: la cambió desde que entró, ya selló, o escribe en un campo. */
function seTocoLaListaEnLaMesa(): boolean {
  const lista = listaDeLaHoja();
  const entrada = listaDeEntrada !== null && listaDeEntrada.quien === persona() ? listaDeEntrada : null;
  if (entrada === null ? lista.trim() !== "" : entrada.tocada || entrada.lista !== lista) return true;
  return document.activeElement?.matches("input, textarea, select") === true;
}

/** Con el ingreso propio, la página está quieta: sin el momento del sorteo, sin una lista a medio armar y sin otra ventana. */
const quietaConElIngreso = (): boolean =>
  !selloEnCurso && !enElMomento() && !(laMesaManda() ? seTocoLaListaEnLaMesa() : seEstaArmandoLaLista()) && !document.querySelector(".modal-back, .ent-velo.in-ventana") && !porElProveedor(network.name === "mainnet" ? "mainnet" : "testnet");

/**
 * Lo mismo con la mesa por momentos sin el ingreso propio, que en ese armado no viaja: ni un sello, ni un toque que espera, ni una
 * lista sellada o un resultado a la vista, ni una lista que se está armando, ni un campo con el foco, ni otra ventana.
 */
function quietaEnLaMesa(): boolean {
  if (selloEnCurso || toqueEnEspera !== null || app.frozen !== null || app.drawn !== null || sinGrabar()) return false;
  if (seTocoLaListaEnLaMesa()) return false;
  return !document.querySelector(".modal-back, .ent-velo, dialog[open]");
}

/**
 * Con el ingreso propio (`VITE_INGRESO_PROPIO`, #557) y con la mesa por momentos (#626): preparar el aparato, a quien entró con la
 * cuenta del proveedor, se ofrece como a quien entró con el ingreso propio al abrir la herramienta (`src/ingreso/entrada.ts`): con la
 * página quieta, sin un sorteo en curso ni otra ventana abierta, sin tapar la lista que se está armando, y una vez por página. Con Ahora no la llave no lo vuelve a
 * ofrecer. Con el aparato listo la pantalla se cierra y el foco vuelve a la tecla, que ya sella con la llave. A quien llegó a esta
 * cuenta desde el ingreso propio (`por-el-proveedor.ts`) no: ya eligió no usar la llave, y la de su sesión propia no es de esta cuenta.
 */
function ofrecerConCalma(lp: LlaveDeLaPagina, btn: HTMLButtonElement, quieta: () => boolean): void {
  const quien = persona();
  if (quien === null || ofrecidoConCalma?.has(quien) || !quieta()) return;
  // Canceló o falló hace unas horas: la pantalla no se vuelve a abrir sola en cada carga (#792). Preparar sigue en Tu cuenta.
  if (enDescanso(network.name === "mainnet" ? "mainnet" : "testnet", quien, almacenDeLaPestana(), almacenDelNavegador())) return;
  // Con la portada a la vista no se ofrece: espera a que se abra la herramienta, y ahí la tecla se vuelve a pintar.
  if (document.body.dataset.vista !== "app") return repintarAlAbrirLaHerramienta();
  (ofrecidoConCalma ??= new Set()).add(quien);
  setTimeout(() => {
    if (persona() !== quien || !quieta()) {
      ofrecidoConCalma?.delete(quien);
      return;
    }
    const volver = (): void => {
      repintarElBoton?.();
      btn.focus();
    };
    const listo = (): void => {
      if (import.meta.env.VITE_PERMISO === "1") llego();
      volver();
    };
    lp.abrirAparato({ ...accionesSinLista(btn), sellar: volver, alQuedarListo: listo });
  }, 0);
}

/**
 * Lo que el botón de sellar dice con el camino de la llave (P4): Revisando… (apagado) mientras corre la revisión previa, y lo de
 * siempre cuando está. Lo llama `refreshFreezeLabel` después de poner su texto.
 */
export function pintarElBoton(btn: HTMLButtonElement): void {
  if (selloEnCurso) return;
  const lp = laLlave();
  // Un toque espera a las lecturas de fondo: el botón sigue en Revisando hasta que vuelvan o se cumpla su tope.
  if (esperandoLecturas) {
    pintarRevisando(btn, lp);
    const mirar = mirarLaEspera;
    if (mirar) setTimeout(mirar, 0);
    return;
  }
  // La lista de la página quedó sin resolver: el botón sigue encendido y pregunta (aunque la lista esté cerrada). También si
  // mientras tanto lo resolvió otra pestaña: el toque mira Mis sorteos antes de sellar (`sellarConLlave`), y la lista sigue
  // cerrada hasta ese toque. Nunca un botón apagado con la lista cerrada.
  if (lp && estadoSinResolver) {
    const { huella, quien } = estadoSinResolver;
    const esEsta = bytesToHex(listHash(parseNames())) === huella;
    if (esEsta && persona() === quien) {
      pintarSinResolver(btn, lp, estadoSinResolver);
      return;
    }
    estadoSinResolver = null;
    // Era de otra persona (salió, o entró otra): a quien está ahora no le quedan ni su línea ni su lista cerrada. El sello guardado sigue
    // siendo de quien lo pidió, y su toque pregunta por él.
    if (esEsta) {
      hideTxStatus("seal-status");
      cerrarLista(false);
    }
  }
  if (lp && btn.dataset.llaveCamino === "llave" && lp.estadoDelBoton() === "revisando") pintarRevisando(btn, lp);
  else if (cuponEnCamino) pintarRevisando(btn, lp);
  else soltarRevisando(btn);
  if (lp) seguirElToque(btn, lp);
}

/** La de una empresa que organiza con su cuenta de Tinkazo (#557) sí va por la llave, mientras tenga gente para todos sus premios. */
const laCierraConSuCuenta = (huellaHex: string): boolean => {
  const suya = (import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") ? campanaQueCierraConSuCuenta(huellaHex, persona()) : null;
  return suya !== null && parseNames().length >= suya.premios;
};

/** La persona le puso una clave a su aparato y se volvió a mirar (`campana-aparato.ts`): la tecla se entera en el acto. */
export function elAparatoCambio(a: Aparato): void {
  cache.aparato = a;
  repintarElBoton?.();
}

/**
 * Si esta lista no se sella con la llave aunque el camino sea ese: la de una campaña (o la que se cambió después de pasarla), que se
 * sella con la cuenta que la campaña pide, y la que tiene un sello del camino de hoy que no se sabe si entró. Lo miran el toque y la
 * tecla, así la tecla nunca anuncia algo que no va a pasar.
 */
function vaPorElCaminoDeHoy(huellaHex: string): boolean {
  if ((esListaDeCampana(huellaHex) && !laCierraConSuCuenta(huellaHex)) || listaCambiadaDeLaCampana(huellaHex)) return true;
  const sesion = currentSession();
  return sesion !== null && !!network.contractId && pendienteDelCaminoDeHoy(sesion.address, huellaHex, network.name, network.contractId) !== null;
}

/** Si queda algo sin resolver de esa lista (un sello guardado que pudo salir, u otra pestaña firmándola): el toque solo pregunta. */
const quedoSinResolver = (huellaHex: string): boolean =>
  hayAlgoSinResolver(network.name === "mainnet" ? "mainnet" : "testnet", huellaHex, Date.now(), almacenDelNavegador(), pestanaGuardada(almacenDeLaPestana()), persona());

/** Si con la lista que está en la página el toque no pide la huella: va por el camino de hoy, o solo pregunta. */
function laDeAhoraNoPideLaHuella(): boolean {
  try {
    const huellaHex = bytesToHex(listHash(parseNames()));
    return vaPorElCaminoDeHoy(huellaHex) || quedoSinResolver(huellaHex);
  } catch {
    return false;
  }
}

/**
 * La huella no sorprende (#850): si el toque de ahora la va a pedir, la tecla lo dice antes. Va al final de cada pintada, cuando ya se sabe
 * qué hace el toque (`src/ingreso/tecla.ts` escribe después que `pintarElBoton`): si prepara, recibe o solo pregunta por un sello en duda,
 * no la nombra. Tampoco si la revisión no contestó: ese toque lo dice, sin huella. Mientras revisa queda puesta (la esconde la hoja con la
 * tecla apagada), así no parpadea.
 */
export function avisarQuePideLaHuella(btn: HTMLButtonElement): void {
  if (selloEnCurso) return;
  const lp = laLlave();
  const laPide = lp !== null && btn.dataset.llaveCamino === "llave" && btn.dataset.momento === undefined && !cuponEnCamino && !estadoSinResolver && !sellaSinHuella(lp) && !lp.sinRevision() && !laDeAhoraNoPideLaHuella();
  teclaSinHuella = lp !== null && btn.dataset.llaveCamino === "llave" && sellaSinHuella(lp);
  // Apagada (sin lista, revisando), en rojo o frenada por la mesa, ese toque no sella: las líneas no se ven y el lector tampoco las oye.
  avisarLaHuella(btn, laPide ? { tecla: lp.texto("llHuellaTecla"), porQue: paraQueEsLaHuella(lp) } : null, almacenDelNavegador(), !btn.matches(TECLA_QUE_NO_SELLA));
  mirarSiSeApaga(btn);
  if (import.meta.env.VITE_PERMISO === "1" && mirandoElResultado) ofrecerloEnElResultado();
}

/** La tecla que ya se mira. Lo que la apaga, la pone en rojo o la frena lo escriben otros, sin volver a pintarla por acá. */
let teclaMirada: HTMLButtonElement | null = null;
function mirarSiSeApaga(btn: HTMLButtonElement): void {
  if (teclaMirada === btn || typeof MutationObserver === "undefined") return;
  teclaMirada = btn;
  let sella = !btn.matches(TECLA_QUE_NO_SELLA);
  new MutationObserver(() => {
    const ahora = !btn.matches(TECLA_QUE_NO_SELLA);
    if (ahora === sella) return;
    sella = ahora;
    avisarQuePideLaHuella(btn);
  }).observe(btn, { attributes: true, attributeFilter: ["disabled", "class", "data-momento", "data-freno-mesa"] });
}

/** La tecla está pintada sin el aviso porque el permiso por horas alcanzaba (issue 850). El toque se lleva lo que ella mostraba. */
let teclaSinHuella = false;

/** Para qué es la huella, con el nombre de este aparato. */
const paraQueEsLaHuella = (lp: LlaveDeLaPagina): string => lp.texto(cache.aparato?.tipo === "compu" ? "llHuellaPorQueCompu" : "llHuellaPorQueCelular");

/**
 * Si el botón de sellar va por la llave (su camino es la llave o preparar el aparato): la caja de la red de hoy no lo toma
 * (`refreshFreezeLabel` la suelta y `red.ts` no vuelve a mirar mientras tanto). Con el ingreso propio, preparar el aparato no
 * se ofrece en el toque (`sellarConLlave`): ese toque sella por el camino de hoy, y la caja de la red es suya (#576). La misma
 * condición que el toque (`seguirSinElModulo`): la sesión propia sella solo con la llave, y para ella el botón sigue siendo de la llave.
 */
export function tomaElBoton(): boolean {
  const camino = document.getElementById("btn-freeze")?.dataset.llaveCamino;
  if (camino === "llave") return true;
  if (camino !== "pedir-aparato") return false;
  return !((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioEn(network.name) && currentSession()?.label !== ETIQUETA_PROPIA);
}

/**
 * Si la lista deja sellar, con el mismo criterio con que `participants.ts` apaga el botón: dos personas distintas o más, la lista
 * abierta, un orden de turnos que entra y nadie dos veces en un Amigo secreto.
 */
function laListaDejaSellar(): boolean {
  const nombres = parseNames();
  return !(contar(nombres, modesVisible()).personas < 2 || listaBloqueada() || ordenNoCabe(nombres.length) || !!amigoRepetido(nombres));
}

/** Si el botón quedó en Revisando por la llave, vuelve a lo de siempre: con su texto, y encendido solo si la lista deja sellar. */
function soltarRevisando(btn: HTMLButtonElement): void {
  if (btn.dataset.llave !== "revisando") return;
  delete btn.dataset.llave;
  btn.disabled = !laListaDejaSellar();
  // Si mientras revisaba la lista quedó con menos de dos personas, la tecla apagada dice qué falta, como la escribe la lista.
  const nombres = parseNames();
  if (contar(nombres, modesVisible()).personas < 2 && !listaBloqueada()) {
    btn.dataset.i = claveDeLoQueFalta(nombres.length);
    btn.textContent = t(btn.dataset.i);
    return;
  }
  btn.dataset.i = claveDeSellar();
  // Con la cuenta de la lista, como la escriben `freeze.ts` y la lista: Sellar los 25 nombres.
  btn.textContent = textoDeLaTecla(btn.dataset.i);
}

/** El almacén de la pestaña (`sessionStorage`), donde vive el id de esta pestaña. */
function almacenDeLaPestana(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** El almacén del navegador, o ninguno si no deja leerlo. */
function almacenDelNavegador(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Comprobando si la lista ya se selló, y todavía no se sabe: las líneas de estado sin el módulo (el mismo texto que los suyos). */
const COMPROBANDO = { es: "Comprobando si la lista ya se selló", en: "Checking if the list was already sealed" } as const;
const TODAVIA_NO_SE_SABE = { es: "Todavía no sabemos si se selló. Probá de nuevo en un momento.", en: "We don't know yet if it was sealed. Try again in a moment." } as const;

/**
 * Un toque con algo sin resolver de esta lista y sin el módulo de la llave: Revisando… con la línea Comprobando, y se baja el
 * módulo (con su tope). Cuando llega, el toque siguiente pregunta por la ruta 9. Si no llega, el botón vuelve con la línea de que
 * todavía no se sabe, y cada toque vuelve a probar: nunca por el camino de hoy mientras eso siga sin resolver.
 */
function esperarElModuloSinResolver(): void {
  const btn = document.getElementById("btn-freeze") as HTMLButtonElement | null;
  const estado = document.getElementById("seal-status");
  const idioma = getLang() === "en" ? "en" : "es";
  if (btn) pintarRevisando(btn, null);
  if (estado) {
    estado.style.display = "block";
    estado.className = "txstatus";
    estado.textContent = COMPROBANDO[idioma];
  }
  moduloQueNoBajo = false;
  marcarToqueQueEspera(Date.now() + TOPE_DEL_MODULO_MS + 1_000);
  cuandoLlegueElModulo(() => {
    marcarToqueQueEspera(null);
    if (btn) soltarRevisando(btn);
    // Con la llave a mano, el toque siguiente pregunta. Sin ella (no bajó, o no se ofrece en esta página), la línea dice que
    // todavía no se sabe: nunca un toque que no muestra nada.
    const conLlave = laLlave() !== null;
    if (estado) estado.textContent = conLlave ? "" : TODAVIA_NO_SE_SABE[getLang() === "en" ? "en" : "es"];
    if (estado && conLlave) estado.style.display = "none";
    // Si el módulo llega después del tope, esa línea ya no dice la verdad (el toque siguiente pregunta): se va.
    if (!conLlave)
      void cargarLlave().then(
        () => {
          if (estado && laLlave() && (estado.textContent === TODAVIA_NO_SE_SABE.es || estado.textContent === TODAVIA_NO_SE_SABE.en)) {
            estado.textContent = "";
            estado.style.display = "none";
          }
          repintarElBoton?.();
        },
        () => undefined,
      );
    repintarElBoton?.();
  }, true);
}

/** Un toque antes de saber si este aparato puede sellar (se mira al entrar y tarda un instante): Revisando… y sigue con lo que diga. */
function esperarAlAparato(p: PaginaDelSello, btn: HTMLButtonElement | null): Promise<void> {
  esperarElToque(() => p.sellar());
  if (btn) pintarRevisando(btn, laLlave());
  void revisarAparato().then(
    (a) => {
      cache.aparato = a;
      if (btn) soltarRevisando(btn);
      // Sin el módulo, el mismo toque sigue por donde diga el aparato (bajarlo, o el camino de hoy): todavía no pide nada.
      if (!laLlave() && toqueEnEspera && !toqueEnEspera.movida) {
        toqueEnEspera = null;
        decirDeLaEspera(null);
        setTimeout(() => p.sellar(), 0);
      } else repintarElBoton?.();
    },
    () => undefined,
  );
  return Promise.resolve();
}

/**
 * Con el ingreso propio en la red de la página, si el camino de ahora sin el módulo es pedir el aparato y la persona no entró con la
 * sesión propia: el módulo solo haría falta para ofrecer preparar el aparato, que nunca se ofrece en el toque. El toque sigue sin
 * esperarlo. Sin la bandera, como antes. La sesión propia sella solo con la llave y sí lo necesita.
 */
function seguirSinElModulo(preliminar: Camino): boolean {
  // Con la mesa por momentos (#626) el toque tampoco ofrece preparar el aparato, con el ingreso propio o sin él.
  if (laMesaManda() && preliminar === "pedir-aparato" && cache.aparato !== null && !((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && currentSession()?.label === ETIQUETA_PROPIA)) return true;
  if (!(import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return false;
  return preliminar === "pedir-aparato" && cache.aparato !== null && ingresoPropioEn(network.name) && currentSession()?.label !== ETIQUETA_PROPIA;
}

/**
 * Lo más que un toque espera a las lecturas de fondo de quien todavía no se sabe si se le ofrece preparar el aparato. Quien ya se
 * sabe que no la recibe no espera nada: esto es para quien de verdad no tiene historia con el proveedor en este navegador.
 */
export const TOPE_DE_LAS_LECTURAS_MS = 3_000;

/**
 * Lo más que espera, sumando todo, un mismo toque de Sellar la lista de quien todavía puede recibir la oferta: lo del botón de sellar
 * (`freeze.ts`), las lecturas de fondo y el módulo de la llave. Cada espera se recorta con lo que queda. Al módulo le quedan siempre
 * al menos `RESTO_DEL_MODULO_MS`: se empieza a bajar junto con las lecturas, y ese resto es para que termine.
 */
export const TOPE_DEL_TOQUE_MS = 15_000;
const RESTO_DEL_MODULO_MS = 2_000;

/** El toque que sigue después de una espera, y desde cuándo: así la espera siguiente del mismo toque descuenta lo que ya pasó. */
let elToqueQueSigue: { desde: number; vale: number } | null = null;

/** Lo llama quien hizo esperar al toque (`freeze.ts`) antes de seguir con él: el `sellarConLlave` de ese toque descuenta lo esperado. */
export function seguirElMismoToque(desde: number): void {
  elToqueQueSigue = { desde, vale: Date.now() + 1_000 };
}

/** Desde cuándo espera el toque de ahora: el mismo de antes si viene de una espera, o uno nuevo. */
function desdeDelToque(): number {
  const sigue = elToqueQueSigue;
  elToqueQueSigue = null;
  return sigue && Date.now() <= sigue.vale ? Math.min(sigue.desde, Date.now()) : Date.now();
}

/** Lo que le queda a ese toque, en ms, sin pasar de `tope`. */
const leQueda = (desde: number, tope: number): number => Math.max(0, Math.min(tope, TOPE_DEL_TOQUE_MS - (Date.now() - desde)));
/** Un toque espera a las lecturas: el botón es de esa espera. */
let esperandoLecturas = false;
/** Cómo mira esa espera si ya volvieron las lecturas. */
let mirarLaEspera: (() => void) | null = null;
/**
 * Quienes ya esperaron el tope entero sin las lecturas: sus toques siguientes no vuelven a esperar (lo de fondo se sigue leyendo, y
 * lo que vuelva se usa). Por persona, no por toque: un proveedor lento no hace esperar en cada sorteo.
 */
const esperaronElTope = new Set<string>();

/**
 * Si al toque de ahora le falta alguna lectura de fondo (el aparato, Mis sorteos o, en Oficial, si la cuenta del proveedor está
 * activada) que puede decidir que se le ofrezca preparar el aparato: con lo que falta a favor de la oferta el camino la ofrece, y
 * con lo que ya se sabe en contra no. A quien ya se sabe que no se le ofrece (activada, ya selló, Ahora no, un aparato que no
 * sirve, otra forma de entrar) no le falta nada.
 */
function faltanLecturas(datos: DatosDeLaPagina): boolean {
  const quien = persona();
  if (quien === null || esperaronElTope.has(quien)) return false;
  const oficial = datos.redDeLaPagina === "mainnet";
  // Lo que ya se sabe sin red, antes que esperar la lectura con red: una lectura de antes en este navegador, o el kit del proveedor.
  if (oficial && !cache.activa.has(quien) && !activadaDeAntes(quien) && billetera) activadaSinRed(billetera, quien);
  // El aparato sin mirar cuenta como uno que sirve: si el navegador tarda en contestar, quien tiene uno que no sirve espera hasta el
  // tope de este toque (`TOPE_DE_LAS_LECTURAS_MS`) y después sella como siempre.
  if (cache.aparato !== null && cache.yaSello.has(quien) && (!oficial || cache.activa.has(quien))) return false;
  const aFavor: DatosDeLaPagina = { ...datos, yaSello: cache.yaSello.get(quien) ?? false, cuentaDelProveedorActiva: oficial ? (cache.activa.get(quien) ?? false) : false };
  return caminoPreliminar(aFavor, cache.aparato ?? APARATO_QUE_SIRVE) === "pedir-aparato";
}

/**
 * Un toque de quien acaba de entrar, antes de que vuelvan las lecturas de fondo: Revisando…, con la línea de que se está revisando
 * (todavía no se sabe si se le ofrece algo), y espera (con tope) en vez de irse callado a la cuenta del proveedor, desde donde ya no
 * se le ofrecería preparar el aparato. Mientras tanto el módulo de la llave ya baja, por si hace falta. Con las lecturas, el mismo
 * toque sigue por donde digan. Pasado el tope (lo que le quede al toque, sin pasar de `TOPE_DE_LAS_LECTURAS_MS`), sigue como siempre,
 * y los toques siguientes de esa persona ya no esperan. Si mientras tanto hizo otra cosa, pide otro toque.
 */
function esperarLasLecturas(p: PaginaDelSello, btn: HTMLButtonElement | null, desdeElToque: number): Promise<void> {
  esperarElToque(() => p.sellar());
  decirDeLaEspera("revisando");
  if (btn) pintarRevisando(btn, laLlave());
  if (esperandoLecturas) return Promise.resolve();
  esperandoLecturas = true;
  if (!llaveCargada() && !moduloQueNoBajo) void cargarLlave().then(() => repintarElBoton?.(), () => undefined);
  const desde = Date.now();
  const tope = leQueda(desdeElToque, TOPE_DE_LAS_LECTURAS_MS);
  let hecho = false;
  let pedidoHace = 0;
  const mirar = (): void => {
    if (hecho) return;
    const datos = datosDeLaPagina();
    const vencida = Date.now() - desde >= tope;
    if (datos && !vencida && faltanLecturas(datos)) {
      // Lo que no se pudo leer (Mis sorteos que no bajó, la activación pasado su reintento) se vuelve a pedir, una vez por segundo.
      if (Date.now() - pedidoHace >= 1_000) {
        pedidoHace = Date.now();
        leerDeFondo(() => repintarElBoton?.());
      }
      return;
    }
    hecho = true;
    clearInterval(reloj);
    esperandoLecturas = false;
    mirarLaEspera = null;
    if (btn) soltarRevisando(btn);
    const espera = toqueEnEspera;
    toqueEnEspera = null;
    const quien = persona();
    if (vencida && quien !== null) esperaronElTope.add(quien);
    // Si mientras esperaba hizo otra cosa, no sigue sola: la línea pide otro toque, como en `seguirElToque`.
    decirDeLaEspera(espera?.movida ? "otraVez" : null);
    if (espera && !espera.movida && datos)
      setTimeout(() => {
        seguirElMismoToque(desdeElToque);
        p.sellar();
      }, 0);
    else {
      marcarToqueQueEspera(null);
      // Con el ingreso propio: ese toque no sigue solo, y la página quedó quieta.
      if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) anotarToqueQueEspera(null);
      repintarElBoton?.();
    }
  };
  // Cada lectura que vuelve repinta el botón, y la pintada mira enseguida (`pintarElBoton`). El reloj, por el tope y lo que no volvió.
  mirarLaEspera = mirar;
  const reloj = setInterval(mirar, 100);
  return Promise.resolve();
}

/** Mis sorteos se está bajando para saber si otra pestaña resolvió la lista: el botón es de esa espera. */
let esperandoMisSorteos = false;

/**
 * Lo que quedó sin resolver en esta página lo resolvió otra pestaña, y Mis sorteos todavía no bajó: se baja (con tope) antes de
 * reabrir la lista y firmar otro sello. Revisando…, con la línea Comprobando. Con Mis sorteos: sellada la retoma, sorteada lo
 * dice, y si no está la lista se abre y el toque siguiente sella. Si no baja, todavía no se sabe: la lista sigue cerrada y el
 * botón pregunta de nuevo. Nunca un sello a ciegas.
 */
function esperarMisSorteos(intento: IntentoSinResolver, names: string[], p: PaginaDelSello): void {
  if (esperandoMisSorteos) return;
  esperandoMisSorteos = true;
  selloEnCurso = true;
  const btn = document.getElementById("btn-freeze") as HTMLButtonElement | null;
  const estado = document.getElementById("seal-status");
  const lp = laLlave();
  if (btn) pintarRevisando(btn, lp);
  if (estado) {
    estado.style.display = "block";
    estado.className = "txstatus";
    estado.textContent = lp ? lp.texto("llComprobandoSello") : COMPROBANDO[getLang() === "en" ? "en" : "es"];
  }
  let hecho = false;
  const terminar = (h: typeof import("./history") | null): void => {
    if (hecho) return;
    hecho = true;
    clearTimeout(tope);
    esperandoMisSorteos = false;
    selloEnCurso = false;
    if (btn) soltarRevisando(btn);
    const lpAhora = laLlave();
    if (!h || !lpAhora) {
      estadoSinResolver = intento;
      if (btn && lpAhora) pintarSinResolver(btn, lpAhora, intento);
      else if (estado) estado.textContent = TODAVIA_NO_SE_SABE[getLang() === "en" ? "en" : "es"];
      return;
    }
    historia = h;
    estadoSinResolver = null;
    if (resueltaEnOtraPestana(intento, names, p)) return;
    // No está en Mis sorteos: la lista se abre y el toque siguiente sella (con su propio gesto).
    p.cerrarLista(false);
    hideTxStatus("seal-status");
    if (btn) {
      btn.disabled = false;
      btn.dataset.i = claveDeSellar();
      btn.textContent = t(btn.dataset.i);
    }
    repintarElBoton?.();
  };
  const tope = setTimeout(() => terminar(null), TOPE_DEL_MODULO_MS);
  void conSalida(import("./history"), terminar, () => terminar(null));
}

/**
 * El clic de Sellar la lista con la llave. Sincrónico hasta pedir el desbloqueo: lo llama `freeze` antes de la pantalla
 * completa y antes de cualquier espera. Devuelve null si sigue el camino de hoy, o la promesa de lo que hizo la llave.
 * `soloPreguntar`: volvió internet y nadie tocó nada. Pregunta por el sello que quedó en duda, y si ya no hay ninguno devuelve null: sin
 * un toque nunca pide el desbloqueo ni firma.
 */
export function sellarConLlave(opciones: { sinLlave?: boolean; soloPreguntar?: boolean }, p: PaginaDelSello): Promise<void> | null {
  // Desde cuándo espera este toque, si viene de otra espera (`seguirElMismoToque`): ninguna espera pasa del tope de todo el toque.
  const desde = desdeDelToque();
  const datos = datosDeLaPagina();
  if (!datos || !p.puedeSellar()) return null;
  const names = p.nombres();
  const huella = listHash(names);
  const huellaHex = bytesToHex(huella);
  // Algo de esta lista quedó sin resolver con la llave (un sello guardado que pudo salir, o una pestaña firmándola): ningún camino
  // la sella, ni el de hoy ni Sellar de otra forma (`sinLlave`), hasta que la ruta 9 diga en qué quedó. Se lee del almacén, sin
  // el módulo (la marca de esta misma pestaña no cuenta).
  const sinResolver = hayAlgoSinResolver(datos.redDeLaPagina, huellaHex, Date.now(), almacenDelNavegador(), pestanaGuardada(almacenDeLaPestana()), persona());
  // Esta página quedó con un "no se sabe" de esta lista y ya no queda nada sin resolver: lo resolvió otra pestaña (la que la
  // estaba firmando, o la que preguntó por el sello guardado). Si Mis sorteos dice que se selló, no se sella otra vez.
  if (!sinResolver && estadoSinResolver && estadoSinResolver.huella === huellaHex && estadoSinResolver.quien === persona()) {
    const intento = estadoSinResolver;
    // Sin Mis sorteos todavía no se sabe si la otra pestaña la selló: se espera a que baje antes de reabrir la lista y firmar.
    if (!historia) {
      esperarMisSorteos(intento, names, p);
      return Promise.resolve();
    }
    estadoSinResolver = null;
    if (resueltaEnOtraPestana(intento, names, p)) return Promise.resolve();
    p.cerrarLista(false);
  }
  if (!sinResolver) estadoSinResolver = null;
  if ((opciones.sinLlave || opciones.soloPreguntar) && !sinResolver) return null;
  // Quien entró con Google y todavía no se sabe si se le ofrece preparar el aparato (las lecturas de fondo no volvieron): el toque
  // espera, con tope. Si se fuera callado a la cuenta del proveedor, después de ese sello ya no se le ofrecería nunca.
  // Con el ingreso propio el toque no espera para decidir si ofrecer algo: nunca ofrece nada (`src/ingreso/momento.ts`).
  if (!sinResolver && !laMesaManda() && !((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioEn(network.name)) && faltanLecturas(datos)) return esperarLasLecturas(p, document.getElementById("btn-freeze") as HTMLButtonElement | null, desde);
  const lp = laLlave();
  if (!lp && sinResolver) {
    esperarElModuloSinResolver();
    return Promise.resolve();
  }
  if (!lp) {
    // El módulo todavía no llegó y va a hacer falta: Revisando… con la línea que lo dice, se baja ya (también con el ahorro de datos
    // prendido, que es cuando la precarga no lo baja) y el toque sigue con él. Sin esto, un toque apurado caería en el camino de hoy.
    const preliminar = caminoPreliminar(datos);
    const btn = document.getElementById("btn-freeze") as HTMLButtonElement | null;
    if (moduloQueNoBajo) {
      decirDeLaEspera(null);
      return null;
    }
    // Con el ingreso propio, preparar el aparato no se ofrece en el toque (`src/ingreso/momento.ts`): si el módulo haría falta solo
    // para eso, el toque no lo espera ni lo baja, y sella enseguida por el camino que ya tiene (#576).
    if (seguirSinElModulo(preliminar)) return null;
    if (!cache.aparato && hayCuentaGuardada(datos.redDeLaPagina, almacenDelNavegador(), persona())) return esperarAlAparato(p, btn);
    if (!cache.aparato || (preliminar !== "llave" && preliminar !== "pedir-aparato" && preliminar !== "salir-de-la-app")) return null;
    esperarElToque(() => p.sellar());
    if (btn) pintarRevisando(btn, null);
    cuandoLlegueElModulo(() => {
      if (btn) soltarRevisando(btn);
      if (moduloQueNoBajo) {
        toqueEnEspera = null;
        marcarToqueQueEspera(null);
        // Con el ingreso propio: ese toque no sigue, y la página quedó quieta.
        if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) anotarToqueQueEspera(null);
        decirDeLaEspera("comoSiempre");
        avisarError("SITIO-04", "sellar", undefined, "#llave-espera");
      }
      repintarElBoton?.();
    }, true, Math.max(RESTO_DEL_MODULO_MS, leQueda(desde, TOPE_DEL_MODULO_MS)));
    return Promise.resolve();
  }
  // Con la cuenta de este aparato y el aparato todavía sin mirar (un toque apurado), el camino de ahora diría el de hoy: se espera.
  if (!sinResolver && !cache.aparato && lp.cuentaDeEsteAparato()) return esperarAlAparato(p, document.getElementById("btn-freeze") as HTMLButtonElement | null);
  toqueEnEspera = null;
  // La misma revisión previa al sello que el camino de hoy (`sellar` en `freeze.ts`): una lista de campaña se sella con la cuenta
  // que la campaña pide, y la que se cambió después de pasarla la frena su aviso. Las dos, por el camino de hoy. Lo demás que mira
  // `sellar` antes de firmar es de la cuenta del proveedor (la otra red, la puerta del premio, la cuenta lista, el acceso por
  // uso): la llave no la usa, y su propia cuenta de sorteos oficiales la lleva el portero (F8). La primera vez en Oficial va más
  // abajo, con su confirmación.
  // Y al revés: si el camino de hoy dejó un sello de esta lista que no se sabe si entró (`sello-seguro.ts`), lo averigua él antes
  // de nada. La llave no firma otro de la misma lista (serían dos sellos, uno con cada cuenta).
  if (!sinResolver && vaPorElCaminoDeHoy(huellaHex)) return null;
  const acciones = accionesDe(p);
  const camino = lp.camino(datos);
  // Con algo sin resolver de esta lista, el toque pregunta por eso (la ruta 9), sea cual sea el camino de ahora.
  if (!sinResolver) {
    if (camino === "proveedor") return null;
    // Con el ingreso propio, preparar el aparato se ofrece al entrar o al abrir la herramienta, nunca en el toque: sella por el
    // camino que ya tiene.
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && camino === "pedir-aparato" && ingresoPropioEn(network.name)) return null;
    // Con la mesa por momentos (#626) tampoco: el toque de Sellar no ofrece nada. Se ofrece al abrir la herramienta (`ofrecerConCalma`).
    if (camino === "pedir-aparato" && laMesaManda()) return null;
    // Si hace poco se cerró después de una falla al preparar, el toque no la abre otra vez: sella con la cuenta con que entró (#792).
    if (camino === "pedir-aparato" && enDescanso(datos.redDeLaPagina, persona(), almacenDeLaPestana(), almacenDelNavegador())) return null;
    if (camino === "pedir-aparato") {
      p.soltarLoPedido();
      // La persona tocó Sellar: Ahora no es para preparar, no para sellar. Sigue con la cuenta con que entró, que es la suya.
      lp.abrirAparato({ ...acciones, ahoraNo: () => p.sellar({ sinLlave: true }) });
      return Promise.resolve();
    }
    if (camino === "salir-de-la-app") {
      lp.mostrarFallo("F2a", acciones);
      return Promise.resolve();
    }
  }
  // La primera vez que se sella en Oficial en este navegador, la misma confirmación corta que el camino de hoy
  // (`confirmarPrimerSelloOficial`): Este sorteo cuenta. Su Sellar es el gesto de la llave (el desbloqueo se pide en ese clic,
  // como en Sellar la lista). Una pregunta por un sello que pudo salir no la necesita: no sella otro.
  // Con la sesión del ingreso propio esto se aceptó al entrar, en la ventana: no se pregunta al sellar. Quien siguió desde esa ventana
  // por la cuenta del proveedor (Dejá tu cuenta lista o Más formas) también, porque la ventana deja la marca de este navegador.
  if (!sinResolver && !((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && currentSession()?.label === ETIQUETA_PROPIA) && haceFaltaConfirmar(network.name, yaConfirmoPrimerOficial())) {
    p.soltarLoPedido();
    confirmarElPrimerOficial(p);
    return Promise.resolve();
  }
  // Con la mesa por momentos, sellar con la ficha Oficial a la vista es ese sí: queda anotado, y sin la mesa no se vuelve a preguntar.
  if (!sinResolver && network.name === "mainnet" && laMesaManda()) marcarPrimerOficial();
  const btn = document.getElementById("btn-freeze") as HTMLButtonElement;
  const prize = p.premio();
  const numWinners = p.ganadores(names.length);
  // El evento de una empresa con su cuenta de Tinkazo lo paga el servicio con el permiso que le dio al abrirlo.
  const suCampana = (import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") ? campanaQueCierraConSuCuenta(huellaHex, persona()) : null;
  const lista = { huella, huellaHex, cantidad: names.length, ganadores: numWinners, meta: lp.meta(prize || t("defaultMeta")), premio: prize, ...(suCampana === null ? {} : { evento: suCampana.evento }) };
  const pasos = (step: AnchorStep, detalle?: string): void => {
    btn.textContent = stepLabel(step);
    showTxStatus("seal-status", step, detalle);
  };
  // La hora del sello: la del toque, en la hora de la red como el camino de hoy (no la de cuando terminó de confirmarse).
  const ts = Math.floor(ahoraEnLaRed());
  // Lo primero que espera algo es el desbloqueo (adentro de `tocarSellar`). Si no hay nada que desbloquear (un sello de esta
  // lista que pudo salir, u otra pestaña firmándola), el toque solo pregunta, y la pantalla dice eso.
  let soloPregunta = false;
  if (import.meta.env.VITE_PERMISO === "1") {
    yaEmpezo();
    mirarElResultado();
  }
  /** Va con el permiso por horas (issue 850): nada de la huella a la vista. */
  const sinAvisar = teclaSinHuella;
  // Lo que mostraba la tecla vale para este toque y nada más: si el permiso ya no alcanza, el siguiente pide la huella.
  teclaSinHuella = false;
  const sinHuella = sinAvisar || sellaSinHuella(lp);
  grandeSinGesto = false;
  // Lo que quedara a la vista de antes (el Listo del permiso por horas) se va con el toque.
  acompanarLaHuella(null);
  const reloj = import.meta.env.VITE_MEDIR_SELLO === "1" ? medirSello(sinHuella) : undefined;
  const toque = lp.tocarSellar(
    lista,
    () => {
      // La persona ya puso su huella (#850): lo que acompañaba se va, y la próxima vez no se vuelve a explicar para qué es.
      if (!sinHuella) {
        anotarHuellaUsada(almacenDelNavegador());
        acompanarLaHuella(null);
      }
      reloj?.desbloqueado();
      pasos("sending");
      p.marcarMandando(true);
      // Si la pantalla completa no quedó puesta al tocar (el navegador la negó, o el gesto ya no valía), con el gesto vivo se pide
      // ahora, y si no, la espera en grande se abre igual y la pide el primer toque en ella (`completaAlPrimerToque`). Solo si la
      // página la quiere: en el stand, el ensayo o con la grande apagada, nada.
      pedirLaGrandeAhora(p);
    },
    () => {
      // Solo pregunta por un sello que pudo salir (sin desbloqueo de por medio). No pide la pantalla completa: mientras no se sepa en
      // qué quedó, cada toque la pondría y la sacaría. Se pide cuando la respuesta es que quedó sellada (`seguir`).
      soloPregunta = true;
    },
    // En el mismo turno del toque, justo después de pedir el desbloqueo (que sigue siendo lo primero que espera algo): la pantalla
    // completa, sin depender de cuánto tarde el desbloqueo. Si el gesto ya no vale, `pedirPantallaCompleta` no la pide. Antes del
    // desbloqueo no: la pantalla completa gasta el gesto (medido en Chrome) y en Safari la llave puede necesitarlo. Pedir la llave
    // no lo gasta en Chrome (medido).
    () => p.pedirLaGrande(true),
    sinAvisar,
    opciones.soloPreguntar,
  );
  if (!toque && opciones.soloPreguntar) return null;
  if (!toque) {
    // Lo que quedaba sin resolver se resolvió entre la lectura y el toque: el toque siguiente sigue su camino.
    if (sinResolver && camino !== "llave") return null;
    pintarRevisando(btn, lp);
    return Promise.resolve();
  }
  // El embudo de los sellos, como el camino de hoy: un sello que sale (no una pregunta por uno que ya salió).
  if (!soloPregunta) contarEnElEmbudo("seal_sent", { network: network.name === "mainnet" ? "mainnet" : "testnet" });
  // Mientras el sistema pide el desbloqueo: la lista no se toca y el botón lo dice.
  selloEnCurso = true;
  const quien = persona();
  p.cerrarLista(true);
  p.marcarSellado(true);
  delete btn.dataset.i;
  btn.disabled = true;
  btn.textContent = sinHuella && !soloPregunta ? stepLabel("sending") : lp.texto(soloPregunta ? "llRevisando" : "llDesbloquea");
  soltarLineaSinHuella();
  // Con la ventana del sistema abierta (#850) no aparece nada encima del sorteo, ni la primera vez: para qué es la huella ya lo dijo la tecla
  // antes del toque. Queda solo la marca con la que la gente de atrás sigue moviéndose.
  if (!soloPregunta && !sinHuella) acompanarLaHuella("espera");
  const estado = document.getElementById("seal-status");
  if (estado) {
    estado.style.display = "block";
    estado.className = "txstatus";
    // La tecla ya lo dice: la línea queda para el lector de pantalla, como los pasos que siguen.
    if (!soloPregunta) estado.classList.add("es-paso");
    estado.textContent = sinHuella && !soloPregunta ? stepLabel("sending") : lp.texto(soloPregunta ? "llComprobandoSello" : "llEsperandoDesbloqueo");
  }
  return seguir(toque, lista, names, prize, numWinners, ts, lp, acciones, p, btn, soloPregunta, quien, reloj);
}

/**
 * La lista de la página quedó sin resolver con la llave (F3-incierto: no se sabe si se selló, o ajeno: pudo quedar sellada): la
 * lista sigue cerrada hasta saberlo, y el botón de sellar NO queda apagado: dice Probar de nuevo, con la línea de qué pasó, y su
 * toque pregunta por la ruta 9 (con la línea Comprobando). Nunca una página sin una acción.
 */
let estadoSinResolver: IntentoSinResolver | null = null;

/**
 * La página esperaba a internet para seguir sola, y ya no lo va a hacer (pasó lo que vale el toque, o la persona lo dejó): la línea lo dice,
 * también cuando la tecla se vuelve a pintar.
 */
export function yaNoSigueSola(): void {
  if (estadoSinResolver) estadoSinResolver.noSigue = true;
}

/**
 * Lo que quedó sin resolver en esta página: la lista, de quién es, el fallo, desde cuándo y, en F3-incierto, hasta cuándo ese sello
 * todavía puede entrar (para decir cuánto falta para poder saberlo). `noSigue`: ver `yaNoSigueSola`.
 */
interface IntentoSinResolver {
  huella: string;
  quien: string | null;
  fallo: "F3-incierto" | "ajeno";
  desde: number;
  hasta?: number;
  noSigue?: boolean;
}

/**
 * Lo que quedó sin resolver en esta página lo resolvió otra pestaña: si en Mis sorteos está esta lista (la misma huella) sellada
 * desde entonces (el sello guardado vive 30 horas), sin sortear la página la retoma con el premio y los ganadores de ESA entrada,
 * como Mis sorteos con un sorteo sellado y sin sortear, y ya sorteada lo dice. El premio o los ganadores del formulario no
 * cuentan: la otra pestaña pudo sellar la misma lista con otros. En los dos casos no se sella otra vez: serían dos sellos de la
 * misma lista. Devuelve si la encontró. Sin Mis sorteos bajado, quien llama espera a que baje (`esperarMisSorteos`).
 */
function resueltaEnOtraPestana(intento: IntentoSinResolver, names: string[], p: PaginaDelSello): boolean {
  const s = currentSession();
  if (!s || !historia) return false;
  const desde = intento.desde - VIDA_DEL_PENDIENTE_MS;
  // La más nueva que coincide.
  const sellada = historia
    .historyOf(s.address)
    .filter((e) => e.listHash === intento.huella && e.id !== undefined && !e.sinSello && e.sealedAt * 1000 >= desde)
    .sort((x, y) => y.sealedAt - x.sealedAt)[0];
  if (!sellada) return false;
  hideTxStatus("seal-status");
  const sorteada = (sellada.winners?.length ?? 0) > 0 || (sellada.winnerIdx?.length ?? 0) > 0;
  if (!sorteada) {
    // La lista es la de la página (la misma huella), aunque Mis sorteos la haya traído de la cadena sin los nombres.
    p.retomarSellada({ ...sellada, names: sellada.names?.length ? sellada.names : names });
    return true;
  }
  // Ya sorteada: se dice, la lista se abre y el botón vuelve. Otro toque sella, a propósito.
  p.cerrarLista(false);
  const btn = document.getElementById("btn-freeze") as HTMLButtonElement | null;
  if (btn) {
    btn.disabled = false;
    btn.dataset.i = claveDeSellar();
    btn.textContent = t(btn.dataset.i);
  }
  const estado = document.getElementById("seal-status");
  const lp = laLlave();
  if (estado && lp) {
    estado.style.display = "block";
    estado.className = "txstatus";
    estado.textContent = lp.texto("llYaSorteada");
  }
  return true;
}

/** El botón de sellar con la lista sin resolver: encendido, Probar de nuevo y la línea de qué pasó (con cuánto falta, si se sabe). */
function pintarSinResolver(btn: HTMLButtonElement, lp: LlaveDeLaPagina, e: Pick<IntentoSinResolver, "fallo" | "hasta" | "noSigue">): void {
  delete btn.dataset.llave;
  delete btn.dataset.i;
  btn.disabled = false;
  btn.textContent = lp.texto("llProbarDeNuevo");
  const estado = document.getElementById("seal-status");
  if (estado) {
    estado.style.display = "block";
    estado.className = "txstatus";
    estado.textContent = e.noSigue ? lp.texto("llNoSigoSolo") : lp.lineaSinResolver(e.fallo, e.hasta);
  }
  // Ese toque solo pregunta por el sello que pudo salir: la tecla deja de nombrar la huella.
  avisarQuePideLaHuella(btn);
}

/** El desbloqueo de este toque terminó sin la pantalla completa puesta y sin gesto para pedirla. */
let grandeSinGesto = false;

/**
 * La espera en grande al quedar sellada, si la página la quiere, y la pantalla completa ya si el toque todavía vale (y no está
 * puesta). Si la quiere y el gesto ya no vale, la pide el primer toque en la espera (`grandeSinGesto`).
 */
function pedirLaGrandeAhora(p: PaginaDelSello): void {
  const yaEnPantalla = typeof document !== "undefined" && !!document.fullscreenElement;
  const vivo = gestoVivo();
  const quiere = p.pedirLaGrande(!yaEnPantalla && vivo);
  grandeSinGesto = quiere && !yaEnPantalla && !vivo;
}

/** Si el toque de la persona todavía vale como gesto (sin la API, se supone que no: lo recupera el primer toque en la espera). */
function gestoVivo(): boolean {
  return typeof navigator !== "undefined" && (navigator as { userActivation?: { isActive?: boolean } }).userActivation?.isActive === true;
}
/** El oyente del primer toque que sigue esperando, para no dejar dos. */
let alPrimerToque: (() => void) | null = null;

/**
 * La pantalla completa de la espera en grande, en el primer toque siguiente: como el camino de hoy, se pide dentro de un gesto
 * (`pedirPantallaCompleta`, que respeta si la persona la soltó antes). Con la llave se pide en el toque de sellar, justo después
 * de pedir el desbloqueo; si el navegador no la dio (o pedir la llave le gastó el gesto), el primer toque de la persona en la
 * espera la recupera. Una sola vez. El oyente va en la burbuja del documento, después de los de la espera: si ese toque la
 * cerró ("Volver a la página"), la espera ya no está y no se pide nada.
 */
export function completaAlPrimerToque(): void {
  if (typeof document === "undefined" || document.fullscreenElement) return;
  if (alPrimerToque) document.removeEventListener("click", alPrimerToque);
  const alTocar = (): void => {
    document.removeEventListener("click", alTocar);
    if (alPrimerToque === alTocar) alPrimerToque = null;
    if (document.querySelector(".espera") && !document.fullscreenElement) pedirPantallaCompleta();
  };
  alPrimerToque = alTocar;
  document.addEventListener("click", alTocar);
}

/**
 * Este sorteo cuenta: la confirmación de la primera vez en Oficial, como la del camino de hoy (los mismos textos y salidas). Sellar
 * vuelve a tocar Sellar la lista en este mismo clic, así el desbloqueo se pide con este gesto. Practicar en Prueba pasa a Prueba.
 * Cerrarla no hace nada.
 */
function confirmarElPrimerOficial(p: PaginaDelSello): void {
  const dlg = abrirDialogo({ titulo: t("firstOfficialTitle") });
  const cuerpo = document.createElement("p");
  cuerpo.textContent = t("firstOfficialBody");
  dlg.cuerpo.appendChild(cuerpo);
  const sellar = botonPrincipal(t("firstOfficialSeal"));
  sellar.addEventListener("click", () => {
    marcarPrimerOficial();
    dlg.cerrar();
    p.sellar();
  });
  const aPrueba = document.createElement("button");
  aPrueba.type = "button";
  aPrueba.className = "mini ghost";
  aPrueba.textContent = t("firstOfficialToTest");
  aPrueba.addEventListener("click", () => {
    dlg.cerrar();
    pasarAModo("testnet");
  });
  dlg.pie.append(sellar, aPrueba);
}

/** La clave contable de un fallo de la llave (la lista cerrada de `errorContable`). */
function errorDelFallo(fallo: string): string {
  if (fallo === "F1") return "userRejected";
  if (fallo === "F6") return "roundTooSoon";
  if (fallo === "F3-incierto" || fallo === "ajeno") return "unconfirmed";
  return "unknown";
}

/** Cuánto se espera la respuesta de la red antes de decir que tarda: puede pasar del minuto, y la tecla decía siempre lo mismo. */
export const TARDA_EN_REVISAR_MS = 12_000;

/**
 * La red todavía no dijo si la lista quedó sellada: en el mismo lugar, la línea que ya se usa cuando grabar tarda. Solo encima de
 * Revisando si quedó grabado: si la tecla ya dice otra cosa, es más nueva. La línea del lector de pantalla dice lo mismo. Sin internet no:
 * la línea del corte ya dice por qué tarda, y serían dos avisos (y una tecla del doble de alto) encima de la gente. Si el corte llega
 * después, la tecla vuelve a lo de antes, y cuando internet vuelve lo dice otra vez.
 */
function decirQueTarda(btn: HTMLButtonElement, lp: LlaveDeLaPagina): void {
  const dos = [stepLabel("verifying"), lp.texto("llGrabarTarda")];
  const dice = dos[document.getElementById(ID_DE_LA_LINEA) ? 0 : 1] as string;
  if (btn.textContent === dice || !dos.includes(btn.textContent ?? "")) return;
  btn.textContent = dice;
  const linea = document.querySelector("#seal-status.es-paso");
  if (linea) linea.textContent = btn.textContent;
}

async function seguir(
  toque: ReturnType<LlaveDeLaPagina["tocarSellar"]> & object,
  lista: Parameters<LlaveDeLaPagina["seguirSello"]>[1],
  names: string[],
  prize: string,
  numWinners: number,
  ts: number,
  lp: LlaveDeLaPagina,
  acciones: AccionesDeLaPagina,
  p: PaginaDelSello,
  btn: HTMLButtonElement,
  soloPregunta: boolean,
  quien: string | null,
  reloj: ReturnType<typeof medirSello> | undefined,
): Promise<void> {
  let fin: Awaited<ReturnType<LlaveDeLaPagina["seguirSello"]>>;
  let tarda: ReturnType<typeof setTimeout> | undefined;
  /** Desde que tarda, se mira cada segundo: el corte de internet puede venir o irse después. */
  const mirarSiTarda = (): void => {
    decirQueTarda(btn, lp);
    tarda = setTimeout(mirarSiTarda, 1_000);
  };
  /** Mientras tanto entró otra persona a esta página. */
  const esDeOtra = (): boolean => quien !== null && persona() !== null && persona() !== quien;
  let espera = false;
  try {
    fin = await toque
      .then((r) =>
        lp.seguirSello(r, lista, (intento) => {
          clearTimeout(tarda);
          acompanarLaHuella(null);
          tarda = setTimeout(mirarSiTarda, TARDA_EN_REVISAR_MS);
          return resolverSelloEnLaRed(intento, (step) => (btn.textContent = stepLabel(step)));
        }),
      )
      // Algo que no se esperaba después de pedir el desbloqueo: no se sabe si salió. El pendiente guardado pregunta la próxima vez.
      .catch(() => ({ tipo: "fallo" as const, fallo: "F3-incierto" as const }));
    // En duda, la página puede esperar a internet y seguir sola. Hasta que conteste, el toque sigue en curso: la tecla no dice Probar de
    // nuevo, que todavía no haría nada, y la pantalla completa no se suelta, que para volver a pedirla haría falta otro toque.
    if (fin.tipo === "fallo" && fin.fallo === "F3-incierto" && !esDeOtra()) espera = (await p.esperaInternet?.()) === true;
  } finally {
    // Termine como termine: lo que la tecla diga después no se pisa.
    clearTimeout(tarda);
    selloEnCurso = false;
    acompanarLaHuella(null);
  }
  // Mientras se mandaba, en esta página entró otra persona: lo que pasó con ese sello no se le muestra ni le cierra la lista. Si quedó
  // sellada, queda anotada en Mis sorteos de quien la selló. Si no se sabe, el sello guardado es suyo y lo sigue cuando vuelva.
  if (import.meta.env.VITE_MEDIR_SELLO === "1" && reloj) {
    const duda = fin.tipo === "fallo" && (fin.fallo === "F3-incierto" || fin.fallo === "ajeno");
    try {
      performance.clearMarks("tinkazo:sello");
      performance.mark("tinkazo:sello", { detail: reloj.fin(soloPregunta, duda, fin.tipo === "sellado") });
    } catch { /* Sin User Timing, el sello sigue igual. */ }
  }
  const deOtra = esDeOtra();
  if (deOtra) {
    estadoSinResolver = null;
    p.marcarMandando(false);
    p.marcarSellado(false);
    p.soltarLoPedido();
    p.cerrarLista(false);
    hideTxStatus("seal-status");
    btn.disabled = false;
    btn.dataset.i = claveDeSellar();
    btn.textContent = t(btn.dataset.i);
    repintarElBoton?.();
  }
  if (fin.tipo === "sellado") {
    estadoSinResolver = null;
    if (!deOtra) showTxStatus("seal-status", "confirmed", fin.hash);
    // Un sello retomado (uno guardado, de un toque anterior) quedó con SU cantidad de ganadores, SU premio y SU hora, no con el
    // formulario de ahora: se anota así y los campos vuelven a eso, como el camino de hoy con un sello retomado. El premio es el
    // que escribió la persona (la meta es lo sellado, recortado o con el nombre de siempre si estaba vacío).
    const ganadores = fin.retomado ? fin.retomado.ganadores : numWinners;
    const premio = fin.retomado ? (fin.retomado.premio ?? fin.retomado.meta) : prize;
    const cuando = fin.retomado ? Math.floor(fin.retomado.desde / 1000 + correccionDelReloj()) : ts;
    if (!deOtra && fin.retomado && (premio !== prize || ganadores !== numWinners)) p.reponerCampos(premio, ganadores);
    // Que se selló con la llave: el sorteo de esta lista no pasa por las compuertas de la cuenta del proveedor (`draw.ts`), también
    // después de recargar o desde otra pestaña.
    const red = network.name === "mainnet" ? "mainnet" : "testnet";
    anotarSelladoConLlave(red, network.contractId ?? "", String(fin.raffleId), Date.now(), almacenDelNavegador());
    anotarMisCuentas(red, quien, [fin.sello.cuenta], almacenDelNavegador());
    // Un toque que solo preguntaba: ahora que se sabe que quedó sellada, la espera en grande se abre como al sellar, con la pantalla
    // completa si el toque todavía vale (si no, la pide el primer toque en la espera).
    if (soloPregunta && !deOtra) pedirLaGrandeAhora(p);
    p.alQuedarSellada({ names, hash: lista.huellaHex, prize: premio, numWinners: ganadores, round: fin.sello.ronda, ts: cuando, raffleId: fin.raffleId, cuenta: fin.sello.cuenta, ...(quien ? { quien } : {}), ...(fin.hash ? { sealTx: fin.hash } : {}), ...(deOtra ? { soloAnotar: true } : {}) });
    if (!deOtra && grandeSinGesto) completaAlPrimerToque();
    return;
  }
  if (deOtra) return;
  // No quedó sellada (o no se sabe): el botón vuelve, y la lista se reabre solo si se sabe que no se selló.
  // Si la página espera a internet, el toque no terminó: no se suelta nada.
  if (!espera) {
    p.marcarMandando(false);
    p.marcarSellado(false);
    p.soltarLoPedido();
  }
  hideTxStatus("seal-status");
  btn.disabled = false;
  btn.dataset.i = claveDeSellar();
  btn.textContent = t(btn.dataset.i);
  if (fin.tipo === "revisando") {
    estadoSinResolver = null;
    p.cerrarLista(false);
    pintarRevisando(btn, lp);
    return;
  }
  // El permiso por horas no alcanzó y nada salió (issue 850): la ventana de la huella no sale sin aviso. Vuelve a su lista como estaba, la
  // tecla ya avisa la huella y la pide el toque siguiente.
  if (fin.tipo === "otro-toque") {
    estadoSinResolver = null;
    p.cerrarLista(false);
    decirSinHuella(lp, btn, "llHuellaOtroToque");
    return;
  }
  contarEnElEmbudo("seal_failed", { network: network.name === "mainnet" ? "mainnet" : "testnet", error: errorContable(errorDelFallo(fin.fallo)) });
  if (fin.fallo === "F3-incierto" || fin.fallo === "ajeno") {
    // Si entró, figura en el contrato a nombre de esta cuenta: con ella anotada, Mis sorteos lo encuentra al volver a abrir la página,
    // aunque la persona deje de usar este aparato.
    const deEste = persona() === quien ? lp.cuentaDeEsteAparato() : null;
    if (deEste) anotarMisCuentas(network.name === "mainnet" ? "mainnet" : "testnet", quien, [deEste.cuenta], almacenDelNavegador());
    // La lista sigue cerrada hasta saber en qué quedó, pero el botón no se apaga: pregunta por la ruta 9 (y si no contesta, la red).
    estadoSinResolver = { huella: lista.huellaHex, quien, fallo: fin.fallo, desde: Date.now(), ...(fin.hasta !== undefined ? { hasta: fin.hasta } : {}) };
    p.cerrarLista(true);
    pintarSinResolver(btn, lp, estadoSinResolver);
    if (espera) return;
  } else {
    estadoSinResolver = null;
    p.cerrarLista(false);
  }
  // La cuenta de este aparato se marcó perdida desde otro entre la última lectura y el toque (#608): el motivo va en una línea arriba
  // de la tecla, con su acción, y nunca en una pantalla encima de la sala que espera.
  if (fin.fallo === "F5b-perdida") {
    decirLlavePerdida(lp, acciones, btn, quien);
    return;
  }
  // La persona canceló la huella, o no salió (#850): la primera vez vuelve a su lista como estaba, con una línea. Desde la segunda seguida,
  // la pantalla con Probar de nuevo y las otras salidas (#792).
  if (fin.fallo === "F1" && lp.primeraVezSinHuella()) {
    decirSinHuella(lp, btn);
    return;
  }
  // El tope de la persona se llenó desde otro aparato: la tecla lo vuelve a leer, y al volver a la lista ya dice Sortear en Prueba. Con el
  // sello todavía en curso no se lee nada (`releer`): se pide cuando la página queda quieta, que es apenas termina este toque.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && fin.fallo === "F4b-mes" && fin.hasta !== undefined) {
    if (tocoSellar()) document.addEventListener(AVISO_QUIETA, () => hacerDeLaTecla("releer"), { once: true });
    else hacerDeLaTecla("releer");
  }
  // La selló otro aparato suyo: el panel de la campaña sigue con ese sorteo apenas la sala lo sepa (`campana-sala.ts`).
  if ((import.meta.env.VITE_EMPRESA_PROPIA === "1" || import.meta.env.VITE_EMPRESA_PROPIA === "piloto") && fin.fallo === "ya-sellada") document.dispatchEvent(new CustomEvent("tinkazo:ya-sellada"));
  lp.mostrarFallo(fin.fallo, acciones, { ...(fin.hasta !== undefined ? { hasta: fin.hasta } : {}), ...(fin.regalo ? { regalo: fin.regalo } : {}) });
}

/**
 * El sello que el servicio rechazó porque la cuenta de este aparato estaba marcada perdida (#608): la llave ya la olvidó
 * (`seguirSello`), y la línea de arriba de la tecla dice que la lista no se selló y que este aparato ya no puede sellar, con
 * Preparar este celular (o esta compu), que abre la misma parte del aparato que la pantalla de antes, y Sellar de otra forma. Si la
 * tecla ya ofrece preparar (con el ingreso propio dice Preparar antes del toque), la línea no repite ese botón. Preparar el aparato
 * tampoco se abre solo después: la línea ya lo ofrece. Como la pantalla de antes, la línea se anuncia a quien usa lector de pantalla,
 * describe la tecla mientras está a la vista, se lleva a la vista si quedó afuera y recibe el foco que el sello dejó suelto.
 */
function decirLlavePerdida(lp: LlaveDeLaPagina, acciones: AccionesDeLaPagina, btn: HTMLButtonElement, quien: string | null): void {
  if (quien !== null) (ofrecidoConCalma ??= new Set()).add(quien);
  repintarElBoton?.();
  const estado = document.getElementById("seal-status");
  if (!estado) return;
  const compu = cache.aparato?.tipo === "compu";
  // Empieza por lo que pasó con la lista, como decía la pantalla de antes, y sigue con el motivo.
  const motivo = `${lp.texto("llNoSeSello")} ${lp.texto(compu ? "llF5bTituloCompu" : "llF5bTituloCelular")}.`;
  estado.style.display = "block";
  estado.className = "txstatus";
  // El motivo en su propio elemento: es lo que describe la tecla, sin el texto de los botones de la línea.
  const texto = document.createElement("span");
  texto.id = "seal-status-motivo";
  texto.dataset.perdida = "";
  texto.textContent = motivo;
  estado.replaceChildren(texto);
  lineaDePerdida = motivo;
  // El motivo se dice una sola vez: si la línea de abajo de la tecla ya lo decía, se va, y la lectura siguiente no la vuelve a poner.
  if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") {
    ajustarLaLineaDePerdida(true, getLang() === "en" ? "en" : "es");
    if (quien !== null) darPorDichaLaPerdida(quien);
  }
  // Con el foco en la tecla, el lector de pantalla lee el motivo con ella mientras esté a la vista.
  describirLaTeclaConLaLinea(btn, true);
  let foco: HTMLElement = btn;
  // Si la tecla ya ofrece preparar el aparato (con el ingreso propio dice Preparar antes del toque), la línea no repite el botón.
  if (btn.dataset.momento !== "preparar") {
    const preparar = botonDeLaLinea(lp.texto(compu ? "llP0BotonCompu" : "llP0BotonCelular"));
    preparar.addEventListener("click", () => {
      soltarLineaDePerdida();
      lp.abrirAparato(acciones);
    });
    estado.append(" ", preparar);
    foco = preparar;
  }
  // La salida rápida que daba la pantalla de antes, con la sala esperando: sellar con la cuenta de siempre. Con la sesión propia, el
  // ingreso abre su ventana, que dice a dónde va antes de ir (#792): la sesión propia no tiene otra cuenta con qué firmar.
  const otraForma = botonDeLaLinea(lp.texto("llOtraForma"));
  otraForma.addEventListener("click", () => {
    soltarLineaDePerdida();
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && currentSession()?.label === ETIQUETA_PROPIA) hacerDeLaTecla("ofrecer-otra-forma");
    else acciones.otraForma();
  });
  if (!acciones.soloLlave) estado.append(" ", otraForma);
  // Quien usó la barra de lo que sigue tiene la línea fuera de la pantalla: se lleva a la vista, como los demás errores del sello.
  void import("./siguiente")
    .then((s) => {
      if (lineaDePerdida === motivo) s.verError(estado);
    })
    .catch(() => undefined);
  // Y se anuncia una vez, con la región viva de la página: la línea no lo es.
  anunciarEnLaPagina(motivo);
  // Durante el sello la tecla estuvo apagada y el foco se cayó: va a la acción de la línea, o a la tecla si ella ya la ofrece. Si la
  // persona ya lo puso en otro lado, queda ahí.
  if (elFocoQuedoSuelto(btn)) foco.focus({ preventScroll: true });
}

/**
 * Si el sello dejó el foco suelto: en ningún lado, en la tecla, o en el lugar donde ella vive, que lo guarda mientras está apagada
 * (`se-oye.ts`). En cualquier otro lado lo puso la persona, y queda ahí.
 */
function elFocoQuedoSuelto(btn: HTMLButtonElement): boolean {
  const activo = document.activeElement;
  return !activo || activo === document.body || activo === btn || activo === btn.closest(".tecla");
}

/** La lista con la que la huella no salió, mientras la línea que lo dice está arriba de la tecla. null sin ella. */
let sinHuellaDe: string | null = null;
/** Lo que dice esa línea. */
type LineaSinHuella = "llHuellaCancelada" | "llHuellaOtroToque";
let sinHuellaDice: LineaSinHuella = "llHuellaCancelada";
const listaDeAhora = (): string => parseNames().join("\n");

/**
 * La huella no salió: la lista no se selló, quedó como estaba, y la tecla sigue ahí para probar de nuevo. Una línea arriba de la tecla que
 * también se oye, sin otra pantalla encima. Se va con el toque siguiente o si cambia la lista.
 */
function decirSinHuella(lp: LlaveDeLaPagina, btn: HTMLButtonElement, dice: LineaSinHuella = "llHuellaCancelada"): void {
  repintarElBoton?.();
  const estado = document.getElementById("seal-status");
  if (!estado) return;
  sinHuellaDice = dice;
  const motivo = lp.texto(dice);
  const texto = document.createElement("span");
  texto.id = "seal-status-motivo";
  texto.textContent = motivo;
  estado.style.display = "block";
  estado.className = "txstatus";
  estado.replaceChildren(texto);
  sinHuellaDe = listaDeAhora();
  describirLaTeclaConLaLinea(btn, true);
  anunciarEnLaPagina(motivo);
  // Durante el sello la tecla estuvo apagada y el foco se cayó. Si la persona ya lo puso en otro lado, queda ahí.
  if (elFocoQuedoSuelto(btn)) btn.focus({ preventScroll: true });
}

function soltarLineaSinHuella(): void {
  if (sinHuellaDe === null) return;
  sinHuellaDe = null;
  const btn = document.getElementById("btn-freeze");
  if (btn) describirLaTeclaConLaLinea(btn, false);
  const estado = document.getElementById("seal-status");
  if (!estado?.querySelector("#seal-status-motivo")) return;
  estado.textContent = "";
  estado.style.display = "none";
}

/** El motivo de la línea de la llave perdida que está a la vista arriba de la tecla (#608), o null sin ella. */
let lineaDePerdida: string | null = null;

/**
 * Saca la línea de la llave perdida: de lo que describe la tecla y, si todavía dice eso (otro sello no la reemplazó), de la vista. La
 * llama la pintada del botón cuando este aparato vuelve a tener su cuenta, se haya preparado por donde sea, y cada botón de la línea.
 */
function soltarLineaDePerdida(): void {
  const motivo = lineaDePerdida;
  lineaDePerdida = null;
  const btn = document.getElementById("btn-freeze");
  if (btn) describirLaTeclaConLaLinea(btn, false);
  const estado = document.getElementById("seal-status");
  if (!estado || motivo === null || estado.firstChild?.textContent !== motivo) return;
  estado.textContent = "";
  estado.style.display = "none";
  hideTxStatus("seal-status");
}

/** Un botón secundario de la línea de arriba de la tecla. */
function botonDeLaLinea(texto: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "mini ghost";
  b.textContent = texto;
  return b;
}

/** Suma (o saca) el motivo de la línea de arriba de la tecla a lo que la describe, sin tocar lo demás que ya la describe. */
function describirLaTeclaConLaLinea(btn: HTMLElement, si: boolean): void {
  const ids = (btn.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((x) => x && x !== "seal-status-motivo");
  if (si) ids.push("seal-status-motivo");
  if (ids.length) btn.setAttribute("aria-describedby", ids.join(" "));
  else btn.removeAttribute("aria-describedby");
}

/** Lo que se tarda en escribir el anuncio: una región viva que cambia junto con otro cambio de la página se pierde. */
const PAUSA_DEL_ANUNCIO_MS = 150;
let relojDelAnuncio: ReturnType<typeof setTimeout> | undefined;

/**
 * Lo anuncia a un lector de pantalla en la región viva que la página ya tiene (`#cuenta-aviso`, en index.html), como `tecla.ts`: se
 * vacía y se escribe un instante después, que es lo que los lectores oyen.
 */
function anunciarEnLaPagina(texto: string): void {
  const vivo = document.getElementById("cuenta-aviso");
  if (!vivo) return;
  vivo.textContent = "";
  clearTimeout(relojDelAnuncio);
  relojDelAnuncio = setTimeout(() => {
    vivo.textContent = texto;
  }, PAUSA_DEL_ANUNCIO_MS);
}

/**
 * La parte de la llave en el panel de la cuenta (`account.ts`, detrás del literal de la bandera), solo si el módulo ya está. Si este
 * aparato sella con la llave, su parte (`panel`). Si no tiene una cuenta de la llave y a quien está adentro se le ofrece prepararlo
 * acá (`seOfreceEnTuCuenta`, #570), un botón que lo prepara, sin lista de por medio. Va después de la sección de la red y el saldo.
 */
export function llaveEnElPanel(cuerpo: HTMLElement): void {
  const lp = laLlave();
  if (!lp) return;
  if (!lp.cuentaDeEsteAparato()) {
    const datos = datosDeLaPagina();
    if (datos && cache.aparato && seOfreceEnTuCuenta(datosDelCamino(datos))) ofrecerEnElPanel(cuerpo, lp, cache.aparato);
    return;
  }
  const lugar = document.createElement("div");
  lugar.className = "ll-panel-lugar";
  ponerEnElPanel(cuerpo, lugar);
  const acciones = accionesSinLista(document.getElementById("btn-freeze"));
  lp.panel(lugar, { ...acciones, salidas: { cerrarSesion: acciones.salidas.cerrarSesion } }, { enElMomento: enElMomentoDelSorteo });
}

/** Pone `lugar` en el panel de la cuenta, después de la sección de la red y el saldo. */
function ponerEnElPanel(cuerpo: HTMLElement, lugar: HTMLElement): void {
  const primera = cuerpo.querySelector(".acct-sec");
  if (primera) primera.after(lugar);
  else cuerpo.prepend(lugar);
}

/**
 * Preparar este celular, en Tu cuenta (#570): abre la parte del aparato sin lista de por medio, y su último paso dice Listo en vez de
 * Sellar la lista. Si mientras tanto este aparato ya quedó preparado, el botón se va sin abrir nada.
 */
function ofrecerEnElPanel(cuerpo: HTMLElement, lp: LlaveDeLaPagina, aparato: Aparato): void {
  const seccion = document.createElement("section");
  seccion.className = "acct-sec ll-panel ll-panel-preparar";
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "mini solid ll-preparar";
  boton.textContent = lp.texto(aparato.tipo === "compu" ? "llP0BotonCompu" : "llP0BotonCelular");
  boton.addEventListener("click", () => {
    if (lp.cuentaDeEsteAparato()) {
      seccion.remove();
      return;
    }
    lp.abrirAparato({ ...accionesSinLista(boton), sinLista: true });
  });
  seccion.append(boton);
  ponerEnElPanel(cuerpo, seccion);
}
