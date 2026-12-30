/**
 * Lo último que se supo de quien está adentro (#849), en la memoria de la página y nada más. Cada vez que cambia avisa con
 * `tinkazo:confirmado`: Tu cuenta, la ventana abierta y la fila de los juegos se vuelven a dibujar.
 */
import { alSalirDelMomento } from "../ui/al-salir-del-momento";
import { enPlenoMomento } from "../ingreso/resultado-cerrado";
import { mirarLaListaCon, seEstaArmandoLaLista } from "../ingreso/tecla";
import { app } from "../state";
import { esDeUnaCampana } from "../ui/mundo/de-campana";
import { seTocoSellar } from "../ui/logo-a-tiempo";
import { laSalaMira } from "../ui/tapa-la-sala";
import { hayToqueQueEspera } from "../ui/toque-que-espera";
import { esFinal, loQueSigue, type Respuesta, type Visto } from "./estado";
import { marcasDe, yaSeVio } from "./marcas";
import type { DeEsteAparato } from "./pantalla";
import { estado, llego, type Quien } from "./servicio";

export const AVISO = "tinkazo:confirmado";

let ultimo: { persona: string; visto: Visto } | null = null;
/** A quiénes el servicio les dijo que no tiene estas rutas, porque está apagado o porque todavía no les toca: por ellas no se pregunta más hasta recargar. */
const apagados = new Set<string>();
/** Al abrir dijo que ya no se puede: hasta que conteste otra cosa no se invita en grande. */
const frenados = new Set<string>();

const avisar = (): void => void document.dispatchEvent(new Event(AVISO));

export const loUltimo = (persona: string): Visto | null => (ultimo?.persona === persona ? ultimo.visto : null);
/** Sin nadie adentro, si se lo dijo a alguien. */
export const estaApagado = (persona: string | null): boolean => (persona === null ? apagados.size > 0 : apagados.has(persona));
export const estaFrenado = (persona: string): boolean => frenados.has(persona);
/** Otra persona adentro, o nadie: lo de antes no vale. */
export function olvidar(persona: string | null = null): void {
  if (!ultimo || ultimo.persona === persona) return;
  ultimo = null;
  avisar();
}

/** Anota lo que contestó el servicio. Devuelve la misma respuesta. */
export function anotar(q: Quien, r: Respuesta): Respuesta {
  if (r.tipo === "apagado") apagados.add(q.persona);
  else if (r.tipo === "freno") frenados.add(q.persona);
  else if (r.tipo === "visto") {
    ultimo = { persona: q.persona, visto: r.visto };
    frenados.delete(q.persona);
    const { fue, volvio } = marcasDe(q.persona);
    // Terminó, o borró todo: lo que se anotó al irse ya no dice nada.
    if ((fue !== undefined || volvio) && r.visto.estado === "nada") yaSeVio(q.persona);
  } else return r;
  avisar();
  return r;
}

/** A quiénes ya se les avisó, en esta carga, desde qué conexión llegaron. */
const llegaron = new Set<string>();
async function comoVa(q: Quien): Promise<Respuesta> {
  const r = await estado(q);
  // Salió bien y falta saber que es de acá: preguntar ya cuenta como llegar, y con el vale cuenta también su otra conexión.
  if (r.tipo !== "visto" || loQueSigue(r.visto)?.estado !== "volver" || llegaron.has(q.persona)) return r;
  llegaron.add(q.persona);
  const otra = await llego(q);
  return otra?.tipo === "visto" ? otra : r;
}

let preguntando: { persona: string; r: Promise<Respuesta> } | null = null;
/** Pregunta cómo va. Dos a la vez son un solo pedido. */
export function preguntar(q: Quien): Promise<Respuesta> {
  if (apagados.has(q.persona)) return Promise.resolve({ tipo: "apagado" });
  if (preguntando?.persona === q.persona) return preguntando.r;
  const r = comoVa(q).then((x) => anotar(q, x)).finally(() => (preguntando = null));
  preguntando = { persona: q.persona, r };
  return r;
}

export const enCompu = (): boolean => navigator.maxTouchPoints === 0 && typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches;
export const deEsteAparato = (persona: string): DeEsteAparato => {
  const { volvio, fiesta } = marcasDe(persona);
  return { volvio: volvio === true, fiesta: fiesta === true, compu: enCompu() };
};

/* ---------------------------------------------------------------- seguir preguntando mientras llega el resultado */
const MINUTO = 60_000;
/**
 * Cada cuánto, según hace cuánto que se espera: cada 5 s el primer minuto, cada 20 s hasta los diez y después cada minuto. No se
 * deja nunca: la ventana dice que el resultado sale ahí, y en una compu con la página a la vista
 * nada más avisa. Con la página tapada no se pregunta.
 */
