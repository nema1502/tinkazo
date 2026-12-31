/**
 * El momento de saber quién ganó, en el celular de una campaña. La sala guarda el resultado cuando la pantalla grande ya coronó, y
 * hasta el 30 de diciembre de 2026 el celular decía Ganaste o Salió otra persona de golpe. Ahora la persona espera con la gente y
 * el premio, cuenta 3, 2, 1 y ahí se dice. A quien ganó le sigue su fiesta de siempre. Quien no, se ve con la gente que festeja, y sin
 * el premio: no es suyo.
 *
 * Es una vez por celular, también para quien abre la campaña cuando ya terminó (lo lleva `celular.ts`, en lo que recuerda de la
 * sala). Después el resultado sale directo: puede haber un premio que cobrar.
 *
 * El show de los juegos no va acá: pesa más que toda la página, y la lista de una campaña lleva cuentas y no nombres, así que
 * nadie se reconocería en él (`ui/ofrecer-repeticion.ts`).
 *
 * La página pide este módulo y con él vienen las pantallas de después (`despues.ts`), en su trozo: sin uno de los dos, la espera sigue a
 * la vista. No trae hoja propia: el número es el de la cuenta regresiva, que la página ya tiene.
 */
import { contarTresDosUno } from "../momento/tres-dos-uno";
import { seccion, titulo } from "./adentro";
import type { DepsDelCelular } from "./celular";
import { textoDelPremio } from "./formato";
import { caja, parrafo, rotulosChicos } from "./piezas";
import { sustituir } from "./sustituir";

export * from "./despues";

/** Lo único que dice la espera. Va acá y no con los textos de la página, que viajan en su HTML. */
export const QUIEN_GANO = { es: "¿Quién ganó?", en: "Who won?" } as const;
/** Lo que queda para el lector de pantalla después de decirlo: lo mismo ya se lee en la pantalla. */
const SE_OYE_MS = 6_000;

interface Momento {
  numero: number;
  termino: boolean;
  /** El cartel que está a la vista. Al repintar es otro. */
  cartel: HTMLElement | null;
}
/** El de cada página montada. Uno que terminó se olvida al decir quién ganó: otra persona en este celular tiene el suyo. */
const momentos = new WeakMap<DepsDelCelular, Momento>();

/** El lugar del número, guardado desde el principio con un espacio: cuando sale el 3 nada se corre. */
function ponerElNumero(cuenta: HTMLElement, numero: number, quieto = true): void {
  const n = document.createElement("span");
  n.className = "cmp-numero";
  n.textContent = numero ? String(numero) : "\u00a0";
  cuenta.replaceChildren(n);
  if (!quieto) n.animate?.([{ opacity: 0, transform: "scale(1.7)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: "cubic-bezier(.34, 1.56, .64, 1)" });
}

function pintar(raiz: HTMLElement, deps: DepsDelCelular, m: Momento): void {
  // Las clases de la cuenta regresiva: es la misma espera, con la misma gente, que ya estaba a la vista.
  const lugar = seccion(raiz, "#cmp-adentro", "cmp-adentro cmp-regresiva cmp-momento");
  if (!lugar) return;
  const cartel = caja("cmp-izq cmp-hero");
  cartel.append(rotulosChicos([
    sustituir(deps.tx("cpTitulo"), { empresa: deps.campana.empresa.nombre }),
    textoDelPremio(deps.campana, deps.idioma()),
  ]));
  titulo(cartel, QUIEN_GANO[deps.idioma()]);
  const cuenta = parrafo(cartel, "", "cmp-cuenta-regresiva");
  cuenta.setAttribute("aria-hidden", "true");
  ponerElNumero(cuenta, m.numero);
  lugar.append(cartel);
  m.cartel = cartel;
}

/** Lo que oye quien no ve la pantalla: la pregunta, y al terminar lo que quedó escrito. */
function decir(raiz: HTMLElement, texto: string): HTMLElement {
  const oir = raiz.querySelector<HTMLElement>(":scope > .mom-oir") ?? parrafo(raiz, "", "mom-oir");
  oir.setAttribute("role", "status");
  oir.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)";
  oir.textContent = texto;
  return oir;
}

/** Ya se dijo. A quien no ganó, la gente que festeja a quien sí: la dibuja la cara de la página (`cara/cara.ts`), también quieta. */
function festejarAQuienGano(raiz: HTMLElement, deps: DepsDelCelular): void {
  const estado = raiz.querySelector<HTMLElement>("#cmp-estado");
  if (!estado || estado.hidden) return;
  if (estado.classList.contains("cmp-otra")) {
    estado.dataset.fiesta = "1";
    deps.vibrar([60]);
  }
  const oir = decir(raiz, [...estado.querySelectorAll("h1, .cmp-premio-resultado, .cmp-codigo-linea, .cmp-apoyo")].map((e) => e.textContent).join(". "));
  setTimeout(() => oir.remove(), SE_OYE_MS);
}

/**
 * Pinta el momento y dice que sí mientras dure. Cuando termina llama a `alTerminar`, que vuelve a pintar: esa vez dice que no, y la
 * página muestra el resultado. Llamarlo en el medio (cambió el idioma, llegó el código) repinta y no vuelve a contar.
 */
export function vivirElMomento(raiz: HTMLElement, deps: DepsDelCelular, alTerminar: () => void): boolean {
  const ya = momentos.get(deps);
  if (ya?.termino) {
    momentos.delete(deps);
    return false;
  }
  if (!ya && deps.persona?.tapado?.()) return false;
  const m: Momento = ya ?? { numero: 0, termino: false, cartel: null };
  pintar(raiz, deps, m);
  if (ya) return true;
  momentos.set(deps, m);
  decir(raiz, QUIEN_GANO[deps.idioma()]);
  contarTresDosUno({
    visible: deps.visible,
    sigue: () => {
      const sigue = m.cartel?.isConnected === true && m.cartel.closest("[hidden]") === null;
      if (!sigue) momentos.delete(deps);
      return sigue;
    },
    alDecir: (numero) => {
      m.numero = numero;
      const cuenta = m.cartel?.querySelector<HTMLElement>(".cmp-cuenta-regresiva");
      if (cuenta) ponerElNumero(cuenta, numero, deps.movimientoReducido());
    },
    alTerminar: () => {
      m.termino = true;
      alTerminar();
      festejarAQuienGano(raiz, deps);
    },
  });
  return true;
}
