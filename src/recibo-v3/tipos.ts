import type { ErrorName } from "../protocol/v3/constantes";
import type { AvisoV3 } from "../stellar/v3/avisos";
import type { LecturaDeEvento } from "../stellar/v3/lecturas";
import type { MotivoDeAusencia } from "../evento-v3/personas";

/** Lo que entra y lo que sale de revisar un recibo (docs/protocolo-v3.md §13.2). */

/* ------------------------------------------------------------- lo que entra */

/** Un contrato v3 en el que se cree, con la frase de su red. */
export interface ContratoOficialV3 {
  readonly red: string;
  readonly contrato: string;
  /** El sha256 de su `.wasm`. */
  readonly wasm: string;
  readonly frase: string;
}

/** Una transacción como la cuenta el historial de la red. */
export interface TransaccionVista {
  readonly salioBien: boolean;
  readonly bloque: number;
  /** La hora de cierre del bloque, en segundos enteros. */
  readonly hora: bigint;
  readonly sobre?: string;
  /** El hash del valor devuelto y los avisos, si se pudo leer (`hashDelResultado`). */
  readonly hashDelResultado?: string | null;
}

/**
 * Lo que se pudo mirar afuera del recibo. Todo entra ya leído: acá no se le pregunta nada a nadie. Lo que no se pudo mirar no va, y
 * queda dicho en el resultado: nunca se da por bueno.
 */
export interface Testigos {
  readonly oficiales: readonly ContratoOficialV3[];
  /** Ahora, en segundos. */
  readonly ahora: bigint;
  /**
   * ¿Esa firma es la de esa ronda? Ya comprobada: es la cuenta más cara, y se hace antes y en otro hilo (`revisarConFirmas`).
   * `undefined` si no se comprobó.
   */
  readonly firmaVale: (ronda: bigint, firma: string) => boolean | undefined;
  /**
   * Lo que se anunció antes del evento, si se comprueba contra eso: su número entero, o la cuenta y la clave (§13.2, paso 1). Sin esto
   * el resultado dice que el recibo es bueno, y no que es el del evento que esperaba quien lo abre.
   */
  readonly anunciado?: { readonly numero: string } | { readonly cuenta: string; readonly clave: string } | undefined;
  /** El código que corre el contrato: el sha256 de su `.wasm`, u `otro` si su ejecutable no es un `.wasm` propio. */
  readonly codigo?: string | "otro" | null;
  /** Lo que dice el historial, por el hash que trae el recibo. */
  readonly historial?: ReadonlyMap<string, TransaccionVista>;
  /** El evento como está guardado en la red. */
  readonly estado?: LecturaDeEvento | null;
  /** Los avisos de ese evento que la red todavía tiene. */
  readonly avisos?: readonly AvisoV3[];
}

/* -------------------------------------------------------------- lo que sale */

/**
 * Lo que da rojo, con el paso de §13.2 en que cae. Uno solo de estos y el recibo no vale.
 *
 * 1. `contrato-ajeno`, `codigo-ajeno`, `otro-numero`: no es un contrato oficial, no corre el código oficial, o la cuenta y la clave
 *    del recibo no son las de la apertura. Con `detalle: "anunciado"`, el recibo es de otro evento que el que se anunció.
 * 2. `transaccion-fallida`, `sobre-distinto`, `bloque-distinto`, `hora-distinta`, `resultado-distinto`, `otra-llamada`,
 *    `tanda-salteada`, `sala-distinta`: una transacción que no es la que dice el recibo.
 * 3. `no-pasa`, `otro-evento`, `otra-apertura`, `fuera-de-orden`: al rehacer el evento, una llamada que el contrato no habría aceptado
 *    (`detalle` trae su error), que es de otro evento o de otra apertura de la misma clave, o que entró antes que la que la precede.
 * 4. `lista-no-canonica`, `lista-cantidad`, `lista-huella`: la lista no es la que se selló.
 * 5. `firma`: no es la firma de esa ronda.
 * 6. `elegidos-distintos`: la cuenta no da los elegidos que guardó la red.
 * 7. `programa`: las etiquetas de los premios no son las que se sellaron.
 * 8. `dos-premios`, `misma-persona`: una persona con varias participaciones se llevó dos premios de una tanda, o volvió a entrar.
 * 9. `mas-tandas`, `menos-tandas`, `ya-cerro`: el cierre o la red cuentan otra cantidad de tandas, o el evento está cerrado y el
 *    recibo no lo dice.
 * 10. `estado-distinto`, `avisos-distintos`: lo que guarda la red no es lo que da el recibo (`detalle` trae el campo).
 *
 * El paso 11 pasa de las líneas a los nombres: no puede fallar.
 */
