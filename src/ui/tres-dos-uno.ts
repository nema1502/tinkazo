import { beep, note } from "../sound";
import { contar } from "./cuenta-atras";

/**
 * Quién ganó nunca sale de golpe (#955): si no hay juego que lo cuente, la sala cuenta 3, 2, 1 y recién ahí se descubre. Lo pide `draw.ts`
 * con un aviso y no con un `import()`: si el juego no llegó porque se cortó internet, esto tampoco bajaría. También lo pide Mis sorteos por
 * otro sorteo: por eso el show que sigue aparte no se trae desde acá, lo trae quien lo termina.
 */
document.addEventListener("tinkazo:contar", (e) => {
  e.preventDefault();
  contar((e as CustomEvent<() => void>).detail, (n) => beep(note(n > 1 ? 12 : 15), 0.16, "triangle", 0.07));
});
