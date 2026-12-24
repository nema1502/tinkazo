import { type Lang, getLang } from "./idioma";
import { comoDireccion, seLee } from "./nombre/reglas";
import { laPersonaLoPidio } from "./sin-vueltas";

/**
 * La página de un evento que está pasando (#854). Se entra por su dirección con nombre, que abre siempre los últimos sorteos, y esta página
 * tiene los que había al entrar: el botón vuelve a la dirección. Antes del primer sorteo no hay nada que comprobar, y se dice así, sin
 * acusar un error. Los textos van acá, no en el diccionario de todas las páginas.
 */
const TEXTOS = {
  es: { arriba: "Por empezar", titulo: "Todavía no salió nadie", detalle: "Cuando se haga el primer sorteo, vas a ver acá quién ganó.", mirar: "Volver a mirar", mas: "Ver si hay más sorteos" },
  en: { arriba: "About to start", titulo: "No winners yet", detalle: "When the first draw is done, you'll see here who won.", mirar: "Look again", mas: "See if there are more draws" },
} as const;
const textos = (): (typeof TEXTOS)["es" | "en"] => TEXTOS[(getLang() as Lang) === "en" ? "en" : "es"];

/** El nombre por el que se entró, que lo deja `n.ts` en la dirección. Vacío si se llegó por otro lado. */
export function porDondeEntro(busca: string = location.search): string {
  const dir = comoDireccion(new URLSearchParams(busca).get("n") ?? "");
  return dir && seLee(dir) ? dir : "";
}

/** La dirección con nombre otra vez, con el idioma y el tema con los que se entró. Vacía si se llegó por otro lado. */
export function volverPor(busca: string = location.search): string {
  const dir = porDondeEntro(busca), q = new URLSearchParams(busca), sigue = new URLSearchParams();
  for (const clave of ["lang", "theme"]) if (q.has(clave)) sigue.set(clave, q.get(clave) ?? "");
  return dir && `/${encodeURIComponent(dir)}${sigue.size ? `?${sigue}` : ""}`;
}

/**
 * Pone o quita el botón que vuelve a mirar, según se haya entrado por un nombre o el evento esté vacío. Vacío es lo principal y va en la
 * barra de abajo. Con sorteos va arriba de la lista: en la barra sumaba un renglón que tapaba a quien ganó.
 */
export function pintarVolverAMirar(vacio: boolean): void {
  const dir = volverPor(), habia = document.querySelector<HTMLButtonElement>("#ev-mirar");
  if (!dir && !vacio) return habia?.remove();
  const b = habia ?? document.createElement("button");
  b.textContent = vacio ? textos().mirar : textos().mas;
  if (habia) return;
  b.id = "ev-mirar";
  b.type = "button";
  b.className = vacio ? "primary" : "ghost";
  b.addEventListener("click", () => {
    laPersonaLoPidio();
    if (dir) location.assign(dir);
    else location.reload();
  });
  if (vacio) document.querySelector(".ev-acciones")?.prepend(b);
  else document.querySelector(".ev-cabeza")?.after(b);
}

/** Lo que se lee en un evento que todavía no tiene sorteos. */
export function decirQueNoHay(arriba: Element, titulo: Element, detalle: Element): void {
  arriba.textContent = textos().arriba;
  titulo.textContent = textos().titulo;
  detalle.textContent = textos().detalle;
}
