/**
 * Los correos del puente a Stellar (issue 486). Cada problema lleva qué pasa y qué hacer, en ese orden. Van a una persona de
 * confianza, así que llevan las cifras. Nunca una clave.
 *
 * Las mismas reglas de escritura que los demás avisos: frases cortas, en voseo, sin tecnicismos y sin punto y coma.
 */
import type { Aviso } from "../../puente/src/maquina";
import { type Mensaje, horaDeBolivia } from "./mensaje";

/** Lo que el vigilante sabe contar además de lo que dice el puente. */
export type DelVigilante = "sin-lectura" | "sin-clave" | "sin-vueltas" | "respuesta-rara" | "mal-escrito" | "falta-configurar" | "salida-vista";
export type Problema = Aviso["motivo"] | DelVigilante;

interface Ficha {
  asunto: string;
  pasa: string;
  hacer: string;
}

const LA_PLATA_SIGUE = "La plata sigue en la cuenta de paso.";
const NO_SE_PIERDE = "La plata no se pierde: el envío ya está hecho y solo falta la llegada.";
const SE_ARREGLA = "No hay que hacer nada: sigue solo cuando se pueda. Si mañana sigue igual, mirá el estado del puente.";
const A_MANO = "Mirá el pase con node scripts/puente.mjs ver y su número. Si está bien, pedile al puente reintentar. Si ya lo resolviste por otro lado, cerrar.";

