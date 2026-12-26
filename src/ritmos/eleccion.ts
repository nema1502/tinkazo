import { cargaOpcional } from "../carga-opcional";
import type { PerfilMusica } from "../sonidos/carrera";
import { ELEGIDOS, NO_VAN, RITMOS, type RitmoId } from "./elegidos";

/**
 * Qué ritmo le toca a cada juego, y su bajada.
 *
 * Con `?ritmo=caporal` en la dirección suena ese en cualquier juego, para escucharlo en un sorteo de verdad. Sin eso, el de
 * `elegidos.ts`, que hoy no prende ninguno. Los ritmos bajan aparte y solo si hay uno que tocar: quien no los usa no los baja.
 * Si el juego empieza antes de que lleguen, ese sorteo suena con la música de siempre.
 *
 * Quien decide qué suena es `perfilDeMusica()` (`src/sonidos/carrera-eleccion.ts`): acá solo se contesta qué ritmo hay.
 */

/** El ritmo que pide la dirección, o `null`. */
export function ritmoDeLaDireccion(busqueda: string): RitmoId | null {
  const r = new URLSearchParams(busqueda).get("ritmo");
  return (RITMOS as readonly string[]).includes(r ?? "") ? (r as RitmoId) : null;
}

let pedido: RitmoId | null = null;
try {
  pedido = ritmoDeLaDireccion(location.search);
} catch {
  /* sin página (una prueba, un guion) no hay dirección que mirar */
}

let perfiles: Readonly<Record<RitmoId, PerfilMusica>> | null = null;
let bajando: Promise<void> | null = null;

/** El ritmo pedido en la dirección para este juego. La chovena sigue siempre con la suya. */
export const ritmoPedido = (juego: string | null): RitmoId | null => (juego === null || juego === "chovena" ? null : pedido);

/** El ritmo elegido para este juego, si hay uno y nadie dijo que no va. */
export function ritmoElegido(juego: string | null, elegidos: Readonly<Record<string, RitmoId | "hoy">> = ELEGIDOS, noVan: readonly RitmoId[] = NO_VAN): RitmoId | null {
  const e = juego === null || juego === "chovena" ? "hoy" : (elegidos[juego] ?? "hoy");
  return e === "hoy" || noVan.includes(e) ? null : e;
}

/** El arreglo de un ritmo, o `null` si no hay ninguno o todavía no bajó. */
export const perfilDelRitmo = (r: RitmoId | null): PerfilMusica | null => (r && perfiles ? perfiles[r] : null);

/** Baja los ritmos si a este juego le toca uno. */
export function prepararRitmo(juego: string | null): Promise<void> | null {
  if (!ritmoPedido(juego) && !ritmoElegido(juego)) return null;
  bajando ??= cargaOpcional(import("./perfiles")).then((m) => {
    if (m) perfiles = m.PERFILES;
    // Sin red no llegan: suena la de siempre, y el próximo juego prueba otra vez.
    else bajando = null;
  });
  return bajando;
}

/** Para las pruebas: qué pide la dirección. */
export const pedirRitmo = (r: RitmoId | null): void => void (pedido = r);

// Con un ritmo en la dirección se baja al abrir la página: el juego de demostración empieza enseguida.
if (pedido) void prepararRitmo("");