export type TipoDeProblema =
  | "contrato-ajeno"
  | "codigo-ajeno"
  | "otro-numero"
  | "transaccion-fallida"
  | "sobre-distinto"
  | "bloque-distinto"
  | "hora-distinta"
  | "resultado-distinto"
  | "otra-llamada"
  | "tanda-salteada"
  | "sala-distinta"
  | "no-pasa"
  | "otro-evento"
  | "otra-apertura"
  | "fuera-de-orden"
  | "lista-no-canonica"
  | "lista-cantidad"
  | "lista-huella"
  | "firma"
  | "elegidos-distintos"
  | "programa"
  | "dos-premios"
  | "misma-persona"
  | "mas-tandas"
  | "menos-tandas"
  | "ya-cerro"
  | "estado-distinto"
  | "avisos-distintos";

/** El paso de §13.2 en que cae cada problema. */
export const PASO: { readonly [T in TipoDeProblema]: number } = {
  "contrato-ajeno": 1,
  "codigo-ajeno": 1,
  "otro-numero": 1,
  "transaccion-fallida": 2,
  "sobre-distinto": 2,
  "bloque-distinto": 2,
  "hora-distinta": 2,
  "resultado-distinto": 2,
  "otra-llamada": 2,
  "tanda-salteada": 2,
  "sala-distinta": 2,
  "no-pasa": 3,
  "otro-evento": 3,
  "otra-apertura": 3,
  "fuera-de-orden": 3,
  "lista-no-canonica": 4,
  "lista-cantidad": 4,
  "lista-huella": 4,
  firma: 5,
  "elegidos-distintos": 6,
  programa: 7,
  "dos-premios": 8,
  "misma-persona": 8,
  "mas-tandas": 9,
  "menos-tandas": 9,
  "ya-cerro": 9,
  "estado-distinto": 10,
  "avisos-distintos": 10,
};

/** De qué parte del recibo se habla: una tanda, por su número, la apertura o el cierre. `null` es del evento entero. */
export type Parte = number | "apertura" | "cierre" | null;

export interface Problema {
  readonly paso: number;
  readonly tipo: TipoDeProblema;
  readonly parte: Parte;
  /** El error del contrato, el campo que no coincide, o la cantidad que dice la red. */
  readonly detalle?: ErrorName | (string & {});
  /** Las líneas de la lista de las que se habla, si son unas en particular. */
  readonly lineas?: readonly number[];
}

/**
 * Lo que no se pudo comprobar. Con uno solo el recibo no llega a verde: puede estar bien, y falta con qué saberlo.
 *
 * - `codigo-sin-mirar`: no se pudo mirar qué código corre el contrato.
 * - `sin-sobre`, `sin-hora`: ni el recibo ni el historial traen la transacción, o la hora de su bloque. También si el recibo no la trae
 *   y la del historial no se puede leer o no es la de ese hash. Desde ahí no se rehace nada.
 * - `por-dentro`: la llamada la hizo otro contrato, y nada ata lo que pasó adentro (§13.2, paso 2).
 * - `sin-historial`: nadie de afuera del recibo confirma que esa transacción entró, que salió bien y a qué hora.
 * - `sin-firma`: falta la firma de un número que no es el último, y el sello que sigue tampoco la trae.
 * - `firma-sin-mirar`: está, y no se pudo comprobar.
 * - `esperando`: el número de la última tanda todavía no nació. `sin-resultado`: ya nació, y el recibo no lo trae.
 * - `sin-programa`: el recibo no trae las etiquetas de sus premios. Hay una huella, y no se sabe de qué (§8.4).
 * - `sin-cierre`: el recibo no trae el cierre. Puede haber cambios de la última tanda que no se ven, o que todavía no se anotaron. Si
 *   la red dice que el evento sigue abierto va además el aviso `sigue-abierto`. `detalle` es `mas-tandas` si podían sellarse otras.
 * - `sin-rehacer`: el evento no se rehízo hasta el final, y ninguna de las otras dice por qué.
 */
