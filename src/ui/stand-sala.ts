import { $ } from "../dom";
import { onLangChange, t } from "../i18n";
import { app } from "../state";
import { mantenerDespierta, soltarDespierta } from "./despierta";
import { enStand } from "../ensayo-modo";
import { descifrarNombre } from "../sala/cifra";
import { type EstadoDeConexion, type NombreDeSala, type Sala, cerrarSala, crearSala, enlaceDeSala, escucharSala, nombresEnSala, quitarNombreEnSala } from "../sala/cliente";
import { comprobarNombre } from "../sala/filtro";
import { HOLGURA_DE_LA_PANTALLA } from "../sala/nombre-de-sala";
import { pintarQr, precargarQr } from "./qr";
import { seAgranda } from "./qr-tocar";
import { BORRADO, BUSCAR, esSuNombre, renglonDe, type Seguido, seguirRenglones, type Suyo } from "./stand-renglon";
import { hayNombresSinLlevar, preguntarAntesDeSalir } from "./stand-sala-salida";
import { parseNames, setList } from "./participants";
import {
  alAvisarEnStand,
  alPreguntarPorElQr,
  alSalirDelStand,
  alSoltarLaLista,
  nombresParaLaSiguiente,
  otraRonda,
  repintarGuia,
  soltarResultadoDelStand,
} from "./stand";
import { avisarError } from "../errores/aviso";

/**
 * La sala por QR, en la pantalla del stand: la gente escanea, escribe su nombre
 * en el celular y aparece acá, en la lista de la ronda de ejemplo.
 *
 * Para anotarse no hace falta nada, y estos nombres solo alimentan rondas de
 * ejemplo (modo stand): nunca van a un sorteo sellado ni a un comprobante. El
 * registro de equipos con cupón, donde sí hace falta la cuenta de quien anota
 * a su equipo, se lleva en `equipos-sala.ts`. La clave que descifra los nombres la
 * genera esta pestaña y viaja solo en el QR, después del `#`; el servicio
 * (`workers/sala`) guarda bytes que no puede leer. Si no hay señal para crear la
 * sala, o se cae a media feria, el stand sigue escribiendo los nombres en la
 * compu, que es lo que dice el aviso.
 *
 * La sala vive en la pestaña (`sessionStorage`): si la pantalla se recarga,
 * vuelve a pedir los nombres cifrados y sigue. Cerrar la pestaña no cierra la
 * sala: se apaga sola a las 10 h, o con Cerrar el QR.
 */

const CLAVE = "tinkazo.sala";

/** `linea` y `dice` son su renglón del cuadro, que se sigue mientras lo editan (`stand-renglon.ts`). */
interface Entrada extends Seguido {
  nombre: string;
  estado: "ok" | "revisar";
  /** Igual a un nombre que ya estaba: espera en «Para revisar». */
  repetido?: boolean;
  /** Cuando llegó, ese nombre ya estaba escrito a mano en la lista. Es un solo renglón: su celular se lo dice (`stand-avisa.ts`). */
  aMano?: boolean;
  /** La línea que ocupaba en la lista al quitarlo: si no se pudo quitar de verdad, vuelve a su lugar. */
  lugar?: number;
  /** Al quitarlo no había ningún renglón suyo que sacar: si se deshace, tampoco hay nada que volver a poner. */
  sinRenglon?: boolean;
  /** Ya está en la lista de la ronda de ahora (o en la que se jugó). Si no, entra a la que sigue. */
  puesta: boolean;
}

let sala: Sala | null = null;
/** El QR que se está cerrando: ya no se ve ni se escucha, y se cierra de verdad cuando vence su Deshacer. */
let cerrando: Sala | null = null;
/** Ya hubo un QR en esta pantalla: el botón para armar otro dice Armar otro QR. */
let yaHuboQr = false;
const entradas = new Map<number, Entrada>();
/** Los que quien atiende dejó pasar con «Mostrar»: sobreviven a una recarga. */
const dejados = new Set<number>();
/** Nombres que se quitaron estando ya en la ronda que se jugó: no entran a la siguiente. */
let quitadosDeLaRonda: string[] = [];
/** Llegadas que todavía no entraron al cuadro: sobreviven al cierre del QR y esperan la ronda siguiente. */
let pendientesDeLaSiguiente: string[] = [];
let escucha: { parar: () => void } | null = null;
type Aviso = import("./stand-avisa").AvisaALosCelulares | null;
/** Les dice a los celulares si la ronda empezó y quién salió. Baja con el primer QR: si no llega, el stand anda igual. */
let avisa: Aviso = null;
let estadoRed: EstadoDeConexion = "conectando";
let mensaje = "";
/** Los que llegaron y esta pantalla no pudo descifrar: de otra clave, o basura. */
const ilegibles = new Set<number>();
/** Los que salieron de la sala: no vuelven a entrar aunque se estén descifrando, y su celular lo sabe. Sobreviven a una recarga. */
const quitados = new Set<number>();
/** Los de una tanda anterior (Empezar con gente nueva): si su número vuelve a llegar, por ejemplo al recargar, no entra. */
const archivados = new Set<number>();
/** Nombres que ya estaban en el cuadro al volver a una sala: cada renglón se come una sola llegada, para no repetirlo. */
const yaEnElCuadro = new Map<string, number>();
/** Lo que estaba en el cuadro al volver a una sala, y los que se sumaron con un QR anterior: no se sabe si los escribieron a mano, y no se dice. */
const deAntes = new Set<string>();
/** Los números que ya llevaban esa marca antes de una recarga. */
const eranIguales = new Set<number>();
/** El cuadro como estaba la última vez que se miró: contra eso se sigue cada renglón. */
let lineasVistas: string[] = [];
/** Cómo quedaron los renglones que se corrigieron a mano, y vacío el que se borró. Sobrevive a una recarga: si no, su nombre volvía a entrar. */
const corregidos = new Map<number, string>();
/**
 * Lo de un QR que se está cerrando de verdad, mientras la sala contesta. Si no se pudo cerrar vuelve tal cual: quién se sumó, a quién
 * quitaron o borraron a mano y quiénes eran de antes. Vaciarlo antes de saberlo hacía volver a la lista a quien habían borrado.
 */
interface EnVuelo {
  entradas: Map<number, Entrada>;
  dejados: Set<number>;
  ilegibles: Set<number>;
  quitados: Set<number>;
  archivados: Set<number>;
  corregidos: Map<number, string>;
  /** `yaEnElCuadro`: si la página se recargó sin señal, los nombres todavía no habían vuelto a llegar. */
  ya: Map<string, number>;
  avisa: Aviso;
}
const enVuelo = new Map<Sala, EnVuelo>();
/** Con más ilegibles que esto, alguien está llenando la sala: se avisa que conviene abrir otra. */
const TOPE_ILEGIBLES = 20;

