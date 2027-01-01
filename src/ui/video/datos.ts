/**
 * Qué videos se pueden pedir de un sorteo o de un evento (#748): el de cada premio y, con varios, el de todos.
 *
 * Sale de lo mismo que la foto que se comparte: el resultado a la vista, un comprobante de Mis sorteos o los sorteos de un evento. El
 * juego es el que vio la sala (`lo-jugado.ts`). Si no se sabe cuál fue, si el evento junta varias listas o si alguien tiene varias
 * participaciones, va el viaje en micro: nunca un juego que no pasó.
 */

import type { Logo } from "../../logo";
import type { Clave } from "../../personajes/clave";
import { randomnessOf, bytesToHex } from "../../protocol/quicknet";
import type { SorteoDelEvento } from "../../protocol/evento";
import type { Proof } from "../../protocol/proof";
import type { Beacon } from "../../state";
import { carasDe } from "../../video/caras";
import type { SorteoDelVideo } from "../../video/tipos";
import { premioDeLugarEn } from "../lugares-de-meta";
import { ordenDeMuestra } from "../orden-de-premios";
import { JUNTOS, loJugado, type Jugado } from "./lo-jugado";
import { hayAQuienFestejar, tieneVideo } from "./se-puede";

/** Lo que se sabe de un sorteo que ya se vio entero. */
export interface SorteoVisto {
  readonly evento: string;
  /** Los nombres como se muestran, en el orden de la lista sellada. */
  readonly participantes: readonly string[];
  readonly personas?: number;
  /** Los puestos de quienes ganaron, del primer lugar al último. */
  readonly ganan: readonly number[];
  /** Lo sellado, con el premio de cada lugar. */
  readonly premio: string;
  readonly ronda: Beacon;
  readonly oficial: boolean;
  readonly jugado: Jugado;
}

export interface Festeja {
  readonly nombre: string;
  readonly clave: Clave | null;
  readonly premio: string;
}

/** Un video que se puede pedir. */
export interface VideoPosible {
  /** El mismo video siempre tiene la misma: con ella no se arma dos veces. */
  readonly clave: string;
  /** Es el de todos los que ganaron. */
  readonly todos: boolean;
  /** Quienes festejan mientras se arma. */
  readonly quienes: readonly Festeja[];
  readonly sorteo: Omit<SorteoDelVideo, "enlace" | "idioma">;
  /** Si el final del juego se puede contar tal como pasó. */
  readonly conJuego: boolean;
}

/** Con más ganadores que esto se ofrece solo el de todos: la fila para elegir ya no se lee. */
export const DE_A_UNO_HASTA = 12;

const claveDe = (s: VideoPosible["sorteo"], conJuego: boolean): string => JSON.stringify([s.ronda.round, s.ronda.randomness.slice(0, 16), s.participantes.length, s.evento, s.oficial, conJuego && s.juego, s.seJugo, s.ganaron.map((g) => [g.persona, g.premio])]);

function posible(sorteo: VideoPosible["sorteo"], caras: readonly (Clave | null)[], conJuego: boolean, todos: boolean): VideoPosible {
  const quienes = sorteo.ganaron.map((g) => ({ nombre: sorteo.participantes[g.persona] ?? "", clave: caras[g.persona] ?? null, premio: g.premio }));
  return { clave: claveDe(sorteo, conJuego), todos, quienes, sorteo, conJuego };
}

/**
 * Con varias participaciones por persona, cada quien va una sola vez y con su nombre: por línea, la misma persona saldría repetida y
 * quien ganó, con un número al lado. En la sala corría una figura por participación, así que ese juego no se puede contar así.
 */
function unaVezCadaPersona(s: VideoPosible["sorteo"]): VideoPosible["sorteo"] {
  const { seJugo: _s, ...resto } = s, participantes = [...new Set(s.participantes)], puesto = new Map(participantes.map((n, i) => [n, i]));
  return { ...resto, participantes, ganaron: s.ganaron.map((g) => ({ ...g, persona: puesto.get(s.participantes[g.persona] ?? "") ?? 0 })) };
}

