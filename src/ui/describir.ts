/**
 * Suma o saca una línea de la descripción de un campo (`aria-describedby`) sin tocar las demás que lo describan. Un campo
 * de premio puede tener a la vez la cuenta de letras que sobran (premios.ts) y la línea de que el premio lo ven todos
 * (premio-publico.ts): pisar el atributo entero borraba la otra.
 */
export function describirCon(campo: HTMLElement, id: string, si: boolean): void {
  const ids = (campo.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((x) => x && x !== id);
  if (si) ids.push(id);
  if (ids.length) campo.setAttribute("aria-describedby", ids.join(" "));
  else campo.removeAttribute("aria-describedby");
}