/** La sala que todavía recibe gente: también la que se está cerrando, mientras se puede deshacer. */
const abiertaTodavia = (): Sala | null => sala ?? cerrando;

/** Todos los que se sumaron, también los de un QR que se está cerrando: si no se pudo, siguen siendo de quienes eran. */
const todas = (): Entrada[] => [entradas, ...[...enVuelo.values()].map((v) => v.entradas)].flatMap((x) => [...x.values()]);

/** La sala queda guardada hasta que se confirma que se cerró: si la página se recarga antes, el QR vuelve abierto y se puede cerrar otra vez. */
function guardar(): void {
  try {
    const abierta = abiertaTodavia(), [s, x] = abierta ? ([abierta, { dejados, archivados, quitados, corregidos, entradas }] as const) : ([...enVuelo].pop() ?? []);
    if (s && x) sessionStorage.setItem(CLAVE, JSON.stringify({ sala: s, dejados: [...x.dejados], archivados: [...x.archivados], quitados: [...x.quitados], corregidos: [...x.corregidos], iguales: [...x.entradas].filter(([, e]) => e.aMano).map(([n]) => n) }));
    else sessionStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento, la sala dura lo que la página */
  }
}

function leerGuardada(): { sala: Sala; dejados: number[]; archivados: number[]; quitados: number[]; corregidos: [number, string][]; iguales: number[] } | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(CLAVE) ?? "null") as {
      sala?: Sala;
      dejados?: number[];
      archivados?: number[];
      quitados?: number[];
      corregidos?: [number, string][];
      iguales?: number[];
    } | null;
    if (!x?.sala || typeof x.sala.id !== "string" || typeof x.sala.token !== "string" || typeof x.sala.clave !== "string") return null;
    if (x.sala.vence && x.sala.vence < Date.now()) return null;
    return {
      sala: x.sala,
      dejados: Array.isArray(x.dejados) ? x.dejados : [],
      archivados: Array.isArray(x.archivados) ? x.archivados : [],
      quitados: Array.isArray(x.quitados) ? x.quitados : [],
      corregidos: Array.isArray(x.corregidos) ? x.corregidos : [],
      iguales: Array.isArray(x.iguales) ? x.iguales : [],
    };
  } catch {
    return null;
  }
}

/** Si en esta pestaña quedó un QR abierto que todavía no venció: quien lo escanea se sigue anotando. */
export const haySalaGuardada = (): boolean => leerGuardada() !== null;

/* ------------------------------------------------------------- la lista */

/** Se está soltando la ronda y volviendo a poner la lista: el cuadro queda vacío un instante, y eso no es que borraron a todos. */
let seSuelta = false;
/** Sigue el renglón de cada uno en el cuadro. Se llama con cada cambio, y antes de usar el renglón de alguien. `escrito`: lo escribieron ahí. */
function mirarElCuadro(escrito = false): void {
  const cuadro = document.getElementById("ta");
  if (seSuelta || !(cuadro instanceof HTMLTextAreaElement)) return;
  const ahora = cuadro.value.split("\n");
  seguirRenglones(lineasVistas, ahora, todas().filter((e) => e.puesta), escrito, !app.frozen && (escrito || document.activeElement === cuadro));
  lineasVistas = ahora;
  let cambio = false;
  for (const [n, e] of entradas) {
    const dice = !e.puesta ? undefined : e.linea === BORRADO ? "" : e.linea >= 0 && e.dice !== e.nombre ? e.dice : undefined;
    if (corregidos.get(n) === dice) continue;
    cambio = true;
    if (dice === undefined) corregidos.delete(n);
    else corregidos.set(n, dice);
  }
  if (!cambio) return;
  guardar();
  // A quien borraron o corrigieron a mano, su celular se lo dice ahora y no recién en la ronda que sigue.
  queueMicrotask(() => avisa?.alDia());
}

/** La lista de la ronda es el cuadro de texto. Sellada, no se toca: lo que llegue espera a la que sigue. */
function agregarALista(e: Entrada): void {
  if (app.frozen || e.puesta) return;
  mirarElCuadro();
  // Ya estaba en el cuadro (se volvió a la sala): se marca puesta y no se repite.
  const ya = yaEnElCuadro.get(e.dice) ?? 0, lugar = e.lugar;
  e.lugar = e.sinRenglon = undefined;
  e.linea = BUSCAR;
  e.puesta = true;
  if (ya > 0) {
    yaEnElCuadro.set(e.dice, ya - 1);
    return mirarElCuadro();
  }
  const ta = $<HTMLTextAreaElement>("ta"), lineas = ta.value.trim() ? ta.value.replace(/\s+$/, "").split("\n") : [];
  lineas.splice(lugar !== undefined && lugar <= lineas.length ? lugar : lineas.length, 0, e.dice);
  setList(lineas.join("\n"));
  mirarElCuadro();
}

/** El nombre sin distinguir mayúsculas ni espacios de más. */
function clave(nombre: string): string {
  return nombre.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase();
}

const suyo = (e: Entrada): Suyo => ({ nombre: e.nombre, renglon: e.linea >= 0 ? e.dice : undefined });
/** Los demás que están en la lista. */
const losDemas = (e: Entrada): Entrada[] => todas().filter((x) => x !== e && x.puesta);
/** Borraron su renglón a mano y no hay otro que sea el suyo: no está en la lista. */
const borrada = (e: Entrada): boolean => e.puesta && e.linea === BORRADO && renglonDe(suyo(e), lineasVistas, losDemas(e).map(suyo)) < 0;

/**
 * Saca su renglón del cuadro, aunque lo hayan corregido a mano: si no, al corregir su nombre desde el celular quedaba dos veces. Nunca el
 * de otra persona: si el suyo ya no está, no se saca nada.
 */
function quitarDeLaLista(e: Entrada): void {
  const lineas = $<HTMLTextAreaElement>("ta").value.split("\n"), demas = losDemas(e), deOtros = new Set(demas.map((x) => x.linea));
  const i = e.linea >= 0 && esSuNombre(e.nombre, e.dice) ? e.linea : renglonDe(suyo(e), lineas.map((l, k) => (deOtros.has(k) ? "" : l)), demas.map(suyo));
  e.sinRenglon = i < 0;
  if (i < 0) return;
  e.lugar = i;
  e.dice = lineas[i]?.trim() || e.nombre;
  lineas.splice(i, 1);
  setList(lineas.join("\n"));
}

