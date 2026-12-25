/**
 * Qué se abre al verificar la cuenta. Es un dato y no un texto: cada pantalla cuenta los que están y nombra solo esos. El de
 * Carnaval se suma acá el día que exista, con sus imágenes.
 */
import { hayComoAbrirlo } from "./enganche";
import nocheAlta from "./noche-arco.webp";
import nocheAncha from "./noche-arco-ancho.webp";
import nocheTarjeta from "./noche-tarjeta.webp";

export interface JuegoQueSeAbre {
  /** El del juego (`Game`, en `state.ts`). */
  id: string;
  /** Si este armado lo tiene y ya se sabe cómo se abre (`enganche.ts`): un juego que no se puede abrir no se promete. */
  esta: () => boolean;
  nombre: Readonly<Record<"es" | "en", string>>;
  tarjeta: string;
  /** El arco del momento: en el celular y en la compu. */
  alta: string;
  ancha: string;
}

const TODOS: readonly JuegoQueSeAbre[] = [
  { id: "salar", esta: () => import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" && hayComoAbrirlo(), nombre: { es: "Carrera de noche", en: "Night race" }, tarjeta: nocheTarjeta, alta: nocheAlta, ancha: nocheAncha },
];

/** Los que están en este armado, en su orden. */
export const losQueSeAbren = (): readonly JuegoQueSeAbre[] => TODOS.filter((j) => j.esta());
