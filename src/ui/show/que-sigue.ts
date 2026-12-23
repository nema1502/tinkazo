import { precargarConLista, preloadGame } from "../../games/engine";
import { getLang } from "../../i18n";
import type { Game } from "../../state";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { elegirDesdeEste, juegoDelPremio, juegosParaElPremio, type Gente } from "../juego-por-premio";
import { cerrarTira, crearCarta, flechasDeLaCarta, fotoDelJuego, nombreDelJuego, tocarCarta, vestirCarta, type DeLaCarta } from "./carta-juego";
import { animar, dibujar, nodo } from "../mundo/piezas";
import { ts } from "./textos";

/**
 * Lo que sigue, con quien ganó a la vista y premios por mostrar (#773): al lado de Siguiente, la carta del juego con que sale el
 * próximo premio, y los premios que quedan en una fila chica con el que sigue marcado.
 *
 * Nunca pregunta nada: si nadie toca la carta, todo sigue como siempre. Cambiar el juego vale para el premio que sigue y los que
 * vienen después, y no toca lo sellado ni a quien gana (`../juego-por-premio.ts`). La tira se abre encima de los botones y la escena
 * le hace lugar: quien ganó y su nombre se siguen viendo enteros.
 *
 * La fila se mira y no se toca. En qué orden se ven los premios sale del texto sellado, y con esa cuenta lo saben la sala, los
 * celulares que miran y la repetición: cambiarlo de un solo lado le mostraría a un celular a quien la sala todavía no vio.
 */

/** Lo que usa de la escena: su nodo, volver a acomodarla con un hueco abajo y soltar lo suyo al cerrarse. */
export interface EscenaConHueco {
  readonly raiz: HTMLElement;
  /** Cuántos píxeles de alto deja libres la escena sobre los botones. */
  hueco: number;
  /** Dónde termina la placa con el nombre si la escena deja ese hueco. */
  pieCon: (hueco: number) => number;
  medir: () => void;
  readonly soltar: Array<() => void>;
}

/** Los premios que faltan, los iguales seguidos en uno solo. */
export function enGrupos(premios: readonly string[]): Array<{ premio: string; n: number }> {
  const salen: Array<{ premio: string; n: number }> = [];
  for (const premio of premios) {
    const ultimo = salen[salen.length - 1];
    if (ultimo?.premio === premio) ultimo.n++;
    else salen.push({ premio, n: 1 });
  }
  return salen;
}

/** Lo menos que se achica la escena para que la placa termine arriba de lo que se abre en `arriba`, con aire. */
export function huecoPara(arriba: number, pieCon: (hueco: number) => number): number {
  let hueco = 0;
  for (let i = 0; i < 12; i++) {
    const falta = pieCon(hueco) - (arriba - 16);
    if (falta <= 0) break;
    hueco += Math.ceil(falta);
  }
  return hueco;
}

function pintarFila(fila: HTMLElement, faltan: readonly string[], caben: number): void {
  const grupos = enGrupos(faltan), van = grupos.slice(0, grupos.length > caben ? caben - 1 : caben);
  fila.replaceChildren(
    ...van.map(({ premio, n }, i) => {
      const li = nodo("li", i === 0 ? "sg-va" : ""), cosa = nodo("span", "sg-cosa"), dice = n > 1 ? `${premio} x${n}` : premio;
      dibujar(cosa, premioSvg(cualPremio(premio, getLang())));
      li.append(cosa, nodo("span", "sr-only", i === 0 ? ts("sigue", { premio: dice }) : dice));
      if (n > 1) {
        const x = nodo("b", "", `x${n}`);
        x.setAttribute("aria-hidden", "true");
        li.append(x);
      }
      return li;
    }),
  );
  const mas = grupos.slice(van.length).reduce((s, g) => s + g.n, 0);
  if (mas) fila.append(nodo("li", "sg-mas", `+${mas}`));
}