/** Con la ronda en marcha la lista no se toca: su renglón sale de la que sigue. Si es el mismo de otra persona que sigue jugando, se queda. */
function quitarDeLaQueSigue(e: Entrada, van: readonly string[]): void {
  // Comparte el renglón con quien se escribió a mano: esa persona sigue jugando.
  if (e.aMano) return void (e.sinRenglon = true);
  const demas = losDemas(e).map(suyo), dice = van[renglonDe(suyo(e), van, demas)];
  const cuantos = van.filter((x) => x === dice).length - demas.filter((x) => van[renglonDe(x, van, [])] === dice).length;
  e.sinRenglon = dice === undefined || cuantos < 1;
  if (dice === undefined || e.sinRenglon) return;
  e.dice = dice;
  quitadosDeLaRonda.push(dice);
}

/** Guarda las llegadas que aún no tienen renglón, sin repetir un nombre ya reservado para la ronda siguiente. */
function juntarPendientes(): void {
  const vistos = new Set(pendientesDeLaSiguiente.map(clave));
  for (const e of entradas.values()) {
    if (e.estado !== "ok" || e.puesta) continue;
    const k = clave(e.nombre);
    if (!vistos.has(k)) pendientesDeLaSiguiente.push(e.nombre);
    vistos.add(k);
    e.puesta = true;
  }
}

/** Lo que cambia en la lista cuando termina una ronda y empieza otra: los que se quitaron salen, los que llegaron entran. */
function paraLaSiguiente(): { quitar: string[]; sumar: string[] } {
  juntarPendientes();
  const sumar = pendientesDeLaSiguiente;
  pendientesDeLaSiguiente = [];
  const quitar = quitadosDeLaRonda;
  quitadosDeLaRonda = [];
  return { quitar, sumar };
}

/* ---------------------------------------------------------- los nombres */

async function llego(n: number, dato: string): Promise<void> {
  const s = abiertaTodavia();
  if (!s || entradas.has(n)) return;
  // Vuelve a llegar porque la página se recargó antes de sacarlo de la sala: se saca ahora, así esa persona se puede anotar otra vez.
  if (archivados.has(n) || quitados.has(n)) return void sacarDeLaSala(s, [n]);
  const claro = await descifrarNombre(s.clave, dato);
  // Se cerró la sala o quitaron este número mientras se descifraba: no hay nada que agregar.
  if (abiertaTodavia() !== s || quitados.has(n)) return;
  if (claro === null) {
    // De otra clave, o roto: no se muestra, y tampoco queda ocupando un lugar de los 400 de la sala.
    ilegibles.add(n);
    void quitarNombreEnSala(s, n);
    if (ilegibles.size > TOPE_ILEGIBLES) pintar();
    return;
  }
  const v = comprobarNombre(claro, HOLGURA_DE_LA_PANTALLA);
  if (v.estado === "descartar") {
    // Un enlace, un nombre vacío o que no entra (más de 60 letras y el margen): no se muestra, y tampoco queda en el objeto.
    void quitarNombreEnSala(s, n);
    quitados.add(n);
    guardar();
    return pintar();
  }
  const k = clave(v.nombre);
  const repetido = !dejados.has(n) && [...entradas.values()].some((x) => clave(x.nombre) === k);
  const e: Entrada = { nombre: v.nombre, estado: (v.estado === "revisar" || repetido) && !dejados.has(n) ? "revisar" : "ok", puesta: false, repetido, linea: BUSCAR, dice: corregidos.get(n) || v.nombre };
  // Lo habían borrado de la lista antes de recargar: sigue afuera.
  if (corregidos.get(n) === "") (e.puesta = true), (e.linea = BORRADO);
  if (e.estado === "ok" && !e.puesta) {
    mirarElCuadro();
    e.aMano = eranIguales.has(n) || (!deAntes.has(e.dice) && !quitadosDeLaRonda.includes(e.dice) && lineasVistas.some((l) => l.trim() === e.dice));
  }
  entradas.set(n, e);
  if (e.aMano) guardar();
  if (e.estado === "ok") agregarALista(e);
  // Se sumó mientras el QR se cerraba: entra igual, y el aviso lo cuenta.
  if (cerrando && deshacible) {
    deshacible.texto = textoDeCerrado(cuantosQuedan());
    pintarDeshacer();
  }
  pintar();
}

function alQuitado(n: number): void {
  mirarElCuadro();
  if (!archivados.has(n)) quitados.add(n);
  guardar();
  const e = entradas.get(n);
  if (!e) return;
  entradas.delete(n);
  dejados.delete(n);
  corregidos.delete(n);
  if (e.puesta) {
    if (app.frozen) quitarDeLaQueSigue(e, app.frozen.names);
    else quitarDeLaLista(e);
  }
  pintar();
}

/** Quitar un nombre: sale de las fichas y de la lista enseguida, y de la sala a los cinco segundos, salvo Deshacer. */
function quitar(n: number): void {
  const s = sala;
  const e = entradas.get(n);
  if (!s || !e) return;
  const dejado = dejados.has(n);
  alQuitado(n);
  ofrecerDeshacer(
    t("standSalaQuitado").replace("{nombre}", e.nombre),
    () => reponer(n, e, dejado),
    () => void quitarDeVerdad(s, n, e, dejado),
  );
}

/** Vuelve a poner un nombre que se había quitado: en las fichas y, si estaba, en su renglón de la lista. */
function reponer(n: number, e: Entrada, dejado: boolean): void {
  quitados.delete(n);
  const i = e.puesta && app.frozen ? quitadosDeLaRonda.lastIndexOf(e.dice) : -1;
  if (i >= 0) quitadosDeLaRonda.splice(i, 1);
  else if (!e.sinRenglon) e.puesta = false;
  entradas.set(n, e);
  if (dejado) dejados.add(n);
  if (sala) guardar();
  if (e.estado === "ok") agregarALista(e);
}

/** Saca el nombre de la sala. Si no se puede, vuelve a la lista y se avisa: si no, aparecería de nuevo al recargar. */
async function quitarDeVerdad(s: Sala, n: number, e: Entrada, dejado: boolean): Promise<void> {
  const bien = await quitarNombreEnSala(s, n);
  if (bien) {
    if (mensaje === t("standSalaErrQuitar")) {
      mensaje = "";
      pintar();
    }
    return;
  }
  if (sala !== s) return;
  reponer(n, e, dejado);
  mensaje = t("standSalaErrQuitar");
  avisarError("standSalaErrQuitar", "sala", undefined, "#sala-error");
  pintar();
}

