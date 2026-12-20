/**
 * Los fallos de la llave en las pantallas (paquete F): de lo que devuelve preparar el aparato (`ResultadoDePreparar`) o el
 * toque de sellar (`ResultadoDelToque`), a uno de los fallos del diseño (F1 a F8 y los demás finales), con lo que se dice de
 * la lista y la acción principal. Puro y sin textos: la vista (`vista.ts`) pone las palabras.
 *
 * Reglas del diseño (decisión 18): lo que falla dice si la lista se selló o no y ofrece una salida; una sola acción
 * principal; nunca se ofrece crear otra cuenta como reemplazo; al segundo fallo seguido de lo mismo, la principal pasa a
 * Sellar de otra forma.
 */
import type { ResultadoDePreparar } from "./aparato";
import type { CodigoDeCeremonia } from "./ceremonia";
import type { Motivo } from "./contrato-portero";
import type { ResultadoDelToque } from "./desbloqueo";

export type Fallo =
  /** No se desbloqueó: la persona canceló o el sistema no dejó. */
  | "F1"
  /** El navegador de una app: la llave vive en el navegador. */
  | "F2a"
  /** El aparato no puede: no tiene un bloqueo con huella, cara o clave (el navegador dice que no lo soporta). */
  | "F2b"
  /**
   * El aparato hizo la llave, pero lo que dio no se puede usar para sellar (otra curva, una credencial demasiado larga, un
   * registro que no cierra). No es que le falte el bloqueo: la pantalla no dice eso.
   */
  | "F2c"
  /** El servicio no contestó, y lo que se pidió no salió. */
  | "F3"
  /** Lo que se mandó pudo haber salido y no se sabe: se pregunta, nunca se firma otra cosa. */
  | "F3-incierto"
  /**
   * El servicio no dijo en qué quedó un sello que pudo salir, y la red sí: no entró y ya no puede entrar (pasó la hora límite de
   * su ronda sin que el sorteo esté). La lista no se selló, y recién ahora se ofrece sellarla de otra forma.
   */
  | "F3-no-entro"
  /** Tope de preparar aparatos (del día, de los 30 días, por hora o por conexión, o la bolsa de crear): cuál lo dice la vista. */
  | "F4a"
  /** Tope de sellos con la llave por ahora (la bolsa de las últimas 24 horas). */
  | "F4b"
  /** Tope de sellos del mes de la persona. */
  | "F4b-mes"
  /** Ya preparó varios aparatos (las 4 activas). */
  | "F4c"
  /** No se pudo comprobar el aparato o lo que firmó: por cuidado no se sigue. */
  | "F5"
  /** Este aparato ya no puede sellar: su cuenta cambió (alterada). Se sigue avisando en cada toque. */
  | "F5b"
  /**
   * Este aparato ya no puede sellar porque su cuenta se marcó perdida (desde otro aparato) o el portero no la conoce: el aparato
   * la olvidó y se puede preparar de nuevo (decisión del 9-dic). La principal es Preparar este celular.
   */
  | "F5b-perdida"
  /** Se pasó el tiempo de la ronda. */
  | "F6"
  /** Hay que entrar con Google otra vez (solo para el estado y para crear, nunca frena un sello). */
  | "F7"
  /** Sin sorteos oficiales. */
  | "F8"
  /** El sello lo pudo haber hecho otro envío con la misma firma: la lista pudo quedar sellada. */
  | "ajeno"
  /** Entró y falló, o no entró: se puede probar de nuevo con otro toque. */
  | "no-se-pudo"
  /** La llave está apagada (en el portero o para esta página). */
  | "apagada"
  /** Algo que la persona no arregla: escribir a Tinkazo. */
  | "ayuda"
  /** El navegador no deja guardar nada. */
  | "sin-almacen"
  /** Este aparato tiene a medias la preparación de otra cuenta de Google. */
  | "otra-cuenta";

/** Lo que se dice de la lista: no se selló, no se sabe todavía, o pudo quedar sellada por otro envío. */
export type LaLista = "no-sellada" | "no-se-sabe" | "pudo-quedar";

