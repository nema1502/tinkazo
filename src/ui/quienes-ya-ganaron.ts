import { nombreDePersona } from "../participaciones";

/**
 * Quiénes ya ganaron, como se leen, para la tarjeta del show de un premio (issue #630). Una persona con varias
 * participaciones va una vez, y no se nombra si otra participación suya sigue en el show: la tarjeta no puede decir que
 * ya ganó alguien que está compitiendo. Con tope: los dos últimos que vio la sala (`anteriores` viene en ese orden) y
 * cuántos más.
 */
export function quienesYaGanaron(names: readonly string[], anteriores: readonly number[], delShow: readonly string[], porPersona: boolean): { yaGanaron: string[]; masYaGanaron?: number } {
  const elNombre = (n: string): string => (porPersona ? nombreDePersona(n) : n);
  const enElShow = new Set(delShow.map(elNombre));
  const todos = [...new Set(anteriores.map((i) => elNombre(names[i] ?? "")).filter((n) => n && !enElShow.has(n)))];
  const yaGanaron = todos.slice(-2);
  const mas = todos.length - yaGanaron.length;
  return mas > 0 ? { yaGanaron, masYaGanaron: mas } : { yaGanaron };
}