function mostrar(n: number): void {
  const e = entradas.get(n);
  if (!e || e.estado === "ok") return;
  e.estado = "ok";
  dejados.add(n);
  guardar();
  agregarALista(e);
  pintar();
}

/* ------------------------------------------------------------ deshacer */

/** Cuánto dura la oferta de Deshacer. */
const DESHACER_MS = 5_000;

/** Lo último que se puede deshacer: qué se dice, cómo se vuelve atrás y qué se hace si nadie lo deshace. */
interface Deshacible {
  texto: string;
  volver: () => void;
  confirmar: () => void;
  reloj: number;
}

let deshacible: Deshacible | null = null;

/** Ofrece Deshacer por cinco segundos. Si había otra oferta, esa se confirma ahora: solo se deshace lo último. */
function ofrecerDeshacer(texto: string, volver: () => void, confirmar: () => void = () => undefined): void {
  confirmarYa();
  const reloj = window.setTimeout(confirmarYa, DESHACER_MS);
  deshacible = { texto, volver, confirmar, reloj };
  pintarDeshacer();
}

/** Lo que estaba en oferta pasa a ser definitivo, sin esperar. */
function confirmarYa(): void {
  const d = deshacible;
  if (!d) return;
  deshacible = null;
  window.clearTimeout(d.reloj);
  d.confirmar();
  pintarDeshacer();
}

/** Descarta la oferta sin deshacer ni confirmar: la página se va y lo que importa se hace aparte. */
function olvidarOferta(): void {
  if (deshacible) window.clearTimeout(deshacible.reloj);
  deshacible = null;
  pintarDeshacer();
}

/** Deshacer: vuelve atrás lo último, que ya no se confirma. */
function deshacer(): void {
  const d = deshacible;
  if (!d) return;
  deshacible = null;
  window.clearTimeout(d.reloj);
  d.volver();
  pintarDeshacer();
  pintar();
}

/** La línea de Deshacer, debajo de los avisos de la sala. */
function pintarDeshacer(): void {
  const linea = document.getElementById("sala-deshacer");
  const texto = document.getElementById("sala-deshacer-t");
  if (!linea || !texto) return;
  texto.textContent = deshacible?.texto ?? "";
  linea.hidden = deshacible === null;
  // Mientras se puede deshacer, esa es la única acción de la tarjeta: no se arma otro QR por un toque accidental.
  const crear = document.getElementById("sala-crear");
  if (crear) crear.hidden = deshacible !== null;
  document.dispatchEvent(new Event(CAMBIO_LA_SALA));
}

/* ------------------------------------------------------------ la sala */

/** `sigue`: el aviso a los celulares que ya venía andando con esa sala. */
function empezarAEscuchar(s: Sala, vistos: number[] = [], sigue: Aviso = null): void {
  escucha?.parar();
  if (avisa !== sigue) avisa?.parar();
  avisa = sigue;
  if (!sigue) void import("./stand-avisa").then((m) => {
    if (abiertaTodavia() !== s || avisa) return;
    const suya = (): Pick<EnVuelo, "entradas" | "quitados" | "archivados"> => enVuelo.get(s) ?? { entradas, quitados, archivados };
    avisa = m.avisarALosCelulares(s, {
      quienes: () => {
        mirarElCuadro();
        return [...suya().entradas].map(([n, e]) => ({ n, ...suyo(e), puesta: e.puesta, revisar: e.estado === "revisar", borrada: borrada(e), ...(e.aMano ? { aMano: true } : {}) }));
      },
      quitados: () => suya().quitados,
      desde: () => (suya().archivados.size > 0 ? Math.max(...suya().archivados) + 1 : 0),
    });
  }).catch(() => undefined);
  estadoRed = "conectando";
  escucha = escucharSala(
    s,
    {
      alNombre: (n, d) => void llego(n, d),
      alQuitado: alQuitado,
      alEstado: (e) => {
        estadoRed = e;
        // La absorción solo evita repetir lo recuperado. Con la escucha en vivo, una llegada nueva siempre escribe su renglón.
        if (e === "en-vivo") yaEnElCuadro.clear();
        pintar();
      },
      alCerrada: () => {
        // Venció (10 h) o la cerró otra pestaña: no hay más que escuchar.
        mensaje = t("standSalaVencida");
        olvidar();
        pintar();
      },
    },
    {},
    vistos,
  );
}

function olvidar(): void {
  recordarLosDeAntes();
  eranIguales.clear();
  escucha?.parar();
  avisa?.parar();
  escucha = avisa = null;
  sala = cerrando = null;
  dejados.clear();
  corregidos.clear();
  archivados.clear();
  ilegibles.clear();
  quitados.clear();
  yaEnElCuadro.clear();
  pendientesDeLaSiguiente = [];
  guardar();
}

/** Los de este QR siguen en la lista. Si escanean el que viene, su nombre ya está ahí y no lo escribió nadie a mano. */
function recordarLosDeAntes(): void {
  for (const e of entradas.values()) if (!e.aMano) deAntes.add(e.dice);
}

/** Cuenta los renglones del cuadro antes de volver a escuchar una sala. */
function contarLoQueYaEsta(): void {
  yaEnElCuadro.clear();
  for (const linea of $<HTMLTextAreaElement>("ta").value.split("\n")) {
    const nombre = linea.trim();
    if (!nombre) continue;
    yaEnElCuadro.set(nombre, (yaEnElCuadro.get(nombre) ?? 0) + 1);
    deAntes.add(nombre);
  }
}

/** Sigue con una sala que ya tenía nombres: una recarga, o salir del stand sin poder cerrarla. */
function seguirConLaSala(s: Sala): void {
  contarLoQueYaEsta();
  sala = s;
  guardar();
  empezarAEscuchar(s);
}

async function crear(): Promise<void> {
  const boton = $<HTMLButtonElement>("sala-crear");
  boton.disabled = true;
  confirmarYa();
  mensaje = t("standSalaCreando");
  pintar();
  void precargarQr();
  try {
    sala = await crearSala();
    yaHuboQr = true;
    mensaje = "";
    guardar();
    empezarAEscuchar(sala);
    ponerGrande(true);
  } catch (e) {
    const motivo = e instanceof Error ? e.message : "otro";
    const clave = motivo === "red" ? "standSalaErrRed" : motivo === "cupo-ip" ? "standSalaErrCupoIp" : motivo === "cupo-dia" ? "standSalaErrCupoDia" : "standSalaErrOtro";
    mensaje = t(clave);
    avisarError(clave, "sala", e, "#sala-error");
  }
  boton.disabled = false;
  pintar();
}

