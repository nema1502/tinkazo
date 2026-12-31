import { esc } from "../dom";
import { paraMostrar } from "../equipos/etiquetas";
import { t } from "../i18n";
import { app } from "../state";
import { caraDeRenglon, vestirCaras } from "../ui/cara-de-persona";
import { cintas } from "../ui/espera";
import { EN_EL_MOMENTO } from "../ui/tapa-la-sala";
import { claveDeLaEspera } from "../ui/pasos";
import { deSinVer } from "./sin-ver";
import { pintarEspera, puntosDeEspera } from "../ui/espera-viva/index";

/**
 * Las caras del celular de quien mira: qué se ve en cada momento, y nada más. Reciben lo que hay que decir ya resuelto y no
 * conocen la pizarra, el sorteo ni la red (`celular.ts`): quien les quiera poner otro aspecto toca este archivo y su hoja
 * (`juntos.css`), sin que cambie cuándo sale cada cosa.
 *
 * Los nombres y los premios los escribió otra persona: entran siempre como texto (`textContent`).
 */

/** Pone un texto si cambió: el lector de pantalla no vuelve a leer lo mismo. */
const escribir = (el: HTMLElement | null, texto: string): void => {
  if (el && el.textContent !== texto) el.textContent = texto;
};
const p = (clase: string, texto: string): HTMLElement => {
  const e = document.createElement("p");
  e.className = clase;
  e.textContent = texto;
  return e;
};

export interface Caras {
  el: HTMLElement;
  /** El lugar de ¿Sos vos? en la cara de ahora, o null si no va. */
  lugarDeSoy: () => HTMLElement | null;
  /** Una línea sola con los puntos de la espera: entrando, el número que llega, la sala que sigue. */
  linea: (clave: string, texto: string, juego: string) => void;
  /** `sinLista`: la de ahora todavía no llegó, y no hay dónde buscarse. */
  espera: (o: { cortada: boolean; sinLista: boolean; seSortea: string | null; orden: boolean; personas: number; nombres: { h: string; n: readonly string[] } | null }) => void;
  /** `suPremio`: lo que se le dice a quien mira si este sorteo la reemplaza, o vacío. */
  cuenta: (o: { clave: string; seSortea: string | null; orden: boolean; falta: number | null; ronda: number; juego: string; loLanzaAMano: boolean; suPremio: string; nombres: { h: string; n: readonly string[] } | null }) => void;
  /** Lo que salió. `falto`: quien ganó y no estaba, si alguien. Devuelve si la cara es nueva: entonces hay que conectar sus botones. `quien`: cómo se leyó a cada uno en el juego. `cerrados`: los lugares que la sala ya mostró y acá no se vieron, con Ver el show. */
  salio: (o: { clave: string; quienes: { nombre: string; quien?: string | undefined; premio: string }[]; cerrados: readonly { lugar: number; premio: string }[]; sigue: string; terminado: boolean; falto: string }) => boolean;
  /** El festejo propio, arriba de lo que salió. `abrir`: todavía no lo vio, y es un botón. `de`: de cuál es. */
  mio: (o: { titulo: string; premio: string; linea: string; de?: string; abrir?: () => void } | null) => void;
  aviso: (texto: string) => void;
}