export const cadaCuanto = (hace: number): number => (hace < MINUTO ? 5_000 : hace < 10 * MINUTO ? 20_000 : MINUTO);

let dejar: (() => void) | null = null, siguiendo: string | null = null;
export function dejarDeSeguir(): void {
  dejar?.();
  dejar = siguiendo = null;
}
/** Ya se está preguntando por esa persona. */
export const seSigue = (persona: string): boolean => siguiendo === persona;

/** Pregunta hasta que haya un resultado. Llamarla de nuevo, con otra cosa que hacer al final, reemplaza a la de antes. */
export function seguir(q: Quien, alFinal: () => void): void {
  dejarDeSeguir();
  siguiendo = q.persona;
  const desde = Date.now();
  let reloj: ReturnType<typeof setTimeout> | undefined, fuera = false;
  const mirar = async (): Promise<void> => {
    clearTimeout(reloj);
    const r = await preguntar(q);
    if (fuera) return;
    if ((r.tipo === "visto" && esFinal(r.visto)) || r.tipo === "sesion" || r.tipo === "apagado") {
      dejarDeSeguir();
      if (r.tipo === "visto") alFinal();
      return;
    }
    agendar();
  };
  const agendar = (): void => {
    clearTimeout(reloj);
    if (document.visibilityState !== "hidden") reloj = setTimeout(() => void mirar(), cadaCuanto(Date.now() - desde));
  };
  const alVolver = (): void => void (document.visibilityState !== "hidden" && mirar());
  document.addEventListener("visibilitychange", alVolver);
  // Volver a la ventana con la página ya a la vista, y recuperar internet.
  for (const x of ["focus", "online"]) addEventListener(x, alVolver);
  dejar = () => {
    fuera = true;
    clearTimeout(reloj);
    document.removeEventListener("visibilitychange", alVolver);
    for (const x of ["focus", "online"]) removeEventListener(x, alVolver);
  };
  // Al recargar todavía no se sabe nada: ahí se pregunta ya.
  if (loUltimo(q.persona)) agendar();
  else void mirar();
}

/* ---------------------------------------------------------------- cuándo se puede aparecer solo */
/**
 * Desde el toque de Sellar hasta que se cierra el resultado. `enPlenoMomento` se entera del toque por el ingreso propio: donde no está
 * prendido, el toque lo dice la herramienta.
 */
export const enElSorteo = (): boolean => enPlenoMomento() || seTocoSellar() || hayToqueQueEspera();
/** Una ventana abierta. Las de armar el sorteo (Premios, Juegos, Personas) son `<dialog>`. */
const OTRAS = ".cuenta-lista, .vn-saludo, dialog[open]";
/** El celular de quien se anota o mira el sorteo de otra persona: ahí nada de esto aparece solo, ni antes ni después. */
const mirandoOtro = (): boolean => /^#(?:juntos|espectador|participante)=/.test(location.hash) || document.getElementById("vivo") !== null;
/**
 * Lo que llega solo espera a que la persona no esté haciendo nada: ni en pleno sorteo, ni con algo en grande para la sala (el código para
 * anotarse, la lista), ni armando la lista, ni juntando gente en una campaña (sus nombres llegan recién al cerrarla), ni con otra ventana abierta.
 * Se pregunta por `enPlenoMomento` y no por `enElMomento`: con el resultado cerrado ya se puede.
 */
const ocupada = (): boolean => enElSorteo() || laSalaMira() || mirandoOtro() || seEstaArmandoLaLista() || esDeUnaCampana() || document.querySelector(`.modal-back, ${OTRAS}`) !== null;
/** Lo que pidió la persona no espera a la lista. Tampoco se pone encima de otra ventana, salvo la de esta carpeta, que cambia adentro. */
const ocupadaIgual = (): boolean => enElSorteo() || laSalaMira() || mirandoOtro() || document.querySelector(`.modal-back:not(.cf-atras, .cf-tapada), ${OTRAS}`) !== null;

/**
 * `enPlenoMomento` se entera de la lista sellada por el módulo del ingreso, que no baja para quien volvió con la sesión del proveedor de
 * cuentas. Sin esto, la espera de la ronda parecía un rato libre.
 */
export const mirarLaLista = (): void => mirarLaListaCon(() => !!app.frozen);

let esperando: (() => void) | null = null;
/** Corre `hacer` una sola vez, ya o apenas se pueda. `aunqueArme`: lo pidió la persona, y no espera a la lista. */
export function cuandoSePueda(hacer: () => void, aunqueArme = false): void {
  const noSePuede = aunqueArme ? ocupadaIgual : ocupada;
  esperando?.();
  esperando = null;
  if (!noSePuede()) return hacer();
  esperando = alSalirDelMomento(noSePuede, () => {
    esperando = null;
    hacer();
  }, 1000, 7200);
}