/**
 * Empezar con gente nueva: vacía la lista y las fichas sin cerrar el QR. El mismo QR sigue sirviendo y no se arma otro.
 * Los que estaban quedan archivados: si su número vuelve a llegar, no entra. Se puede deshacer por cinco segundos.
 */
function empezarConGenteNueva(): void {
  const s = sala;
  if (!s || (app.frozen && !app.drawn)) return;
  // Con un resultado a la vista primero se suelta: el QR sigue abierto y la lista queda lista para otra gente.
  if (app.frozen && app.drawn && !soltarResultadoDelStand()) return;
  const texto = $<HTMLTextAreaElement>("ta").value;
  const antes = new Map(entradas);
  for (const n of antes.keys()) archivados.add(n);
  entradas.clear();
  setList("");
  guardar();
  pintar();
  ofrecerDeshacer(t("standSalaNuevaMsg"), () => {
    // Las llegadas posteriores siguen en `entradas`: se unen al texto recuperado sin escribir dos veces el mismo nombre.
    const nuevos = [...entradas.values()].filter((e) => e.estado === "ok" && e.puesta);
    const nombres = texto.split("\n").filter((linea) => linea.trim());
    const vistos = new Set(nombres.map(clave));
    for (const e of nuevos) {
      const k = clave(e.nombre);
      if (!vistos.has(k)) nombres.push(e.nombre);
      vistos.add(k);
    }
    const clavesNuevas = new Set(nuevos.map((e) => clave(e.nombre)));
    for (const [n, e] of antes) {
      archivados.delete(n);
      e.linea = BUSCAR;
      // Con una ronda cerrada, lo recuperado no estaba en esa lista y espera a la siguiente.
      if (e.estado === "ok") e.puesta = app.frozen ? clavesNuevas.has(clave(e.nombre)) : true;
      entradas.set(n, e);
    }
    // El cuadro de una ronda cerrada no se toca: sus nombres son exactamente los que ya entraron en ella.
    if (!app.frozen) setList(nombres.join("\n"));
    guardar();
  }, () => void sacarDeLaSala(s, [...antes.keys()]));
}

/** Cuánto se espera para volver a sacar de la sala a quien no se pudo: cada vez el doble, hasta el tope. */
const OTRA_VEZ_MS = 3_000, OTRA_VEZ_TOPE_MS = 30_000;

/**
 * Los de antes salen también de la sala: no ocupan lugar, y quien quiera jugar otra vez se anota de nuevo con el mismo nombre. Mientras
 * uno siga ahí, ese celular espera su lugar (`workers/sala/src/pagina.ts`): si no se pudo, se vuelve a probar hasta que salga.
 */
async function sacarDeLaSala(s: Sala, numeros: readonly number[]): Promise<void> {
  let faltan = [...numeros];
  for (let espera = OTRA_VEZ_MS; ; espera = Math.min(espera * 2, OTRA_VEZ_TOPE_MS)) {
    const quedan: number[] = [];
    for (let i = 0; i < faltan.length; i += 8) await Promise.all(faltan.slice(i, i + 8).map(async (n) => ((await quitarNombreEnSala(s, n)) ? 0 : quedan.push(n))));
    faltan = quedan;
    if (faltan.length === 0) return;
    await new Promise((r) => setTimeout(r, espera));
    if (sala !== s && cerrando !== s && !enVuelo.has(s)) return;
  }
}

/** El aviso al cerrar: cuántos nombres siguen en la lista. */
function textoDeCerrado(quedan: number): string {
  if (quedan === 0) return t("standSalaCerrado0");
  if (quedan === 1) return t("standSalaCerrado1");
  return t("standSalaCerradoN").replace("{n}", String(quedan));
}

/** Quienes siguen en la lista, con los que ya se anotaron en su celular y esperan la ronda siguiente. */
const cuantosQuedan = (): number => parseNames().length + [...entradas.values()].filter((e) => e.estado === "ok" && !e.puesta).length;

/**
 * Cerrar el QR: deja de verse enseguida, y se cierra de verdad a los cinco segundos, salvo Deshacer. Mientras tanto la sala sigue tomando
 * gente (alguien ya lo había escaneado), así que se la sigue escuchando: entra a la lista como cualquiera.
 * Los nombres que ya están en la lista se quedan: son de la ronda. Lo guardado en la pestaña se borra recién al cerrar
 * de verdad: si la página se recarga antes, el QR vuelve abierto y no queda una sala sin pantalla.
 */
function cerrar(): void {
  const s = sala;
  if (!s) return;
  sala = null;
  cerrando = s;
  yaHuboQr = true;
  pintar();
  ofrecerDeshacer(textoDeCerrado(cuantosQuedan()), () => reabrir(s), () => void cerrarDeVerdad(s));
}

/** Deshacer el cierre: el mismo QR vuelve a estar a la vista. */
function reabrir(s: Sala): void {
  if (cerrando !== s) return;
  cerrando = null;
  sala = s;
}

/**
 * Cierra el QR en el servicio. Lo de esta sala se aparta antes de esperar la respuesta: si mientras tanto se arma otro QR, no se mezclan.
 * Si el servicio no lo cierra y no hay otro abierto, vuelve a estar abierto como estaba, con el aviso.
 */
