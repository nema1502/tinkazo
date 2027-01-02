/**
 * La página para armar una campaña: seis pasos con botones, la vista en vivo del celular de la gente y la descarga. Todo sale
 * del formulario (`estado.ts`) y de sus acciones: este archivo solo dibuja y reparte lo que pasa. Nada se firma ni se guarda
 * en un servidor: lo cargado vive en este navegador, y la activación es de Tinkazo.
 */

import { equiposActivo } from "../../equipos/bandera";
import type { Lang } from "../../idioma";
import { network } from "../../stellar/config";
import type { ValidacionDeCampana } from "../../sala/validar-campana";
import { eventoDeLaCampana, type CobroDelEvento, type EventoDeLaCampana } from "../cobro-evento";
import { fechaTexto, horaTexto, premiosTexto, textoDelPremio } from "../formato";
import type { Bilingue, ColorDeCampana, TipoDePaso } from "../modelo";
import { direccionDeEquipos, direccionDelPanel } from "../direccion-del-panel";
import { sustituir } from "../sustituir";
import type { DatosDeLaFotoDeCampana } from "../foto-de-campana";
import { PANTALLAS, VISTA_LISTA, VISTA_PREVIA, type MensajeDeVista, type PantallaDeVista } from "../vista-protocolo";
import {
  armarCampana,
  cambioUnaActivada,
  campanaParaLaVista,
  faltaDeTamano,
  faltaDeTamanoParaActivar,
  faltas,
  faltasDelPaso,
  formularioDesdeTexto,
  lecturaDelPedido,
  pasoDelFallo,
  sigueIgualQueElFirmado,
  type Falta,
} from "./armar";
import { basesAutomaticas, basesFinales, llevaLaEntregaDeAntes, type DatosDeLasBases } from "./bases";
import { caraDelCreador } from "./cara";
import { UNIDADES_POR_DOLAR } from "./constantes";
import { DIAS_PARA_DEVOLVER } from "../reglas-de-activar";
import { costoDeLaCampana, type ComisionDeLaCampana, type CostoDeLaCampana } from "./costo";
import {
  CLAVE_DE_GUARDADO,
  COLORES_EN_ORDEN,
  MAXIMO_DE_GANAN,
  MAXIMO_DEL_LUGAR,
  MAXIMO_DEL_NOMBRE,
  MAXIMO_DEL_PEDIDO,
  MAXIMO_DEL_PREMIO_EN_MANO,
  MONTOS,
  OTRO_MONTO,
  formularioDeDemostracion,
  formularioInicial,
  leerGuardado,
  reducir,
  type Accion,
  type FormularioDeCampana,
  type HorasDelDia,
  type LogoDelFormulario,
  type NumeroDePaso,
  type TipoDeLogo,
} from "./estado";
import type { ArmadorDeEmpresa, PiezasDelPanel } from "./de-empresa";
import { fechaYHoraDe, hoyEn, hoyNoAlcanza, instantesDe, nombreCortoDeZona, sumarDias, type InstantesDelEvento } from "./horas";
import { blobDeLogo, logoConPlaca, logoEsClaro, type LogoAchicado } from "./logo";
import { guardarElSuelto, leerElSuelto } from "./logo-suelto";
import {
  GANAN_MAXIMO_CON_ENVIO,
  modoDelFormulario,
  pedidoDeModo,
  type ModoDelArmado,
  type PasarDeModo,
  type PedidoDeModo,
} from "./modo";
import { TIPOS_EN_ORDEN, TOPE_DE_PEDIDOS } from "./redes";
import { textosDeLaTarjeta } from "./tarjeta";
import { avisarError } from "../../errores/aviso";
import { escribinos } from "../../escribinos";
import { cargaOpcional } from "../../carga-opcional";
import type { ParaCompartir } from "../../ui/pantalla-compartir";
import type { MarcaDelCreador } from "../../marca-de-empresa/en-el-creador";
import { crearAtrasCierra, type AtrasCierra } from "../../ui/atras-cierra";
import { entraEnUnaCampana, type Marca } from "../../marca-de-empresa/marca";
import { avanceDe, esAparte, estacionDe, pasoDe, type Estacion, type EstadoDelCamino, type LoQueCuesta } from "../../marca-de-empresa/camino";

/** Lo que la página necesita de afuera: todo se inyecta para probarla sin navegador de verdad. */
export interface DepsDelCreador {
  /** El texto de una clave en el idioma de la página. */
  tx: (clave: string) => string;
  /** El texto de una clave en un idioma (las bases salen en los dos). */
  dic: (idioma: Lang, clave: string) => string;
  idioma: () => Lang;
  ahora: () => number;
  zona: string;
  /** Donde se guarda lo cargado, o null si el navegador no deja. */
  almacen: Storage | null;
  demo: boolean;
  sufijo: () => string;
  achicar: (archivo: Blob, o: { blanco: boolean; oscuro?: boolean }) => Promise<LogoAchicado | null>;
  /** Si un logo es claro y va sobre la placa oscura en la tarjeta chica (por defecto, la lectura de `./logo`). */
  logoClaro?: (logo: { tipo: TipoDeLogo; datos: string }) => Promise<boolean>;
  /**
   * Tu marca (`marca-de-empresa/en-el-creador.ts`): con qué empieza una campaña nueva, el editor del logo y la ventana de la marca. Sin
   * esto, el logo se achica solo y la campaña empieza en blanco.
   */
  marca?: MarcaDelCreador;
  /**
   * El camino de cuatro paradas (`marca-de-empresa/mapa.ts`): arriba va su tira en lugar de los seis pasos, de Cuándo y dónde se pasa al
   * código, y Tus redes y Las bases se abren desde ahí. Sin esto, los seis pasos de siempre.
   */
  camino?: CaminoDelCreador;
  /** Si ya trae su placa de noche puesta (por defecto, la lectura de `./logo`). */
  logoConPlaca?: (logo: { tipo: TipoDeLogo; datos: string }) => Promise<boolean>;
  leerArchivo: (archivo: Blob) => Promise<string>;
  validar: (texto: string, ahora: number) => Promise<ValidacionDeCampana>;
  descargar: (nombre: string, texto: string) => void;
  /** Compartir un archivo con la hoja del sistema, si el navegador sabe hacerlo. */
  compartir: { puede: (archivo: File) => boolean; enviar: (archivo: File) => Promise<boolean> } | null;
  /**
   * La foto para anunciar la campaña antes del evento (`../foto-de-campana.ts`): `dibujar` la arma, cuadrada para el chat o vertical
   * para historias (null si el navegador no puede), y `abrir` muestra la pantalla de compartir, la misma del resultado de un sorteo.
   * Con `alAbrir: "mandar"` la pantalla hace sola lo del botón: comparte la cuadrada en el celular, o la baja en la compu.
   * `precargar` trae la pantalla antes del toque, así la hoja del celular sale enseguida, que el navegador lo exige. Sin esto, el
   * último paso no ofrece la foto.
   */
  foto?: {
    dibujar: (datos: DatosDeLaFotoDeCampana, forma: "cuadrada" | "vertical") => Promise<Blob | null>;
    abrir: (c: { titulo: string; alAbrir?: "mandar" } & ParaCompartir) => Promise<void>;
    precargar?: () => void;
  };
  costo: (idioma: Lang) => string | null;
  /**
   * Activar la campaña con la cuenta de Google de quien organiza: guarda el borrador (solo el JSON, nada personal) y lleva al
   * panel que cobra, activa y abre la inscripción. `false` si no se pudo guardar. Sin esto, solo se baja la campaña.
   */
  activar?: (texto: string) => boolean;
  /**
   * Si la sala de afuera tiene Tus campañas: los enlaces a Tus campañas aparecen recién cuando contesta que sí. Sin esta función
   * (las pruebas de siempre) están desde el principio. Una sala que todavía no la tiene los deja sin mostrar.
   */
  tusDisponible?: () => Promise<boolean | null>;
  /**
   * La consulta de la dirección de esta página (`location.search`): el enlace a Tus campañas lleva su idioma y su tema, como
   * Activar mi campaña. Sin esto, la dirección de siempre.
   */
  consulta?: string;
  /** El origen con que se habla con la vista. */
  origen: string;
  /** El tema forzado por la dirección de la página, para que la vista lo repita. */
  tema: string | null;
  /**
   * Solo con el interruptor de anotarse sin billetera y `?identidad=persona` en la dirección: la campaña se arma con
   * `"identidad": "persona"` y el premio escrito. Sin esto y sin `modo` el archivo es el de siempre, sin el campo.
   */
  identidad?: "persona";
  /**
   * Qué campaña arma la página, según los interruptores del sitio y la dirección (`pedidoDeModo`): de cuentas, de personas con el
   * premio en mano o de personas con el premio en dólares. Sin esto el pedido sale de `identidad`, como siempre: cuentas, o
   * premio en mano si se pidió.
   */
  modo?: PedidoDeModo;
  /**
   * Lo que cuesta mandar un premio, en dólares digitales, o null si el sitio no lo cobra. Solo cuenta en una campaña de personas
   * con el premio en dólares, donde quien organiza le manda el premio a cada persona que gana: el resumen suma un envío por premio.
   */
  envio?: number | null;
  /**
   * Lo que cuesta organizar un sorteo (`comisionDelArmado`), el mismo precio que cobra el panel. Sin esto, el resumen no tiene renglón
   * del servicio ni del total.
   */
  comision?: ComisionDeLaCampana | null;
  /**
   * El cobro del evento del sitio (`eventoDelBuild`). Con él, una campaña de personas ve el total desde
   * que elige los premios, lleva su máximo de gente y se activa desde acá, también con el premio en mano. Sin esto, o en
   * null, la página es la de siempre.
   */
  evento?: CobroDelEvento | null;
  /**
   * Las dos direcciones de esta página para pasar al modo de premio en mano y volver al de siempre. Solo con el cobro del premio
   * en mano prendido. Sin esto no hay enlaces.
   */
  pasarDeModo?: PasarDeModo;
  /** La empresa que organiza con su cuenta de Tinkazo (`de-empresa.ts`): el premio, el día y la hora en un toque. Sin esto, los de siempre. */
  empresa?: { crear: (p: PiezasDelPanel) => ArmadorDeEmpresa; comienzo: HorasDelDia };
  /** Agenda un envío al próximo cuadro: varios cambios en el mismo cuadro salen en un solo mensaje. */
  cuadro: (f: () => void) => void;
  /** Espera antes de guardar: devuelve cómo cancelar. */
  esperar: (f: () => void, ms: number) => () => void;
  /** Mide la caja del marco y avisa la escala cada vez que cambia. Devuelve cómo dejar de medir. */
  escala: (caja: HTMLElement, alCambiar: (escala: number) => void) => () => void;
}

/** Lo que el camino pone adentro del creador: lo que se ve arriba y lo que se dice en cada parada. */
export interface CaminoDelCreador {
  /** La tira de arriba, con la llama en la parada de ahora. */
  tira: (estado: EstadoDelCamino, ahora: Estacion, ir: (e: Estacion) => void) => HTMLElement;
  /** El título de la última parada, los nombres de sus botones y el de la barra. */
  dice: (que: "titulo-codigo" | "titulo-cuando" | "sacar-codigo" | "listo" | "pedir" | "bases") => string;
  /** Qué pasa después de esta parada, en una frase, con lo que se paga. `dia` va vacío si abre hoy. `gratis`: acá no se paga nada. */
  despues: (e: Estacion, c: { cuesta: LoQueCuesta | null; enMano: boolean; abre: string; dia: string; gratis?: true }) => string;
  /** Se abrió o se cerró Pedir que te sigan o Leer las bases: el Atrás del teléfono vuelve de ahí a la última parada. */
  aparte?: (abierto: boolean) => void;
  /** El logo cambió sin que nadie lo toque: terminó de achicarse, o de ponerse sobre su placa. */
  cambioElLogo?: () => void;
}

export interface Creador {
  /** Cómo va el camino, con lo ya elegido escrito en el idioma de la página. */
  camino: () => EstadoDelCamino;
  /** Entra a una parada. */
  irA: (e: Estacion) => void;
  /** Un logo como se va a ver en la campaña: uno claro, sobre su placa de noche. */
  vestirElLogo: (logo: LogoDelFormulario) => Promise<LogoDelFormulario>;
  /** El logo de verdad detrás de uno que se vistió: el que abre el editor. */
  suelto: (logo: LogoDelFormulario | null) => LogoDelFormulario | null;
  /**
   * Pone el nombre y el logo que se probaron en el mapa, y Tu marca los toma como si se escribieran acá. `soloAca`: se cerró la prueba sin seguir, y solo completa lo que
   * la campaña todavía no tenía. Lo que ya estaba no se toca, y Tu marca tampoco.
   */
  ponerMarca: (nombre: string, logo: LogoDelFormulario | null, soloAca?: boolean) => void;
  /** Empieza otra campaña, con la marca puesta, si lo cargado es lo de la que ya se abrió (`evento`). Una nueva a medio armar sigue. */
  empezarOtra: (evento: string) => void;
  /** Dibuja todo de nuevo (por ejemplo al cambiar el idioma). */
  pintar: () => void;
  /** El formulario de ahora, para las pruebas. */
  formulario: () => FormularioDeCampana;
  /** Abre Tu marca, si la página la tiene. */
  tuMarca: () => void;
  desmontar: () => void;
}

/** El celular de la vista mide 390 por 844 y se escala para caber en la caja del marco. */
export const ANCHO_DEL_CELULAR = 390;
export const ALTO_DEL_CELULAR = 844;
export const ESCALA_MAXIMA = 1.25;

/** La escala con que el celular de 390 por 844 cabe en una caja. */
export function escalaDelCelular(ancho: number, alto: number): number {
  if (!(ancho > 0) || !(alto > 0)) return 1;
  return Math.min(ancho / ANCHO_DEL_CELULAR, alto / ALTO_DEL_CELULAR, ESCALA_MAXIMA);
}

/** Desde este ancho de ventana la vista va al lado del formulario y las pestañas en columna al costado del celular. */
export const CONSULTA_DE_LAPTOP = "(min-width: 900px)";
/** Lo que el marco suma al celular: el borde de 6 px de cada lado, y la sombra de 6 px que cae abajo y a la derecha. */
export const BORDE_DEL_MARCO = 12;
export const SOMBRA_DEL_MARCO = 6;

/**
 * La escala del celular dentro de la caja de la laptop. Del alto de la caja se descuentan el borde del marco y su sombra, y
 * del 40 % del ancho de la ventana, la columna de pestañas y el borde: así el celular entra entero sin tocar el borde de la ventana.
 */
export function escalaDeLaCaja(anchoDeVentana: number, altoDeLaCaja: number, anchoDePestanas: number): number {
  const ancho = anchoDeVentana * 0.4 - anchoDePestanas - BORDE_DEL_MARCO;
  const alto = altoDeLaCaja - BORDE_DEL_MARCO - SOMBRA_DEL_MARCO;
  return escalaDelCelular(ancho, alto);
}

/** Qué pestaña de la vista acompaña a cada paso, y si el plegado de reglas se muestra abierto. */
export function pestanaDelPaso(paso: NumeroDePaso): { pantalla: PantallaDeVista; reglasAbiertas: boolean } {
  if (paso === 4) return { pantalla: "hola", reglasAbiertas: false };
  return { pantalla: "previa", reglasAbiertas: paso === 5 };
}

export type IdDeAccionFinal = "descargar" | "compartir" | "mandar" | "correo" | "activar";
export interface AccionFinal {
  id: IdDeAccionFinal;
  principal: boolean;
}

/**
 * Los botones del último paso, en orden, con uno solo principal. Con la activación a la vista, el principal es activar. Sin ella es
 * mandarla, que es lo que dice el título: con la hoja de compartir, y donde no la hay, por correo con la campaña ya bajada para
 * adjuntarla. Bajarla queda como alternativa, y después de bajarla se suma la dirección a la vista.
 */
export function accionesDelFinal(c: { compartir: boolean; activar: boolean; descargada: boolean }): AccionFinal[] {
  if (c.activar) return [{ id: "activar", principal: true }, { id: "descargar", principal: false }];
  const mandarla: AccionFinal[] = [{ id: c.compartir ? "compartir" : "mandar", principal: true }, { id: "descargar", principal: false }];
  return c.descargada ? [...mandarla, { id: "correo", principal: false }] : mandarla;
}