export const FICHAS: Record<Problema, Ficha> = {
  "salida-de-afuera": {
    asunto: "Salió plata de la cuenta de paso y no la sacó el puente",
    pasa: "Alguien sacó plata de la cuenta donde caen los pagos con QR. Si no fuiste vos, tiene la llave.",
    hacer: "Si no fuiste vos: primero cerrá el cobro con QR, que es lo que corta la pérdida. Después pedile al puente pasar ahora, una sola vez: saca todo lo que haya y lo que siga cayendo, un pase atrás de otro. Si estaba apagado, en pausa, cortado o en ensayo no sale nada: la respuesta dice qué cambiar antes de pedirlo otra vez. Si no sale por otra cosa, no insistas y cambiá la cuenta de paso. Si fuiste vos, dalo por visto.",
  },
  "salida-vista": {
    asunto: "Salió plata de la cuenta de paso y ya la dieron por vista",
    pasa: "La plata no la sacó el puente, y alguien con la clave de operar la dio por vista antes de este aviso.",
    hacer: "Si no fue nadie del equipo, alguien tiene la llave y la clave: cerrá el cobro con QR, cambiá la cuenta de paso y cambiá la clave de operar.",
  },
  "plata-parada": {
    asunto: "Hay plata quieta en la cuenta de paso",
    pasa: "Hace horas que alcanza para un pase y no sale ninguno. No se pierde, pero ahí no conviene que se junte.",
    hacer: "Mirá el estado del puente. En pausa o cortado, pedile seguir. Apagado o en ensayo, se cambia en sus variables. Si está andando, el estado dice qué lo frena.",
  },
  "saldo-mas-bajo": {
    asunto: "La cuenta de paso tiene menos plata que antes",
    pasa: "Falta plata y todavía no se sabe por qué. Puede ser la red que muestra algo viejo.",
    hacer: "Esperá el próximo correo, en diez minutos. Si dice que salió plata, seguí esos pasos.",
  },
  "salidas-sin-mirar": {
    asunto: "El puente no puede ver si sale plata por afuera",
    pasa: "Hace más de dos horas que Polygon no le deja leer las salidas de la cuenta de paso. Un robo no se vería.",
    hacer: "Mirá vos la cuenta de paso en un explorador de Polygon. Si sigue mañana, hay que cambiar los servidores en workers/puente/src/redes.ts.",
  },
  "pases-deshechos": {
    asunto: "Polygon deshace los pases del puente",
    pasa: `Salieron tres o más seguidos, entraron y la red los deshizo. Cada uno gasta comisión. ${LA_PLATA_SIGUE}`,
    hacer: "Pausá el puente. Mirá la última transacción de la cuenta de paso en un explorador de Polygon: dice por qué. Si es por Circle, docs/operacion.md dice qué comprobar. Con eso arreglado, pedile seguir y después pasar: sin pedir pasar puede esperar hasta un día para probar de nuevo.",
  },
  "permiso-no-se-ve": {
    asunto: "El puente dio un permiso y Polygon no lo muestra",
    pasa: `El pase no puede salir sin ese permiso. No da otro para no gastar de más. ${LA_PLATA_SIGUE}`,
    hacer: "Pedile al puente pasar ahora: da un permiso nuevo y sigue. Si vuelve a pasar, hay que cambiar los servidores en workers/puente/src/redes.ts.",
  },
  "pase-lento": {
    asunto: "Un pase del puente lleva más de una hora",
    pasa: "Lo normal es menos de un minuto. No se pierde nada. Si el puente no está cortado ni en ensayo, lo sigue intentando.",
    hacer: "Mirá dónde está con node scripts/puente.mjs ver y el número del envío.",
  },
  "cuenta-anterior": {
    asunto: "Quedó un pase a la mitad con la cuenta de paso anterior",
    pasa: "Se cambió la cuenta de paso antes de que terminara el último pase. Si ya salió de la cuenta, el puente lo termina solo, salvo que haya quedado a mano o que otro aviso diga qué lo traba.",
    hacer: "Mirá dónde está con node scripts/puente.mjs ver y el número del envío. Si en el estado, en anteriores, dice a-mano, pedile al puente reintentar: si ya había salido, lo termina. Si no salió, volvé a poner la cuenta anterior y esperá. Si esa cuenta no se usa más, pedile cerrar: lo suelta cuando está probado que ya no puede salir.",
  },
  "poca-comision-origen": { asunto: "Al puente le queda poca comisión en Polygon", pasa: "Alcanza para menos de cinco pases.", hacer: "Mandá POL a la cuenta de paso." },
  "poca-comision-stellar": { asunto: "Al puente le quedan pocos XLM", pasa: "Alcanza para menos de cinco llegadas.", hacer: "Mandá XLM a la cuenta que paga las llegadas. Si tiene de sobra, un servidor de Stellar dice menos: no hace falta cargarla." },
  "sin-comision-origen": { asunto: "El puente no tiene comisión en Polygon", pasa: `No puede mandar nada. ${LA_PLATA_SIGUE}`, hacer: "Mandá POL a la cuenta de paso. Si no lo gastó el puente, tratalo como un robo: cerrá el cobro con QR y cambiá la cuenta." },
  "sin-comision-stellar": { asunto: "El puente se quedó sin XLM", pasa: "No puede pagar la llegada.", hacer: "Mandá XLM a la cuenta que paga las llegadas. Sigue solo." },
  "sin-pagadora": { asunto: "La cuenta que paga las llegadas no existe", pasa: "El puente no manda nada hasta que exista.", hacer: "Creala con 5 XLM. Sigue solo." },
  "comision-alta": { asunto: "La comisión de Polygon está muy cara", pasa: `El puente espera a que baje. ${LA_PLATA_SIGUE}`, hacer: SE_ARREGLA },
  "destino-sin-cuenta": { asunto: "La cuenta de cobros no existe en Stellar", pasa: "El puente no tiene a dónde mandar.", hacer: "Pausá el puente y mirá la cuenta de cobros antes de seguir." },
  "destino-sin-linea": { asunto: "La cuenta de cobros no acepta dólares", pasa: "Alguien le sacó el permiso de recibir dólares.", hacer: "Volvé a agregarle el dólar de Circle. Sigue solo." },
  "destino-sin-autorizar": { asunto: "La cuenta de cobros está frenada por Circle", pasa: "No puede recibir dólares.", hacer: "Pausá el puente y escribile a Circle." },
  "destino-sin-lugar": { asunto: "La cuenta de cobros llegó a su tope de dólares", pasa: "No entra un pase más.", hacer: "Subile el tope del dólar o sacá lo que tiene. Sigue solo." },
  "no-simula": {
    asunto: "Circle o Polygon rechazan los envíos del puente",
    pasa: `Hace más de una hora que no se puede armar un pase. ${LA_PLATA_SIGUE}`,
    hacer: "Mirá en docs/operacion.md qué comprobar: si Circle empezó a cobrar, si está en pausa o si frenó la cuenta.",
  },
  "red-atrasada": {
    asunto: "Los servidores de Polygon no coinciden",
    pasa: `Hace más de una hora que uno no está al día o dice otra cosa que los demás, y el puente espera. ${LA_PLATA_SIGUE}`,
    hacer: "Casi siempre se arregla solo. Si mañana sigue igual, hay que cambiar ese servidor en workers/puente/src/redes.ts.",
  },
  "pocos-servidores": {
    asunto: "Contesta un solo servidor de Polygon",
    pasa: `Hace más de una hora. Con uno solo no hay con quién comparar, y el puente no arma pases. ${LA_PLATA_SIGUE}`,
    hacer: "Casi siempre se arregla solo. Si mañana sigue igual, hay que cambiar los que no contestan en workers/puente/src/redes.ts. El estado dice cuántos contestan.",
  },
  "pendiente-de-afuera": { asunto: "Otra transacción está usando la cuenta de paso", pasa: "Hace más de una hora que hay una que no es del puente y no termina.", hacer: "Si no la mandaste vos, tiene la llave otra persona: cerrá el cobro con QR y cambiá la cuenta de paso." },
  "circle-en-pausa": { asunto: "Circle puso el puente en pausa", pasa: "Es de ellos y pasa pocas veces. No se pierde nada.", hacer: SE_ARREGLA },
  "tope-del-dia": { asunto: "El puente llegó al tope del día", pasa: `Ya salió lo más que puede salir en 24 horas y queda plata esperando. ${LA_PLATA_SIGUE}`, hacer: "Lo que falta sale solo cuando pase el día. Si se repite, subí PUENTE_TOPE_DIA. Si además salió plata y no fuiste vos, pedile al puente pasar ahora: ahí no cuenta ese tope." },
  "sin-respuesta": { asunto: "El puente no puede hablar con la red", pasa: "Hace más de una hora que no le contestan.", hacer: SE_ARREGLA },
  "no-entra": { asunto: "Polygon no toma el envío del puente", pasa: `Hace más de una hora que lo intenta. ${LA_PLATA_SIGUE}`, hacer: SE_ARREGLA },
  "comprobante-tarda": { asunto: "Circle tarda en confirmar un pase", pasa: NO_SE_PIERDE, hacer: SE_ARREGLA },
  "llegada-no-pasa": { asunto: "Un pase no puede entrar en Stellar", pasa: NO_SE_PIERDE, hacer: "Mirá qué dice node scripts/puente.mjs ver con el número del envío." },
  "llegada-cara": { asunto: "La llegada a Stellar está muy cara", pasa: NO_SE_PIERDE, hacer: SE_ARREGLA },
  "usada-por-afuera": { asunto: "Otro usó el lugar de un pase del puente", pasa: "La cuenta de paso hizo algo que no pidió el puente, y no se sabe si el pase va a entrar.", hacer: `Si no fuiste vos, cerrá el cobro con QR y cambiá la cuenta de paso. ${A_MANO}` },
  "nonce-con-hueco": { asunto: "Un pase del puente quedó a mano", pasa: `La red no muestra el envío anterior. ${LA_PLATA_SIGUE}`, hacer: A_MANO },
  "quema-distinta": { asunto: "Un envío del puente no dice lo que tenía que decir", pasa: "La red muestra otra cosa que lo que firmó el puente. Quedó frenado.", hacer: A_MANO },
  "fallo-dudoso": { asunto: "Un pase del puente quedó a mano", pasa: "La red dice que falló y Circle dice que salió.", hacer: A_MANO },
  "comprobante-distinto": { asunto: "El comprobante de Circle no es el del pase", pasa: "Dice otro monto u otra cuenta. El puente no lo usó.", hacer: A_MANO },
  "comprobante-vence": {
    asunto: "Venció el comprobante de un pase",
    pasa: "No se perdió nada. Hay que pedirle otro a Circle, y no tiene fecha límite.",
    hacer: "Corré node scripts/puente.mjs terminar con el número del envío y --si, con PUENTE_LLAVE_LLEGADA en el entorno: pide otro y lo trae. Después pedile al puente reintentar, y lo cierra solo.",
  },
  "llegada-sin-leer": { asunto: "Un pase llegó y no se pudo leer cuánto", pasa: "Entró en Stellar, pero falta comprobar el monto.", hacer: "Mirá el pase con node scripts/puente.mjs ver y su número. Si entró recién, pedile al puente reintentar. Si llegó hace más de un día, pedile cerrar: Stellar ya no guarda esa transacción y reintentar no alcanza." },
  "llegada-distinta": { asunto: "Un pase llegó con otro monto", pasa: "No es lo que salió.", hacer: `Pausá el puente antes que nada. ${A_MANO}` },
  "llegada-falla": {
    asunto: "La llegada de un pase falla en Stellar",
    pasa: `Entró varias veces y Stellar la rechazó, y cada una gastó comisión. El puente dejó de probar. ${NO_SE_PIERDE}`,
    hacer: "Terminalo con node scripts/puente.mjs terminar, el número del envío y --si, con PUENTE_LLAVE_LLEGADA en el entorno. Después pedile al puente reintentar, y lo cierra solo.",
  },
  "sobre-distinto": { asunto: "Algo cambió un envío guardado del puente", pasa: "Lo guardado no es lo que se firmó, y no se mandó.", hacer: "Pausá el puente y avisale a quien mantiene el proyecto." },
  "mal-escrito": { asunto: "El puente está apagado: algo mal escrito", pasa: "Con una sola variable mal escrita no mueve nada.", hacer: "Corregila en workers/puente/wrangler.toml o con secret put, y volvé a desplegar." },
  "falta-configurar": { asunto: "El puente está prendido y le falta algo", pasa: "Sin eso no mueve nada.", hacer: "Cargalo, o poné PUENTE en 0 hasta tenerlo." },
  "sin-vueltas": { asunto: "El puente contesta pero no está trabajando", pasa: "Hace más de media hora que no da una vuelta.", hacer: "Mirá el registro del servicio en Cloudflare. Volver a desplegarlo lo despierta." },
  "sin-lectura": { asunto: "El puente no contesta", pasa: "No contestó dos vueltas seguidas. Lo que estaba en camino queda guardado.", hacer: "Abrí https://puente.tinkazo.app. Si no anda, mirá el servicio en Cloudflare." },
  "sin-clave": { asunto: "El puente no acepta la clave del vigilante", pasa: "No se puede saber cómo está.", hacer: "Cargá en el vigilante la misma PUENTE_CLAVE_LEER que tiene el puente." },
  "respuesta-rara": { asunto: "No se entiende lo que contesta el puente", pasa: "Puede ser una versión nueva del puente con el vigilante viejo.", hacer: "Desplegá los dos desde la misma versión." },
};

