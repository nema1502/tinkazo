/**
 * Quien ganó le muestra su código a la marca, la marca lo escribe y este celular se entera solo (issue 848): "Listo, Café Andino ya vio
 * tu código." Pregunta seguido solo quien ganó y tiene su código a la vista, con la página a la vista y por diez minutos. Volver a la
 * página empieza la cuenta de nuevo y pregunta en el momento: es lo que hace quien recién llega adelante.
 *
 * Baja con lo de Ganaste en dólares (`ganaste-dolares.ts`): la entrada de la página del celular no lo carga.
 */
// La hoja viaja adentro del módulo: una que se pide aparte la tendría que nombrar la página, que está en su tope de peso.
import hoja from "./codigo-visto.css?inline";
import type { DepsDelCelular } from "./celular";
import { TEXTOS_GANASTE_DOLARES } from "./textos-ganaste-dolares";

/** Cada cuánto se pregunta, desde que llegó la respuesta anterior: con lo que tarda una respuesta, se sabe en menos de cinco segundos. */
export const PREGUNTA_CADA_MS = 3_500;
/** Hasta cuándo se pregunta con la página quieta a la vista. */
export const PREGUNTA_DURANTE_MS = 10 * 60_000;

export interface Vigilancia {
  preguntar: () => Promise<boolean | "red" | null>;
  /** Una sola vez, cuando la sala dice que sí. */
  alVerlo: () => void;
  /** Si el código sigue en la pantalla. Con un no se termina. */
  sigue: () => boolean;
  visible: () => boolean;
  alVolver: (f: () => void) => () => void;
  ahora: () => number;
}

/** Empieza a preguntar y devuelve cómo pararlo. Termina solo con un sí, o si la sala no lleva la cuenta de los códigos (`null`). */
export function vigilarElCodigo(v: Vigilancia): () => void {
  let hasta = v.ahora() + PREGUNTA_DURANTE_MS;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  let enVuelo = false;
  let termino = false;
  const soltar = v.alVolver(() => {
    if (!v.visible()) return;
    hasta = v.ahora() + PREGUNTA_DURANTE_MS;
    void preguntar();
  });
  function parar(): void {
    termino = true;
    clearTimeout(reloj);
    soltar();
  }
  async function preguntar(): Promise<void> {
    clearTimeout(reloj);
    if (termino || enVuelo) return;
    if (!v.sigue()) return parar();
    // Con la página atrás, o pasados los diez minutos, no se pregunta: volver a la página lo retoma.
    if (!v.visible() || v.ahora() >= hasta) return;
    enVuelo = true;
    const r = await v.preguntar().catch(() => "red" as const);
    enVuelo = false;
    if (termino) return;
    if (r === true || r === null) {
      parar();
      if (r) v.alVerlo();
      return;
    }
    reloj = setTimeout(() => void preguntar(), PREGUNTA_CADA_MS);
  }
  void preguntar();
  return parar;
}

/** La hoja de esa línea, una sola vez en la página. */
const estilo = document.createElement("style");

/**
 * La línea que lo dice, debajo del código. Nace vacía con Ganaste y se llena cuando la marca escribió el código: así un lector de pantalla
 * la oye sin que la persona toque nada. `visto` ya en Ganaste pintado de nuevo no la vuelve a decir.
 */
export function lineaDeVisto(bloque: HTMLElement, deps: DepsDelCelular, visto: boolean): void {
  const codigo = bloque.querySelector<HTMLElement>(":scope > .cmp-codigo-linea");
  if (!codigo) return;
  let linea = bloque.querySelector<HTMLElement>(":scope > .cmp-visto");
  if (!linea) {
    if (!estilo.isConnected) {
      estilo.textContent = hoja;
      document.head.append(estilo);
    }
    linea = document.createElement("p");
    linea.className = "cmp-visto";
    if (!visto) linea.setAttribute("role", "status");
    codigo.after(linea);
  }
  if (visto && !linea.textContent) linea.textContent = (TEXTOS_GANASTE_DOLARES[deps.idioma()].gdVisto ?? "").replace("{empresa}", () => deps.campana.empresa.nombre);
}