const CLAVE_DE_PASO = ["ccPaso1", "ccPaso2", "ccPaso3", "ccPaso4", "ccPaso5", "ccPaso6"] as const;
/** Con la activación a la vista, el último paso no dice Mandala a Tinkazo: dice Activá tu campaña. */
const CLAVE_DEL_ULTIMO_PASO_CON_ACTIVAR = "ccPaso6Activar";
const CLAVE_DE_COLOR: Record<ColorDeCampana, string> = {
  rojo: "ccColorRojo",
  naranja: "ccColorNaranja",
  amarillo: "ccColorAmarillo",
  verde: "ccColorVerde",
  azul: "ccColorAzul",
  morado: "ccColorMorado",
};
const CLAVE_DE_RED: Record<TipoDePaso, string> = {
  instagram: "ccRedInstagram",
  tiktok: "ccRedTiktok",
  x: "ccRedX",
  youtube: "ccRedYoutube",
  facebook: "ccRedFacebook",
  whatsapp: "ccRedWhatsapp",
  enlace: "ccRedEnlace",
  texto: "ccRedTexto",
};
const CLAVE_DE_PESTANA: Record<PantallaDeVista, string> = {
  previa: "ccTabEscanear",
  hola: "ccTabPedidos",
  adentro: "ccTabAnotada",
  ganaste: "ccTabGano",
};
const CORREO_DE_CONTACTO = "hola@tinkazo.app";
/** El panel de quien organiza en el modo oficial, donde está Tus campañas: la misma dirección a la que lleva Activar mi campaña. */
export const DIRECCION_DE_TUS_CAMPANAS = "/?campana&red=oficial";
const MS_DE_ESPERA_PARA_GUARDAR = 300;
const FONDO_CLARO = "#ffffff";
const FONDO_OSCURO = "#1b1530";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase = "", texto = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto) e.textContent = texto;
  return e;
}

/** El formulario guardado en este navegador, o null: todo con try, porque el almacenamiento puede no estar. */
function leerDelAlmacen(almacen: Storage | null): FormularioDeCampana | null {
  try {
    return leerGuardado(almacen?.getItem(CLAVE_DE_GUARDADO) ?? null);
  } catch {
    return null;
  }
}