export type TipoDeFalta =
  | "codigo-sin-mirar"
  | "sin-sobre"
  | "sin-hora"
  | "por-dentro"
  | "sin-historial"
  | "sin-firma"
  | "firma-sin-mirar"
  | "esperando"
  | "sin-resultado"
  | "sin-programa"
  | "sin-cierre"
  | "sin-rehacer";

export interface Falta {
  readonly tipo: TipoDeFalta;
  readonly parte: Parte;
  readonly detalle?: "mas-tandas";
}

/** Un renglón que se muestra aunque todo dé bien. En `amarillo` va lo que es palabra de quien organiza, o lo que conviene mirar. */
export type Aviso = { readonly amarillo: boolean } & (
  | {
      /** Una ausencia declarada (§8.2). `otro-premio` y `misma-persona` se leen «Ya tenía otro premio» y no que no estaba. */
      readonly tipo: "ausencia";
      readonly tanda: number;
      readonly motivo: MotivoDeAusencia;
      /** El premio que cambió de manos, por su posición en la tanda. */
      readonly premio: number;
      readonly linea: number;
      /** La línea que lo recibió, o `null` si no quedaban suplentes. */
      readonly para: number | null;
      /** Cuánto después de su número se declaró, en segundos. */
      readonly despues: bigint;
    }
  /**
   * Dos premios de la misma persona en la última tanda, resueltos sin que nadie lo declare (§8.5). Sin el cierre es
   * `falta-anotar`: quien organiza todavía puede anotar el cambio.
   */
  | { readonly tipo: "ya-tenia-otro" | "falta-anotar"; readonly tanda: number; readonly premio: number; readonly linea: number; readonly para: number | null }
  /** Una línea que quien organiza sacó, y que no es de alguien que ya ganó con otra (§7.1). */
  | { readonly tipo: "retiro"; readonly tanda: number; readonly linea: number; readonly cuenta: string }
  /** Otra vuelta con todos: quiénes volvieron a entrar. En amarillo si la tanda anterior le había dado dueño a todo. */
  | { readonly tipo: "otra-vuelta"; readonly tanda: number; readonly vuelven: readonly number[] }
  /** Un premio que se sorteó de nuevo aunque ya era de alguien, más de dos veces, con otro nombre, o que no lleva su número. */
  | { readonly tipo: "premio-con-dueno" | "premio-muchas-veces" | "premio-con-otro-nombre" | "premio-sin-numero"; readonly tanda: number; readonly premio: number }
  /** Una persona con más participaciones de las que admite el sufijo. */
  | { readonly tipo: "grupo-grande"; readonly persona: string; readonly lineas: number }
  /** El recibo no trae el cierre y la red dice que el evento sigue abierto, con las mismas tandas. */
  | { readonly tipo: "sigue-abierto"; readonly puedeHaberMas: boolean }
  /** Otra apertura con el mismo número de evento: esa cuenta volvió a usar la clave. */
  | { readonly tipo: "otra-apertura" }
  /** El número de sala lo dice el recibo y nada lo prueba. */
  | { readonly tipo: "sala-sin-probar" }
  /** Los argumentos traen campos que esta versión no conoce y que el contrato ignora. */
  | { readonly tipo: "campo-de-mas"; readonly campos: readonly string[] }
);

/**
 * Lo que un recibo no prueba aunque dé verde (§13.3). No cambia el color, y se muestra al lado: un verde solo prometería de más.
 *
 * - `hora-de-los-bloques`: se supone que la red puso bien la hora de cada bloque.
 * - `numero-antes-de-tiempo`: se supone que quienes hacen los números públicos no se juntaron para sacar uno antes.
 * - `otros-eventos`: puede haber otro evento con la misma lista y otro resultado.
 * - `palabra-de-quien-organiza`: una ausencia o un retiro son lo que declaró quien organiza. Y lo que pasó en la sala sin anotarse no
 *   lo sabe nadie más.
 * - `personas-de-verdad`: un nombre de la lista puede no ser de nadie, o ser de alguien que está con otro.
 * - `clave-comun`: el evento no se abrió con la clave que no se puede volver a usar. Pudo haber otra apertura con el mismo número.
 *
 * Y dos cosas que sí se pueden mirar en el historial de la red, y que esta revisión no mira (§13.2):
 *
 * - `falta-buscar-otra-apertura`: si hay otra con el mismo número. Acá se avisa solo si está en lo que llegó (`otra-apertura`).
 * - `falta-mirar-los-bloques`: si hay un hueco raro entre las horas de los bloques de al lado de cada sello.
 */