async function cerrarDeVerdad(s: Sala): Promise<void> {
  if (cerrando !== s) return;
  cerrando = null;
  escucha?.parar();
  // A los celulares se les sigue avisando hasta que la sala se cierre: todavía están ahí.
  const suyo: EnVuelo = { entradas: new Map(entradas), dejados: new Set(dejados), ilegibles: new Set(ilegibles), quitados: new Set(quitados), archivados: new Set(archivados), corregidos: new Map(corregidos), ya: new Map(yaEnElCuadro), avisa };
  enVuelo.set(s, suyo);
  escucha = avisa = null;
  const sabidos = new Set([...entradas.keys(), ...quitados, ...archivados, ...ilegibles]);
  const esperaban = [...entradas.values()].filter((e) => e.estado === "ok" && !e.puesta), yaPendientes = [...pendientesDeLaSiguiente];
  // Cerrar el QR no puede borrar a quien ya vio su alta en el celular: esos nombres pasan a la ronda siguiente.
  juntarPendientes();
  recordarLosDeAntes();
  entradas.clear();
  dejados.clear();
  ilegibles.clear();
  quitados.clear();
  archivados.clear();
  yaEnElCuadro.clear();
  corregidos.clear();
  guardar();
  // El último que entró puede no haber llegado hasta acá, y al cerrar la sala su nombre se borra: se la lee una vez más antes. Si no se
  // pudo leer, no se cierra.
  const quedaron = await nombresEnSala(s);
  const sumados: string[] = [];
  for (const x of quedaron ?? []) if (!sabidos.has(x.n)) sumados.push(...(await sumarAlUltimo(s, x, suyo)));
  const bien = quedaron !== null && (await cerrarSala(s));
  // Si ya no está, se salió del stand mientras tanto y se cerró ahí.
  if (!enVuelo.delete(s) || bien || abiertaTodavia()) {
    guardar();
    return suyo.avisa?.parar();
  }
  // Quien esperaba la ronda que sigue la sigue esperando, salvo que ya haya empezado mientras tanto.
  for (const e of esperaban) {
    const i = pendientesDeLaSiguiente.indexOf(e.nombre);
    if (i < 0) continue;
    e.puesta = false;
    e.linea = BUSCAR;
    if (!yaPendientes.includes(e.nombre)) pendientesDeLaSiguiente.splice(i, 1);
  }
  for (const [n, e] of suyo.entradas) entradas.set(n, e);
  for (const [n, dice] of suyo.corregidos) corregidos.set(n, dice);
  for (const [de, a] of [[suyo.dejados, dejados], [suyo.ilegibles, ilegibles], [suyo.quitados, quitados], [suyo.archivados, archivados]] as const) for (const n of de) a.add(n);
  // Los que se sumaron recién ya tienen su renglón: cuando la sala los vuelva a entregar no se repiten.
  yaEnElCuadro.clear();
  for (const [nombre, cuantos] of suyo.ya) yaEnElCuadro.set(nombre, cuantos);
  for (const nombre of sumados) {
    yaEnElCuadro.set(nombre, (yaEnElCuadro.get(nombre) ?? 0) + 1);
    deAntes.add(nombre);
  }
  sala = s;
  guardar();
  mirarElCuadro();
  // Se vuelve a pedir todo: quien ya está no se repite, y a quien habían quitado se lo saca de la sala si seguía ahí.
  empezarAEscuchar(s, [], suyo.avisa);
  mensaje = t("standSalaErrCerrar");
  avisarError("standSalaErrCerrar", "sala", undefined, "#sala-error");
  pintar();
}

/** Quien se sumó justo antes del cierre entra a la lista, o a la que sigue si la ronda ya empezó. Un repetido o uno para revisar, no. Devuelve a quien quedó escrito en la lista. */
async function sumarAlUltimo(s: Sala, { d, r = [] }: NombreDeSala, de: EnVuelo): Promise<string[]> {
  const claro = await descifrarNombre(s.clave, d), v = claro === null ? null : comprobarNombre(claro, HOLGURA_DE_LA_PANTALLA);
  if (!enVuelo.has(s) || v?.estado !== "ok" || [...parseNames(), ...pendientesDeLaSiguiente].some((x) => clave(x) === clave(v.nombre))) return [];
  for (const n of r) sacarElDeAntes(n, de);
  const espera = Boolean(app.frozen);
  if (espera) pendientesDeLaSiguiente.push(v.nombre);
  else agregarALista({ nombre: v.nombre, estado: "ok", puesta: false, linea: BUSCAR, dice: v.nombre });
  pintar();
  return espera ? [] : [v.nombre];
}

/** Corrigió su nombre justo antes del cierre: el de antes sale de la lista, o de la que sigue si esperaba. Si no, jugaba dos veces. */
function sacarElDeAntes(n: number, de: EnVuelo): void {
  mirarElCuadro();
  const e = de.entradas.get(n);
  if (!e) return;
  de.entradas.delete(n);
  de.corregidos.delete(n);
  de.quitados.add(n);
  const i = e.linea === BUSCAR ? pendientesDeLaSiguiente.indexOf(e.nombre) : -1;
  if (i >= 0) pendientesDeLaSiguiente.splice(i, 1);
  else if (e.puesta && app.frozen) quitarDeLaQueSigue(e, app.frozen.names);
  else if (e.puesta) quitarDeLaLista(e);
}

/* ------------------------------------------------------------- la vista */

let qrDe = "";
let ultimoAviso = "";

/**
 * Con menos de dos personas en la lista, lo que toca es mostrar el QR: es el botón de color. Con dos o más, el de color
 * es Empezar la ronda (`participants.ts` le pone la clase), y el del QR queda como uno más. Nunca dos de color.
 */
function pintarCrear(): void {
  const boton = document.getElementById("sala-crear");
  if (!boton) return;
  // Después de un QR, en el mismo lugar: Armar otro QR.
  const clave = yaHuboQr ? "standSalaOtro" : "standSalaCrear";
  boton.dataset.i = clave;
  boton.textContent = t(clave);
  const toca = !(document.getElementById("btn-freeze")?.classList.contains("primary") ?? false);
  boton.classList.toggle("primary", toca);
  boton.classList.toggle("ghost", !toca);
}

/** Lo que cambia con la lista y con el paso, también sin sala abierta. */
function pintarSegunLaLista(): void {
  pintarCrear();
  pintarEmpezar();
  pintarNueva();
  pintarVerQr();
}

/** Si la pantalla grande del QR está abierta. */
const enGrande = (): boolean => $("stand-sala").classList.contains("grande");

/** Abre o cierra la pantalla grande: el QR, la marca, cuántos hay, Empezar la ronda y los nombres que van llegando. */
function ponerGrande(si: boolean): void {
  $("stand-sala").classList.toggle("grande", si);
  // Se proyecta mientras la gente se anota: la compu no se apaga sola.
  (si ? mantenerDespierta : soltarDespierta)("stand-qr");
  $("sala-grande").textContent = t(si ? "standSalaGrandeCerrar" : "standSalaGrande");
  $("sala-grande").setAttribute("aria-expanded", String(si));
  pintarSegunLaLista();
  pintarListas();
}

/** Empezar la ronda desde la pantalla grande: se cierra y arranca la ronda, o la que sigue si el resultado está a la vista. */
function empezarDesdeLaPantalla(): void {
  ponerGrande(false);
  if (app.frozen && app.drawn) {
    otraRonda();
    return;
  }
  $<HTMLButtonElement>("btn-freeze").click();
}

