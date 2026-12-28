import type { PropsDe } from "../workers/enlaces/src/conteo";

// Solo después del servicio y de publicar los Términos fechados en ambos idiomas.
// Las entradas consultan esta constante para que el sitio apagado no incluya el contador.
export const ENABLED = false;
const LAST_VISIT = "tinkazo.visita";
type Visit = PropsDe<"visita">;

function pageName(path: string, pages: readonly Visit["pagina"][]): Visit["pagina"] | undefined {
  const route = path.replace(/^\/en(?:\/|$)/, "/");
  if (route === "/" || route === "/index.html") return "portada";
  if (/^\/blog(?:\/|$)/.test(route)) return "blog";
  if (/^\/c\//.test(route)) return "c";
  if (/^\/v\//.test(route)) return "v";
  if (/^\/vivo\/?$/.test(route)) return "vivo";
  // Las rutas de una sola palabra sin extensión abren eventos con nombre.
  if (/^\/(?!prueba\/?$)[^/.]+[/.]?$/.test(path)) return "n";
  return pages.find(name => route === `/${name}.html`);
}

function period(previous: string | null, today: string): Visit["navegador"] {
  if (!previous) return "nuevo";
  if (previous === today) return "otra";
  if (previous.slice(0, 7) !== today.slice(0, 7)) return "mes";
  const monday = new Date(today);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return previous < monday.toISOString().slice(0, 10) ? "semana" : "dia";
}

/** Conserva la carga opcional de Vercel aunque el contador propio esté apagado. */
export async function countVisits(analytics: { countVisits(): void }, enabled = ENABLED): Promise<void> {
  analytics.countVisits();
  if (!enabled) return;
  const [{ contar, puedeContar, enPractica }, { PAGINAS }] = await Promise.all([
    import("./contar"), import("../workers/enlaces/src/conteo"),
  ]);
  function record(): void {
    try {
      if (!puedeContar({ hostname: location.hostname }, navigator, window.parent !== window) || enPractica()) return;
      const pagina = pageName(location.pathname, PAGINAS);
      if (!pagina) return;
      const today = new Date().toISOString().slice(0, 10);
      const navegador = period(localStorage.getItem(LAST_VISIT), today);
      localStorage.setItem(LAST_VISIT, today);
      if (localStorage.getItem(LAST_VISIT) === today) contar("visita", { pagina, navegador });
    } catch {
      // Sin almacenamiento no contamos: parecería un navegador nuevo cada vez.
    }
  }
  if ((document as Document & { prerendering?: boolean }).prerendering) {
    document.addEventListener("prerenderingchange", record, { once: true });
  } else record();
}