/** Los videos de un sorteo: primero el de todos, con el premio 1 al medio del podio, y después el de cada premio, en el orden en que salieron. */
export function videosDe(s: SorteoVisto): VideoPosible[] {
  const { ganan, participantes, premio } = s, total = ganan.length;
  if (!hayAQuienFestejar(participantes.length, total, premio) || ganan.some((i) => participantes[i] === undefined)) return [];
  const caras = carasDe(participantes), deAUno = total > 1 && Object.keys(s.jugado).some((k) => k !== JUNTOS);
  const orden = deAUno ? ordenDeMuestra(total, premio) : ganan.map((_, k) => k);
  const ganaron = orden.map((k) => ({ persona: ganan[k] as number, premio: (premioDeLugarEn(premio, k + 1) ?? premio).trim() }));
  const repartida = s.personas !== undefined && s.personas < participantes.length && new Set(participantes).size < participantes.length;
  const uno = (quienes: typeof ganaron, show: number): VideoPosible => {
    // De a uno, el show de ese premio: ganaba una persona y las de antes ya no jugaban. En la ruleta siguen a la vista.
    const juego = s.jugado[deAUno ? String(orden[show]) : JUNTOS], antes = ganaron.slice(0, show).map((g) => g.persona);
    const afuera = juego === "wheel" ? [] : antes, seJugo = deAUno ? { ganan: [ganaron[show]?.persona ?? 0], ...(afuera.length ? { afuera } : {}) } : { ganan: ganaron.map((g) => g.persona) };
    const conJuego = juego !== undefined && participantes.length - afuera.length >= 2;
    const sorteo: VideoPosible["sorteo"] = {
      evento: s.evento, participantes, ganaron: quienes, juego: juego ?? "race", ronda: s.ronda, oficial: s.oficial,
      ...(s.personas !== undefined ? { personas: s.personas } : {}), ...(total > 1 ? { seJugo } : {}),
    };
    if (!repartida) return posible(sorteo, caras, conJuego, quienes.length === total);
    const suyo = unaVezCadaPersona(sorteo);
    return posible(suyo, carasDe(suyo.participantes), false, quienes.length === total);
  };
  const todos = uno(deAUno ? ganan.map((_, k) => ganaron[orden.indexOf(k)] as (typeof ganaron)[number]) : ganaron, total - 1);
  return total === 1 || total > DE_A_UNO_HASTA ? [todos] : [todos, ...ganaron.map((g, i) => uno([g], i))];
}

/** Los mismos videos con la marca de quien pone los premios atrás de quien ganó. Sin logo, como están. El de otra marca es otro video. */
export function conLaMarca(videos: readonly VideoPosible[], logo: { readonly t: string; readonly b: string } | null | undefined): VideoPosible[] {
  if (!logo || (logo.t !== "image/png" && logo.t !== "image/webp")) return [...videos];
  const suyo: Logo = { t: logo.t, b: logo.b };
  return videos.map((v) => ({ ...v, clave: `${v.clave} ${logo.b.length} ${logo.b.slice(-40)}`, sorteo: { ...v.sorteo, logo: suyo } }));
}

/** Los videos de un comprobante, con quienes ganaron por su línea. Sin la firma, sin sello o con cuentas en lugar de nombres, ninguno. */
export function videosDelComprobante(p: Proof, ganadores: readonly string[], op: { evento?: string; mostrar?: (linea: string) => string; personas?: number } = {}): VideoPosible[] {
  if (!p.signature || !tieneVideo({ ...p, ganadores })) return [];
  const mostrar = op.mostrar ?? ((n: string) => n), ganan = ganadores.map((g) => p.names.indexOf(g));
  return videosDe({
    evento: op.evento ?? "", participantes: p.names.map(mostrar), ganan, premio: p.prize ?? "", oficial: p.net === "mainnet", jugado: loJugado(p.round, p.names.length),
    ronda: { round: p.round, signature: p.signature, randomness: bytesToHex(randomnessOf(p.signature)) },
    ...(op.personas !== undefined ? { personas: op.personas } : {}),
  });
}

/** Los de un evento: la noche entera, con todos los que ganaron uno detrás de otro, y el de cada premio. */
export function videosDelEvento(titulo: string, sorteos: readonly SorteoDelEvento[], mostrar: (s: SorteoDelEvento) => { mostrar: (linea: string) => string; personas: number }): VideoPosible[] {
  const deCada = sorteos.map((s) => videosDelComprobante(s, s.ganadores, { evento: titulo, ...mostrar(s) })), conVideo = deCada.filter((v) => v.length);
  // Si uno no puede salir, la noche entera estaría incompleta: entonces no se ofrece ninguno.
  if (!conVideo.length || conVideo.length < sorteos.length) return [];
  if (conVideo.length === 1) return conVideo[0] ?? [];
  const deTodos = conVideo.flatMap((v) => v.slice(0, 1)), participantes = [...new Set(deTodos.flatMap((v) => v.sorteo.participantes))], puesto = new Map(participantes.map((n, i) => [n, i]));
  const ganaron = deTodos.flatMap((v) => v.quienes.map((q) => ({ persona: puesto.get(q.nombre) ?? 0, premio: q.premio }))), ultimo = deTodos[deTodos.length - 1]?.sorteo;
  if (!ultimo) return [];
  const noche = posible({ evento: titulo, participantes, ganaron, juego: ultimo.juego, ronda: ultimo.ronda, oficial: deTodos.every((v) => v.sorteo.oficial) }, carasDe(participantes), false, true);
  const sueltos = conVideo.flatMap((v) => (v.length === 1 ? v.map((x) => ({ ...x, todos: false })) : v.slice(1)));
  return ganaron.length > DE_A_UNO_HASTA ? [noche] : [noche, ...sueltos];
}