/** Empezar la ronda, en la pantalla grande: con cuántas personas, cuántas faltan, o Otra ronda con el resultado a la vista. */
function pintarEmpezar(): void {
  const boton = document.getElementById("sala-empezar");
  if (!(boton instanceof HTMLButtonElement)) return;
  if (app.frozen && app.drawn) {
    boton.textContent = t("standOtra");
    boton.disabled = false;
    return;
  }
  if (app.frozen) {
    boton.textContent = t("standEnMarcha");
    boton.disabled = true;
    return;
  }
  const n = parseNames().length;
  const faltan = 2 - n;
  if (faltan > 0) {
    boton.textContent = faltan === 1 ? t("standSalaFalta1") : t("standSalaFaltanN").replace("{n}", String(faltan));
    boton.disabled = true;
    return;
  }
  boton.textContent = t("standSalaEmpezarN").replace("{n}", String(n));
  const empezar = document.getElementById("btn-freeze");
  boton.disabled = empezar instanceof HTMLButtonElement && empezar.disabled;
}

/** Empezar con gente nueva: con un QR abierto, algo en la lista y ninguna ronda en curso. */
function pintarNueva(): void {
  const boton = document.getElementById("sala-nueva");
  if (boton instanceof HTMLButtonElement) {
    const rondaEnCurso = app.frozen !== null && !app.drawn;
    boton.disabled = !sala || rondaEnCurso || parseNames().length === 0;
  }
}

/** Ver el QR en grande, en el final de la ronda: solo con un QR abierto. */
function pintarVerQr(): void {
  const boton = document.getElementById("stand-qr");
  if (boton) boton.hidden = sala === null;
}

/** El aviso de que cambió algo de la sala: el QR, quienes llegaron o lo que se dice de ellos. Lo oye la pantalla del mundo. */
export const CAMBIO_LA_SALA = "tinkazo:stand-sala";

/** Alguien que se sumó con su celular. `espera`: llegó con la ronda en marcha y entra en la que sigue. */
export interface QuienSeSumo {
  n: number;
  nombre: string;
  espera: boolean;
}

/** Quienes se sumaron con su celular, en el orden en que llegaron. Los que están para revisar todavía no cuentan. */
export const quienesSeSumaron = (): QuienSeSumo[] =>
  [...entradas].filter(([, e]) => e.estado === "ok").map(([n, e]) => ({ n, nombre: e.nombre, espera: !e.puesta }));

/** El enlace del QR abierto, o vacío si no hay ninguno. */
export const enlaceDelQr = (): string => (sala === null ? "" : enlaceDeSala(sala));

/** Quita a quien se sumó con su celular, con el mismo Deshacer que su cruz de la tarjeta. Dice si esa persona era de la sala. */
export function quitarDeLaSala(nombre: string): boolean {
  const suya = [...entradas].reverse().find(([, e]) => e.estado === "ok" && e.nombre === nombre);
  if (!sala || !suya) return false;
  quitar(suya[0]);
  return true;
}

function pintar(): void {
  pintarLaTarjeta();
  avisa?.alDia();
  document.dispatchEvent(new Event(CAMBIO_LA_SALA));
}

function pintarLaTarjeta(): void {
  const panel = document.getElementById("stand-sala");
  if (!panel) return;
  const abierta = sala !== null;
  $("sala-cerrada").hidden = abierta;
  $("sala-abierta").hidden = !abierta;
  const error = $("sala-error");
  const aviso = mensaje || (sala && ilegibles.size > TOPE_ILEGIBLES ? t("standSalaIlegibles") : "");
  error.textContent = aviso;
  error.hidden = !aviso;
  // Un aviso nuevo se trae al centro de la vista: arriba lo tapa la cabecera y la banda fija del stand, y abajo puede quedar fuera.
  if (aviso && aviso !== ultimoAviso) error.scrollIntoView({ block: "center" });
  ultimoAviso = aviso;
  pintarSegunLaLista();
  repintarGuia();
  // Sin QR no hay pantalla grande que mostrar: venció, o se cerró desde otra pestaña.
  if (!sala && enGrande()) ponerGrande(false);
  if (!sala) {
    qrDe = "";
    return;
  }
  const enlace = enlaceDeSala(sala);
  if (qrDe !== enlace) {
    qrDe = enlace;
    const img = $<HTMLImageElement>("sala-qr-img");
    seAgranda(img, "anotarse");
    // 300 px: se lee a 2 m con la pantalla en la mesa, y "Ver el QR en grande" lo lleva a toda la pantalla.
    void pintarQr(img, enlace, 300);
  }
  $("sala-estado").textContent = t(estadoRed === "en-vivo" ? "standSalaEnVivo" : estadoRed === "sondeo" ? "standSalaSondeo" : "standSalaConectando");
  $("sala-estado").dataset.estado = estadoRed;
  pintarListas();
}

/** El número tiene su propio tamaño: la cuenta se lee de lejos sin agrandar también toda la frase. */
function pintarCuenta(cantidad: number): void {
  const el = $("sala-cuenta");
  if (cantidad === 0) {
    el.textContent = t("standSalaVacia");
    return;
  }
  const plantilla = cantidad === 1 ? t("standSalaCuenta1") : t("standSalaCuentaN");
  const partes = plantilla.split(cantidad === 1 ? "1" : "{n}");
  if (partes.length !== 2) {
    el.textContent = plantilla.replace("{n}", String(cantidad));
    return;
  }
  const numero = document.createElement("strong");
  numero.textContent = String(cantidad);
  el.replaceChildren(partes[0] ?? "", numero, partes[1] ?? "");
}

/** La tarjeta sigue el orden de llegada. En grande manda lo último: hasta 30 nombres y una ficha con los que faltan. */
function pintarListas(): void {
  const ok = [...entradas.entries()].filter(([, e]) => e.estado === "ok");
  const revisar = [...entradas.entries()].filter(([, e]) => e.estado === "revisar");
  pintarCuenta(ok.length);
  const panel = $("stand-sala");
  panel.dataset.tramo = ok.length <= 6 ? "hasta-6" : ok.length <= 12 ? "7-12" : ok.length <= 24 ? "13-24" : "25-mas";
  const grande = enGrande();
  const visibles = grande ? ok.slice(-30).reverse() : ok;
  const nombres = $("sala-nombres");
  fila(nombres, visibles, (n) => quitar(n));
  if (grande && ok.length > 30) {
    const li = document.createElement("li");
    li.className = "ss-mas";
    const texto = document.createElement("span");
    texto.className = "ss-nombre";
    texto.textContent = t("standYMas").replace("{n}", String(ok.length - 30));
    li.append(texto);
    nombres.append(li);
  }
  const rev = $("sala-revisar");
  rev.hidden = revisar.length === 0;
  fila($("sala-revisar-lista"), revisar, (n) => quitar(n), "standSalaMostrar", mostrar);
}

