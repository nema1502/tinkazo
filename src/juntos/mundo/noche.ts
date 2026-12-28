import "../../styles.css";
import "../../iconos.css";
import "../../premios-vivos/premios-vivos.css";
import "./noche.css";
import "../../version-nueva";
import { getLang, setLang } from "../../i18n";
import { initialLang } from "../../idioma";
import { cargaOpcional } from "../../carga-opcional";
import { countVisits, ENABLED } from "../../visitas";
import { skipGame } from "../../games/overlay";
import { unlockAudioOnGesture } from "../../sound";
import { acompanarAlTocar, seEstaMirando } from "../../musica/al-tocar";
import { fundirPremios } from "../../premios-vivos/vivos";
import { anotarEntrePremios, esperarElShow, precargarElShow } from "../../ui/show/enganche";
import { abrirJuntos } from "../celular";
import { vestir } from "./cara";
import type { Vestibulo } from "./vestibulo";
import { irAPagina, recargarPagina } from "../../se-va";

/**
 * La noche entera del celular de quien mira (#775): baja después de la entrada (`src/vivo.ts`), y se pone encima sin cambiar de página.
 * Abre la misma vista de siempre (`../celular.ts`), vestida con las caras del mundo.
 */
/** Lo más que un juego espera a la pantalla nueva del show. Con la señal muy mala sale igual, con la de siempre, y a la misma hora. */
const ESPERAR_EL_SHOW_MS = 4_000;

export function empezar(v: Vestibulo, id: string, fragmento: string): void {
  // Con `.n` al final: entró por el nombre del enlace (`camino.ts`).
  const porNombre = fragmento.endsWith(".n"), clave = porNombre ? fragmento.slice(0, -2) : fragmento;
  setLang(initialLang());
  // Quien mira suele tener mala señal: el premio que no baja deja su silueta y vuelve solo, también antes de que baje el show.
  fundirPremios(document);
  const irse = (): void => irAPagina("/");
  const vestido = vestir(v, { irse, recargar: recargarPagina });
  // El iPhone solo deja sonar lo que arrancó adentro de un toque: el primero que haya ya lo deja listo.
  unlockAudioOnGesture();
  // Ver de nuevo se puede cortar. En el sorteo de verdad el botón no está (`../celular.ts`).
  document.getElementById("st-skip")?.addEventListener("click", skipGame);
  anotarEntrePremios();
  // El show pesa: primero la pizarra y la lista. Si la noche recién espera, baja con la página quieta. Si ya hay un sorteo, enseguida.
  const { alLeer } = vestido;
  let pedido = false;
  vestido.alLeer = (p) => {
    alLeer(p);
    const primera = !pedido;
    pedido = true;
    if (p.x !== "e") return void precargarElShow();
    if (!primera) return;
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => void precargarElShow(), { timeout: 3_000 });
    else setTimeout(() => void precargarElShow(), 1_200);
  };
  // Si se cortó internet mientras bajaba, se vuelve a pedir en cuanto vuelve. Con el show ya acá no hace nada.
  addEventListener("online", () => void (pedido && precargarElShow()));
  const donde = /^[0-9A-Za-z]{8}$/.test(id) && /^[A-Za-z0-9_-]{22}$/.test(clave) ? { id, clave, ...(porNombre ? { porNombre: true as const } : {}) } : null;
  if (!donde) return vestido.roto("incompleto");
  // Un juego que sale mientras la pantalla nueva baja la espera un momento: sin ella, quien ganó se vería como antes.
  const show = async (margenMs = ESPERAR_EL_SHOW_MS): Promise<typeof import("../../ui/draw")> => {
    const [m] = await Promise.all([import("../../ui/draw"), pedido ? esperarElShow(Math.min(margenMs, ESPERAR_EL_SHOW_MS)) : null]);
    return m;
  };
  abrirJuntos(donde, getLang(), { vestido, show });
  // La vista nace callada: la música llega cuando la persona prende el sonido, y la acompaña hasta el final (#852). Con un enlace roto no
  // hay vista ni botón, y no suena nada.
  acompanarAlTocar(seEstaMirando, { mira: true });
  // El contador va aparte y después, como en las demás páginas.
  void cargaOpcional(import("../../analytics").then((m) => ENABLED ? countVisits(m) : m.countVisits()));
}
