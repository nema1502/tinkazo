/** Entrada de participar.html: carga la campaña y deja las pantallas en manos del estado del celular. */

import "./pagina";
import "./version-nueva";
import "./campana/campana.css";
import { cargaOpcional } from "./carga-opcional";
import { enNavegadorDeApp } from "./navegador";
import { getLang, initialLang, onLangChange, setLang, texto } from "./idioma";
import { leerEnlaceDeCampana } from "./campana/enlace";
import { campanasActivo } from "./campana/bandera";
import { pintarResultado, premioRecordadoEnIdioma } from "./campana/adentro";
import { leerAlmacenDePestana, montarCelular, type DepsDelCelular, type VistaDelCelular } from "./campana/celular";
import { cargarConUnReintento, depsConectadas, type BaseDelCelular } from "./campana/conectar";
import { leerMemoria, SIN_CUENTA } from "./campana/memoria";
import { clienteDeGoogleDelSitio } from "./campana/persona-bandera";
import { destinoDeRecibir } from "./campana/recibir";
import { paraSeguir, pintarAviso } from "./campana/piezas";
import { pintarEstadoDeCarga, type EstadoDeCarga } from "./campana/previa";
import { sesionDeGoogle } from "./campana/sesion";
import type { Campana } from "./campana/modelo";
import { servicioDeSala } from "./sala/cliente";
import { network } from "./stellar/config";
import { hasPollarKey, leerMarcaPollar } from "./stellar/pollar-config";
import { avisarError } from "./errores/aviso";

const raiz = document.querySelector<HTMLElement>(".cmp");
const estado = document.querySelector<HTMLElement>("#cmp-estado");
const parametros = new URLSearchParams(location.search);
const ejemplo = parametros.get("demo") === "campana";
/**
 * El modo vista: participar.html como celular de muestra dentro del marco de la página para armar campañas. Solo dentro de un
 * marco y con el parámetro: afuera de un marco la página sigue como siempre. Su código se baja recién acá, así quien escanea
 * el QR de un evento no baja nada de esto.
 */
const enVistaPrevia = parametros.get("vista") === "previa" && window.parent !== window;
setLang(initialLang());

let vista: VistaDelCelular | null = null;
/** Cuántas veces se montó la vista: la demostración se baja con import() y no debe pisar a una vista montada después. */
let montajes = 0;
/** Cómo se pinta el aviso que está a la vista: se vuelve a llamar al cambiar el idioma. */
let repintarAviso: (() => void) | null = null;