/** De qué problema es una clave: lo de antes de los dos puntos. */
export const problemaDe = (clave: string): Problema => (Object.hasOwn(FICHAS, clave.split(":")[0] as string) ? (clave.split(":")[0] as Problema) : "respuesta-rara");

/** Lo que se dice del puente al pie de cada correo. Lo que no vino, no se inventa. */
export interface Cifras {
  dolares: string | null;
  pasesOrigen: number | null;
  pasesStellar: number | null;
  /** El número del envío que está en camino. */
  envio: string | null;
  /** El del que quedó de la cuenta de paso anterior. */
  anterior: string | null;
  /** Cómo está el puente, con su palabra. */
  como: string | null;
}

/** Si no está mandando, eso explica casi todo lo demás. Prendido no hace falta decirlo. */
const COMO_ESTA: Record<string, string> = {
  "en-pausa": "El puente está en pausa: no empieza pases hasta que le pidas seguir.",
  cortado: "El puente está cortado: no manda nada, tampoco lo que esté a la mitad. Pedile seguir, y si sigue cortado poné PUENTE_CORTE en 0 y desplegá.",
  apagado: "El puente está apagado: no empieza pases hasta que pongas PUENTE en 1 y despliegues.",
  ensayo: "El puente está en ensayo: no manda nada hasta que pongas PUENTE_ENSAYO en 0 y despliegues.",
};