export function ponerLoQueSigue(c: EscenaConHueco, o: { faltan: readonly string[]; gente: Gente; sigue: HTMLElement }): void {
  const abajo = c.raiz.querySelector<HTMLElement>(".sg-abajo"), [premio = ""] = o.faltan;
  // Con una sola persona en juego no hay juego: gana sola.
  if (!abajo || !o.faltan.length || o.gente.quedan < 2) return;
  const carta = crearCarta(), oye = nodo("p", "sr-only"), fila = nodo("ol", "sg-fila");
  oye.setAttribute("aria-live", "polite");
  fila.setAttribute("role", "list");
  const juegos = juegosParaElPremio(o.gente), actual = (): Game => juegoDelPremio(premio, o.gente);
  const lienzo = c.raiz.querySelector("canvas"), medir = c.medir;
  const vestir = (): void => vestirCarta(carta, actual(), ts("cartaSigue", { juego: nombreDelJuego(actual()) }), juegos.some((g) => g !== actual()));
  /** La escena crece o se achica desde arriba: quien ganó se corre, no salta. */
  const hacerLugar = (tira: HTMLElement | null): void => {
    const antes = innerHeight - c.hueco;
    c.raiz.classList.toggle("sg-con-tira", tira !== null);
    c.medir();
    void animar(lienzo, [{ transform: `scale(${(antes / (innerHeight - c.hueco)).toFixed(3)})` }, { transform: "none" }], 280);
  };
  const d: DeLaCarta = {
    juegos: () => juegos,
    actual,
    elegir(g) {
      elegirDesdeEste(premio, g);
      // Baja ya: Siguiente no espera.
      preloadGame(g, o.gente.todos, o.gente.premios ?? 1);
    },
    vestir,
    colgar(tira) {
      // Las dos salen del mismo lugar.
      const mas = c.raiz.querySelector<HTMLDetailsElement>("#mas-resultado");
      if (mas) mas.open = false;
      carta.after(tira);
      hacerLugar(tira);
    },
    raiz: c.raiz,
    dice: (g) => void (oye.textContent = ts("ahoraCon", { juego: nombreDelJuego(g) })),
    alCerrar: () => hacerLugar(null),
    volver: () => o.sigue,
  };
  carta.addEventListener("click", (e) => tocarCarta(carta, e, d));
  carta.addEventListener("keydown", (e) => flechasDeLaCarta(e, d));
  (abajo.querySelector("#again-acciones") ?? o.sigue).after(carta);
  c.raiz.append(oye);
  c.medir = () => {
    // Con otro tamaño de pantalla la tira mide otra cosa.
    const tira = c.raiz.querySelector<HTMLElement>(".cj-tira");
    c.hueco = 0;
    medir();
    const hueco = tira ? huecoPara(tira.getBoundingClientRect().top, c.pieCon) : 0;
    if (hueco) {
      c.hueco = hueco;
      medir();
    }
    vestir();
    fila.setAttribute("aria-label", ts("quedan"));
    const retrato = c.raiz.classList.contains("sg-retrato");
    let caben = retrato ? 4 : 6;
    pintarFila(fila, o.faltan, caben);
    // Con uno solo ya lo dibuja Siguiente. En el celular parado va arriba, donde sin el último premio no hay ningún QR.
    if (o.faltan.length > 1) (retrato ? c.raiz : abajo).append(fila);
    // Todo entra en su lugar aunque el premio tenga un nombre largo: primero cede la fila, y después la letra de Siguiente.
    const { sigue } = o, alto = Math.max(48, parseFloat(c.raiz.style.getPropertyValue("--sg-alto")) || 0) + 6;
    const entra = (): boolean => sigue.offsetHeight <= alto && abajo.scrollWidth <= abajo.clientWidth + 6;
    sigue.style.removeProperty("font-size");
    sigue.classList.remove("sg-apretado");
    while (!retrato && !entra() && caben > 2) pintarFila(fila, o.faltan, --caben);
    if (!retrato && !entra()) fila.remove();
    for (let px = parseFloat(getComputedStyle(sigue).fontSize) || 16; !entra() && px > 16; ) sigue.style.fontSize = `${(px = Math.max(16, px - 1))}px`;
    if (!entra()) sigue.classList.add("sg-apretado");
  };
  c.soltar.push(() => {
    // El botón es de la página: vuelve sin nada de acá.
    o.sigue.style.removeProperty("font-size");
    o.sigue.classList.remove("sg-apretado");
    if (!o.sigue.getAttribute("style")) o.sigue.removeAttribute("style");
    c.medir = medir;
    cerrarTira();
  });
  c.medir();
  // Si el premio que sigue tiene su propio juego, que ya esté cuando lo pidan.
  precargarConLista(actual(), o.gente.todos, o.gente.premios ?? 1);
  // Las fotos de la tira, para que al abrirla estén todas.
  for (const g of juegos) new Image().src = fotoDelJuego(g);
}