export function montarCreador(raiz: HTMLElement, deps: DepsDelCreador): Creador {
  const { tx } = deps;
  const fmt = (clave: string, valores: Record<string, string> = {}): string => sustituir(tx(clave), valores);
  const manana = (): string => sumarDias(hoyEn(deps.ahora(), deps.zona), 1);
  /** Lo que se pidió armar: lo que dice `modo` y, sin él, lo de siempre (cuentas, o premio en mano con la identidad de personas). */
  const pedido: PedidoDeModo = deps.modo ?? pedidoDeModo({ sinBilletera: true, conGoogle: false, identidad: deps.identidad ?? null });
  /** El modo de un formulario: el archivo abierto manda, y sin archivo vale lo pedido. */
  const modoDe = (g: FormularioDeCampana): ModoDelArmado => modoDelFormulario(g, pedido, deps.demo);
  /** Una campaña de personas con el premio en dólares: la gente se anota con Google y quien organiza manda cada premio. */
  const conDolares = (g: FormularioDeCampana): boolean => modoDe(g) === "personas-dolares";
  /** El tope de personas que ganan en el modo que se arma: 8 con dólares (cada premio se manda) y 10 en los demás. */
  const maximoDeGanan = (g: FormularioDeCampana): number => (conDolares(g) ? GANAN_MAXIMO_CON_ENVIO : MAXIMO_DE_GANAN);
  /** Si un borrador sin archivo abierto se ajusta al tope de dólares al entrar al modo. */
  const bajoDeGanan = (g: FormularioDeCampana): boolean => conDolares(g) && !g.conservado && g.ganan > GANAN_MAXIMO_CON_ENVIO;
  /** Lo que paga cada sorteo y hasta cuántas personas, o null si el sitio no lo cobra. */
  const cobroDelEvento: CobroDelEvento | null = deps.evento ?? null;
  /** Si lo que se arma paga: una campaña de personas, con el premio en mano o en dólares. */
  const pagaEvento = (g: FormularioDeCampana): boolean => cobroDelEvento !== null && !deps.demo && modoDe(g) !== "cuentas";
  /** El tamaño se pone solo en una campaña nueva y en un archivo sin firma. Uno firmado se puede bajar tal cual. */
  const llevaTamano = (g: FormularioDeCampana): boolean => pagaEvento(g) && (g.origen === null || g.origen.firma === null);
  /** Lo que paga lo que se arma, con la misma cuenta que el panel y la sala. */
  const cobraEvento = (g: FormularioDeCampana): EventoDeLaCampana => {
    const modo = modoDe(g);
    return eventoDeLaCampana(
      { ...(modo === "cuentas" ? {} : { identidad: "persona" as const }), enMano: modo === "personas-en-mano", aforo: g.aforo },
      cobroDelEvento,
    );
  };
  /** Un monto en dólares digitales: entero sin decimales, y con centavos siempre dos (1,50 y no 1,5). */
  const dinero = (valor: number): string => {
    const escrito = Number.isInteger(valor) ? String(valor) : valor.toFixed(2);
    return deps.idioma() === "es" ? escrito.replace(".", ",") : escrito;
  };
  /** Debajo de lo que se paga en total, cuánto es más o menos en la moneda de quien organiza. */
  const enSuMoneda = (donde: HTMLElement, valor: number): void => {
    const lugar = el("div", "ccp-moneda");
    donde.append(lugar);
    void cargaOpcional(import("../../precios/linea")).then((m) => m?.ponerEnTuMoneda(lugar, BigInt(Math.round(valor * Number(UNIDADES_POR_DOLAR)))));
  };
  /**
   * El modo de la campaña que se arma. Con el premio en mano, una campaña nueva escribe lo que se lleva cada persona en lugar de
   * montos. Un archivo abierto manda: uno de cuentas sigue siendo de cuentas aunque la dirección pida personas, y un borrador de
   * personas abierto sin pedirlas deja de serlo. La demostración queda como está. Hasta cuántas personas entran no se elige: es lo que se
   * vende, y se pone solo. Donde no se cobra y sin un archivo abierto el tamaño se saca, y en una campaña de cuentas se saca siempre.
   */
  const alModo = (g: FormularioDeCampana): FormularioDeCampana => {
    const h = alModoSinTamano(g);
    if (cobroDelEvento !== null && llevaTamano(h)) return h.aforo === cobroDelEvento.personas ? h : { ...h, aforo: cobroDelEvento.personas };
    if (h.aforo === undefined) return h;
    const abierto = h.conservado !== null || h.origen !== null;
    if (modoDe(h) !== "cuentas" && (pagaEvento(h) || abierto)) return h;
    const { aforo: _sacado, ...resto } = h;
    return resto;
  };
  function alModoSinTamano(g: FormularioDeCampana): FormularioDeCampana {
    if (deps.demo) return g;
    const modo = modoDe(g);
    // Un archivo de personas con montos y sin premio escrito también lo pide, salvo donde se arman campañas de personas con dólares.
    if (modo === "personas-en-mano") return g.premioEnMano !== undefined ? g : { ...g, premioEnMano: "" };
    // Con dólares cada premio se manda: una campaña nueva lleva como mucho 8. A un archivo abierto no se le baja nada.
    const acotado = bajoDeGanan(g) ? { ...g, ganan: GANAN_MAXIMO_CON_ENVIO } : g;
    if (acotado.premioEnMano === undefined) return acotado;
    const { premioEnMano: _quitado, ...resto } = acotado;
    return resto;
  };
  /** Una campaña con el nombre, el logo y el color de la marca guardada. Un logo que ya tenía es de ella y se queda. Las redes y las bases las suma cada paso. */
  const conMiMarca = (g: FormularioDeCampana): FormularioDeCampana => {
    const m = deps.marca?.leer();
    if (!m) return g;
    // Uno que pesa más de lo que acepta una campaña no se pone así: `traerMiLogo` lo achica.
    const logo = !g.logo && m.logo && entraEnUnaCampana(m.logo) ? { tipo: m.logo.t, datos: m.logo.b } : null;
    return { ...g, nombre: m.nombre.trim() || g.nombre, color: m.color ?? g.color, ...(logo ? { logo, blanco: false } : {}) };
  };
  const retomada = deps.demo ? null : leerDelAlmacen(deps.almacen);
  const inicial: FormularioDeCampana = deps.demo
    ? formularioDeDemostracion(manana(), deps.zona)
    : retomada ?? conMiMarca(formularioInicial(deps.zona, deps.sufijo()));
  let f: FormularioDeCampana = alModo(inicial);
  // Sin un día elegido todavía no hay horas de nadie que respetar.
  if (deps.empresa && f.fecha === "" && f.conservado === null && f.origen === null) f = { ...f, ...deps.empresa.comienzo };
  let pestanaManual: PantallaDeVista | null = null;
  let festejar = false;
  let faltaVisible: Falta | null = null;
  // Un borrador guardado con más personas que ganan que el tope se ajusta al entrar o al abrirlo: se dice, no se hace en
  // silencio. Es una marca y no el texto, que se arma al pintar en el idioma de ese momento, y dura hasta que la persona
  // cambie esa cantidad.
  let ajustoGanan = bajoDeGanan(inicial);
  let aviso = "";
  let descargada: string | null = null;
  let idiomaDeBases: Lang = deps.idioma();
  let confirmandoBorrar = false;
  let verOtroDia = false;
  let vistaAbierta = false;
  /** El Atrás del teléfono cierra la vista a pantalla completa y deja en el mismo paso. */
  let atrasDeLaVista: AtrasCierra | null = null;
  let preparandoLogo = false;
  let logoFallo = false;
  let logoOriginal: Blob | null = null;
  /** Cada vez que se elige un logo o se quita: prepararlo tarda, y vale lo último que se tocó. */
  let turnoDelLogo = 0;
  /**
   * De qué logo salió cada uno que se achicó o se puso sobre su placa de noche para verse en la campaña. Es el mismo logo: no cuenta como un
   * cambio, y al editor y a Tu marca va el de verdad.
   */
  const sueltos = new Map<string, LogoDelFormulario>();
  const suelto = <L extends LogoDelFormulario | null>(l: L): L | LogoDelFormulario => (l && sueltos.get(l.datos)) ?? l;
  const anotarSuelto = (puesto: string, de: LogoDelFormulario): void => {
    const verdadero = suelto(de);
    if (puesto !== verdadero.datos) sueltos.set(puesto, verdadero);
  };
  // Al volver otro día también: sin esto, el editor lo abría con la placa pegada y Tu marca no lo reconocía.
  const deAntes = retomada?.logo ? leerElSuelto(deps.almacen, retomada.logo) : null;
  if (retomada?.logo && deAntes) anotarSuelto(retomada.logo.datos, deAntes);
  /** Si el logo de la campaña es este de una marca, o todavía no tiene. */
  const esElDe = (datos: string | undefined): boolean => f.logo === null || f.logo.datos === datos || suelto(f.logo).datos === datos;
  /** Lo que se cambió de la marca en esta campaña y todavía no se guardó en Tu marca. */
  const tocado = new Set<"nombre" | "logo" | "color">();
  /** Lo que se pone ahora no se le devuelve a Tu marca: vino de ella, o es una prueba. */
  let sinDevolver = false;
  const cambiarSoloAca = (a: Accion, repintar = true): void => {
    sinDevolver = true;
    cambiar(a, repintar);
    sinDevolver = false;
  };
  let revisados = new Set<number>();
  let envioAgendado = false;
  let cancelarGuardado: (() => void) | null = null;
  let pendienteDeGuardar = false;
  let desmontado = false;
  /**
   * Las dos fotos ya pedidas, con los textos que las dibujaron: se empiezan a dibujar al llegar al último paso, y Compartir usa esas
   * mismas mientras nada cambie. Así la pantalla abre con las fotos puestas y la hoja del celular sale con el mismo toque.
   */
  const fotosPedidas = new Map<"cuadrada" | "vertical", { clave: string; png: Promise<Blob | null> }>();
  /** Si los enlaces a Tus campañas se muestran: desde el principio, o cuando la sala dice que tiene la función. */
  let tusHay = deps.tusDisponible === undefined;

  /**
   * Con el premio en mano no se cobra ni se activa desde acá si el sitio no lo cobra, o si es un archivo ya firmado sin su tamaño: se baja
   * y lo firma Tinkazo. Lo decide la campaña que se arma o se abre, y la dirección solo cuando no hay archivo abierto.
   */
  const sinCobro = (): boolean =>
    modoDe(f) === "personas-en-mano" && !(pagaEvento(f) && (llevaTamano(f) || cobraEvento(f).tipo === "evento"));
  /**
   * Se puede activar desde esta página: hay con qué guardar el borrador, no es la demostración (no guarda nada), hay cobro y no es
   * una campaña de cuentas. Una de cuentas (un archivo de cuentas abierto, o el armador sin las campañas con Google) tiene premios
   * en dólares y la sala ya no la activa sola: se baja como siempre, y la firma Tinkazo.
   */
  const puedeActivar = (): boolean => deps.activar !== undefined && !deps.demo && !sinCobro() && modoDe(f) !== "cuentas";
  const clavePaso = (n: NumeroDePaso): string => (n === 6 && puedeActivar() ? CLAVE_DEL_ULTIMO_PASO_CON_ACTIVAR : (CLAVE_DE_PASO[n - 1] ?? "ccPaso1"));

  /* --- lo que se calcula del formulario --- */

  /**
   * Los datos de las bases que se escriben solas. `personas` dice si son las de una campaña de personas con dólares: sale del modo
   * del formulario que se recibe, que al abrir un archivo todavía no pasó por `alModo`. Con `deAntes`, como se escribían antes.
   */
  const datosDeLasBases = (g: FormularioDeCampana, personas = conDolares(g), deAntes = false): DatosDeLasBases => ({
    marca: g.nombre.trim() || tx("ccMuestraMarca"),
    ganan: g.ganan,
    monto: g.monto ?? 40,
    sorteoMs: instantesDe(g)?.sorteoMs ?? deps.ahora() + 4 * 3_600_000,
    zona: g.zona,
    conRedes: g.pasos.length > 0,
    costo: { es: deps.costo("es"), en: deps.costo("en") },
    ...(g.premioEnMano !== undefined ? { premioEnMano: g.premioEnMano.trim() || tx("ccMuestraPremio") } : {}),
    ...(personas ? { personas: true as const, ...(deAntes ? { entregaDeAntes: true as const } : {}) } : {}),
    ...(g.aforo !== undefined ? { aforo: g.aforo } : {}),
  });
  const automaticasDe = (g: FormularioDeCampana, deAntes?: true): { es: string; en: string } => basesAutomaticas(datosDeLasBases(g, undefined, deAntes), deps.dic);
  /** El archivo de una campaña con estas bases. Una nueva lleva la identidad de personas en los dos modos de personas. Con un archivo abierto manda lo que traía. */
  const archivoCon = (g: FormularioDeCampana, bases: Bilingue): Record<string, unknown> =>
    armarCampana(g, { bases, ...(modoDelFormulario({ conservado: null }, pedido, deps.demo) !== "cuentas" ? { identidad: "persona" as const } : {}) });
  /**
   * Las bases de la campaña. Un archivo firmado con el renglón de la entrega de antes lo conserva solo mientras sea el que se firmó: con el
   * de hoy habría que activarlo otra vez. Si algo cambia hay que firmarlo de nuevo igual, y dice lo de hoy.
   */
  const basesDe = (g: FormularioDeCampana): Bilingue => {
    if (g.origen?.firma != null && llevaLaEntregaDeAntes(g.origen.texto)) {
      const { bases } = basesFinales(g.bases, automaticasDe(g, true));
      if (sigueIgualQueElFirmado(g, archivoCon(g, bases))) return bases;
    }
    return basesFinales(g.bases, automaticasDe(g)).bases;
  };
  /** Unas bases escritas a mano sobre las de antes, con los mismos datos: no se cambió nada, así que no se pide revisarlas. */
  const conLosMoldesDeHoy = (g: FormularioDeCampana): FormularioDeCampana => {
    const { moldeEs, moldeEn } = g.bases;
    if (moldeEs === null && moldeEn === null) return g;
    const [antes, hoy] = [automaticasDe(g, true), automaticasDe(g)];
    return { ...g, bases: { ...g.bases, moldeEs: moldeEs === antes.es ? hoy.es : moldeEs, moldeEn: moldeEn === antes.en ? hoy.en : moldeEn } };
  };
  f = conLosMoldesDeHoy(f);
  /**
   * Si, en una campaña de personas con dólares, las bases escritas a mano en algún idioma partieron de las que se escriben solas
   * para una campaña de cuentas con estos mismos datos. Le pasa a quien dejó a medias una campaña con las bases cambiadas y vuelve
   * cuando el armador ya arma de personas.
   */
  const basesSobreLasDeCuentas = (): boolean => {
    if (!conDolares(f)) return false;
    const deCuentas = basesAutomaticas(datosDeLasBases(f, false), deps.dic);
    return (f.bases.es !== null && f.bases.moldeEs === deCuentas.es) || (f.bases.en !== null && f.bases.moldeEn === deCuentas.en);
  };
  const faltasDe = (): Falta[] => faltas(f, deps.ahora(), automaticasDe(f), maximoDeGanan(f));
  const premios = (): bigint[] => Array.from({ length: f.ganan }, () => BigInt(f.monto ?? 40) * UNIDADES_POR_DOLAR);

  /* --- guardar lo cargado --- */

  function guardarYa(): void {
    cancelarGuardado?.();
    cancelarGuardado = null;
    if (!pendienteDeGuardar || deps.demo) return;
    pendienteDeGuardar = false;
    try {
      deps.almacen?.setItem(CLAVE_DE_GUARDADO, JSON.stringify(f));
    } catch {
      /* sin almacenamiento la página sigue: solo no recuerda */
    }
    guardarElSuelto(deps.almacen, f.logo, suelto(f.logo));
    guardarMiMarca();
  }

  /** Si la campaña es de quien la arma: la de un archivo abierto puede ser de otra empresa, y no toca la marca guardada. */
  const esPropia = (): boolean => f.origen === null && f.conservado === null;
  /**
   * El nombre y el color que se cambian en la campaña quedan también en Tu marca: es la misma empresa. Del logo va solo el primero de quien
   * todavía no tiene marca, con lo que se le corrija en esta campaña (`en-el-creador.ts`): otro puede ser el de un cliente, y quitarlo o
   * cambiarlo acá no toca los demás sorteos.
   */
  function guardarMiMarca(): void {
    if (tocado.size === 0) return;
    const nombre = f.nombre.trim();
    deps.marca?.guardar?.({
      ...(tocado.has("nombre") && nombre ? { nombre } : {}),
      ...(tocado.has("color") && f.color ? { color: f.color } : {}),
      ...(tocado.has("logo") && f.logo ? { logo: suelto(f.logo) } : {}),
    }, f.sufijo);
    tocado.clear();
  }

  function guardarPronto(): void {
    if (deps.demo) return;
    pendienteDeGuardar = true;
    cancelarGuardado?.();
    cancelarGuardado = deps.esperar(guardarYa, MS_DE_ESPERA_PARA_GUARDAR);
  }

  const alOcultar = (): void => {
    if (document.visibilityState === "hidden") guardarYa();
  };
  window.addEventListener("pagehide", guardarYa);
  document.addEventListener("visibilitychange", alOcultar);

  /* --- la vista en vivo --- */

  const iframe = el("iframe");
  iframe.id = "ccp-vista";
  iframe.title = tx("ccVistaTitulo");
  // Solo se repiten los dos temas que existen: lo demás de la dirección de esta página no pasa a la del marco.
  const temaDeLaVista = deps.tema === "light" || deps.tema === "dark" ? deps.tema : null;
  iframe.src = `/participar.html?vista=previa&lang=${deps.idioma()}${temaDeLaVista ? `&theme=${temaDeLaVista}` : ""}`;

  const pestanaActual = (): PantallaDeVista => pestanaManual ?? pestanaDelPaso(f.paso).pantalla;

  function construirMensaje(): MensajeDeVista {
    const bases = basesDe(f);
    const { campana, muestras } = campanaParaLaVista(f, {
      ahora: deps.ahora(),
      muestraMarca: tx("ccMuestraMarca"),
      muestraLugar: { es: deps.dic("es", "ccMuestraLugar"), en: deps.dic("en", "ccMuestraLugar") },
      muestraPremio: { es: deps.dic("es", "ccMuestraPremio"), en: deps.dic("en", "ccMuestraPremio") },
      bases,
      // Con dólares la vista es la de una campaña de personas: se entra con el botón de Google y quien gana ve su código.
      ...(conDolares(f) ? { identidad: "persona" as const } : {}),
    });
    const reglasAbiertas = pestanaManual === null && pestanaDelPaso(f.paso).reglasAbiertas;
    const mensaje: MensajeDeVista = {
      t: VISTA_PREVIA,
      campana,
      pantalla: pestanaActual(),
      idioma: deps.idioma(),
      muestras,
      festejar,
      reglasAbiertas,
    };
    festejar = false;
    return mensaje;
  }

  function enviarAVista(): void {
    if (desmontado) return;
    try {
      iframe.contentWindow?.postMessage(construirMensaje(), deps.origen);
    } catch {
      /* un marco que ya salió de la página no tiene a quién escribirle */
    }
  }

  function agendarEnvio(): void {
    if (envioAgendado) return;
    envioAgendado = true;
    deps.cuadro(() => {
      envioAgendado = false;
      enviarAVista();
    });
  }

  const alRecibir = (e: MessageEvent): void => {
    const datos: unknown = e.data;
    const dicho = typeof datos === "object" && datos !== null ? (datos as { t?: unknown }).t : null;
    if (e.source !== iframe.contentWindow || e.origin !== deps.origen || dicho !== VISTA_LISTA) return;
    enviarAVista();
  };
  window.addEventListener("message", alRecibir);

  /* --- las piezas fijas --- */

  raiz.replaceChildren();
  const columna = el("div", "ccp-col");
  const arriba = el("nav", "ccp-arriba");
  // La tarjeta chica del paso 1: muestra cómo queda la campaña mientras se escribe, en el celular. Es decorativa.
  const tarjeta = el("div", "ccp-tarjeta-chica");
  tarjeta.setAttribute("aria-hidden", "true");
  const seccion = el("section", "ccp-paso");
  const barra = el("div", "ccp-accion");
  columna.append(arriba, tarjeta, seccion, barra);
  const vista = el("aside", "ccp-vista");
  const barraDeVista = el("div", "ccp-vista-barra");
  const volver = el("button", "ccp-volver", "");
  volver.type = "button";
  const pestanas = el("div", "ccp-pestanas");
  const caja = el("div", "ccp-caja");
  const marco = el("div", "ccp-marco");
  // El marco es el panel de las pestañas: todo lo que muestran vive en el celular que contiene.
  marco.id = "ccp-panel";
  marco.setAttribute("role", "tabpanel");
  marco.append(iframe);
  caja.append(pestanas, marco);
  barraDeVista.append(volver);
  vista.append(barraDeVista, caja);
  const entradaDeArchivo = el("input");
  entradaDeArchivo.type = "file";
  entradaDeArchivo.accept = ".json,.txt,application/json,text/plain";
  entradaDeArchivo.hidden = true;
  entradaDeArchivo.id = "ccp-abrir-archivo";
  raiz.append(columna, vista, entradaDeArchivo);
  // La medida corre después de pintar todo: así la caja ya tiene las pestañas y su alto se descuenta del celular.
  let dejarDeMedir: () => void = () => undefined;
  const consultaDeLaptop = typeof window.matchMedia === "function" ? window.matchMedia(CONSULTA_DE_LAPTOP) : null;
  const enLaptop = (): boolean => consultaDeLaptop?.matches === true;

  /* --- ayudas de dibujo --- */

  function boton(texto: string, clase: string, alTocar: () => void, id = ""): HTMLButtonElement {
    const b = el("button", clase, texto);
    b.type = "button";
    if (id) b.id = id;
    b.addEventListener("click", alTocar);
    return b;
  }

  function contador(
    valor: number,
    alBajar: () => void,
    alSubir: () => void,
    ids: { menos: string; mas: string; numero: string },
    limites: { minimo: number; maximo: number },
  ): HTMLElement {
    const fila = el("div", "ccp-contador");
    const menos = boton("−", "ccp-paso-contador", alBajar, ids.menos);
    menos.setAttribute("aria-label", tx("ccMenos"));
    // En el borde, el botón que ya no mueve nada queda apagado.
    menos.disabled = valor <= limites.minimo;
    const numero = el("output", "ccp-numero", String(valor));
    numero.id = ids.numero;
    const mas = boton("+", "ccp-paso-contador", alSubir, ids.mas);
    mas.setAttribute("aria-label", tx("ccMasUno"));
    mas.disabled = valor >= limites.maximo;
    fila.append(menos, numero, mas);
    return fila;
  }

  function campo(rotulo: string, id: string, control: HTMLElement): HTMLElement {
    const bloque = el("div", "ccp-campo");
    const etiqueta = el("label", "ccp-rotulo", rotulo);
    etiqueta.htmlFor = id;
    bloque.append(etiqueta, control);
    return bloque;
  }

  function entrada(id: string, valor: string, maximo: number, alEscribir: (v: string) => void, tipo = "text"): HTMLInputElement {
    const i = el("input", "ccp-entrada");
    i.id = id;
    i.type = tipo;
    i.value = valor;
    if (maximo > 0) i.maxLength = maximo;
    i.addEventListener("input", () => alEscribir(i.value));
    return i;
  }

  /** Dibuja de nuevo conservando el control con el foco y el lugar del cursor. */
  function conservarFoco(dibujar: () => void): void {
    const activo = document.activeElement;
    const id = activo instanceof HTMLElement ? activo.id : "";
    const campoDeTexto = activo instanceof HTMLInputElement || activo instanceof HTMLTextAreaElement ? activo : null;
    const [desde, hasta] = [campoDeTexto?.selectionStart ?? null, campoDeTexto?.selectionEnd ?? null];
    dibujar();
    if (!id) return;
    const nuevo = document.getElementById(id);
    if (!(nuevo instanceof HTMLElement)) return;
    // Un contador que llegó al borde apaga su botón: el foco pasa al otro de la misma fila y no se pierde.
    const apagado = nuevo instanceof HTMLButtonElement && nuevo.disabled;
    (apagado ? (nuevo.parentElement?.querySelector<HTMLElement>("button:not([disabled])") ?? nuevo) : nuevo).focus();
    if (nuevo instanceof HTMLInputElement && desde !== null && hasta !== null && nuevo.type === "text") nuevo.setSelectionRange(desde, hasta);
  }

  /** El botón que abre la vista a pantalla completa en el celular. En la laptop la vista ya está al lado y no se muestra. */
  function botonVerVista(): HTMLButtonElement {
    return boton(tx("ccVerComoQueda"), "ccp-secundario ccp-ver-vista", () => {
      vistaAbierta = true;
      pintarVista();
      atrasDeLaVista ??= crearAtrasCierra("ccpVista", () => {
        cerrarVista();
        return false;
      });
      atrasDeLaVista.abrir();
      // La columna del botón se oculta: el foco pasa a la vista para que el teclado y el lector de pantalla no se pierdan.
      volver.focus();
    }, "ccp-ver-vista");
  }

  /** Lleva un aviso a la vista sin tapar lo de arriba: la barra de abajo se descuenta con scroll-padding en la hoja. */
  function llevarALaVista(aviso: HTMLElement): void {
    if (typeof aviso.scrollIntoView === "function") aviso.scrollIntoView({ block: "nearest" });
  }

  /** El campo de hora con el error que se muestra, o null: ese error se dice debajo de las horas y no en la barra. */
  function horaConError(): string | null {
    const donde = faltaVisible?.paso === 3 ? faltaVisible.donde : undefined;
    return donde === "ccp-abre" || donde === "ccp-cierra" || donde === "ccp-sorteo" ? donde : null;
  }

  /** Suma un pedido de esa red, lo lleva a la vista y deja el cursor en su campo para pegar el enlace. */
  function agregarRed(tipo: TipoDePaso): void {
    const suya = f.pasos.some((p) => p.tipo === tipo) ? undefined : deps.marca?.leer()?.redes.find((r) => r.tipo === tipo)?.url;
    cambiar({ t: "sumar-paso", tipo });
    // La red que ya está en Tu marca viene escrita.
    if (suya) cambiar({ t: "paso-url", indice: f.pasos.length - 1, valor: suya });
    const nuevo = document.getElementById(`ccp-pedido-${f.pasos.length - 1}`);
    if (!(nuevo instanceof HTMLElement)) return;
    nuevo.focus({ preventScroll: true });
    llevarALaVista(nuevo.closest("li") ?? nuevo);
  }

  /* --- el enlace a Tus campañas, solo si la sala tiene la función --- */

  /** Un botón o un enlace con su ícono de la familia de la herramienta (`iconos.css`). */
  function cuadro<E extends HTMLElement>(e: E, icono: string): E {
    e.dataset.ico = icono;
    return e;
  }

  function enlaceDeTusCampanas(clase: string, id: string): HTMLAnchorElement {
    const a = el("a", clase, tx("ccTusCampanas"));
    // El idioma y el tema de esta dirección viajan al panel, como al activar: sin ellos abría con los de la memoria y el sistema.
    a.href = direccionDelPanel(deps.consulta ?? "");
    a.id = id;
    return a;
  }

  /** La sala contestó que sí: los enlaces se suman sin dibujar de nuevo los pasos, que perdería el teclado de quien escribe. */
  function mostrarTusCampanas(): void {
    if (tusHay || desmontado) return;
    tusHay = true;
    pintarArriba();
    const yaTengo = raiz.querySelector("#ccp-ya-tengo");
    if (yaTengo && !raiz.querySelector("#ccp-tus")) yaTengo.after(cuadro(enlaceDeTusCampanas("ccp-cuadro ccp-tus", "ccp-tus"), "historial"));
  }

  /* --- el camino de cuatro paradas --- */

  /** Con su cuenta de Tinkazo y el premio en mano no se cobra: ni el precio, ni la devolución, ni pagar. Los dólares siguen como siempre. */
  const noPaga = (): { gratis?: true } => (f.premioEnMano !== undefined && deEmpresa() !== null ? { gratis: true } : {});

  /** Lo que pone la empresa con lo elegido hasta ahora, o null si acá no se cobra. Con dólares y sin el monto elegido, solo lo de organizar. */
  function costoDeAhora(): CostoDeLaCampana | null {
    if (sinCobro() || !deps.comision || noPaga().gratis) return null;
    const premios = f.premioEnMano === undefined && f.monto !== null ? { monto: f.monto, ganan: f.ganan } : null;
    // Con dólares cada premio se manda desde la cuenta de quien organiza, y eso también lo pone la empresa.
    return costoDeLaCampana({ premios, comision: deps.comision, ...(conDolares(f) && typeof deps.envio === "number" ? { porEnvio: deps.envio } : {}) });
  }

  /** Lo mismo, escrito para el camino de la empresa: el mismo total en el mapa, en cada parada y en la última. */
  function loQueCuesta(): LoQueCuesta | null {
    const costo = costoDeAhora();
    if (costo === null || costo.comision === null) return null;
    const servicio = dinero(costo.comision);
    if (f.premioEnMano !== undefined) return { servicio, total: servicio };
    if (f.monto === null) return { servicio, ...(conDolares(f) && typeof deps.envio === "number" ? { envio: dinero(deps.envio) } : {}) };
    return { servicio, total: dinero(costo.total) };
  }

  function camino(): EstadoDelCamino {
    const automaticas = automaticasDe(f);
    const avance = avanceDe((paso) => faltasDelPaso(f, paso, deps.ahora(), automaticas, maximoDeGanan(f)).length > 0);
    const t = instantesDe(f), idioma = deps.idioma();
    const dice: EstadoDelCamino["dice"] = {};
    if (avance.hechas.includes("marca")) dice.marca = f.nombre.trim();
    if (avance.hechas.includes("premio")) dice.premio = premioDeLaTarjeta().texto;
    if (avance.hechas.includes("cuando") && t) dice.cuando = `${fechaTexto(t.sorteoMs, f.zona, idioma)}, ${horaTexto(t.sorteoMs, f.zona, idioma)}`;
    return { ...avance, nombre: f.nombre.trim(), logo: f.logo, color: f.color, dice, cuesta: loQueCuesta(), ...noPaga() };
  }

  function irA(e: Estacion): void {
    cambiar({ t: "llegar", paso: pasoDe(e) });
    enfocarTitulo();
  }

  /* --- arriba: en qué paso está --- */

  function pintarArriba(): void {
    arriba.replaceChildren();
    if (deps.camino) {
      arriba.setAttribute("aria-label", deps.tx("ccTituloPagina"));
      arriba.append(deps.camino.tira(camino(), estacionDe(f.paso), irA), menuDeMas());
      return;
    }
    arriba.setAttribute("aria-label", fmt("ccPasoDe", { n: String(f.paso) }));
    const pasos = el("ol", "ccp-circulos");
    for (const n of [1, 2, 3, 4, 5, 6] as const) {
      const li = el("li", "ccp-circulo-item");
      const visitado = n <= f.visitado;
      const b = boton(String(n), "ccp-circulo", () => ir(n), `ccp-ir-${n}`);
      b.disabled = !visitado;
      b.setAttribute("aria-label", `${n}. ${tx(clavePaso(n))}`);
      if (n === f.paso) b.setAttribute("aria-current", "step");
      b.classList.toggle("ccp-actual", n === f.paso);
      li.append(b);
      pasos.append(li);
    }
    arriba.append(el("span", "ccp-paso-de", fmt("ccPasoDe", { n: String(f.paso) })), pasos, menuDeMas());
  }

  /** Lo que se usa poco: abrir una campaña, bajar lo que llevo, Tu marca, empezar de nuevo, Tus campañas, los Términos y cómo escribirnos. */
  function menuDeMas(): HTMLElement {
    const mas = el("details", "ccp-mas");
    const resumen = el("summary", "ccp-mas-boton");
    resumen.setAttribute("aria-label", tx("navMas"));
    resumen.title = tx("navMas");
    resumen.textContent = "⋯";
    mas.append(resumen);
    const lista = el("div", "ccp-mas-lista");
    lista.append(
      boton(tx("ccAbrir"), "ccp-enlace", () => entradaDeArchivo.click(), "ccp-abrir"),
      boton(tx("ccBajarLoQueLlevo"), "ccp-enlace", bajarLoQueLlevo, "ccp-bajar-borrador"),
    );
    if (deps.marca?.abrir) lista.append(boton(tx("ccTuMarca"), "ccp-enlace", tuMarca, "ccp-tu-marca"));
    const terminos = el("a", "ccp-enlace", tx("navTerminos"));
    terminos.href = "/terminos.html";
    terminos.id = "ccp-terminos";
    if (confirmandoBorrar) {
      const pregunta = el("div", "ccp-confirmar");
      pregunta.append(
        el("p", "ccp-linea", tx("ccEmpezarSeguro")),
        boton(tx("ccSiBorrar"), "ccp-enlace", empezarDeNuevo, "ccp-si-borrar"),
        boton(tx("ccCancelar"), "ccp-enlace", () => {
          confirmandoBorrar = false;
          pintarArriba();
        }),
      );
      lista.append(pregunta);
      mas.open = true;
    } else {
      lista.append(
        boton(tx("ccEmpezar"), "ccp-enlace", () => {
          confirmandoBorrar = true;
          pintarArriba();
        }, "ccp-empezar"),
      );
    }
    if (tusHay) lista.append(enlaceDeTusCampanas("ccp-enlace", "ccp-tus-mas"));
    // En el camino la última parada tiene una sola tecla: bajar el archivo, que casi nadie usa, queda acá.
    if (deps.camino && f.paso === 6 && puedeActivar()) lista.append(boton(tx("ccDescargar"), "ccp-enlace", () => void descargarCampana(), "ccp-descargar"));
    if (deps.camino && equiposActivo()) {
      const equipos = el("a", "ccp-enlace", tx("ccEquipos"));
      equipos.id = "btn-equipos";
      equipos.href = direccionDeEquipos(deps.consulta ?? "");
      lista.append(equipos);
    }
    lista.append(terminos, ...escribinos("ccp-enlace"));
    mas.append(lista);
    return mas;
  }

  /* --- los pasos --- */

  function paso1(): HTMLElement {
    const b = el("div", "ccp-cuerpo");
    b.append(
      campo(tx("ccNombre"), "ccp-nombre", entrada("ccp-nombre", f.nombre, MAXIMO_DEL_NOMBRE, (v) => cambiar({ t: "nombre", valor: v }, false))),
    );
    (b.querySelector("#ccp-nombre") as HTMLInputElement).autocomplete = "organization";
    const logo = el("div", "ccp-logo");
    const archivo = el("input");
    archivo.type = "file";
    // Con el editor se puede elegir también un PDF: ahí se dice cómo sacarle el logo.
    archivo.accept = deps.marca ? "image/*,.svg,.pdf" : "image/*";
    archivo.hidden = true;
    archivo.id = "ccp-logo-archivo";
    archivo.addEventListener("change", () => {
      const elegido = archivo.files?.[0];
      if (elegido) void editarLogo(elegido);
      archivo.value = "";
    });
    logo.append(archivo);
    if (f.logo) {
      const claro = el("div", "ccp-logo-fondo ccp-logo-claro");
      const oscuro = el("div", "ccp-logo-fondo ccp-logo-oscuro");
      claro.style.background = FONDO_CLARO;
      oscuro.style.background = FONDO_OSCURO;
      for (const fondo of [claro, oscuro]) {
        const imagen = el("img", "ccp-logo-miniatura");
        imagen.alt = fondo === claro ? f.nombre : "";
        imagen.src = ["data:", f.logo.tipo, ";base64,", f.logo.datos].join("");
        fondo.append(imagen);
      }
      const blanco = boton(tx("ccLogoBlanco"), "ccp-secundario", () => void ponerFondoBlanco(), "ccp-logo-blanco");
      blanco.setAttribute("aria-pressed", String(f.blanco));
      blanco.disabled = f.blanco && logoOriginal === null;
      logo.append(
        claro,
        oscuro,
        // Con el editor, un solo botón: adentro se cambia la imagen, el fondo y todo lo demás.
        ...(deps.marca
          ? [boton(tx("ccLogoEditar"), "ccp-secundario", () => void editarLogo(), "ccp-logo-editar")]
          : [boton(tx("ccLogoOtro"), "ccp-secundario", () => archivo.click(), "ccp-logo-otro"), ...(f.placa ? [] : [blanco])]),
        boton(tx("ccQuitar"), "ccp-enlace", () => {
          soltarElLogo();
          cambiar({ t: "logo", valor: null, blanco: false });
        }, "ccp-logo-quitar"),
      );
    } else {
      logo.append(boton(tx("ccLogo"), "ccp-secundario ccp-logo-subir", () => archivo.click(), "ccp-logo-subir"));
    }
    const estadoDelLogo = el("p", "ccp-linea ccp-logo-estado", preparandoLogo ? tx("ccLogoPreparando") : logoFallo ? tx("ccLogoNo") : "");
    estadoDelLogo.setAttribute("role", "status");
    logo.append(estadoDelLogo);
    b.append(logo);
    const colores = el("div", "ccp-colores");
    colores.setAttribute("role", "group");
    colores.setAttribute("aria-label", tx("ccColor"));
    for (const c of COLORES_EN_ORDEN) {
      const boton1 = boton("", "ccp-color", () => cambiar({ t: "color", valor: c }), `ccp-color-${c}`);
      boton1.style.background = `var(--cmp-${c})`;
      boton1.setAttribute("aria-label", tx(CLAVE_DE_COLOR[c]));
      boton1.setAttribute("aria-pressed", String(f.color === c));
      colores.append(boton1);
    }
    b.append(colores);
    // En el camino, estas salidas están en el mapa y en el menú de arriba: acá queda solo la marca.
    if (!deps.camino && sinEmpezar() && f.monto === null && f.pasos.length === 0 && f.origen === null) {
      // Las salidas de quien no viene a armar una campaña nueva: tres cuadros con su ícono, antes de la barra de Seguir.
      const salidas = el("div", "ccp-cuadros");
      // Una empresa que no quiere una campaña, solo sortear ahora con su logo.
      if (deps.marca?.abrir) salidas.append(cuadro(boton(tx("ccSortearMarca"), "ccp-cuadro ccp-sortear-marca", tuMarca, "ccp-sortear-marca"), "jugar"));
      salidas.append(cuadro(boton(tx("ccYaTenes"), "ccp-cuadro ccp-ya-tengo", () => entradaDeArchivo.click(), "ccp-ya-tengo"), "carpeta"));
      // Quien llega a otra compu: sus campañas ya activadas se piden desde el panel, con la misma cuenta.
      if (tusHay) salidas.append(cuadro(enlaceDeTusCampanas("ccp-cuadro ccp-tus", "ccp-tus"), "historial"));
      // El registro de equipos con cupón no es una campaña: abre la herramienta con su panel a la vista (ui/equipos-sala.ts).
      if (equiposActivo()) {
        const equipos = el("a", "ccp-cuadro ccp-equipos", tx("ccEquipos"));
        equipos.id = "btn-equipos";
        equipos.href = direccionDeEquipos(deps.consulta ?? "");
        salidas.append(cuadro(equipos, "equipos"));
      }
      b.append(salidas);
    }
    return b;
  }

  /**
   * El número de personas que ganan: el mismo contador en todos los modos. Con dólares cada premio se manda, y llega hasta 8.
   */
  function cuantosGanan(): HTMLElement {
    const cuantos = el("div", "ccp-campo");
    const maximo = maximoDeGanan(f);
    cuantos.append(
      el("p", "ccp-rotulo", tx("ccCuantos")),
      contador(
        f.ganan,
        () => cambiar({ t: "ganan-menos" }),
        () => {
          // El botón ya está apagado en el tope: esto solo cubre un toque que llegue igual.
          if (f.ganan < maximo) cambiar({ t: "ganan-mas" });
        },
        { menos: "ccp-ganan-menos", mas: "ccp-ganan-mas", numero: "ccp-ganan-numero" },
        { minimo: 1, maximo },
      ),
    );
    // Con dólares cada premio se manda y el tope es 8: al tope, una línea dice por qué el botón Más no suma.
    if (conDolares(f) && f.ganan >= maximo) cuantos.append(el("p", "ccp-linea", tx("ccTopeGananDolares")));
    return cuantos;
  }

  let armadorDeEmpresa: ArmadorDeEmpresa | null = null;
  /** Lo de una empresa que organiza con su cuenta de Tinkazo, en una campaña nueva de personas, o null. */
  function deEmpresa(): ArmadorDeEmpresa | null {
    if (!deps.empresa || deps.demo || f.conservado !== null || f.origen !== null) return null;
    armadorDeEmpresa ??= deps.empresa.crear({
      idioma: deps.idioma,
      ahora: deps.ahora,
      boton,
      campo,
      entrada,
      formulario: () => f,
      poner: (horas) => cambiar({ t: "una-hora", horas }),
      premio: (valor) => cambiar({ t: "premio-mano", valor }),
      lugar: (valor, repintar) => cambiar({ t: "lugar", valor }, repintar),
      repintar: pintarPaso,
      masUno: () => tx("ccMasUnDia"),
      maximoDelLugar: MAXIMO_DEL_LUGAR,
    });
    return armadorDeEmpresa;
  }

  /** El paso del premio de una campaña de personas: se escribe qué se lleva cada persona, sin montos ni costos. */
  function paso2EnMano(premio: string): HTMLElement {
    const b = el("div", "ccp-cuerpo");
    const suyo = deEmpresa();
    if (!suyo) b.append(el("p", "ccp-mano-marca", tx("ccManoMarca")));
    // El tope del campo es el de la sala: 60 letras, y un emoji cuenta una (`MAXIMO_DEL_PREMIO_EN_MANO`). El maxlength del navegador
    // cuenta unidades de UTF-16, en las que un emoji ocupa dos, así que solo frena lo que no puede ser de 60 letras ni con emojis.
    // El estado corta igual, sin partir un emoji. Lo que se ve es lo que se guarda y se firma: si el texto pasa del tope, el campo se
    // corrige al instante al texto cortado, con el cursor donde estaba (o al final, si ya no llega).
    const escribir = (v: string): void => {
      cambiar({ t: "premio-mano", valor: v }, false);
      const cortado = f.premioEnMano;
      if (cortado === undefined || Array.from(v).length <= MAXIMO_DEL_PREMIO_EN_MANO || cortado === campoDelPremio.value) return;
      const cursor = campoDelPremio.selectionStart ?? cortado.length;
      campoDelPremio.value = cortado;
      campoDelPremio.setSelectionRange(Math.min(cursor, cortado.length), Math.min(cursor, cortado.length));
    };
    const campoDelPremio = entrada("ccp-premio-mano", premio, MAXIMO_DEL_PREMIO_EN_MANO * 2, escribir);
    const delPremio = campo(suyo ? suyo.tx(f.zona === "America/La_Paz" ? "otroPremio" : "queSeLleva") : tx("ccCadaUno"), "ccp-premio-mano", campoDelPremio);
    b.append(...(suyo ? suyo.premio(delPremio) : [delPremio]));
    b.append(el("p", "ccp-linea ccp-mano-linea", suyo ? suyo.tx("enLaMano") : tx("ccManoLinea")));
    b.append(cuantosGanan());
    const pasar = enlaceDeModo();
    if (pasar) b.append(pasar);
    return b;
  }

  /**
   * El enlace para pasar de modo: del premio en dólares al premio en mano, o al revés. Solo con las direcciones del cobro del
   * premio en mano, fuera de la demostración y sin un archivo abierto, que manda sobre la dirección.
   */
  function enlaceDeModo(): HTMLAnchorElement | null {
    const pasar = deps.pasarDeModo;
    if (!pasar || deps.demo || f.conservado !== null || f.origen !== null) return null;
    const enMano = modoDe(f) === "personas-en-mano";
    const suyo = deEmpresa();
    const a = el("a", suyo ? "ccp-secundario ccp-pasar-modo" : "ccp-enlace ccp-pasar-modo", enMano ? (suyo?.tx("enDolares") ?? tx("ccPasarADolares")) : tx("ccPasarAEnMano"));
    a.href = enMano ? pasar.aDolares : pasar.aEnMano;
    a.id = "ccp-pasar-modo";
    // Lo cargado se guarda antes de salir: la página del otro modo lo abre tal cual.
    a.addEventListener("click", guardarYa);
    return a;
  }

  /**
   * Sin la campaña con premio en mano, a quien quiere sortear un producto se le dice dónde: la herramienta, con su lista. Con un
   * archivo abierto el premio ya está elegido y no va.
   */
  function enlaceDelProducto(): HTMLAnchorElement | null {
    if (deps.pasarDeModo || deps.demo || f.conservado !== null || f.origen !== null) return null;
    const a = el("a", "ccp-enlace ccp-producto", tx("ccPremioProducto"));
    a.href = "/sorteo-para-eventos.html";
    a.id = "ccp-producto";
    a.addEventListener("click", guardarYa);
    return a;
  }

  function paso2(): HTMLElement {
    if (f.premioEnMano !== undefined) return paso2EnMano(f.premioEnMano);
    const b = el("div", "ccp-cuerpo");
    b.append(el("p", "ccp-rotulo", tx("ccCadaUnoDolares")));
    const montos = el("div", "ccp-montos");
    for (const m of MONTOS) {
      const boton1 = boton(String(m), "ccp-monto", () => cambiar({ t: "monto", valor: m }), `ccp-monto-${m}`);
      boton1.setAttribute("aria-pressed", String(!f.otroMonto && f.monto === m));
      montos.append(boton1);
    }
    const otro = boton(tx("ccOtroMonto"), "ccp-monto", () => cambiar({ t: "otro-monto" }), "ccp-otro");
    otro.setAttribute("aria-pressed", String(f.otroMonto));
    montos.append(otro);
    b.append(montos);
    if (f.otroMonto) {
      const filaOtro = el("div", "ccp-otro-fila");
      filaOtro.append(
        contador(
          f.monto ?? OTRO_MONTO.inicial,
          () => cambiar({ t: "otro-menos" }),
          () => cambiar({ t: "otro-mas" }),
          { menos: "ccp-otro-menos", mas: "ccp-otro-mas", numero: "ccp-otro-numero" },
          OTRO_MONTO,
        ),
        el("span", "ccp-unidad", tx("ccDolares")),
      );
      b.append(filaOtro);
    }
    b.append(el("p", "ccp-linea ccp-dolar", tx("ccQueEsDolar")));
    b.append(cuantosGanan());
    // Sin monto elegido no se muestra un monto inventado: el renglón queda vacío hasta que se elija.
    const resumen = el("p", f.monto === null ? "ccp-premio ccp-muestra" : "ccp-premio", f.monto === null ? "" : premiosTexto(premios(), deps.idioma()));
    resumen.id = "ccp-premio";
    resumen.setAttribute("aria-live", "polite");
    b.append(resumen);
    if (f.monto !== null) {
      b.append(el("p", "ccp-total", fmt("ccTotal", { total: String(f.monto * f.ganan), n: String(f.ganan), monto: String(f.monto) })));
    }
    const pasar = enlaceDeModo() ?? enlaceDelProducto();
    if (pasar) b.append(pasar);
    return b;
  }

  /** El día del sorteo si no es el mismo en que abre, o null. */
  const otroDiaDelSorteo = (t: InstantesDelEvento): string | null =>
    fechaYHoraDe(t.sorteoMs, f.zona).fecha === fechaYHoraDe(t.abreMs, f.zona).fecha ? null : fechaTexto(t.sorteoMs, f.zona, deps.idioma());

  /** Qué horas cambiaron solas al elegir Hoy: la de abrir, y las tres si también se corrió la de cerrar o la del sorteo. */
  const avisoDelAjuste = (hoy: FormularioDeCampana, deAntes: HorasDelDia): string =>
    hoy.cierra === deAntes.cierra && hoy.sorteo === deAntes.sorteo
      ? fmt("ccHoraAjustada", { hora: hoy.abre })
      : fmt("ccHorasAjustadas", { hora: hoy.abre, cierra: hoy.cierra, sorteo: hoy.sorteo });

  /** El renglón debajo de las horas: de dónde son, o que hoy ya no alcanza. */
  function renglonDeLasHoras(mirarHoy: boolean): HTMLElement {
    const noAlcanza = mirarHoy && hoyNoAlcanza(f, deps.ahora());
    const p = el("p", "ccp-linea ccp-zona", noAlcanza ? tx("ccHoyNoAlcanza") : fmt("ccZona", { zona: nombreCortoDeZona(f.zona) }));
    if (noAlcanza) p.setAttribute("role", "alert");
    return p;
  }

  function paso3(): HTMLElement {
    const b = el("div", "ccp-cuerpo");
    const hoy = hoyEn(deps.ahora(), deps.zona);
    const suyo = deEmpresa();
    const unaHora = suyo?.unaHora() === true;
    const viernes = suyo?.viernes(hoy);
    const otroDia = verOtroDia || (f.fecha !== "" && f.fecha !== hoy && f.fecha !== manana() && f.fecha !== viernes);
    const dias = el("div", suyo ? "ccp-dias ccp-cuatro-dias" : "ccp-dias");
    const elegirDia = (valor: string): void => (suyo && unaHora && valor !== "" ? suyo.elegirDia(valor) : cambiar({ t: "fecha", valor, ahora: deps.ahora() }));
    dias.setAttribute("role", "group");
    dias.setAttribute("aria-label", tx("ccDia"));
    const opciones: Array<[string, string, string, boolean]> = [
      ["ccp-hoy", tx("ccHoy"), hoy, f.fecha === hoy && !otroDia],
      ["ccp-manana", tx("ccManana"), manana(), f.fecha === manana() && !otroDia],
      ...(suyo && viernes !== undefined ? [["ccp-viernes", suyo.tx("viernes"), viernes, f.fecha === viernes && !otroDia] as [string, string, string, boolean]] : []),
    ];
    for (const [id, texto, valor, activo] of opciones) {
      const boton1 = boton(texto, "ccp-monto ccp-dia", () => {
        verOtroDia = false;
        elegirDia(valor);
      }, id);
      boton1.setAttribute("aria-pressed", String(activo));
      dias.append(boton1);
    }
    const otro = boton(tx("ccOtroDia"), "ccp-monto ccp-dia", () => {
      verOtroDia = true;
      pintarPaso();
    }, "ccp-otro-dia");
    otro.setAttribute("aria-pressed", String(otroDia));
    dias.append(otro);
    b.append(dias);
    if (otroDia) {
      const dia = entrada("ccp-dia", f.fecha, 0, () => undefined, "date");
      dia.min = hoy;
      dia.addEventListener("change", () => elegirDia(dia.value));
      b.append(campo(tx("ccDia"), "ccp-dia", dia));
    }
    if (suyo && unaHora) {
      b.append(...suyo.hora(), ...suyo.lugar());
      return b;
    }
    const t = instantesDe(f);
    const malaHora = horaConError();
    const horas = el("div", "ccp-horas");
    const hora = (cual: "abre" | "cierra" | "sorteo", clave: string, masUno: boolean): HTMLElement => {
      const i = entrada(`ccp-${cual}`, f[cual], 0, () => undefined, "time");
      i.step = "300";
      if (malaHora === `ccp-${cual}`) i.setAttribute("aria-invalid", "true");
      i.addEventListener("change", () => cambiar({ t: "hora", cual, valor: i.value }));
      const bloque = campo(tx(clave), `ccp-${cual}`, i);
      if (masUno && malaHora !== `ccp-${cual}`) bloque.append(el("span", "ccp-mas-un-dia", tx("ccMasUnDia")));
      return bloque;
    };
    horas.append(
      hora("abre", "ccAbre", false),
      hora("cierra", "ccCierra", t?.cierraMasUno === true),
      // Con el cierre mal escrito, el sorteo no se marca +1 día: esa cuenta sale de un cierre que no vale.
      hora("sorteo", "ccSorteo", t?.sorteoMasUno === true && malaHora !== "ccp-cierra"),
    );
    b.append(horas);
    if (malaHora !== null && faltaVisible) {
      const error = el("p", "ccp-error ccp-error-hora", fmt(faltaVisible.clave, faltaVisible.valores ?? {}));
      error.setAttribute("role", "alert");
      b.append(error);
    }
    b.append(renglonDeLasHoras(malaHora === null));
    b.append(...(suyo?.lugar() ?? [campo(tx("ccLugar"), "ccp-lugar", entrada("ccp-lugar", f.lugar, MAXIMO_DEL_LUGAR, (v) => cambiar({ t: "lugar", valor: v }, false)))]));
    return b;
  }

  /** Lo que dice debajo de una fila de pedido: por qué no sirve, o el enlace que quedó para poder abrirlo. */
  function pintarAvisoDeFila(indice: number, destino: HTMLElement): void {
    destino.replaceChildren();
    const p = f.pasos[indice];
    const entradaDeFila = document.getElementById(`ccp-pedido-${indice}`);
    entradaDeFila?.removeAttribute("aria-invalid");
    if (!p || p.tipo === "texto" || p.url.trim() === "") return;
    const lectura = lecturaDelPedido(f, p.tipo, p.url);
    if (lectura.ok) {
      const enlace = el("a", "ccp-probar", `${tx("ccProbarEnlace")} ${lectura.url.replace(/^https:\/\//u, "")}`);
      enlace.href = lectura.url;
      enlace.target = "_blank";
      enlace.rel = "noopener noreferrer";
      destino.append(enlace);
      return;
    }
    if (!revisados.has(indice)) return;
    const clave = lectura.motivo === "otra-red" ? "ccEnlaceOtraRed" : lectura.motivo === "corto" ? "ccEnlaceCorto" : "ccEnlaceMal";
    const error = el("p", "ccp-error", fmt(clave, { red: tx(CLAVE_DE_RED[p.tipo]) }));
    destino.append(error);
    entradaDeFila?.setAttribute("aria-invalid", "true");
    llevarALaVista(error);
  }

  function fila(indice: number): HTMLElement {
    const p = f.pasos[indice];
    const li = el("li", "ccp-fila");
    if (!p) return li;
    const id = `ccp-pedido-${indice}`;
    const cabeza = el("div", "ccp-fila-cabeza");
    const quitar = boton(tx("ccQuitar"), "ccp-enlace", () => {
      revisados = new Set();
      cambiar({ t: "quitar-paso", indice });
    }, `ccp-quitar-${indice}`);
    cabeza.append(el("span", "ccp-fila-nombre", tx(CLAVE_DE_RED[p.tipo])), quitar);
    li.append(cabeza);
    if (p.tipo === "texto") {
      const idioma = deps.idioma();
      const otro: Lang = idioma === "es" ? "en" : "es";
      const escribir = (cual: Lang) => (v: string): void => cambiar({ t: "paso-texto", indice, idioma: cual, valor: v }, false);
      const principal = entrada(id, p.texto[idioma], MAXIMO_DEL_PEDIDO, escribir(idioma));
      principal.placeholder = tx("ccEscribiPedido");
      li.append(principal);
      const plegado = el("details", "ccp-plegado");
      plegado.append(el("summary", "ccp-plegado-titulo", tx(otro === "es" ? "ccEnEspanol" : "ccEnIngles")));
      plegado.append(entrada(`${id}-${otro}`, p.texto[otro], MAXIMO_DEL_PEDIDO, escribir(otro)));
      li.append(plegado);
      return li;
    }
    const campoDeEnlace = entrada(id, p.url, 0, () => undefined);
    campoDeEnlace.inputMode = "url";
    campoDeEnlace.autocapitalize = "none";
    campoDeEnlace.autocomplete = "off";
    campoDeEnlace.spellcheck = false;
    campoDeEnlace.placeholder = tx("ccPegaEnlace");
    campoDeEnlace.setAttribute("aria-label", `${tx(CLAVE_DE_RED[p.tipo])}. ${tx("ccPegaEnlace")}`);
    const avisoDeFila = el("div", "ccp-fila-aviso");
    avisoDeFila.id = `ccp-aviso-${indice}`;
    campoDeEnlace.addEventListener("input", () => {
      cambiar({ t: "paso-url", indice, valor: campoDeEnlace.value }, false);
      pintarAvisoDeFila(indice, avisoDeFila);
    });
    campoDeEnlace.addEventListener("blur", () => {
      revisados.add(indice);
      pintarAvisoDeFila(indice, avisoDeFila);
    });
    li.append(campoDeEnlace, avisoDeFila);
    pintarAvisoDeFila(indice, avisoDeFila);
    return li;
  }

  function paso4(): HTMLElement {
    const b = el("div", "ccp-cuerpo");
    b.append(el("p", "ccp-linea", tx("ccRedesLinea")));
    const agregar = el("div", "ccp-montos ccp-agregar");
    const lleno = f.pasos.length >= TOPE_DE_PEDIDOS;
    for (const tipo of TIPOS_EN_ORDEN) {
      const sumar = boton(tx(CLAVE_DE_RED[tipo]), "ccp-monto ccp-red", () => agregarRed(tipo), `ccp-sumar-${tipo}`);
      sumar.disabled = lleno;
      sumar.setAttribute("aria-pressed", String(f.pasos.some((p) => p.tipo === tipo)));
      agregar.append(sumar);
    }
    b.append(agregar);
    if (lleno) b.append(el("p", "ccp-linea", tx("ccTope")));
    const lista = el("ol", "ccp-filas");
    f.pasos.forEach((_, i) => lista.append(fila(i)));
    b.append(lista);
    return b;
  }

  function paso5(): HTMLElement {
    const b = el("div", "ccp-cuerpo");
    b.append(el("p", "ccp-linea", tx("ccBasesLinea")));
    const automaticas = automaticasDe(f);
    const { desfasadas } = basesFinales(f.bases, automaticas);
    if (desfasadas) {
      const avisoDeBases = el("div", "ccp-desfasadas");
      avisoDeBases.append(
        el("p", "ccp-error", tx("ccBasesCambiaron")),
        boton(tx("ccRehacer"), "ccp-secundario", () => cambiar({ t: "rehacer-bases" }), "ccp-rehacer"),
      );
      // Unas bases escritas sobre las de una campaña de cuentas prometen lo que una de personas con dólares no hace (el premio en
      // una cuenta de Tinkazo): ahí no se ofrece dejarlas. Lo escrito no se borra solo: queda volver a escribirlas.
      if (!basesSobreLasDeCuentas()) {
        avisoDeBases.append(boton(tx("ccDejarlas"), "ccp-secundario", () => cambiar({ t: "dejar-bases", automaticas }), "ccp-dejarlas"));
      }
      b.append(avisoDeBases);
    }
    const idiomas = el("div", "ccp-montos ccp-pestanas-bases");
    for (const l of ["es", "en"] as const) {
      const pestana = boton(tx(l === "es" ? "ccEnEspanol" : "ccEnIngles"), "ccp-monto ccp-dia", () => {
        idiomaDeBases = l;
        pintarPaso();
      }, `ccp-bases-${l}`);
      pestana.setAttribute("aria-pressed", String(idiomaDeBases === l));
      idiomas.append(pestana);
    }
    const area = el("textarea", "ccp-bases");
    area.id = "ccp-bases";
    area.maxLength = 6000;
    area.rows = 10;
    area.value = basesDe(f)[idiomaDeBases];
    area.addEventListener("input", () => cambiar({ t: "bases", idioma: idiomaDeBases, valor: area.value, automaticas: automaticasDe(f) }, false));
    b.append(idiomas, area);
    const guardadas = deps.marca?.leer()?.bases, propias = f.bases.es !== null || f.bases.en !== null;
    // Las bases que se guardaron con la marca se ponen con un toque, a la vista para revisarlas. Las que se escriben acá se guardan igual.
    if (deps.marca?.guardarBases && propias) {
      const yaEstan = guardadas?.es === f.bases.es && guardadas.en === f.bases.en;
      const guardar = boton(tx(yaEstan ? "ccBasesGuardadas" : "ccBasesGuardar"), "ccp-secundario", () => {
        guardar.textContent = tx(deps.marca?.guardarBases?.({ ...f.bases }) ? "ccBasesGuardadas" : "ccLogoNoGuarda");
      }, "ccp-bases-guardar");
      guardar.setAttribute("aria-live", "polite");
      b.append(guardar);
    } else if (guardadas) {
      b.append(boton(tx("ccBasesMias"), "ccp-secundario", () => {
        // Entran con las automáticas de la campaña en que se escribieron: si el premio o la fecha son otros, el paso lo dice y no deja seguir
        // sin mirarlas.
        const escritas = { es: guardadas.moldeEs ?? "", en: guardadas.moldeEn ?? "" };
        for (const idioma of ["es", "en"] as const) {
          const valor = guardadas[idioma];
          if (valor !== null) cambiar({ t: "bases", idioma, valor, automaticas: escritas });
        }
      }, "ccp-bases-mias"));
    }
    return b;
  }

  /** Lo que se mira en el último paso: cuatro renglones. */
  function paso6(): HTMLElement {
    const b = el("div", "ccp-cuerpo");
    const idioma = deps.idioma();
    const t = instantesDe(f);
    const nombre = el("div", "ccp-resumen ccp-resumen-marca");
    // El logo y el nombre van juntos: si al lado no entra el botón de compartir, el que pasa abajo es el botón.
    const marca = el("span", "ccp-marca");
    if (f.logo) {
      const logo = el("img", "ccp-logo-chico");
      logo.alt = "";
      logo.src = ["data:", f.logo.tipo, ";base64,", f.logo.datos].join("");
      marca.append(logo);
    }
    marca.append(el("strong", "", f.nombre.trim()));
    nombre.append(marca);
    // Compartir la campaña para anunciarla, secundario y en el renglón de la marca: se ve sin bajar, también en una laptop de 768 de
    // alto, y la barra de abajo sigue con su única acción principal. Las fotos y la pantalla se empiezan a preparar ya.
    if (deps.foto) {
      nombre.append(boton(tx("ccCompartirFoto"), "ccp-secundario ccp-foto", () => void compartirLaCampana(), "ccp-foto"));
      const datos = datosDeLaFoto();
      if (datos) {
        void fotoDe(datos, "cuadrada");
        void fotoDe(datos, "vertical");
        deps.foto.precargar?.();
      }
    }
    const premio = el("div", "ccp-resumen");
    if (f.premioEnMano !== undefined) {
      // Sin montos ni costos: el premio escrito y para cuántas personas.
      const escrito = f.premioEnMano.trim();
      const premiosEnCero = Array.from({ length: f.ganan }, () => 0n);
      premio.append(el("strong", "", textoDelPremio({ premios: premiosEnCero, premioEnMano: { es: escrito, en: escrito } }, idioma)));
      // Con premio en mano lo único que se paga es organizarlo.
      const costo = costoDeAhora();
      if (costo?.comision) premio.append(el("span", "ccp-total", `${tx("ccCostoComision")}: ${dinero(costo.comision)} ${tx("ccDolares")}`));
      if (import.meta.env.VITE_PRECIOS_LOCALES === "1" && costo?.comision) enSuMoneda(premio, costo.comision);
    } else premio.append(el("strong", "", premiosTexto(premios(), idioma)));
    if (f.monto !== null && f.premioEnMano === undefined) {
      premio.append(el("span", "ccp-total", fmt("ccTotal", { total: String(f.monto * f.ganan), n: String(f.ganan), monto: String(f.monto) })));
      const costo = costoDeAhora();
      if (costo !== null && costo.comision !== null) {
        const renglon = (clave: string, valor: number): HTMLElement => el("span", "ccp-total", `${tx(clave)}: ${dinero(valor)} ${tx("ccDolares")}`);
        premio.append(renglon("ccCostoComision", costo.comision));
        if (costo.envios !== undefined) premio.append(renglon("ccCostoEnvios", costo.envios));
        premio.append(renglon("ccCostoTotal", costo.total));
        if (import.meta.env.VITE_PRECIOS_LOCALES === "1") enSuMoneda(premio, costo.total);
      }
    }
    const cuando = el("div", "ccp-resumen");
    if (t) {
      const valores = {
        fecha: fechaTexto(t.abreMs, f.zona, idioma),
        abre: horaTexto(t.abreMs, f.zona, idioma),
        cierra: horaTexto(t.cierraMs, f.zona, idioma),
        sorteo: horaTexto(t.sorteoMs, f.zona, idioma),
      };
      const dia = otroDiaDelSorteo(t);
      cuando.append(el("span", "", dia ? fmt("ccResumenCuandoOtroDia", { ...valores, dia }) : fmt("ccResumenCuando", valores)));
    }
    const pedidos = f.pasos.length;
    const clavePedidos = pedidos === 0 ? "ccResumenPedidos0" : pedidos === 1 ? "ccResumenPedidos1" : "ccResumenPedidosN";
    const lugar = el("div", "ccp-resumen", fmt(clavePedidos, { lugar: f.lugar.trim(), n: String(pedidos) }));
    b.append(nombre, premio, cuando, lugar);
    // En el modo de personas, un renglón dice cómo se anota la gente y cómo se entrega el premio. Sin el modo no hay renglón.
    // Con el tamaño en el formulario, el renglón lo dice, se vea o no el selector: así el tope de un archivo abierto está a la vista.
    const aforo = f.aforo === undefined ? null : { aforo: String(f.aforo) };
    let modo: HTMLElement | null = null;
    if (f.premioEnMano !== undefined) {
      modo = el("div", "ccp-resumen ccp-resumen-modo", aforo ? fmt("ccResumenEnManoTamano", aforo) : tx("ccResumenEnMano"));
    }
    // Con dólares, que quien organiza sepa antes de pagar que después del sorteo manda cada premio.
    else if (conDolares(f)) {
      modo = el("div", "ccp-resumen ccp-resumen-modo", aforo ? fmt("ccResumenConGoogleTamano", aforo) : tx("ccResumenConGoogle"));
    }
    // Lo que conviene saber antes de pagar va en el mismo recuadro, donde se paga.
    const sePaga = puedeActivar() ? (costoDeAhora()?.comision ?? null) : null;
    // Lo que se devuelve es lo que se le paga a Tinkazo, y no el total: los premios nunca salen de la cuenta de quien organiza.
    if (modo && sePaga !== null) modo.append(el("p", "", fmt("ccAntesDePagar", { precio: dinero(sePaga), dias: String(DIAS_PARA_DEVOLVER) })));
    if (modo) b.append(modo);
    // En el camino, lo que no hace falta para tener el código se abre desde acá y vuelve acá.
    const enCamino = deps.camino;
    if (enCamino) {
      const aparte = el("div", "ccp-aparte");
      for (const [paso, que, id] of [[4, "pedir", "ccp-pedir"], [5, "bases", "ccp-leer-bases"]] as const) {
        aparte.append(boton(enCamino.dice(que), "ccp-secundario", () => {
          // Con lo mismo que las paradas: queda guardado, y si el celular recarga la página se vuelve acá.
          cambiar({ t: "llegar", paso });
          enfocarTitulo();
        }, id));
      }
      b.append(aparte);
    }
    b.append(botonVerVista());
    return b;
  }

  /* --- el armado y la descarga --- */

  /** El archivo armado con lo cargado, o null si todavía falta algo. */
  function armadoDeAhora(): { archivo: Record<string, unknown>; texto: string } | null {
    if (faltasDe().length > 0) return null;
    const archivo = archivoCon(f, basesDe(f));
    return { archivo, texto: JSON.stringify(archivo) };
  }

  /** Lo que se baja: la campaña activada tal como estaba si no cambió nada, y si no la nueva, legible. */
  function contenidoDelArchivo(archivo: Record<string, unknown>): string {
    if (f.origen?.firma && sigueIgualQueElFirmado(f, archivo)) return JSON.stringify({ texto: f.origen.texto, firma: f.origen.firma });
    return JSON.stringify(archivo, null, 2);
  }

  function puedeCompartir(): boolean {
    try {
      return deps.compartir?.puede(new File(["x"], "campana.txt", { type: "text/plain" })) === true;
    } catch {
      return false;
    }
  }

  function enfocarTitulo(): void {
    document.getElementById("ccp-titulo")?.focus({ preventScroll: true });
  }

  /** Muestra una falta: lleva al paso, dice qué es y deja el foco en el control. */
  /** Falta el premio de una empresa con su cuenta, que lo elige con un toque: no hay ningún campo a la vista donde escribirlo. */
  const premioSinCampo = (falta: Falta): { texto: string; foco: string } | null => (falta.donde === "ccp-premio-mano" ? (deEmpresa()?.faltaElPremio() ?? null) : null);

  function mostrar(falta: Falta): void {
    if (falta.paso !== f.paso) cambiar({ t: "ir", paso: falta.paso });
    faltaVisible = falta;
    if (falta.paso === 4) revisados = new Set(f.pasos.map((_, i) => i));
    pintarPaso();
    pintarAccion();
    caraDelCreador()?.falta(falta.donde, barra.querySelector(".ccp-error")?.textContent ?? "");
    const elegirlo = document.getElementById(premioSinCampo(falta)?.foco ?? "");
    if (elegirlo) return elegirlo.focus();
    const destino = document.getElementById(falta.donde ?? "") ?? document.getElementById("ccp-hoy");
    destino?.setAttribute("aria-invalid", "true");
    // La ventana de los premios ya dejó el foco adentro, en algo que se puede tocar.
    if (!destino?.contains(document.activeElement)) destino?.focus();
    const errorDeHora = document.querySelector<HTMLElement>(".ccp-error-hora");
    if (errorDeHora) llevarALaVista(errorDeHora);
  }

  /**
   * La campaña lista para mandarla donde sea: no falta nada, los dos lectores la aceptan y entra en el tamaño. Si algo no va,
   * lo muestra donde está y devuelve `null`.
   */
  async function campanaLista(): Promise<{ archivo: Record<string, unknown>; texto: string } | null> {
    // La hora elegida ya no alcanza: se vuelve a Cuándo y dónde, con las próximas a la vista y sin ningún error.
    if (deEmpresa()?.alDia() === false) {
      cambiar({ t: "ir", paso: 3 });
      enfocarTitulo();
      return null;
    }
    const primera = faltasDe()[0];
    if (primera) {
      mostrar(primera);
      return null;
    }
    const hecho = armadoDeAhora();
    if (!hecho) return null;
    const validacion = await deps.validar(hecho.texto, deps.ahora());
    if (desmontado) return null;
    if (!validacion.ok) {
      const paso = pasoDelFallo(validacion.campo, f.logo !== null);
      const mal: Falta = paso === 6 ? { paso, clave: "ccNoSalio" } : { paso, clave: "ccRevisaPaso", valores: { n: String(paso) } };
      mostrar(mal);
      return null;
    }
    const grande = await faltaDeTamano(hecho.texto, hecho.archivo);
    if (grande) {
      mostrar(grande);
      return null;
    }
    return hecho;
  }

  /** Activar: la campaña se guarda como borrador y el panel de la portada cobra, activa y abre la inscripción. */
  async function activarCampana(): Promise<void> {
    const hecho = await campanaLista();
    if (!hecho || desmontado) return;
    const pesada = faltaDeTamanoParaActivar(hecho.texto);
    if (pesada) return mostrar(pesada);
    if (deps.activar?.(hecho.texto) !== true) {
      avisarError("ccNoSalio", "cuenta", undefined, ".ccp-error");
      mostrar({ paso: 6, clave: "ccNoSalio" });
    }
  }

  async function descargarCampana(): Promise<void> {
    const hecho = await campanaLista();
    if (!hecho) return;
    const nombre = `${String(hecho.archivo.evento)}.json`;
    deps.descargar(nombre, contenidoDelArchivo(hecho.archivo));
    descargada = nombre;
    faltaVisible = null;
    pintarAccion();
  }

  /** Lo que dice el botón de mandar mientras se arma lo que va, o cuando ya está y el navegador pide otro toque. */
  let envio: "" | "ccPreparando" | "ccTocaOtraVez" = "";

  function decirElEnvio(clave: typeof envio): void {
    envio = clave;
    const b = document.getElementById("ccp-compartir");
    if (!b) return;
    b.textContent = tx(clave || "ccCompartir");
    if (clave === "ccPreparando") b.setAttribute("aria-busy", "true");
    else b.removeAttribute("aria-busy");
  }

  /**
   * Lo que hace falta para mandar se baja al tocar, y con la red lenta tarda: el botón lo dice enseguida. Si tardó tanto que el
   * navegador ya no deja abrir la hoja de compartir, pide otro toque, que ya sale en el acto.
   */
  async function compartirCampana(): Promise<void> {
    if (envio === "ccPreparando") return;
    const otraVez = envio === "ccTocaOtraVez";
    decirElEnvio("ccPreparando");
    try {
      const hecho = await campanaLista();
      if (!hecho || !deps.compartir || desmontado) return decirElEnvio("");
      // Android no comparte un .json: se comparte el mismo contenido como texto plano.
      const archivo = new File([contenidoDelArchivo(hecho.archivo)], `${String(hecho.archivo.evento)}.txt`, { type: "text/plain" });
      const enviado = deps.compartir.enviar(archivo);
      decirElEnvio("");
      await enviado;
    } catch (e) {
      const que = (e as { name?: string } | null)?.name;
      // Quien cierra la hoja de compartir no es un error.
      if (que === "AbortError") return decirElEnvio("");
      if (que === "NotAllowedError" && !otraVez) return decirElEnvio("ccTocaOtraVez");
      decirElEnvio("");
      avisarError("ccNoSalio", "compartir", e, ".ccp-error");
      if (!desmontado) mostrar({ paso: 6, clave: "ccNoSalio" });
    }
  }

  /* --- la foto para anunciarla --- */

  /**
   * Lo que dice la foto, en el idioma de la página: la campaña tal como se activa (el lugar y el premio escrito en ese idioma,
   * como los ve la gente al escanear). Null si todavía falta algo.
   */
  function datosDeLaFoto(hecho = armadoDeAhora()): DatosDeLaFotoDeCampana | null {
    const t = instantesDe(f);
    if (!hecho || !t) return null;
    const { lugar, premio_en_mano: premioEnMano } = hecho.archivo as { lugar: Bilingue; premio_en_mano?: Bilingue };
    const campana = { marca: f.nombre.trim(), color: f.color, logo: f.logo, premios: premios(), premioEnMano, lugar, zona: f.zona };
    return textosDeLaTarjeta({ ...campana, abreMs: t.abreMs, cierraMs: t.cierraMs, sorteoMs: t.sorteoMs }, deps.idioma(), tx);
  }

  /**
   * La foto de esta forma con estos textos: la que ya se pidió si no cambió nada, o una nueva. Null si no salió, y lo que no salió no
   * se recuerda: el próximo toque la vuelve a pedir.
   */
  function fotoDe(datos: DatosDeLaFotoDeCampana, forma: "cuadrada" | "vertical"): Promise<Blob | null> {
    const clave = JSON.stringify(datos);
    const ya = fotosPedidas.get(forma);
    if (ya?.clave === clave) return ya.png;
    const pedida: { clave: string; png: Promise<Blob | null> } = { clave, png: Promise.resolve(null) };
    pedida.png = (deps.foto?.dibujar(datos, forma) ?? Promise.resolve(null))
      .catch(() => null)
      .then((png) => {
        if (!png && fotosPedidas.get(forma) === pedida) fotosPedidas.delete(forma);
        return png;
      });
    fotosPedidas.set(forma, pedida);
    return pedida.png;
  }

  /**
   * Compartir la campaña, con un toque como siempre: en el celular sale la hoja con la cuadrada y su línea, y en la compu la foto se
   * baja. Lo hace la pantalla de compartir (`alAbrir`), que queda abierta detrás con la historia a un toque más. No lleva enlace: el
   * del lugar vence a los pocos minutos a propósito, y mandarlo sería prometer que desde ahí alguien se puede anotar. Con algo que
   * falta, lleva a ese paso.
   */
  async function compartirLaCampana(): Promise<void> {
    const primera = faltasDe()[0];
    if (primera) return mostrar(primera);
    const hecho = armadoDeAhora();
    const datos = datosDeLaFoto(hecho);
    const evento = hecho?.archivo.evento;
    const foto = deps.foto;
    if (!datos || !foto || typeof evento !== "string") return;
    const cuadrada = fotoDe(datos, "cuadrada"), vertical = fotoDe(datos, "vertical");
    try {
      await foto.abrir({
        titulo: tx("ccCompartirFoto"),
        alAbrir: "mandar",
        mensaje: fmt("ccMensaje", { marca: datos.empresa.nombre }),
        enlace: "",
        archivo: evento,
        // La que se manda y la que se baja son la misma: ninguna lleva QR.
        fotos: async () => {
          const [png, historia] = await Promise.all([cuadrada, vertical]);
          return { mandar: png, bajar: png, historia };
        },
      });
    } catch (e) {
      avisarError("ccNoSalio", "compartir", e, ".ccp-error");
      if (!desmontado) mostrar({ paso: 6, clave: "ccNoSalio" });
    }
  }

  function enlaceDeCorreo(): string {
    const evento = armadoDeAhora()?.archivo.evento;
    const asunto = fmt("ccCorreoAsunto", { evento: typeof evento === "string" ? evento : "" });
    return `mailto:${CORREO_DE_CONTACTO}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(tx("ccCorreoCuerpo"))}`;
  }

  /* --- el logo --- */

  /**
   * El logo achicado, listo para verse. Uno claro sobre transparente desaparece en las placas blancas del cartel, del celular de la gente
   * y de la pantalla grande: viaja con su placa de noche, y así se lee en todos lados.
   */
  async function achicarParaVerse(archivo: Blob, blanco: boolean): Promise<{ logo: LogoAchicado; claro: boolean } | null> {
    const chico = await deps.achicar(archivo, { blanco: false });
    if (!chico || desmontado) return chico && { logo: chico, claro: false };
    // Leerlo es un adorno: si tarda, el logo sube igual.
    const claro = await Promise.race([esClaro(chico), new Promise<boolean>((r) => setTimeout(() => r(false), 3_000))]);
    if (claro) {
      const conPlaca = (await deps.achicar(archivo, { blanco: false, oscuro: true })) ?? chico;
      anotarSuelto(conPlaca.datos, chico);
      return { logo: conPlaca, claro };
    }
    const logo = blanco ? await deps.achicar(archivo, { blanco }) : chico;
    return logo && { logo, claro };
  }

  /** El logo de antes, y el que se estuviera preparando, ya no valen. */
  function soltarElLogo(): void {
    turnoDelLogo += 1;
    preparandoLogo = false;
    logoFallo = false;
    logoOriginal = null;
  }

  /**
   * Pone un logo elegido en otro lado. El que pesa más de lo que acepta una campaña se achica antes, y uno claro termina sobre su placa de
   * noche, como el que se sube acá. Devuelve si quedó.
   */
  async function ponerLogo(logo: LogoDelFormulario, poner: (l: LogoDelFormulario, placa: boolean) => void): Promise<boolean> {
    if (entraEnUnaCampana({ t: "image/png", b: logo.datos })) {
      soltarElLogo();
      poner(logo, false);
      void mirarElLogoDeAntes();
      return true;
    }
    const turno = ++turnoDelLogo, grande = blobDeLogo(logo);
    preparandoLogo = true;
    logoFallo = false;
    pintarPaso();
    const chico = grande && (await achicarParaVerse(grande, false));
    if (desmontado || turno !== turnoDelLogo) return false;
    preparandoLogo = false;
    logoFallo = !chico;
    if (chico) {
      anotarSuelto(chico.logo.datos, logo);
      poner(chico.logo, chico.claro);
      void mirarElLogoDeAntes();
    } else pintarPaso();
    return chico !== null;
  }
  /** El logo de la marca de una campaña que recién empieza: achicado si no entró tal cual, y listo para verse. */
  function traerMiLogo(): void {
    if (deps.demo) return;
    const l = deps.marca?.leer()?.logo;
    if (f.logo || !l || entraEnUnaCampana(l)) return void mirarElLogoDeAntes();
    void ponerLogo({ tipo: l.t, datos: l.b }, ponerSinGuardar);
  }
  /** Lo que se pone solo y no lo tocó nadie: se ve ya, y se guarda con lo primero que se cambie. */
  function ponerSinGuardar(logo: LogoDelFormulario, placa: boolean): void {
    f = reducir(f, { t: "logo", valor: logo, blanco: false, placa });
    agendarEnvio();
    pintarTodo();
    deps.camino?.cambioElLogo?.();
  }

  /** Si todavía no se tocó nada: ni el nombre ni el logo son de otra que la marca guardada. */
  function sinEmpezar(): boolean {
    const m = deps.marca?.leer();
    return (f.nombre === "" || f.nombre === m?.nombre.trim()) && esElDe(m?.logo?.b);
  }

  /**
   * Se cerró Tu marca: el nombre, el logo y el color que se cambiaron ahí quedan también en la campaña propia que se está armando. Un logo que
   * era solo de esta campaña no se cambia.
   */
  function traerLoDeTuMarca(antes: Marca | null): void {
    const m = deps.marca?.leer();
    if (desmontado || !m || !esPropia()) return;
    const nombre = m.nombre.trim(), logo = m.logo, eraElSuyo = esElDe(antes?.logo?.b);
    if (nombre && nombre !== antes?.nombre.trim() && nombre !== f.nombre) cambiarSoloAca({ t: "nombre", valor: nombre });
    if (m.color && m.color !== antes?.color && m.color !== f.color) cambiarSoloAca({ t: "color", valor: m.color });
    if (logo && eraElSuyo && logo.b !== antes?.logo?.b && logo.b !== suelto(f.logo)?.datos) {
      void ponerLogo({ tipo: logo.t, datos: logo.b }, (l, placa) => cambiarSoloAca({ t: "logo", valor: l, blanco: false, placa }));
    } else if (!logo && antes?.logo && f.logo && eraElSuyo) {
      soltarElLogo();
      cambiarSoloAca({ t: "logo", valor: null, blanco: false });
    }
  }

  /** Tu marca: de ahí se sale a sortear ahora, o se sigue con esta campaña con la marca puesta. */
  function tuMarca(): void {
    // Tu marca abre con lo que se acaba de escribir acá.
    guardarYa();
    const antes = deps.marca?.leer() ?? null;
    void deps.marca?.abrir?.(() => {
      // Un archivo ya firmado no cambia de marca solo.
      if (f.origen === null) {
        cambiar({ t: "abrir", estado: conMiMarca(f) });
        traerMiLogo();
      }
      ir(1);
    }, () => traerLoDeTuMarca(antes)).catch((e: unknown) => {
      if (desmontado) return;
      avisarError("ccNoSalio", "abrir", e, ".ccp-error");
      aviso = tx("ccMarcaNoAbre");
      pintarAccion();
    });
  }

  /** El editor del logo, con una imagen recién elegida o con el que ya está. Si no baja, la imagen se achica sola, como siempre. */
  async function editarLogo(imagen?: Blob): Promise<void> {
    if (!deps.marca) return imagen && subirLogo(imagen);
    const turno = ++turnoDelLogo;
    preparandoLogo = true;
    logoFallo = false;
    pintarPaso();
    const sigue = (): boolean => !desmontado && turno === turnoDelLogo;
    try {
      await deps.marca.editar({
        ...(imagen ? { imagen } : {}),
        logo: suelto(f.logo),
        propia: esPropia(),
        campana: f.sufijo,
        listo: (logo) => {
          if (desmontado) return;
          soltarElLogo();
          cambiar({ t: "logo", valor: logo, blanco: false });
          void mirarElLogoDeAntes();
        },
        // El botón que lo abrió se dibujó de nuevo mientras tanto: el foco va al que está ahora en su lugar.
        cerrado: () => (document.getElementById("ccp-logo-editar") ?? document.getElementById("ccp-logo-subir"))?.focus({ preventScroll: true }),
      });
      if (!sigue()) return;
      preparandoLogo = false;
      pintarPaso();
      // Abrirlo cortó lo que se estuviera haciendo con el que ya estaba.
      void mirarElLogoDeAntes();
    } catch {
      if (!sigue()) return;
      preparandoLogo = false;
      if (imagen) return void subirLogo(imagen);
      logoFallo = true;
      pintarPaso();
      void mirarElLogoDeAntes();
    }
  }

  async function subirLogo(archivo: Blob): Promise<void> {
    const turno = ++turnoDelLogo, blanco = f.blanco;
    preparandoLogo = true;
    logoFallo = false;
    pintarPaso();
    const listo = await achicarParaVerse(archivo, blanco);
    if (desmontado || turno !== turnoDelLogo) return;
    preparandoLogo = false;
    if (listo) {
      logoOriginal = archivo;
      cambiar({ t: "logo", valor: listo.logo, blanco: blanco && !listo.claro, placa: listo.claro });
      return;
    }
    logoFallo = true;
    pintarPaso();
  }

  /**
   * El logo como se tiene que ver en una campaña: el que ya trae su placa de noche, y el oscuro, quedan igual. Uno claro que no la trae se
   * rehace con ella.
   */
  async function vestirElLogo(logo: LogoDelFormulario): Promise<{ logo: LogoDelFormulario; placa: boolean }> {
    if (await (deps.logoConPlaca ?? logoConPlaca)(logo)) return { logo, placa: true };
    const fuente = (await esClaro(logo)) ? blobDeLogo(logo) : null;
    const listo = fuente && (await deps.achicar(fuente, { blanco: false, oscuro: true }).catch(() => null));
    if (!listo) return { logo, placa: false };
    anotarSuelto(listo.datos, logo);
    return { logo: listo, placa: true };
  }

  /** Si es el logo que vino en un archivo firmado. Uno que se elige después de abrirlo es como cualquier otro. */
  function esElFirmado(logo: LogoDelFormulario): boolean {
    if (!f.origen?.firma) return false;
    try {
      const archivo = JSON.parse(f.origen.texto) as { empresa?: { logo?: { datos?: unknown } | null } | null } | null;
      return archivo?.empresa?.logo?.datos === logo.datos;
    } catch {
      return false;
    }
  }

  /**
   * El logo que ya está puesto: el de una campaña guardada, el de Tu marca o el que salió del editor. Si trae su placa de noche, no se le
   * ofrece fondo blanco. Si es claro y no la trae, se rehace con ella: sobre blanco no se veía. El de una campaña ya activada no se toca, ni
   * al abrirla ni al recargar: habría que activarla de nuevo. El que se elige en su lugar, sí.
   */
  async function mirarElLogoDeAntes(): Promise<void> {
    const logo = f.logo, turno = turnoDelLogo, sigue = (): boolean => !desmontado && turno === turnoDelLogo && f.logo?.datos === logo?.datos;
    if (!logo || f.placa || f.blanco) return;
    const hecho = esElFirmado(logo) ? { logo, placa: await (deps.logoConPlaca ?? logoConPlaca)(logo) } : await vestirElLogo(logo);
    if (!hecho.placa || !sigue()) return;
    const deMiMarca = esPropia() && esElDe(deps.marca?.leer()?.logo?.b);
    if (deMiMarca && !pendienteDeGuardar) return ponerSinGuardar(hecho.logo, true);
    cambiarSoloAca({ t: "logo", valor: hecho.logo, blanco: false, placa: true });
    deps.camino?.cambioElLogo?.();
  }

  /** Vuelve a dibujar el logo con o sin fondo blanco. Sin el original (se recargó la página) solo se puede poner. */
  async function ponerFondoBlanco(): Promise<void> {
    // Mientras se prepara un logo todavía no hay a cuál ponérselo.
    if (preparandoLogo) return;
    const nuevo = !f.blanco;
    const fuente = logoOriginal ?? (nuevo && f.logo ? blobDeLogo(f.logo) : null);
    if (!fuente) {
      // Un logo guardado que ya no se puede leer no deja el botón mudo: se dice que no se pudo.
      if (nuevo && f.logo) {
        logoFallo = true;
        pintarPaso();
      }
      return;
    }
    const turno = ++turnoDelLogo;
    preparandoLogo = true;
    logoFallo = false;
    pintarPaso();
    const listo = await achicarParaVerse(fuente, nuevo);
    if (desmontado || turno !== turnoDelLogo) return;
    preparandoLogo = false;
    if (listo) {
      cambiar({ t: "logo", valor: listo.logo, blanco: nuevo && !listo.claro, placa: listo.claro });
      return;
    }
    logoFallo = true;
    pintarPaso();
  }

  /* --- abrir, bajar lo que llevo y empezar de nuevo --- */

  async function abrirArchivo(archivo: Blob): Promise<void> {
    let texto = "";
    try {
      texto = await deps.leerArchivo(archivo);
    } catch {
      texto = "";
    }
    if (desmontado) return;
    const opciones = { zonaDelNavegador: deps.zona, red: network.name, sufijo: deps.sufijo(), automaticas: automaticasDe };
    const hecho = formularioDesdeTexto(texto, opciones);
    // Un borrador a medio armar que se bajó con Bajar lo que llevo no es una campaña completa: se abre en su paso.
    const abierto = hecho.ok ? hecho.formulario : leerGuardado(texto);
    if (!abierto) {
      aviso = tx("ccNoEsCampana");
      pintarAccion();
      return;
    }
    soltarElLogo();
    revisados = new Set();
    confirmandoBorrar = false;
    cambiar({ t: "abrir", estado: abierto });
    void mirarElLogoDeAntes();
  }

  function bajarLoQueLlevo(): void {
    deps.descargar(`campana-${f.sufijo}.txt`, JSON.stringify(f, null, 2));
  }

  function empezarDeNuevo(): void {
    try {
      deps.almacen?.removeItem(CLAVE_DE_GUARDADO);
    } catch {
      /* sin almacenamiento no hay nada que borrar */
    }
    guardarElSuelto(deps.almacen, null, null);
    soltarElLogo();
    revisados = new Set();
    confirmandoBorrar = false;
    const nuevo = deps.demo ? formularioDeDemostracion(manana(), deps.zona) : conMiMarca(formularioInicial(deps.zona, deps.sufijo()));
    cambiar({ t: "abrir", estado: nuevo });
    traerMiLogo();
    // Lo recién borrado no se vuelve a guardar hasta que haya algo nuevo que guardar.
    cancelarGuardado?.();
    cancelarGuardado = null;
    pendienteDeGuardar = false;
  }

  function empezarOtra(evento: string): void {
    // Quien ya empezó la siguiente y volvió otro día no la pierde: lo cargado es de la abierta solo si comparte su nombre de evento.
    if (f.origen?.evento !== evento && !evento.split("-").includes(f.sufijo)) return;
    guardarYa();
    if (esPropia()) deps.marca?.conservar?.();
    empezarDeNuevo();
  }

  /* --- la barra de abajo --- */

  function pintarAccion(): void {
    barra.replaceChildren();
    const lineas = el("div", "ccp-lineas");
    lineas.setAttribute("role", "status");
    lineas.setAttribute("aria-live", "polite");
    const dicho: Array<{ texto: string; error: boolean }> = [];
    if (faltaVisible && horaConError() === null) {
      const valores = { ...(faltaVisible.valores ?? {}) };
      if (valores.red) valores.red = tx(CLAVE_DE_RED[valores.red as TipoDePaso]);
      dicho.push({ texto: premioSinCampo(faltaVisible)?.texto ?? fmt(faltaVisible.clave, valores), error: true });
    }
    if (ajustoGanan) dicho.push({ texto: tx("ccAjustoGananDolares"), error: false });
    if (aviso) dicho.push({ texto: aviso, error: false });
    if (f.paso === 6) {
      const armado = armadoDeAhora();
      const t = instantesDe(f);
      if (armado && cambioUnaActivada(f, armado.archivo)) dicho.push({ texto: tx("ccCambiaste"), error: false });
      // Una sola línea en el último paso: qué falta para que esté activa, y después de bajarla qué hacer con ella.
      // Si hay un error a la vista, esa es la línea: no se le suma otra.
      const hayError = dicho.some((d) => d.error);
      if (!hayError && descargada) dicho.push({ texto: tx("ccDescargada"), error: false });
      else if (!hayError && t) {
        const clave = puedeActivar() ? "ccListoLineaActivar" : "ccListoLinea";
        const abre = horaTexto(t.abreMs, f.zona, deps.idioma());
        const cuesta = puedeActivar() ? loQueCuesta() : null;
        const dia = f.fecha === hoyEn(deps.ahora(), f.zona) ? "" : fechaTexto(t.abreMs, f.zona, deps.idioma());
        const gratis = puedeActivar() ? noPaga() : {};
        dicho.push({ texto: (cuesta || gratis.gratis) && deps.camino ? deps.camino.despues("codigo", { cuesta, enMano: f.premioEnMano !== undefined, abre, dia, ...gratis }) : fmt(clave, { abre }), error: false });
      }
    } else if (deps.camino && !esAparte(f.paso) && dicho.length === 0) {
      dicho.push({ texto: deps.camino.despues(estacionDe(f.paso), { cuesta: loQueCuesta(), enMano: f.premioEnMano !== undefined, abre: "", dia: "", ...noPaga() }), error: false });
    }
    for (const linea of dicho) lineas.append(el("p", linea.error ? "ccp-error" : "ccp-linea", linea.texto));
    barra.append(lineas);
    // Los botones van apilados: el principal arriba y a lo ancho, y debajo Ver cómo queda o su alternativa.
    const fila = el("div", "ccp-botones");
    if (f.paso < 6) {
      const dice = deps.camino && esAparte(f.paso) ? deps.camino.dice("listo") : tx("ccSeguir");
      fila.append(boton(dice, "primary", seguirPaso, "ccp-seguir"), botonVerVista());
      barra.append(fila);
      return;
    }
    let correo: HTMLAnchorElement | null = null;
    const acciones = accionesDelFinal({ compartir: puedeCompartir(), activar: puedeActivar(), descargada: descargada !== null });
    for (const accion of acciones) {
      if (deps.camino && puedeActivar() && !accion.principal) continue;
      const clase = accion.principal ? "primary" : "ccp-secundario";
      if (accion.id === "activar") fila.append(boton(deps.camino?.dice("sacar-codigo") ?? tx("ccActivar"), clase, () => void activarCampana(), "ccp-activar"));
      if (accion.id === "descargar") fila.append(boton(tx("ccDescargar"), clase, () => void descargarCampana(), "ccp-descargar"));
      if (accion.id === "compartir") fila.append(boton(tx(envio || "ccCompartir"), clase, () => void compartirCampana(), "ccp-compartir"));
      if (accion.id === "mandar") {
        // Un enlace de verdad: el correo se abre con el mismo toque que baja la campaña. Con algo que falta, no se abre y lo dice.
        const mandar = el("a", clase, tx("ccCompartir"));
        mandar.id = "ccp-mandar";
        mandar.href = enlaceDeCorreo();
        mandar.addEventListener("click", (e) => {
          if (!armadoDeAhora()) e.preventDefault();
          void descargarCampana();
        });
        fila.append(mandar);
      }
      if (accion.id === "correo") {
        correo = el("a", "ccp-enlace ccp-correo", tx("ccEscribinos"));
        correo.id = "ccp-correo";
        correo.href = enlaceDeCorreo();
      }
    }
    barra.append(fila);
    if (correo) barra.append(correo);
  }

  function seguirPaso(): void {
    if (f.paso === 3 && deEmpresa()?.alDia() === false) return;
    const falta = faltasDelPaso(f, f.paso, deps.ahora(), automaticasDe(f), maximoDeGanan(f))[0];
    if (falta) {
      mostrar(falta);
      return;
    }
    // En el camino, de Cuándo y dónde se pasa al código, y lo que se abrió desde ahí vuelve ahí.
    if (deps.camino && f.paso >= 3) cambiar({ t: "llegar", paso: 6 });
    else cambiar({ t: "seguir" });
    enfocarTitulo();
  }

  /* --- la vista --- */

  /** Elige una pestaña a mano: cambia lo que muestra la vista y festeja solo al tocar Ganó. */
  function elegirPestana(pantalla: PantallaDeVista): void {
    pestanaManual = pantalla;
    festejar = pantalla === "ganaste";
    pintarPestanas();
    agendarEnvio();
  }

  /**
   * Teclado del patrón de pestañas con activación manual. Las flechas, Inicio y Fin solo mueven el foco: elegir es de Enter y
   * Espacio, que el botón ya entiende como un clic. Así recorrer con flechas no festeja ni le manda un mensaje a la vista por
   * cada paso. En columna (laptop) mueven Arriba y Abajo, en fila (celular) Izquierda y Derecha. Lo demás no se atrapa.
   */
  function moverPestanaConFlecha(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const vertical = enLaptop();
    const [atras, adelante] = vertical ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
    if (e.key !== atras && e.key !== adelante && e.key !== "Home" && e.key !== "End") return;
    const origen = e.target instanceof HTMLElement ? e.target : null;
    const indice = PANTALLAS.findIndex((p) => origen?.id === `ccp-tab-${p}`);
    if (indice < 0) return;
    const posicion = e.key === "Home" ? 0 : e.key === "End" ? PANTALLAS.length - 1 : (indice + (e.key === atras ? -1 : 1) + PANTALLAS.length) % PANTALLAS.length;
    const destino = PANTALLAS[posicion];
    if (!destino) return;
    e.preventDefault();
    document.getElementById(`ccp-tab-${destino}`)?.focus();
  }

  /** Las pestañas van en columna en la laptop y en fila en el celular: el lector de pantalla lo oye según la misma consulta del CSS. */
  function orientarPestanas(): void {
    pestanas.setAttribute("aria-orientation", enLaptop() ? "vertical" : "horizontal");
  }

  function pintarPestanas(): void {
    // Las pestañas se dibujan de nuevo al tocarlas: el foco vuelve a la que tenía.
    conservarFoco(() => {
      pestanas.replaceChildren();
      pestanas.setAttribute("role", "tablist");
      pestanas.setAttribute("aria-label", tx("ccVistaTitulo"));
      orientarPestanas();
      const actual = pestanaActual();
      for (const pantalla of PANTALLAS) {
        const b = boton(tx(CLAVE_DE_PESTANA[pantalla]), "ccp-pestana", () => elegirPestana(pantalla), `ccp-tab-${pantalla}`);
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", String(actual === pantalla));
        b.setAttribute("aria-controls", "ccp-panel");
        // Solo la elegida entra con Tab: de ahí se recorre con las flechas.
        b.tabIndex = actual === pantalla ? 0 : -1;
        pestanas.append(b);
      }
      marco.setAttribute("aria-labelledby", `ccp-tab-${actual}`);
      volver.textContent = tx("ccCerrarVista");
    });
  }

  /** La vista a pantalla completa es un diálogo: la columna de los pasos queda inerte mientras está abierta. */
  function pintarVista(): void {
    vista.classList.toggle("ccp-vista-abierta", vistaAbierta);
    // A pantalla completa el celular es un espejo y no se maneja con teclado: Tab no entra a él y el foco no se pierde adentro.
    if (vistaAbierta) iframe.tabIndex = -1;
    else iframe.removeAttribute("tabindex");
    columna.classList.toggle("ccp-oculta", vistaAbierta);
    columna.toggleAttribute("inert", vistaAbierta);
    if (vistaAbierta) {
      vista.setAttribute("role", "dialog");
      vista.setAttribute("aria-modal", "true");
      vista.setAttribute("aria-label", tx("ccVistaTitulo"));
      return;
    }
    vista.removeAttribute("role");
    vista.removeAttribute("aria-modal");
    vista.removeAttribute("aria-label");
  }

  /** Cierra la vista y le devuelve el foco al botón que la abrió. */
  function cerrarVista(): void {
    vistaAbierta = false;
    pintarVista();
    atrasDeLaVista?.cerrar();
    document.getElementById("ccp-ver-vista")?.focus();
  }

  volver.addEventListener("click", cerrarVista);
  pestanas.addEventListener("keydown", moverPestanaConFlecha);
  /** Si la ventana pasa a laptop con la vista abierta (se gira el celular o se agranda la ventana), la vista ya está al lado: se cierra. */
  function alCambiarLaConsulta(): void {
    orientarPestanas();
    pintarTarjeta();
    if (!vistaAbierta || !enLaptop()) return;
    // En laptop Volver se esconde: si el foco estaba en la vista (Volver, una pestaña o el espejo), pasa a la pestaña elegida.
    const teniaElFoco = vista.contains(document.activeElement);
    vistaAbierta = false;
    pintarVista();
    atrasDeLaVista?.cerrar();
    if (teniaElFoco) pestanas.querySelector<HTMLElement>('.ccp-pestana[aria-selected="true"]')?.focus();
  }
  consultaDeLaptop?.addEventListener("change", alCambiarLaConsulta);

  /**
   * Un toque o un clic adentro del espejo le da el foco a su documento, y ahí la trampa de Tab no oye las teclas. El espejo sigue
   * recibiendo toques (hay que poder desplazarlo con el dedo), pero el foco vuelve en el cuadro siguiente a la pestaña elegida.
   */
  function alPerderElFocoLaVentana(): void {
    if (!vistaAbierta || document.activeElement !== iframe) return;
    deps.cuadro(() => {
      if (desmontado || !vistaAbierta || document.activeElement !== iframe) return;
      (pestanas.querySelector<HTMLElement>('.ccp-pestana[aria-selected="true"]') ?? volver).focus();
    });
  }
  window.addEventListener("blur", alPerderElFocoLaVentana);

  /** Con la vista abierta, Escape la cierra y Tab no sale de ella hacia lo que quedó detrás. */
  const alTocarTecla = (e: KeyboardEvent): void => {
    if (!vistaAbierta || enLaptop()) return;
    if (e.key === "Escape") {
      e.preventDefault();
      cerrarVista();
      return;
    }
    if (e.key !== "Tab") return;
    // Con Tab solo se llega a Volver y a la pestaña elegida (las otras y el espejo de la vista tienen tabindex -1). Una pestaña con
    // el foco, elegida o no, cuenta como la elegida para el orden: de ahí Tab y Mayús+Tab van a Volver, y de Volver a la elegida.
    // Se decide siempre a mano para que el foco no caiga en el espejo ni salga del diálogo.
    const elegida = pestanas.querySelector<HTMLElement>('.ccp-pestana[aria-selected="true"]');
    if (!elegida) return;
    const activo = document.activeElement;
    e.preventDefault();
    if (activo === volver) elegida.focus();
    else if (activo instanceof HTMLElement && pestanas.contains(activo)) volver.focus();
    else if (e.shiftKey) elegida.focus();
    else volver.focus();
  };
  document.addEventListener("keydown", alTocarTecla);

  /* --- el dibujo de todo --- */

  /**
   * El premio de la tarjeta chica, el mismo que dice la vista en vivo, y si es de muestra. Sin monto elegido ni premio en mano la
   * vista dice 40 dólares marcados como muestra: la tarjeta no repite esa cifra que nadie eligió, dice el texto de muestra.
   */
  function premioDeLaTarjeta(): { texto: string; muestra: boolean } {
    const idioma = deps.idioma();
    if (f.premioEnMano !== undefined) {
      const escrito = f.premioEnMano.trim();
      const premioEnMano = escrito === ""
        ? { es: deps.dic("es", "ccMuestraPremio"), en: deps.dic("en", "ccMuestraPremio") }
        : { es: escrito, en: escrito };
      return { texto: textoDelPremio({ premios: Array.from({ length: f.ganan }, () => 0n), premioEnMano }, idioma), muestra: escrito === "" };
    }
    if (f.monto === null) return { texto: tx("ccMuestraPremio"), muestra: true };
    return { texto: textoDelPremio({ premios: premios() }, idioma), muestra: false };
  }

  /** Los logos que ya se leyeron para saber si van sobre la placa oscura, por sus datos. */
  const logosClaros = new Map<string, boolean>();
  const leerLogoClaro = deps.logoClaro ?? logoEsClaro;
  const claveDelLogo = (logo: { tipo: TipoDeLogo; datos: string }): string => `${logo.tipo}:${logo.datos}`;

  /** Si un logo es claro sobre transparente. Cada logo se lee una sola vez. */
  async function esClaro(logo: { tipo: TipoDeLogo; datos: string }): Promise<boolean> {
    const clave = claveDelLogo(logo);
    const conocido = logosClaros.get(clave);
    if (conocido !== undefined) return conocido;
    const claro = await leerLogoClaro(logo).catch(() => false);
    logosClaros.set(clave, claro);
    return claro;
  }

  /** Si el logo es claro, pasa su placa a la oscura. Si mientras tanto cambió el logo, no hace nada. */
  function ponerPlacaDelLogo(placa: HTMLElement, logo: { tipo: TipoDeLogo; datos: string }): void {
    const conocido = logosClaros.get(claveDelLogo(logo));
    placa.classList.toggle("ccp-tarjeta-placa-oscura", conocido === true);
    if (conocido !== undefined) return;
    void esClaro(logo).then((claro) => {
      if (claro && placa.isConnected && f.logo?.datos === logo.datos) placa.classList.add("ccp-tarjeta-placa-oscura");
    });
  }

  /**
   * La tarjeta chica del paso 1 en el celular: la marca (el logo sobre su placa y el nombre), el color y el premio, tal como los
   * muestra la vista en vivo. Sin nombre o sin premio dice el texto de muestra, marcado como tal. Es decorativa: un lector de
   * pantalla no la anuncia, porque lo mismo ya está en los campos del formulario.
   */
  function pintarTarjeta(): void {
    tarjeta.replaceChildren();
    const mostrarla = f.paso === 1 && !enLaptop();
    tarjeta.hidden = !mostrarla;
    if (!mostrarla) return;
    if (f.logo) {
      const placa = el("span", "ccp-tarjeta-placa");
      const logo = el("img", "ccp-tarjeta-logo");
      logo.alt = "";
      logo.src = ["data:", f.logo.tipo, ";base64,", f.logo.datos].join("");
      placa.append(logo);
      ponerPlacaDelLogo(placa, f.logo);
      tarjeta.append(placa);
    }
    const color = el("span", "ccp-tarjeta-color");
    color.style.background = f.color ? `var(--cmp-${f.color})` : "var(--magenta)";
    const nombre = f.nombre.trim();
    const marca = el("span", nombre === "" ? "ccp-tarjeta-marca ccp-tarjeta-muestra" : "ccp-tarjeta-marca", nombre || tx("ccMuestraMarca"));
    const premio = premioDeLaTarjeta();
    const textoPremio = el("span", premio.muestra ? "ccp-tarjeta-premio ccp-tarjeta-muestra" : "ccp-tarjeta-premio", premio.texto);
    const textos = el("span", "ccp-tarjeta-textos");
    textos.append(marca, textoPremio);
    tarjeta.append(color, textos);
  }

  function pintarPaso(): void {
    conservarFoco(() => {
      seccion.replaceChildren();
      const enCamino = deps.camino && (f.paso === 3 ? deps.camino.dice("titulo-cuando") : f.paso === 6 && puedeActivar() ? deps.camino.dice("titulo-codigo") : "");
      const titulo = el("h1", "ccp-titulo", enCamino || tx(clavePaso(f.paso)));
      titulo.id = "ccp-titulo";
      titulo.tabIndex = -1;
      const cuerpo = [paso1, paso2, paso3, paso4, paso5, paso6][f.paso - 1]?.() ?? el("div");
      seccion.append(titulo);
      // Lo primero que lee una empresa que recién llega: qué es esto. Pegado al título y no en el cuerpo, que en la compu ya entra justo.
      if (f.paso === 1 && !deps.camino) seccion.append(el("p", "ccp-linea ccp-que-es", tx("ccQueEs")));
      seccion.append(cuerpo);
      const montos = seccion.querySelector<HTMLElement>(".ccp-montos:not(.ccp-agregar):not(.ccp-pestanas-bases)");
      if (montos) {
        montos.id = "ccp-monto";
        montos.tabIndex = -1;
      }
      caraDelCreador()?.paso(f.paso, seccion, f);
    });
  }

  function pintarTodo(): void {
    pintarArriba();
    pintarTarjeta();
    pintarPaso();
    pintarAccion();
    pintarPestanas();
    pintarVista();
  }

  /** Aplica una acción: guarda, avisa a la vista y dibuja. Al escribir no se dibuja el paso para no perder el teclado. */
  function cambiar(a: Accion, repintar = true): void {
    const antes = f;
    f = reducir(f, a);
    if (a.t === "abrir") {
      ajustoGanan = bajoDeGanan(f);
      f = conLosMoldesDeHoy(alModo(f));
      tocado.clear();
    } else if (f.ganan !== antes.ganan) ajustoGanan = false;
    if (!sinDevolver && (a.t === "nombre" || a.t === "logo" || a.t === "color") && esPropia() && f[a.t] !== antes[a.t]) tocado.add(a.t);
    // Lo que se abre desde la última parada tiene su propio Atrás.
    if (deps.camino && esAparte(f.paso) !== esAparte(antes.paso)) deps.camino.aparte?.(esAparte(f.paso));
    if (a.t !== "seguir" && a.t !== "ir" && a.t !== "llegar") descargada = null;
    // El lugar que era el nombre del negocio lo sigue.
    if (deps.empresa && a.t === "nombre" && antes.lugar !== "" && antes.lugar === antes.nombre.trim()) f = { ...f, lugar: f.nombre.trim() };
    if (f.paso !== antes.paso || a.t === "abrir") pestanaManual = null;
    faltaVisible = null;
    aviso = a.t === "fecha" && f.horasDeAntes && f.abre !== antes.abre ? avisoDelAjuste(f, f.horasDeAntes) : "";
    if (a.t !== "ir") guardarPronto();
    agendarEnvio();
    if (repintar) pintarTodo();
    else {
      pintarTarjeta();
      pintarAccion();
    }
  }

  function ir(paso: NumeroDePaso): void {
    cambiar({ t: "ir", paso });
    enfocarTitulo();
  }

  entradaDeArchivo.addEventListener("change", () => {
    const elegido = entradaDeArchivo.files?.[0];
    if (elegido) void abrirArchivo(elegido);
    entradaDeArchivo.value = "";
  });

  // La vista avisa cuando está lista y recién ahí se le manda el estado: antes de eso no hay quién escuche.
  pintarTodo();
  if (retomada) void mirarElLogoDeAntes();
  else traerMiLogo();
  dejarDeMedir = deps.escala(caja, (escala) => caja.style.setProperty("--ccp-escala", String(escala)));
  if (deps.tusDisponible) {
    void deps
      .tusDisponible()
      .then((hay) => (hay === true ? mostrarTusCampanas() : undefined))
      .catch(() => undefined);
  }

  return {
    pintar: () => {
      iframe.title = tx("ccVistaTitulo");
      pintarTodo();
      agendarEnvio();
    },
    formulario: () => f,
    camino,
    irA,
    vestirElLogo: async (logo) => (await vestirElLogo(logo)).logo,
    suelto,
    ponerMarca: (nombre, logo, soloAca = false) => {
      if (soloAca) {
        // Lo que se cambió antes acá sí va a Tu marca.
        guardarYa();
        if (nombre && !f.nombre.trim()) cambiarSoloAca({ t: "nombre", valor: nombre }, false);
        if (!logo || f.logo) return pintarTodo();
        return void ponerLogo(logo, (l, placa) => cambiarSoloAca({ t: "logo", valor: l, blanco: false, placa }));
      }
      // Lo que se probó se ofrece también a Tu marca, aunque la campaña ya lo tuviera de una prueba que se cerró.
      if (nombre && nombre !== f.nombre) cambiar({ t: "nombre", valor: nombre }, false);
      else if (nombre && esPropia()) tocado.add("nombre");
      if (logo && logo.datos !== f.logo?.datos) return void ponerLogo(logo, (l, placa) => cambiar({ t: "logo", valor: l, blanco: false, placa }));
      if (!logo && f.logo) {
        soltarElLogo();
        cambiar({ t: "logo", valor: null, blanco: false });
      } else if (logo && esPropia()) tocado.add("logo");
      guardarPronto();
      pintarTodo();
    },
    empezarOtra,
    tuMarca,
    desmontar: () => {
      guardarYa();
      desmontado = true;
      window.removeEventListener("pagehide", guardarYa);
      document.removeEventListener("visibilitychange", alOcultar);
      document.removeEventListener("keydown", alTocarTecla);
      window.removeEventListener("message", alRecibir);
      consultaDeLaptop?.removeEventListener("change", alCambiarLaConsulta);
      window.removeEventListener("blur", alPerderElFocoLaVentana);
      dejarDeMedir();
      raiz.replaceChildren();
    },
  };
}