const pie = (c: Cifras | null, ahora: Date): string[] => [
  ...(c?.dolares ? [`En la cuenta de paso hay ${c.dolares} dólares.`] : []),
  ...(c && c.pasesOrigen !== null && c.pasesStellar !== null ? [`La comisión alcanza para ${c.pasesOrigen} pases en Polygon y ${c.pasesStellar} llegadas en Stellar.`] : []),
  ...(c?.envio ? [`El envío en camino es ${c.envio}.`] : []),
  ...(c?.anterior ? [`El envío que quedó de la cuenta anterior es ${c.anterior}.`] : []),
  ...(c?.como && Object.hasOwn(COMO_ESTA, c.como) ? [COMO_ESTA[c.como] as string] : []),
  `Los pasos, uno por uno: docs/operacion.md, El puente a Stellar. Mirado el ${horaDeBolivia(ahora)}.`,
];

/** Los datos que trae una clave después de los dos puntos: el número de una salida o los nombres de las variables. */
const detalle = (clave: string): string[] => {
  const dato = clave.slice(problemaDe(clave).length + 1);
  if (!dato) return [];
  return [problemaDe(clave).startsWith("salida-") ? `La transacción: ${dato}.` : `Cuál: ${dato.split(",").join(", ")}.`];
};

const yMas = (n: number): string => (n > 0 ? ` y ${n} más` : "");