export function crearCaras(el: HTMLElement): Caras {
  let cara = "";
  /** Pone una cara, si no es la que ya está. Devuelve si la puso. */
  const poner = (nombre: string, clave: string, html: string): boolean => {
    const cual = `${nombre}:${clave}`;
    if (cara === cual) return false;
    cara = cual;
    el.dataset.cara = nombre;
    // Con el sorteo en marcha no aparece nada nuevo, tampoco el aviso de versión nueva.
    el.toggleAttribute(EN_EL_MOMENTO, nombre === "cuenta" || nombre === "linea");
    el.innerHTML = html;
    return true;
  };
  const uno = (sel: string): HTMLElement | null => el.querySelector<HTMLElement>(sel);
  /** Qué se sortea y cuánta gente hay. */
  const ponerQue = (seSortea: string | null, orden: boolean, personas: number): void => {
    const que = uno(".jv-que");
    if (!que) return;
    const clave = JSON.stringify([seSortea, orden, personas]);
    if (que.dataset.que === clave) return;
    que.dataset.que = clave;
    que.replaceChildren();
    if (orden) que.append(p("espera-premio", t("cortinaSeOrden")));
    else if (seSortea) {
      const linea = p("espera-premio", `${t("cortinaSe")} `);
      const b = document.createElement("b");
      b.textContent = seSortea;
      linea.append(b);
      que.append(linea);
    }
    if (personas >= 2) que.append(p("jv-cuantos", t("jvPersonas").replace("{n}", String(personas))));
  };
  const ponerCintas = (nombres: { h: string; n: readonly string[] } | null): void => {
    const lugar = uno(".espera-nombres");
    if (!lugar || !nombres || lugar.dataset.h === nombres.h) return;
    lugar.dataset.h = nombres.h;
    lugar.innerHTML = cintas(nombres.n);
    vestirCaras(lugar, () => paraMostrar(nombres.n));
  };
  return {
    el,
    lugarDeSoy: () => uno(".jv-soy-lugar"),
    linea: (clave, texto, juego) => {
      poner(clave, texto, `<p class="cortina-t" role="status">${esc(texto)}</p>${puntosDeEspera(juego)}`);
    },
    espera: (o) => {
      poner(
        "espera",
        String(o.cortada),
        `<div class="jv-mio" role="alert"></div><p class="jv-t" role="status">${esc(t(o.cortada ? "jvCorte" : "jvEspera"))}</p>` +
          `<p class="espera-t">${esc(t(o.cortada ? "jvCorteB" : "jvEsperaB"))}</p>` +
          `<div class="jv-que"></div><div class="jv-soy-lugar"></div><div class="espera-nombres"></div>`,
      );
      ponerQue(o.seSortea, o.orden, o.personas);
      ponerCintas(o.nombres);
    },
    cuenta: (o) => {
      poner("cuenta", o.clave, `<div class="jv-mio" role="alert"></div><div class="jv-que"></div><div class="espera-reloj"></div><p class="jv-sigue" role="status"></p><div class="jv-soy-lugar"></div><div class="espera-nombres"></div>`);
      ponerQue(o.seSortea, o.orden, 0);
      escribir(uno(".jv-sigue"), o.suPremio);
      ponerCintas(o.nombres);
      const reloj = uno(".espera-reloj");
      if (!reloj) return;
      // Con el número nacido y sin que la sala lo haya lanzado (el toque de quien organiza), se dice a quién se espera.
      // Sin saber cuánto falta (el reloj de este celular sin medir) va la frase de siempre, que no dice ninguna hora.
      const tarda = o.falta === 0 && o.loLanzaAMano;
      const frase = o.falta === null ? "espMomento" : claveDeLaEspera(o.falta);
      const clave = tarda ? "jvLanza" : frase;
      const texto = t(clave);
      reloj.classList.toggle("larga", tarda);
      if (!pintarEspera(reloj, texto, tarda ? "cortinaNumero" : frase, "reloj", o.falta === null ? undefined : { s: o.falta, ronda: o.ronda, juego: o.juego })) escribir(reloj, texto);
      reloj.dataset.faltan = o.falta === null ? "" : String(o.falta);
    },
    salio: (o) => {
      const nueva = poner(
        "salio",
        o.clave,
        `<div class="jv-mio" role="alert"></div>` +
          `<p class="espectador-fin-t">${esc(t("pantallaT"))}</p>` +
          `<ol class="espectador-ganadores${o.quienes.length > 1 ? " varios" : ""}"></ol>` +
          `<p class="jv-sigue" role="status"></p>` +
          (o.cerrados.length
            ? `<div class="espectador-acc"><button class="primary" type="button" data-otra-vez data-ico="ver">${esc(deSinVer("ver"))}</button></div>`
            : o.terminado
            ? `<div class="espectador-acc"><button class="ghost" type="button" data-otra-vez data-ico="ver">${esc(t("espVerDeNuevo"))}</button>` +
              `<button class="ghost" type="button" data-compartir data-ico="compartir">${esc(t("cmpBtn"))}</button>` +
              `<button class="ghost" type="button" data-comprobar data-ico="oficial">${esc(t("jvComprobar"))}</button></div>` +
              `<p class="espectador-aviso" role="alert"></p>`
            : "") +
          `<div class="jv-soy-lugar"></div>`,
      );
      if (nueva) {
        uno(".espectador-ganadores")?.append(
          ...o.quienes.map((q) => {
            const li = document.createElement("li");
            const texto = document.createElement("span");
            texto.textContent = q.nombre;
            if (q.premio) {
              const premio = document.createElement("small");
              premio.textContent = q.premio;
              texto.append(premio);
            }
            li.append(caraDeRenglon(q.nombre, q.quien), texto);
            return li;
          }),
        );
        vestirCaras(uno(".espectador-ganadores"), () => paraMostrar(app.frozen?.names ?? []));
        uno(".espectador-ganadores")?.append(
          ...o.cerrados.map(({ lugar, premio }) => {
            const li = document.createElement("li");
            li.className = "jv-cerrado";
            li.textContent = premio || `${lugar + 1}.`;
            return li;
          }),
        );
      }
      escribir(uno(".jv-sigue"), [o.falto, o.sigue].filter(Boolean).join(" "));
      return nueva;
    },
    mio: (o) => {
      const caja = uno(".jv-mio"), dice = o ? JSON.stringify(o) : "";
      // La espera lo pide varias veces por segundo: el lector lo oye una sola.
      if (!caja || (caja.dataset.dice ?? "") === dice) return;
      caja.dataset.dice = dice;
      if (!o) return caja.replaceChildren();
      const b = document.createElement(o.abrir ? "button" : "b");
      b.textContent = o.titulo;
      if (o.abrir) {
        b.className = "primary";
        b.addEventListener("click", o.abrir);
      }
      caja.replaceChildren(b);
      if (o.premio) {
        const premio = document.createElement("span");
        premio.className = "jv-mio-premio";
        premio.textContent = o.premio;
        caja.append(premio);
      }
      if (o.linea) {
        const linea = document.createElement("span");
        linea.textContent = o.linea;
        caja.append(linea);
      }
    },
    aviso: (texto) => {
      poner("aviso", texto, `<p class="espera-motivo" role="alert">${esc(texto)}</p>`);
    },
  };
}