/**
 * La acción principal de un fallo. `probar-de-nuevo` repite lo último que hizo la persona (otro toque de sellar, o preparar
 * de nuevo con el mismo par), `preguntar` solo pregunta (nunca firma), `otra-forma` cierra y sigue por el camino de hoy,
 * `cupon` lo mismo con la caja del cupón, `google` es el botón de Google (F7).
 */
export type AccionDelFallo = "probar-de-nuevo" | "preguntar" | "otra-forma" | "cupon" | "abrir-afuera" | "copiar-enlace" | "volver-a-la-lista" | "google" | "preparar-aparato";

export interface DefinicionDeFallo {
  lista: LaLista;
  principal: AccionDelFallo;
  /** Al segundo fallo seguido de lo mismo, la principal pasa a Sellar de otra forma (y lo de antes queda de texto). */
  alSegundoOtraForma: boolean;
}

export const FALLOS: Readonly<Record<Fallo, DefinicionDeFallo>> = {
  F1: { lista: "no-sellada", principal: "probar-de-nuevo", alSegundoOtraForma: true },
  // Abrir en el navegador, en un toque. Copiar el enlace queda de respaldo (`vista.ts`).
  F2a: { lista: "no-sellada", principal: "abrir-afuera", alSegundoOtraForma: false },
  F2b: { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
  F2c: { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
  F3: { lista: "no-sellada", principal: "probar-de-nuevo", alSegundoOtraForma: true },
  "F3-incierto": { lista: "no-se-sabe", principal: "preguntar", alSegundoOtraForma: false },
  // El sello viejo ya no puede entrar: otra forma es segura (nunca dos sellos de la misma lista). Probar de nuevo, de texto.
  "F3-no-entro": { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
  F4a: { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
  F4b: { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
  "F4b-mes": { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
  F4c: { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
  F5: { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
  F5b: { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
  "F5b-perdida": { lista: "no-sellada", principal: "preparar-aparato", alSegundoOtraForma: false },
  F6: { lista: "no-sellada", principal: "probar-de-nuevo", alSegundoOtraForma: true },
  F7: { lista: "no-sellada", principal: "google", alSegundoOtraForma: false },
  F8: { lista: "no-sellada", principal: "cupon", alSegundoOtraForma: false },
  // Si la lista pudo quedar sellada, no se ofrece sellarla de otra forma: serían dos sellos.
  ajeno: { lista: "pudo-quedar", principal: "volver-a-la-lista", alSegundoOtraForma: false },
  "no-se-pudo": { lista: "no-sellada", principal: "probar-de-nuevo", alSegundoOtraForma: true },
  apagada: { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
  ayuda: { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
  "sin-almacen": { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
  "otra-cuenta": { lista: "no-sellada", principal: "otra-forma", alSegundoOtraForma: false },
};

/**
 * El código que acompaña a la línea de cada fallo y que nos llega (`src/errores/aviso.ts`, la tabla está en docs/errores.md). Los que
 * no están son de la persona (canceló, se pasó el tiempo, no le quedan sorteos), de su aparato o de una regla del servicio.
 */
export const CODIGO_DEL_FALLO: Readonly<Partial<Record<Fallo, string>>> = {
  F2c: "LLAVE-01",
  F3: "LLAVE-02",
  "F3-incierto": "SELLO-05",
  ajeno: "SELLO-05",
  "F3-no-entro": "LLAVE-03",
  "no-se-pudo": "LLAVE-03",
  F4b: "LLAVE-05",
  apagada: "LLAVE-05",
  F5: "LLAVE-06",
  F5b: "LLAVE-06",
  ayuda: "LLAVE-07",
};

/** La principal de un fallo, mirando si es el segundo seguido de lo mismo. */
export function principalDelFallo(f: Fallo, repetido: boolean): AccionDelFallo {
  const d = FALLOS[f];
  return repetido && d.alSegundoOtraForma ? "otra-forma" : d.principal;
}

/** Un motivo del portero, en las rutas que mandan algo a la red, como fallo. */
export function falloDelMotivo(motivo: Motivo | "perdida" | "alterada" | "rechazada" | "fallo" | "devuelto", detalle: { que?: unknown } = {}): Fallo {
  switch (motivo) {
    case "sin-sorteos":
      return "F8";
    case "cupo-mes":
      return "F4b-mes";
    case "tope-persona":
      return detalle.que === "activas" ? "F4c" : "F4a";
    case "tope-crear":
      return "F4a";
    case "ronda-cerca":
    case "firma-vieja":
    case "vencimiento":
      return "F6";
    case "llave-perdida":
    case "llave-desconocida":
    case "cuenta-alterada":
    case "perdida":
    case "alterada":
      return "F5b";
    case "firma":
      return "F5";
    case "apagado":
    case "no-existe":
    case "archivado":
      return "apagada";
    case "token":
    case "sesion":
      return "F7";
    case "fallo":
    case "devuelto":
    case "nonce-repetido":
    case "rechazada":
    case "fallo-en-red":
      return "no-se-pudo";
    case "ocupado":
    case "red":
    case "interno":
    case "ip":
    case "google":
    case "freno":
    case "creando":
    case "en-curso":
      return "F3";
    case "bolsa":
      return "F4b";
    default:
      // bloqueada, de-otra-persona, ajena, sin-llave, fallaria, no-permitida, origen, metodo, cuerpo, forma: no lo arregla
      // la persona.
      return "ayuda";
  }
}

/**
 * El fallo de lo que salió mal en la ceremonia del navegador. Solo `no-puede` (el navegador dice que el aparato no tiene cómo
 * verificar a la persona) es F2b, que dice que le falta el bloqueo. Elegir otra llave es como cancelar (F1, probar de nuevo).
 * Lo que el aparato dio y no sirve para sellar es F2c, sin culpar al bloqueo.
 */
function falloDeLaCeremonia(codigo: CodigoDeCeremonia): Fallo {
  switch (codigo) {
    case "cancelada":
    case "desbloqueo":
    case "otra-credencial":
      return "F1";
    case "rp":
      return "apagada";
    case "no-puede":
      return "F2b";
    case "ya-tiene":
    case "credencial-larga":
    case "llave":
    case "registro":
      return "F2c";
  }
}

/**
 * El fallo de una preparación, o null si no es un fallo (lista, ya tiene una llave, se está creando, preparando en otra
 * pestaña o incierta: esas tienen su propia pantalla). Un token rechazado con salida `entrar` es F7 (P0a otra vez); con
 * otra salida, la llave no anda con este sitio (`apagada`).
 */
export function falloDePreparar(r: ResultadoDePreparar): Fallo | null {
  switch (r.tipo) {
    case "lista":
    case "ya-tiene":
    case "creando":
    case "incierta":
    case "preparando":
      return null;
    case "no-se-registro":
      return falloDeLaCeremonia(r.codigo);
    case "rechazada":
      if (r.motivo === "token") return r.salida === "entrar" ? "F7" : "apagada";
      // Crear en la bolsa del día es un tope de preparar, no de sellar.
      if (r.motivo === "bolsa") return "F4a";
      return falloDelMotivo(r.motivo, { que: r.tope?.que });
    case "no-se-comprobo":
      return "F5";
    case "alterada":
      return "F5b";
    case "sin-respuesta":
      return "F3";
    case "otro-camino":
      return r.motivo === "sin-almacen" ? "sin-almacen" : "otra-cuenta";
  }
}

/** El fallo de un toque de sellar, o null si siguió (selló, se mandó, ya se está sellando) o si el botón vuelve a Revisando. */
export function falloDelToque(r: ResultadoDelToque): Fallo | null {
  switch (r.tipo) {
    case "revisando":
    case "sellado":
    case "enviado":
    case "en-curso":
      return null;
    case "no-se-desbloqueo":
      return falloDeLaCeremonia(r.codigo);
    case "no-se-comprobo":
      // El navegador no dejó guardar el sello antes de mandarlo: la pantalla de este navegador, no la de comprobar el aparato.
      return r.motivo === "sin-almacen" ? "sin-almacen" : "F5";
    case "ajeno":
      return "ajeno";
    case "rechazado":
      return falloDelMotivo(r.motivo);
    case "no-entro":
      return "no-se-pudo";
    case "tiempo":
      return "F6";
    case "incierto":
      return "F3-incierto";
  }
}