export function mensajeDelPuente(claves: readonly string[], recordatorio: boolean, cifras: Cifras | null, ahora: Date): Mensaje {
  const primera = FICHAS[problemaDe(claves[0] as string)];
  return {
    asunto: `${recordatorio ? "Sigue: " : ""}${primera.asunto}${yMas(claves.length - 1)}`,
    texto: [...claves.flatMap((c) => [FICHAS[problemaDe(c)].asunto + ".", FICHAS[problemaDe(c)].pasa, ...detalle(c), `Qué hacer: ${FICHAS[problemaDe(c)].hacer}`, ""]), ...pie(cifras, ahora)].join("\n"),
  };
}

/** Una salida no se arregla: el aviso se va solo cuando alguien con la clave de operar la da por vista, y eso también hay que saberlo. */
export const esSalida = (clave: string): boolean => problemaDe(clave) === "salida-de-afuera";
const DADA_POR_VISTA = "Alguien con la clave de operar dio por vista la plata que salió de la cuenta de paso. Si no fue nadie del equipo, cambiá esa clave y la cuenta de paso.";

export function mensajeDeArregloDelPuente(arreglados: readonly string[], siguen: readonly string[], cifras: Cifras | null, ahora: Date): Mensaje {
  const hayVista = arreglados.some(esSalida);
  const demas = arreglados.filter((c) => !esSalida(c));
  const mas = yMas(hayVista ? demas.length : arreglados.length - 1);
  return {
    asunto: `${hayVista ? "Dieron por vista la plata que salió de la cuenta" : `Arreglado: ${FICHAS[problemaDe(arreglados[0] as string)].asunto}`}${mas}`,
    texto: [
      ...(hayVista ? [DADA_POR_VISTA] : []),
      ...demas.map((c) => `Ya no pasa: ${FICHAS[problemaDe(c)].asunto}.`),
      ...(siguen.length ? [`Sigue: ${siguen.map((c) => FICHAS[problemaDe(c)].asunto).join(". ")}.`] : []),
      "",
      ...pie(cifras, ahora),
    ].join("\n"),
  };
}