/** Lee el almacenamiento local sin impedir que la página abra si el navegador lo bloquea. */
export function leerMemoriaDeCampana(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

const base: BaseDelCelular = {
  tx: texto,
  idioma: getLang,
  enApp: enNavegadorDeApp(navigator.userAgent),
  ahora: () => Date.now(),
  cada: (f, ms) => {
    const temporizador = window.setInterval(f, ms);
    return () => window.clearInterval(temporizador);
  },
  visible: () => document.visibilityState === "visible",
  alVolver: (f) => {
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  },
  vibrar: (patron) => {
    try {
      // Sin un toque antes, el navegador no vibra y deja un aviso en la consola.
      if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(patron);
    } catch {
      /* La vibración es opcional y no puede frenar la pantalla. */
    }
  },
  movimientoReducido: () => typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
};

function pintarUltimoAviso(): void {
  if (!estado || !repintarAviso) return;
  estado.hidden = false;
  repintarAviso();
}

/** `reintentar` es lo que hace Probar de nuevo: lo llevan sin-red y mal. */
function mostrarCarga(tipo: EstadoDeCarga | "cargando", reintentar?: () => void, error?: unknown): void {
  repintarAviso = () => {
    if (!estado) return;
    if (tipo !== "cargando") {
      pintarEstadoDeCarga(estado, texto, tipo, reintentar);
      return;
    }
    pintarAviso(estado, texto("cpCargando"));
    estado.classList.add("cmp-cargando");
  };
  pintarUltimoAviso();
  // Lo inesperado se lee como falta de conexión y no siempre lo es: con el error, el código dice cuál fue.
  if (tipo !== "cargando") avisarError(error ? "CEL-01" : `cel-carga-${tipo}`, "", error);
}

/**
 * La sala ya no está (se borra a las 24 horas) pero este celular recuerda la campaña: quien ganó ve de nuevo Recibir mi
 * premio y quien no, el comprobante. Sin esto, la ganadora que vuelve al otro día vería que el QR no es del stand. En una
 * campaña de personas no hay cuenta con que recibir: quien ganó ve Ganaste, el premio que recuerda este celular y que hable con
 * quien organiza, como en el cierre de la página abierta. Vive en la entrada y no en el trozo de las pantallas de después: quien
 * vuelve con mala señal lo ve sin otra descarga, apenas la sala dice que ya no está.
 */
function mostrarSalaTerminada(sala: string, recibir: () => void): boolean {
  const recuerdo = leerMemoria(leerMemoriaDeCampana(), sala, Date.now());
  if (!recuerdo) return false;
  repintarAviso = () => {
    if (!estado) return;
    const comoSeEligio = paraSeguir(texto, recuerdo.comprobante);
    if (recuerdo.resultado !== "gano") pintarAviso(estado, texto("cpTermino"), comoSeEligio);
    else if (recuerdo.cuenta !== SIN_CUENTA) pintarAviso(estado, texto("cpTermino"), { texto: texto("cpRecibir"), alHacer: recibir });
    else {
      const apoyo = [texto("cpTerminoGanaste")];
      if (recuerdo.premio) apoyo.unshift(premioRecordadoEnIdioma(recuerdo, texto, getLang()));
      pintarResultado(estado, "cmp-estado cmp-termino", { titulo: texto("cpGanaste"), apoyo }, recuerdo.comprobante ? comoSeEligio : null);
    }
  };
  pintarUltimoAviso();
  return true;
}

function montarVista(campana: Campana, esEjemplo: boolean, enlace: { sala: string; clave: string; pase: string | null } | null): void {
  if (!raiz) return;
  repintarAviso = null;
  vista?.desmontar();
  const montaje = ++montajes;
  const ejemploVisible = document.querySelector<HTMLElement>("#cmp-ejemplo");
  if (ejemploVisible) ejemploVisible.hidden = !esEjemplo;
  if (esEjemplo || !enlace) {
    // La demostración se baja recién acá: quien escanea el QR de un evento de verdad no baja nada de esto.
    void import("./campana/demostracion").then((m) => {
      if (montaje === montajes) vista = montarCelular(raiz, m.depsDeDemostracion(base, campana, parametros.get("estado")));
    });
    return;
  }
  // Una campaña de personas se anota sin billetera: lo suyo se baja solo para ella, y las demás no cambian en nada.
  if (campana.identidad === "persona") {
    void montarDePersona(campana, enlace, montaje);
    return;
  }
  // Recién acá, con la campaña cargada, se arma lo que habla con la sala y con Google.
  const deApp = base.enApp;
  const hayGoogle = hasPollarKey(network.name);
  // El módulo de Google baja ahora, en paralelo con la primera consulta: así la ventana sale del toque sin esperas.
  if (hayGoogle && !deApp) void cargaOpcional(import("./stellar/wallet-pollar").then((m) => m.precargarSdk()));
  const memoria = leerMemoriaDeCampana();
  /** Si este navegador guardó una entrada con el proveedor de cuentas: sin ella no hay sesión que retomar ni módulo que bajar. */
  const hayMarcaDelProveedor = (): boolean => {
    try {
      return memoria !== null && leerMarcaPollar(memoria, network.name) !== null;
    } catch {
      return false;
    }
  };
  const deps: DepsDelCelular = depsConectadas({
    base: { ...base, enApp: hayGoogle && deApp },
    campana,
    servicio: servicioDeSala(),
    sala: enlace.sala,
    clave: enlace.clave,
    pase: enlace.pase,
    google: sesionDeGoogle({
      local: memoria,
      pestana: leerAlmacenDePestana(),
      ahora: () => Date.now(),
      hayMarca: hayMarcaDelProveedor,
      // Si la pestaña se recarga o se va antes de que Google abra su ventana, la marca de la ventana se suelta.
      alIrse: (soltar) => {
        window.addEventListener("pagehide", soltar);
        return () => window.removeEventListener("pagehide", soltar);
      },
    }),
    memoria,
    red: network.name,
    enLinea: () => navigator.onLine !== false,
    ir: (direccion) => location.assign(direccion),
    enlace: () => location.href,
    origen: () => location.origin,
    ...(typeof navigator.share === "function" ? { compartir: (enlace: string) => navigator.share({ url: enlace }) } : {}),
    ...(typeof navigator.locks?.request === "function"
      ? { bloquear: <T>(nombre: string, trabajo: () => Promise<T>): Promise<T> => navigator.locks.request(nombre, trabajo) }
      : {}),
  });
  vista = montarCelular(raiz, deps);
}

/**
 * Monta el celular de una campaña de personas: la persona entra con el botón de Google del sitio y la sala la anota sin
 * billetera. Hace falta que el sitio se haya construido con esa entrada (`persona-bandera.ts`): si no, la página lo dice y no
 * abre nada. Lo de Google se baja solo acá, y el guion de Google recién cuando la pantalla necesita el botón.
 */
async function montarDePersona(
  campana: Campana,
  enlace: { sala: string; clave: string; pase: string | null },
  montaje: number,
): Promise<void> {
  const clienteId = clienteDeGoogleDelSitio();
  if (clienteId === null) {
    mostrarCarga("persona-apagada");
    return;
  }
  // Lo de personas (su conexión, el botón de Google y el aislamiento de su guion) baja todo junto, solo para ella.
  let persona: typeof import("./campana/conectar-persona");
  try {
    persona = await import("./campana/conectar-persona");
  } catch (e) {
    mostrarCarga("sin-red", () => void cargar(), e);
    return;
  }
  if (!raiz || montaje !== montajes) return;
  vista = montarCelular(raiz, persona.depsDePersonaEnElNavegador({ base, campana, enlace, clienteId, memoria: leerMemoriaDeCampana(), red: network.name }));
}

/** El modo vista: baja la vista, la deja escuchando y muestra Cargando hasta que llegue la primera campaña. */
async function entrarEnVistaPrevia(contenedor: HTMLElement): Promise<void> {
  mostrarCarga("cargando");
  const m = await import("./campana/vista-previa");
  m.montarVistaEnLaPagina({
    raiz: contenedor,
    base,
    cambiarIdioma: setLang,
    alCambiarIdioma: onLangChange,
    red: network.name,
    // Con la primera vista montada el aviso de carga no se vuelve a pintar al cambiar el idioma.
    alMontar: () => {
      repintarAviso = null;
    },
  });
}

async function cargar(): Promise<void> {
  if (!raiz || !estado) return;
  if (enVistaPrevia) {
    await entrarEnVistaPrevia(raiz);
    return;
  }
  // Primero la bandera y la demostración: con las campañas apagadas, nada de lo de la sala ni de Google corre.
  if (!campanasActivo() && !ejemplo) {
    mostrarCarga("cerrada");
    return;
  }
  if (ejemplo) {
    const m = await import("./campana/ejemplo");
    montarVista(m.campanaDeEjemplo(Date.now()), true, null);
    return;
  }
  const enlace = leerEnlaceDeCampana(location.search, location.hash);
  if (!enlace?.sala || !enlace.clave) {
    mostrarCarga("no-esta");
    return;
  }
  const { sala, clave, pase } = enlace;
  mostrarCarga("cargando");
  const resultado = await cargarConUnReintento(fetch, servicioDeSala(), sala, enlace.evento);
  if (!resultado.ok) {
    if (resultado.estado === "no-esta"
      && mostrarSalaTerminada(sala, () => location.assign(destinoDeRecibir(network.name)))) return;
    // Lo que la sala guarda y no sirve acá (otra red, otro evento, una campaña que no se lee) no cambia pidiéndolo de nuevo, pero
    // una versión vieja de esta página guardada en el navegador sí se arregla recargando: Probar de nuevo recarga la página entera
    // una vez, y si sigue igual dice a quién avisar (`recarga.ts`).
    mostrarCarga(
      resultado.estado,
      resultado.fijo ? () => void import("./campana/recarga").then((m) => m.probarOtraVez(sala, () => void cargar()), () => location.reload()) : () => void cargar(),
    );
    return;
  }
  // Una campaña de la otra red no llega acá: la lectura de la campaña ya la rechaza como mal (`leerCampana`).
  montarVista(resultado.campana, false, { sala, clave, pase });
}

onLangChange(() => {
  vista?.pintar();
  pintarUltimoAviso();
});

// Si algo inesperado corta la carga, la pantalla no se queda esperando para siempre: lo dice y deja probar de nuevo.
const cargarConRed = (): void => void cargar().catch((e: unknown) => mostrarCarga("sin-red", cargarConRed, e));
cargarConRed();
