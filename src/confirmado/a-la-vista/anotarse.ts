/**
 * Quién organiza, en la página para anotarse (#849). Baja sola, con la pantalla ya pintada y el botón listo: anotarse no la espera, y si algo no
 * llega no se dice nada.
 *
 * La cuenta sale de la campaña que guarda la sala, y no del enlace. La sala la creó con la firma de Tinkazo, que se da después de comprobar que quien
 * la pide entró con esa cuenta: nadie puede armar una campaña a nombre de otra persona.
 */
import "./anotarse.css";
import { leerEnlaceDeCampana } from "../../campana/enlace";
import { onLangChange } from "../../idioma";
import { servicioDeSala } from "../../sala/cliente";
import { network } from "../../stellar/config";
import { cartel } from "./cartel";
import { ESPERA_MS, quienOrganiza, type QuienOrganiza } from "./quien";

/** La cuenta que organiza, según la sala. Null si no la nombra, si es de la otra red o si no contesta. */
export async function cuentaDeLaSala(sala: string, evento: string): Promise<string | null> {
  try {
    const r = await fetch(`${servicioDeSala()}/v1/sala/${encodeURIComponent(sala)}/campana`, { credentials: "omit", signal: AbortSignal.timeout(ESPERA_MS) });
    const guardada = r.ok ? ((await r.json()) as { texto?: unknown } | null)?.texto : null, c = JSON.parse(typeof guardada === "string" ? guardada : "null") as Record<string, unknown> | null;
    return c && c.evento === evento && c.red === network.name && typeof c.organizadora === "string" ? c.organizadora : null;
  } catch {
    return null;
  }
}

/**
 * Lo pone debajo de la primera pantalla, y no adentro: esa pantalla reparte todo su alto, así que cualquier cosa que entre tarde corre el botón. Ahí
 * queda aunque se pinte de nuevo. En las demás pantallas, quien ya se anotó no lo necesita.
 */
function sostener(raiz: HTMLElement, quien: QuienOrganiza): void {
  let puesto = cartel(quien, "organiza");
  const mirar = (): void => {
    const donde = raiz.querySelector("#cmp-saber:not([hidden])");
    if (!donde) puesto.remove();
    else if (donde.nextElementSibling !== puesto) donde.after(puesto);
  };
  onLangChange(() => {
    puesto.remove();
    puesto = cartel(quien, "organiza");
    mirar();
  });
  new MutationObserver(mirar).observe(raiz, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  mirar();
}

export async function ponerAlAnotarse(raiz: HTMLElement): Promise<void> {
  const enlace = leerEnlaceDeCampana(location.search, location.hash);
  // Con una pantalla que no es la primera no hay dónde ponerlo: no se pregunta nada.
  if (!enlace?.sala || !raiz.querySelector("#cmp-saber:not([hidden])")) return;
  const quien = await quienOrganiza(network.name as "mainnet" | "testnet", await cuentaDeLaSala(enlace.sala, enlace.evento));
  if (quien) sostener(raiz, quien);
}
