/**
 * Nuestro conteo de visitas (#855): cuántas veces se abre cada página y desde cuántos navegadores, nunca quién.
 *
 * Va pegado a la analítica (`countVisits` de `analytics.ts`), que es la única que lo llama: una vez por página abierta,
 * con sus mismas reglas y con la dirección ya cortada por `cleanUrl`. Está apagado: sin `VITE_VISITAS=1` en el armado
 * este archivo ni viaja. Y aunque se prenda, no cuenta antes del día que dicen los términos (`visitas-desde.ts`).
 *
 * El navegador guarda solo la fecha de su última visita. Esa fecha no sale: sale el período más grande que empieza.
 */
import { PAGINAS, type PropsDe, diaUtc } from "../workers/enlaces/src/conteo";
import { contar, enPractica } from "./contar";
import { DIA_DE_LAS_VISITAS } from "./visitas-desde";

const LAST_VISIT = "tinkazo.visita";
type Visit = PropsDe<"visita">;

/** Cuando ya es ese día en todo el mundo: con el día UTC, en Bolivia se contaría desde la noche anterior. */
const START = Date.parse(DIA_DE_LAS_VISITAS) + 12 * 3_600_000;

/** El nombre genérico de la página, o nada si no está en la lista. `url` viene de `cleanUrl`: sin códigos ni nombres. */
function pageName(url: string): Visit["pagina"] | undefined {
  const route = new URL(url).pathname.replace(/^\/en(?:\/|$)/, "/");
  if (route === "/" || route === "/index.html") return "portada";
  const folder = /^\/(blog|c|v|n|vivo)(?:\/|$)/.exec(route)?.[1];
  return PAGINAS.find((name) => name === folder || route === `/${name}.html`);
}

function period(previous: string | null, today: string): Visit["navegador"] {
  if (!previous) return "nuevo";
  if (previous === today) return "otra";
  if (previous.slice(0, 7) !== today.slice(0, 7)) return "mes";
  const monday = new Date(today);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return previous < diaUtc(monday.getTime()) ? "semana" : "dia";
}

export function recordVisit(url: string): void {
  try {
    const now = Date.now();
    const pagina = pageName(url);
    if (now < START || !pagina || enPractica()) return;
    const today = diaUtc(now);
    const navegador = period(localStorage.getItem(LAST_VISIT), today);
    localStorage.setItem(LAST_VISIT, today);
    if (localStorage.getItem(LAST_VISIT) === today) contar("visita", { pagina, navegador });
  } catch {
    // Sin almacenamiento no contamos: parecería un navegador nuevo cada vez.
  }
}