export type Limite =
  | "hora-de-los-bloques"
  | "numero-antes-de-tiempo"
  | "otros-eventos"
  | "palabra-de-quien-organiza"
  | "personas-de-verdad"
  | "clave-comun"
  | "falta-buscar-otra-apertura"
  | "falta-mirar-los-bloques";

/**
 * - `rojo`: algo no coincide.
 * - `amarillo`: nada está mal, y falta algo por comprobar.
 * - `verde`: las cuentas dan, con todo lo que hacía falta para hacerlas. No es que no quede nada por saber: eso está en `limites`. Puede
 *   traer renglones en amarillo: lo que quien organiza declaró queda siempre a la vista.
 *
 * El color de una tanda dice si quedó comprobado quién se llevó sus premios. Cuenta lo suyo y también lo de otras partes que lo decide:
 * la apertura, los números de las tandas anteriores, y la llamada que sigue, que trae sus ausencias (la última tanda las tiene en el
 * cierre). Con un renglón amarillo suyo, es amarilla. Si lo que está mal o falta es del evento entero (la lista, el código, la cantidad
 * de tandas), vale para todas.
 */
export type Color = "verde" | "amarillo" | "rojo";

export interface PremioRevisado {
  /** La etiqueta como se comprometió, o `null` si no vino. */
  readonly etiqueta: string | null;
  /** Lo que se lee, sin el número del premio. */
  readonly nombre: string | null;
  /** La línea que salió en ese lugar. */
  readonly salio: number;
  /** La línea que se lo lleva, o `null` si quedó sin dueño. */
  readonly linea: number | null;
  /** El nombre de esa línea, tal como está en la lista. `null` si la lista no es la que se selló: sería el nombre de otra persona. */
  readonly persona: string | null;
}

export interface TandaRevisada {
  readonly tanda: number;
  readonly color: Color;
  /** La hora del bloque de su sello y la hora en que nace su número, en segundos. */
  readonly sellada: bigint;
  readonly nace: bigint;
  readonly ronda: bigint;
  /** La cuenta que la selló. */
  readonly cuenta: string;
  /** Cuántas líneas tenía la lista, y cuántas podían salir. */
  readonly lineas: number;
  readonly entraban: number;
  /** Las líneas que no podían salir, de menor a mayor. */
  readonly afuera: readonly number[];
  readonly conTodos: boolean;
  readonly texto: string;
  /** Las líneas que salieron: primero los premios, después los suplentes. `null` si no se sabe el número. */
  readonly elegidas: readonly number[] | null;
  readonly premios: readonly PremioRevisado[];
  /** Ya nada puede cambiar quién se lleva cada premio: después hubo otra tanda, o el evento se cerró. */
  readonly definitiva: boolean;
  /** El orden de todos los que podían salir, si la tanda se selló para eso (§7.3). `null` también si falta comprobar la lista o la firma. */
  readonly ordenCompleto: readonly number[] | null;
}

export interface EventoRevisado {
  /** El número del evento, en hexadecimal. */
  readonly numero: string;
  /** El número de sala, y si algo de afuera del recibo lo prueba. */
  readonly sala: bigint | null;
  readonly salaProbada: boolean;
  readonly abierto: bigint;
  readonly cerrado: bigint | null;
  readonly organiza: string;
  readonly aparatos: readonly string[];
  /** Hasta cuándo se podía sellar. */
  readonly termina: bigint;
  /** Se abrió con la clave que no se puede volver a usar nunca. */
  readonly claveUnica: boolean;
  readonly listaAnunciada: boolean;
  readonly texto: string;
}

export interface FirmaPorMirar {
  readonly tanda: number;
  readonly ronda: bigint;
  /** 48 bytes en hexadecimal. */
  readonly firma: string;
}

export interface Revision {
  readonly color: Color;
  readonly problemas: readonly Problema[];
  readonly faltas: readonly Falta[];
  readonly avisos: readonly Aviso[];
  /** Lo que no prueba, dé lo que dé. */
  readonly limites: readonly Limite[];
  /** `null` si ni siquiera se pudo rehacer la apertura. */
  readonly evento: EventoRevisado | null;
  /** Las tandas que se pudieron rehacer, en orden. */
  readonly tandas: readonly TandaRevisada[];
  /** Los números de las que no. */
  readonly sinRehacer: readonly number[];
  /** Las firmas que hay que comprobar, con la ronda que le toca a cada una. */
  readonly firmas: readonly FirmaPorMirar[];
}