/** Una lista de nombres con una cruz por nombre (y Mostrar, si hace falta). Los nombres van con `textContent`: nunca como HTML. */
function fila(ul: HTMLElement, items: [number, Entrada][], alQuitar: (n: number) => void, claveMostrar?: string, alMostrar?: (n: number) => void): void {
  const nuevo = document.createDocumentFragment();
  for (const [n, e] of items) {
    const li = document.createElement("li");
    const nombre = document.createElement("span");
    nombre.className = "ss-nombre";
    nombre.textContent = e.nombre;
    li.append(nombre);
    if (e.repetido) {
      const r = document.createElement("em");
      r.className = "ss-rep";
      r.textContent = t("standSalaRepetido");
      li.append(r);
    }
    if (claveMostrar && alMostrar) {
      const m = document.createElement("button");
      m.type = "button";
      m.className = "mini";
      m.textContent = t(claveMostrar);
      m.setAttribute("aria-label", `${t(claveMostrar)}: ${e.nombre}`);
      m.addEventListener("click", () => alMostrar(n));
      li.append(m);
    }
    const q = document.createElement("button");
    q.type = "button";
    q.className = "mini ss-quitar";
    q.textContent = "✕";
    const quitarA = t("standSalaQuitarAria").replace("{nombre}", e.nombre);
    q.setAttribute("aria-label", quitarA);
    q.title = quitarA;
    q.addEventListener("click", () => alQuitar(n));
    li.append(q);
    nuevo.append(li);
  }
  ul.replaceChildren(nuevo);
}

/** Se llama una vez, con la herramienta armada. */
export function initStandSala(): void {
  $("sala-crear").addEventListener("click", () => void crear());
  $("sala-cerrar").addEventListener("click", () => cerrar());
  $("sala-grande").addEventListener("click", () => ponerGrande(!enGrande()));
  nombresParaLaSiguiente(paraLaSiguiente);
  alSoltarLaLista((si) => {
    seSuelta = si;
    if (!si) mirarElCuadro();
  });
  alAvisarEnStand((texto) => {
    mensaje = texto;
    pintar();
  });
  alSalirDelStand(async () => {
    // Hacer un sorteo de verdad: el QR se cierra y se borra lo que tenía, sin esperar más de un instante. Un cierre que
    // esperaba su Deshacer se hace ahora, porque la página se va, y el que todavía leía a los últimos no los espera más.
    const s = sala ?? cerrando, salas = [...(s ? [s] : []), ...enVuelo.keys()];
    if (salas.length === 0) return true;
    olvidarOferta();
    cerrando = null;
    const bien = await Promise.race([Promise.all(salas.map((x) => cerrarSala(x))).then((r) => r.every(Boolean)), new Promise<boolean>((r) => setTimeout(() => r(false), 1500))]);
    if (bien) {
      enVuelo.clear();
      olvidar();
      return true;
    }
    // No se pudo: el QR y su llave se quedan (se borra solo a las 10 horas), a la vista, y se avisa.
    if (s && !sala) seguirConLaSala(s);
    mensaje = t("standSalaErrSalir");
    pintar();
    return false;
  });
  onLangChange(() => {
    $("sala-grande").textContent = t($("stand-sala").classList.contains("grande") ? "standSalaGrandeCerrar" : "standSalaGrande");
    pintar();
  });
  // La sala sigue donde estaba si se recargó la pantalla en el modo stand.
  document.addEventListener("tinkazo:stand", () => {
    const g = leerGuardada();
    if (!g || sala || enVuelo.size > 0) return;
    for (const n of g.dejados) dejados.add(n);
    for (const n of g.archivados) archivados.add(n);
    for (const n of g.quitados) quitados.add(n);
    for (const [n, dice] of g.corregidos) corregidos.set(n, dice);
    for (const n of g.iguales) eranIguales.add(n);
    yaHuboQr = true;
    seguirConLaSala(g.sala);
    pintar();
  });
  // La guía de arriba pregunta si hay un QR abierto.
  alPreguntarPorElQr(() => sala !== null);
  // Con el QR abierto y alguien anotada, cerrar la pestaña pierde la clave de los nombres: el navegador pregunta antes. También mientras
  // el QR se termina de cerrar: si la página se va, queda abierto sin nadie que lo mire.
  preguntarAntesDeSalir(() => enVuelo.size > 0 || sala !== null && hayNombresSinLlevar(entradas.values(), Boolean(app.frozen && app.drawn)));
  // El botón de color sigue a la lista: al escribir, al cambiar de paso y al entrar al stand.
  document.addEventListener("tinkazo:paso", pintarSegunLaLista);
  document.addEventListener("tinkazo:stand", pintarSegunLaLista);
  document.getElementById("ta")?.addEventListener("input", pintarSegunLaLista);
  // Cada renglón se sigue con cada tecla, antes de que la lista se pinte. Y cuando la lista se pinta sola: alguien se sumó o se sacó con un
  // botón, que no es corregir un renglón.
  document.addEventListener("input", (e) => { if ((e.target as Element | null)?.id === "ta") mirarElCuadro(true); }, true);
  // Al salir del cuadro con un renglón vacío, a esa persona la borraron. Después de salir: cambiar de pestaña no es salir.
  document.addEventListener("focusout", (e) => { if ((e.target as Element | null)?.id === "ta") queueMicrotask(() => mirarElCuadro()); });
  const lista = document.getElementById("names");
  if (lista) new MutationObserver(() => mirarElCuadro()).observe(lista, { childList: true });
  document.addEventListener("tinkazo:paso", () => mirarElCuadro());
  // Escribir los nombres a mano: lleva al cuadro, con el foco.
  document.getElementById("stand-a-mano")?.addEventListener("click", () => {
    const cuadro = $<HTMLTextAreaElement>("ta");
    cuadro.focus({ preventScroll: true });
    cuadro.scrollIntoView?.({ block: "center" });
  });
  document.getElementById("sala-empezar")?.addEventListener("click", empezarDesdeLaPantalla);
  document.getElementById("sala-nueva")?.addEventListener("click", empezarConGenteNueva);
  document.getElementById("sala-deshacer-b")?.addEventListener("click", deshacer);
  document.getElementById("stand-qr")?.addEventListener("click", () => ponerGrande(true));
  // Escape cierra la pantalla grande, como Volver.
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && enGrande()) ponerGrande(false);
  });
  if (enStand()) pintar();
}
