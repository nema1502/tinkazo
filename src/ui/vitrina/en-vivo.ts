import "./quieta.css";
import { LCOLORS, auditaCon, elMotor, type Game } from "../../state";
import { entorno3D } from "../../games/engine";
import { formasDeNombres } from "../../games/formas-de-nombre";
import { cargaDeLaLargada } from "../../games/largadas/indice";
import type { GenteLista, Largada, Zona } from "../../games/largadas/tipos";
import { distintasPara, figurasPara, personajesPara } from "../../games/largadas/topes";
import { temporadaDe } from "../../games/temporada";
import type { Caja3D } from "../../games/tres/caja";
import { entornoDelEquipo3D, nivelInicial3D } from "../../games/tres/calidad";
import { ofrece3D } from "../../games/tres/ofrecidos";
import { roundAt } from "../../protocol/quicknet-hora";
import { CUADRO_DE_VIDA_MS, CUADRO_MS, FrenoDeLaVida, PRIMERO_EL_DEDO_MS, RitmoDeLaVitrina, VIDA_MS, esBateriaBaja, esCelular, porQueLaImagen, vaQuieta, type AparatoDeLaVitrina } from "./cuando";
import { LETRA_DEL_NOMBRE, fichasDeNombres } from "./nombres-en-la-carta";

/**
 * El juego en 3D, en vivo, adentro de la carta de la vitrina (#626): cuándo se monta, cuándo se pausa y cómo se suelta.
 *
 * `montarEnVivo` es la única puerta: devuelve qué mostrar y cómo soltarlo todo, y la vitrina (`vitrina.ts`) es la única que lo
 * usa. Quien quiera la vitrina con su 3D en otro lugar llama a `montarVitrina` y a su `desmontar`, y nada más.
 *
 * - **Primero la imagen.** La portada ya está en la carta. Con la página quieta se baja three.js y la largada del juego, y el
 *   3D aparece encima con un fundido cuando ya dibujó su primer cuadro, o cuando terminó de armarse si lo hace de a pedazos. Si
 *   algo falla en el camino, queda la imagen.
 * - **Un solo lienzo** para toda la vitrina, que pasa de un juego a otro. Al cambiar, el último cuadro se va con su carta.
 * - **Se pausa** con la página escondida, fuera de la vista, con una ventana abierta, mientras se escribe en una
 *   pantalla que se toca, y al minuto sin tocar nada, con la última imagen puesta.
 * - **En un celular descansa** (`vaQuieta`): se arma una vez y se dibuja con los puntos de la pantalla. Se mueve unos segundos al aparecer y al
 *   tocar la pantalla, a pocos cuadros, y después no pide más: queda en un momento de reposo, y la cámara la pasea `quieta.css`. Si moverla
 *   frena a la página, ese juego queda quieto del todo.
 * - **Se suelta en el toque de Sellar** (docs/ux.md, principio 9): en el mismo toque se para todo y deja de bajar, y en el turno
 *   siguiente, sin esperar al sello, se devuelve el contexto de WebGL: así no demora la pantalla completa, que se pide en ese
 *   gesto. Lo que terminó de bajar después no se monta. El toque dura también mientras la tecla dice Revisando, y si ya estaba en
 *   curso al montar la vitrina, no se monta nada hasta que termine. Si el sello no sigue, vuelve sola con la página quieta.
 * - **Vuelve la imagen** si con la escena viva se pide menos movimiento, si al volver de una pausa la batería quedó baja, o si el
 *   navegador corta el contexto. Con lo mismo a la vista no se vuelve a probar.
 *
 * Nunca escribe las marcas del 3D del show (`permite3d.ts`), nunca recibe nada del sorteo y nunca usa el azar.
 */
export interface OpcionesEnVivo {
  /** Los nombres de la lista, en su orden. */
  nombres: () => readonly string[];
  reducido: () => boolean;
  /** La lista se está sellando, ya está sellada o el sorteo está en marcha: no hay 3D. */
  bloqueada: () => boolean;
  /** La vitrina está a la vista, con la página adelante. */
  seVe: () => boolean;
  /**
   * Avisa cuando empieza y cuando termina el toque de Sellar, y dice si está en curso. Si ya hay uno al empezar a oír, lo avisa en
   * ese momento. Devuelve con qué dejar de oír.
   */
  alSellar?: (fn: (enCurso: boolean) => void) => () => void;
  /** Corre `f` con la página quieta. Devuelve cómo cancelarlo. */
  quieta: (f: () => void) => () => void;
  /** Dónde van las figuras, para quien no es una carta (la pantalla del mundo). Sin decirlo, entre las flechas y arriba del nombre. */
  figuras?: (w: number, h: number) => Zona;
}

export interface EnVivo {
  /** La carta que se ve ahora y su juego. Con la misma carta, solo mira si cambió la gente. */
  mostrar(carta: HTMLElement, juego: Game): void;
  /** Cambió si la vitrina se ve. */
  mirar(): void;
  /** Suelta el 3D, el lienzo y todas las escuchas. */
  soltar(): void;
}

/** Lo que tarda en irse la carta anterior: el 3D del juego nuevo espera a que termine de pasar. */
const DESPUES_DEL_CAMBIO_MS = 480;
/** En un celular se espera a que se deje de pasar de un juego a otro: armar cada uno frenaría el paseo. */
const QUIETA_DESPUES_DEL_CAMBIO_MS = 1500;
/** Lo que se espera desde la última letra escrita para rearmar la largada con la gente nueva. */
const DESPUES_DE_ESCRIBIR_MS = 500;
/**
 * Y si solo cambió un nombre, con la misma cantidad: vestir de nuevo a la gente frena la página un momento, así que se espera a que
 * se termine de corregir. Con el cursor todavía en la lista, más. El nombre escrito se pone al día en el acto.
 */
const DESPUES_DE_UN_NOMBRE_MS = 2500, CORRIGIENDO_MS = 6000;
/** Cada cuánto se mira si terminó una pausa que nadie avisa (una ventana abierta, el teclado del celular). */
const MIRAR_MS = 500;
/** Lo que se lee la frase de cómo se gana antes de dejarle el lugar al juego. */
export const LEER_LA_FRASE_MS = 4000;
/** Sin tocar nada este rato, la escena se queda quieta. */
export const DORMIR_MS = 60_000;

/** Ya se vio que en esta página el 3D anda lento: queda la imagen hasta recargar. No se anota en el navegador. */
let noAlcanza = false;
/** Los juegos que, al moverse, frenan la página en este celular: quedan quietos hasta recargar. */
const cansan = new Set<Game>();
/** Lo más que se sigue, pasada su hora, para terminar un gesto que quedó por la mitad (`Largada.enCalma`). */
const TERMINA_EL_GESTO_MS = 8000;

interface Bateria {
  level: number;
  charging: boolean;
}

async function bateriaBaja(): Promise<boolean> {
  try {
    const nav = navigator as Navigator & { getBattery?: () => Promise<Bateria> };
    return esBateriaBaja(await nav.getBattery?.());
  } catch {
    return false;
  }
}

/** El tema que se ve: el elegido en la página, o el del aparato. */
function tema(): "claro" | "oscuro" {
  const elegido = document.documentElement.dataset.theme;
  if (elegido === "light") return "claro";
  if (elegido === "dark") return "oscuro";
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro";
}

/** Los colores de la casa con el tema de ahora, los mismos que usa el show. */
function colores(): number[] {
  const cs = getComputedStyle(document.documentElement);
  return LCOLORS.map((v) => Number.parseInt(cs.getPropertyValue(v).trim().replace("#", ""), 16)).filter((c) => Number.isFinite(c));
}

/** El cursor está en un lugar donde se escribe. */
const escribiendo = (): boolean => document.activeElement?.matches('textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="submit"])') ?? false;

const conElDedo = (): boolean => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** Se está escribiendo en una pantalla que se toca: el teclado le saca alto. */
export const conTeclado = (): boolean => /^(?:INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "") && conElDedo();

/** Hay algo encima (una ventana abierta), o se está escribiendo en una pantalla que se toca. */
function algoEncima(): boolean {
  // Una ventana cerrada puede quedar armada en la página: cuenta solo la que ocupa lugar.
  for (const v of document.querySelectorAll('dialog[open], [aria-modal="true"]')) if (v.getClientRects().length > 0) return true;
  return conTeclado();
}

/** Los juegos van con sus adornos de Navidad. */
export const enNavidad = (): boolean => temporadaDe(roundAt(Math.floor(Date.now() / 1000))) === "navidad";

export function montarEnVivo(caja: HTMLElement, op: OpcionesEnVivo): EnVivo {
  let vivo = true;
  /** Se tocó Sellar: hasta que el toque termine sin sello, no se monta ni se baja nada. */
  let sellando = false;
  let carta: HTMLElement | null = null;
  let juego: Game | null = null;
  let lienzo: Caja3D | null = null;
  let largada: Largada | null = null;
  /** La gente de lo que se ve, si el juego la hace antes. Queda hecha mientras la escena viva: al corregir un nombre se hace una sola. */
  let suGente: GenteLista | null = null;
  /** Con qué se armó lo que se ve: el juego, el tema y cuántas figuras. */
  let armada = "";
  /** Lo mismo sin los nombres. */
  let escenaArmada = "";
  /** La lista, como se leyó la última vez: se lee una vez por cambio, no en cada pregunta. */
  let gente: readonly string[] = [];
  /** Los nombres de la lista en su forma corta, y en la más corta. */
  let cortos: string[][] = [];
  let clavesDeNombres = "";
  /** La lista entera, para el juego que muestra la cara de cada persona. */
  let clavesDeCaras = "";
  /** Cada pedido nuevo deja sin efecto a los que todavía están bajando. */
  let pedido = 0;
  let reloj = 0;
  let relojDeSoltar = 0;
  let relojDeLaGente = 0;
  let cancelarQuieta = (): void => undefined;
  let cuadroPedido = 0;
  let mirada = 0;
  /** La hora de la escena: corre solo mientras se dibuja, así una pausa no da un salto. */
  let t = 0;
  let ultimo = 0;
  let ultimoToque = performance.now();
  let conNombres = "";
  /** Si arriba de las figuras queda lugar para los nombres: con esta gente entran, o todavía no se sabe. */
  let lugarParaNombres = true;
  /** En este aparato la escena se mueve de a ratos y queda así, hasta que se toca la pantalla o cambia la gente, el tema o el tamaño. */
  let quieta = false;
  /** Hasta cuándo se mueve la escena quieta, si tiene algo nuevo que mostrar aunque no se mueva, y si el cuadro anterior dibujó. */
  let vidaHasta = 0;
  let debe = false;
  let recien = false;
  const freno = new FrenoDeLaVida();
  /** La vuelta que termina de armar una escena en pausa. */
  let terminando = 0;
  /** Hay un montaje pedido que todavía no terminó. */
  let enCamino = false;
  /** Con qué gente se pidió el último montaje. */
  let pedida = "";
  /** Y con qué lista entera. */
  let listaPedida = "";
  /** Con qué lista entera está vestida la gente de la escena que se ve. No siempre es la que se pidió: un montaje puede no llegar. */
  let listaVestida = "";
  /** Con esto ya se miró y quedó la imagen: no se vuelve a probar hasta que cambie algo. */
  let quedoLaImagen = "";
  /** El último cuadro de la escena de antes, encima mientras se arma la que la reemplaza. */
  let foto: HTMLCanvasElement | null = null;
  let relojDeLaFrase = 0;
  const ritmo = new RitmoDeLaVitrina();
  const fuera = new AbortController();

  // Lo que se pone sobre la imagen: el lienzo y los nombres. Es adorno, el lector no lo lee.
  const sobre = document.createElement("div");
  sobre.className = "vit-vivo";
  sobre.setAttribute("aria-hidden", "true");
  const fichas = document.createElement("div");
  fichas.className = "vit-nombres";
  sobre.append(fichas);

  /** Con más gente de la que se ve la escena es la misma: cada persona que se suma no la vuelve a armar. */
  const claveDe = (g: Game): string => JSON.stringify([escenaDe(g), ...personajesPara(g, gente)]);
  const laLista = (): string => gente.join("\n");
  const escenaDe = (g: Game): string => JSON.stringify([g, tema(), figurasPara(g, gente.length)]);
  /** Con lo que se ve ahora ya se miró, y quedó la imagen. */
  const quedaLaImagen = (): boolean => juego !== null && quedoLaImagen === claveDe(juego);
  const sePuede = (): boolean => vivo && !sellando && !noAlcanza && carta !== null && juego !== null && !op.bloqueada();

  /* ------------------------------------------------------------------ dibujar */
  const tamano = (): { w: number; h: number } => ({ w: caja.clientWidth, h: caja.clientHeight });

  /** Dónde pueden ir las figuras: entre las flechas y arriba del nombre del juego, lo que hoy ocupa de verdad en la carta. */
  function zonas(w: number, h: number): { figuras: Zona; libre: Zona; flechas: Zona[] } {
    if (op.figuras) return { figuras: op.figuras(w, h), libre: { x0: 0, y0: 0, x1: w, y1: h }, flechas: [] };
    const r = caja.getBoundingClientRect();
    const deLaCarta = (el: Element | null | undefined): Zona | null => {
      const q = el?.getBoundingClientRect();
      return q && q.width > 0 ? { x0: q.left - r.left, y0: q.top - r.top, x1: q.right - r.left, y1: q.bottom - r.top } : null;
    };
    const flechas = [...caja.querySelectorAll(".vit-flecha")].map(deLaCarta).filter((z): z is Zona => z !== null);
    const nombre = deLaCarta(carta?.querySelector(".vit-nombre"));
    const pie = Math.max(h * 0.4, Math.min(h, nombre ? h - 46 - (nombre.y1 - nombre.y0) - 8 : h * 0.66));
    const costado = Math.min(w * 0.2, flechas.length ? Math.max(...flechas.map((f) => f.x1 - f.x0)) + 14 : 12);
    // Con nombres, arriba queda lugar para la ficha de quien está más atrás. Donde no hay figuras que nombrar (la ruleta) no hace falta.
    const arriba = cortos.length > 0 && lugarParaNombres && largada?.figuras !== 0 ? 32 : 12;
    return { figuras: { x0: costado, y0: arriba, x1: w - costado, y1: pie }, libre: { x0: 6, y0: 4, x1: w - 6, y1: pie }, flechas };
  }

  /** Con qué se acomodaron las figuras: el tamaño del lugar y, si quien lo monta dice dónde van, también eso. */
  const medir = (): string => {
    const { w, h } = tamano(), z = op.figuras?.(w, h);
    return `${w}x${h}${z ? `|${z.x0},${z.y0},${z.x1},${z.y1}` : ""}`;
  };
  let medida = "";
  let zona: ReturnType<typeof zonas> | null = null;
  function dibujar(): void {
    const { w, h } = tamano();
    if (!largada || !lienzo || w < 40 || h < 40) return;
    const clave = medir();
    if (clave !== medida) medirLaFrase();
    if (clave !== medida || !zona) {
      medida = clave;
      zona = zonas(w, h);
      conNombres = "";
    }
    largada.cuadro(t, w, h, zona.figuras);
    ponerNombres();
  }

  /** Los nombres se acomodan una vez por armado, por tamaño y por lista: no siguen el vaivén. */
  function ponerNombres(): void {
    const clave = `${armada}|${medida}|${clavesDeNombres}`;
    if (!largada || !zona || foto || clave === conNombres) return;
    conNombres = clave;
    const c = document.createElement("canvas").getContext("2d");
    if (c) c.font = `800 ${LETRA_DEL_NOMBRE}px ${getComputedStyle(caja).fontFamily}`;
    const l = largada;
    const puestas = c
      ? fichasDeNombres({ formas: cortos, figuras: l.figuras, cabeza: (i) => l.cabeza(i), medir: (s) => c.measureText(s).width, libre: zona.libre, obstaculos: zona.flechas })
      : [];
    if (puestas.length === 0 && cortos.length > 0 && lugarParaNombres && l.figuras > 0) {
      // No entran todos: van sin nombres, y las figuras usan también ese lugar.
      lugarParaNombres = false;
      zona = null;
      dibujar();
      return;
    }
    fichas.replaceChildren(
      ...puestas.map((f) => {
        const s = document.createElement("span");
        s.textContent = f.texto;
        s.style.left = `${Math.round(f.x)}px`;
        s.style.top = `${Math.round(f.y)}px`;
        return s;
      }),
    );
  }

  /** Cuánto baja el nombre cuando se va la frase: lo que ella ocupa con el ancho y el idioma de ahora. */
  function medirLaFrase(): void {
    const frase = carta?.querySelector<HTMLElement>(".vit-frase");
    if (frase) carta?.style.setProperty("--vit-baja", `${frase.offsetHeight + 4}px`);
  }

  /**
   * Con el juego vivo, la frase de cómo se gana se lee un rato y después deja ver la escena entera: el nombre baja a su lugar
   * (vitrina.css). Vuelve al pasar por encima o con el foco.
   */
  function bajarElNombre(): void {
    medirLaFrase();
    if (relojDeLaFrase || caja.classList.contains("vit-despejada")) return;
    relojDeLaFrase = window.setTimeout(() => {
      relojDeLaFrase = 0;
      caja.classList.add("vit-despejada");
    }, LEER_LA_FRASE_MS);
  }
  function ponerLaFrase(): void {
    clearTimeout(relojDeLaFrase);
    relojDeLaFrase = 0;
    caja.classList.remove("vit-despejada");
  }

  /* ------------------------------------------------------------------- el paso */
  const dormida = (): boolean => performance.now() - ultimoToque > DORMIR_MS;

  function parar(): void {
    cancelAnimationFrame(cuadroPedido);
    cancelAnimationFrame(terminando);
    clearTimeout(mirada);
    cuadroPedido = 0;
    terminando = 0;
    mirada = 0;
  }

  function seguir(): void {
    if (cuadroPedido || mirada || !largada || !sePuede() || !op.seVe() || dormida()) return;
    if (quieta) {
      // Al volver a la página se dibuja aunque no se mueva, por si el navegador soltó lo dibujado.
      debe = true;
      return revivir();
    }
    ultimo = 0;
    ritmo.pausa();
    cuadroPedido = requestAnimationFrame(paso);
  }

  let cuentaDePasos = 0;
  /** Cuántos cuadros se dibujaron: solo para el auditor. */
  let cuadros = 0;
  function paso(ahora: number): void {
    cuadroPedido = 0;
    // Con la carta ya fuera de la página (Sorprendeme pasa los juegos de largo) no se dibuja para nadie.
    if (!largada || !carta?.isConnected || !sePuede() || !op.seVe() || dormida()) return;
    // Una ventana que se abre o el teclado del celular no avisan: se mira cada tanto, y en pausa, dos veces por segundo.
    if (++cuentaDePasos % 12 === 0 && algoEncima()) {
      mirada = window.setTimeout(volverAMirar, MIRAR_MS);
      return;
    }
    cuadroPedido = requestAnimationFrame(paso);
    const entre = ahora - ultimo;
    if (ultimo && entre < CUADRO_MS - 4) return;
    if (ultimo) {
      t += Math.min(entre, 100) / 1000;
      if (ritmo.cuadro(entre) && elMotor() !== "3d") {
        // No alcanza en este aparato: vuelve la imagen, sin avisar y sin anotar nada.
        noAlcanza = true;
        desarmar();
        return;
      }
    }
    ultimo = ahora;
    cuadros++;
    dibujar();
    // Mientras se arma, un cuadro largo no dice que el aparato no alcanza.
    if (leFalta()) ritmo.pausa();
    else aparecer();
  }
  /** Si a la escena todavía le falta un pedazo. La que no se pudo armar se suelta, y queda la imagen. */
  function leFalta(): boolean {
    try {
      return (largada?.falta?.() ?? false) || lienzo?.armando === true;
    } catch (err) {
      console.warn("[vitrina] queda la imagen", err);
      dejarLaImagen();
      return true;
    }
  }
  /** La escena ya está entera: el 3D aparece encima de la imagen. */
  function aparecer(): void {
    if (!largada || leFalta()) return;
    if (foto) {
      quitarLaFoto();
      ponerNombres();
    }
    if (caja.classList.contains("vit-viva")) return;
    bajarElNombre();
    caja.classList.add("vit-viva");
    requestAnimationFrame(() => {
      if (caja.classList.contains("vit-viva")) sobre.classList.add("listo");
    });
  }
  /** Con la escena en pausa o dormida, termina de armarla igual, de a un cuadro. */
  function terminar(): void {
    if (!largada || !sePuede()) return;
    if (quieta) {
      debe = true;
      cuadroPedido ||= requestAnimationFrame(pasoQuieto);
      return;
    }
    if (cuadroPedido) return;
    dibujar();
    if (!leFalta()) aparecer();
    else if (largada) terminando ||= requestAnimationFrame(() => {
      terminando = 0;
      terminar();
    });
  }

  /* ------------------------------------------------- en un celular, de a ratos */
  const enCalma = (): boolean => largada?.enCalma?.(t) ?? true;
  /** Adelanta la hora hasta que nadie esté a mitad de un gesto: es como queda la escena mientras no se mueve. */
  function irALaCalma(): void {
    for (let k = 0; k < 400 && !enCalma(); k++) t += 0.05;
  }
  /** La escena se mueve otro rato. */
  function revivir(): void {
    vidaHasta = performance.now() + VIDA_MS;
    if (cuadroPedido) return;
    freno.vuelve();
    recien = false;
    // Lo primero que mira es si hay algo encima.
    cuentaDePasos = 11;
    cuadroPedido = requestAnimationFrame(pasoQuieto);
  }
  const seMueve = (ahora: number): boolean =>
    !mirada && juego !== null && !cansan.has(juego) && (ahora < vidaHasta || (ahora < vidaHasta + TERMINA_EL_GESTO_MS && !enCalma()));

  /** Un solo bucle para armarla, ponerla al día y moverla. Cuando no queda nada de eso, no pide más cuadros. */
  function pasoQuieto(ahora: number): void {
    cuadroPedido = 0;
    if (!largada || !juego || !carta?.isConnected || !sePuede()) return;
    const otro = (): void => void (cuadroPedido = requestAnimationFrame(pasoQuieto));
    const entre = ahora - ultimo, aLaVista = caja.classList.contains("vit-viva") && !foto;
    if (aLaVista) {
      if (recien && freno.cuadro(entre)) {
        cansan.add(juego);
        irALaCalma();
        debe = true;
      }
      recien = false;
      const vive = seMueve(ahora);
      if (!debe) {
        const falta = leFalta();
        if (!largada || (!vive && !falta)) return;
        if (!falta && ++cuentaDePasos % 12 === 0 && algoEncima()) {
          mirada = window.setTimeout(volverAMirar, MIRAR_MS);
          return;
        }
        if (entre < CUADRO_DE_VIDA_MS - 4 || performance.now() - ultimoToque < PRIMERO_EL_DEDO_MS) return otro();
      }
      if (vive) t += Math.min(entre, CUADRO_DE_VIDA_MS) / 1000;
      recien = vive;
    }
    debe = false;
    ultimo = ahora;
    cuadros++;
    dibujar();
    if (!leFalta() && !aLaVista) {
      aparecer();
      vidaHasta = ahora + VIDA_MS;
    }
    if (largada) otro();
  }
  /** Pone al día lo que se ve, con la escena en pausa. */
  function redibujar(): void {
    if (!op.seVe()) return;
    if (quieta) terminar();
    else if (!cuadroPedido) dibujar();
  }
  function volverAMirar(): void {
    mirada = 0;
    if (algoEncima() && largada) mirada = window.setTimeout(volverAMirar, MIRAR_MS);
    else seguir();
  }

  /* ------------------------------------------------------------ armar y desarmar */
  /**
   * Cuando se suma o se va alguien la escena se arma otra vez, y si es de a pedazos la portada volvía a taparla con cada nombre. En la misma
   * carta queda la foto de la escena de antes, con sus nombres, hasta que la nueva está entera.
   */
  function sacarLaFoto(): void {
    if (!caja.classList.contains("vit-viva") || sobre.parentElement !== carta) return quitarLaFoto();
    if (foto || !lienzo || !(quieta || largada?.falta)) return;
    const c = document.createElement("canvas"), pinta = c.getContext("2d");
    c.width = lienzo.canvas.width;
    c.height = lienzo.canvas.height;
    if (!pinta || !c.width || !c.height) return;
    // El lienzo del 3D no guarda lo que dibujó: la copia sale en el mismo turno que el cuadro.
    dibujar();
    pinta.drawImage(lienzo.canvas, 0, 0);
    lienzo.canvas.after(c);
    foto = c;
  }
  function quitarLaFoto(): void {
    foto?.remove();
    foto = null;
  }

  /** Suelta algo sin que un error suyo frene lo que sigue: lo primero es devolver el contexto, y que la vitrina siga andando. */
  function soltarSinFrenar(cosa: { soltar(): void } | null): void {
    try {
      cosa?.soltar();
    } catch (err) {
      console.warn("[vitrina] algo del 3D no se soltó bien", err);
    }
  }
  function soltarLaLargada(): void {
    const l = largada;
    largada = null;
    clearTimeout(relojDeLaGente);
    soltarSinFrenar(l);
  }

  /** Suelta la largada y el contexto: queda la imagen. */
  function desarmar(): void {
    parar();
    sobre.classList.remove("listo");
    sobre.remove();
    caja.classList.remove("vit-viva");
    quitarLaFoto();
    ponerLaFrase();
    fichas.replaceChildren();
    soltarLaLargada();
    const c = lienzo;
    lienzo = null;
    soltarSinFrenar(c);
    armada = "";
    conNombres = "";
    medida = "";
    zona = null;
    suGente?.soltar();
    suGente = null;
  }

  /** Suelta todo y deja la imagen, sin volver a probar hasta que cambie algo. */
  function dejarLaImagen(): void {
    quedoLaImagen = juego ? claveDe(juego) : "";
    cancelar();
    desarmar();
  }

  /** La batería no se mira a cada rato: con la escena ya viva, al volver de una pausa. */
  async function mirarLaBateria(): Promise<void> {
    const l = largada;
    if (!l || elMotor() === "3d" || !(await bateriaBaja())) return;
    if (largada === l) dejarLaImagen();
  }

  /** Cancela lo que estaba por montarse. Lo que ya está bajando, cuando llega, no hace nada. */
  function cancelar(): void {
    pedido++;
    enCamino = false;
    clearTimeout(reloj);
    cancelarQuieta();
  }

  /** Cambió la gente de la escena que se ve. */
  function programarPorLaGente(g: Game): void {
    // En un celular rearmar frena la página más que en una compu: se espera a que se termine de sumar gente.
    const conPaciencia = escribiendo() ? CORRIGIENDO_MS : DESPUES_DE_UN_NOMBRE_MS;
    if (escenaArmada !== escenaDe(g)) {
      programar(quieta ? conPaciencia : DESPUES_DE_ESCRIBIR_MS);
      return;
    }
    anotarGente();
    if (!quieta || !zona) redibujar();
    if (!enCamino || pedida !== claveDe(g)) programar(conPaciencia);
  }

  /** La gente de la escena quedó vestida con otra lista: se viste otra vez, si no se está haciendo ya. */
  function vestirSiHaceFalta(): void {
    if (!largada || !suGente || listaVestida === laLista() || (enCamino && listaPedida === laLista())) return;
    programar(escribiendo() ? CORRIGIENDO_MS : DESPUES_DE_UN_NOMBRE_MS);
  }

  function programar(espera: number): void {
    cancelar();
    if (!sePuede()) return;
    pedida = juego ? claveDe(juego) : "";
    listaPedida = laLista();
    enCamino = true;
    const mio = pedido;
    reloj = window.setTimeout(() => {
      cancelarQuieta = op.quieta(() => {
        void montar(mio)
          .catch((err: unknown) => {
            if (mio !== pedido) return;
            console.warn("[vitrina] queda la imagen", err);
            quedoLaImagen = juego ? claveDe(juego) : "";
            desarmar();
          })
          .finally(() => {
            if (mio === pedido) enCamino = false;
          });
      });
    }, espera);
  }

  function aparato(baja: boolean): AparatoDeLaVitrina {
    const equipo = entornoDelEquipo3D();
    return { ...entorno3D(), reducido: op.reducido(), celular: esCelular(conElDedo(), screen.width, screen.height), nivel: nivelInicial3D(equipo).nivel, bateriaBaja: baja, motor: elMotor() };
  }

  async function montar(mio: number): Promise<void> {
    const g = juego;
    if (mio !== pedido || !sePuede() || !g || !op.seVe()) return;
    const cargar = cargaDeLaLargada(g);
    const baja = await bateriaBaja();
    if (mio !== pedido || !sePuede()) return;
    const como = aparato(baja);
    if (!cargar || porQueLaImagen(como, { ofrecido: ofrece3D(g), conLargada: true }) !== null) {
      quedoLaImagen = claveDe(g);
      desarmar();
      return;
    }
    quieta = vaQuieta(como);
    const [{ crearCaja3D }, modulo] = await Promise.all([import("../../games/tres/caja"), cargar()]);
    if (mio !== pedido || !sePuede()) return;
    // Lo pesado se hace de a poco, con la imagen puesta: de una vez trababa la página medio segundo.
    if (modulo.antes) await modulo.antes(op.nombres());
    // Mientras bajaba se tocó Sellar, se pasó a otro juego o la vitrina se fue: no se monta.
    if (mio !== pedido || !sePuede() || !carta) return;
    const { w, h } = tamano();
    if (w < 40 || h < 40) return;
    // Mientras se hace la gente sigue a la vista lo de antes.
    const vale = (): boolean => mio === pedido && sePuede();
    let lista: GenteLista | null = null;
    if (modulo.preparar) {
      gente = op.nombres();
      for (let hecha = ""; vale() && (!lista || hecha !== laLista());) {
        hecha = laLista();
        // Lo hecho para la lista de antes se suelta recién con lo nuevo en la mano: casi todos son los mismos.
        const nueva = await modulo.preparar(gente, vale);
        lista?.soltar();
        lista = nueva;
        if (!lista) break;
        // Mientras se hacía pudo cambiar algún nombre: la escena no se arma con una lista sin preparar.
        gente = op.nombres();
      }
    }
    const seVenIgual = !!lista && !!largada && lienzo?.quieta === quieta && lista.viste === suGente?.viste && escenaArmada === escenaDe(g);
    if (mio !== pedido || !sePuede() || !carta || seVenIgual) {
      lista?.soltar();
      if (seVenIgual && mio === pedido) {
        armada = claveDe(g);
        listaVestida = laLista();
      }
      return;
    }
    parar();
    sacarLaFoto();
    soltarLaLargada();
    suGente?.soltar();
    suGente = lista;
    // Un plegable que se abrió, o se cerró: el lienzo de antes se arma y se dibuja de la otra manera.
    if (lienzo && lienzo.quieta !== quieta) {
      const viejo = lienzo;
      lienzo = null;
      soltarSinFrenar(viejo);
    }
    if (!lienzo) {
      lienzo = crearCaja3D(window.devicePixelRatio || 1, quieta);
      if (!lienzo) {
        // El navegador no dio un contexto. Puede ser de un momento (la placa ocupada): al cambiar algo se prueba otra vez.
        quedoLaImagen = claveDe(g);
        return;
      }
      const este = lienzo;
      // Si el navegador corta el contexto, vuelve la imagen. Al cambiar de juego se prueba otra vez con uno nuevo.
      este.canvas.addEventListener("webglcontextlost", () => {
        if (lienzo !== este) return;
        if (largada) quedoLaImagen = armada;
        desarmar();
      }, { signal: fuera.signal });
      sobre.prepend(este.canvas);
    }
    if (!lista) gente = op.nombres();
    anotarGente();
    largada = modulo.largada({
      caja: lienzo, tema: tema(), personas: gente.length, colores: colores(), nombres: gente,
      navidad: enNavidad(),
    });
    if (!largada) {
      // La vista 3D no arrancó: con lo mismo a la vista no se vuelve a pedir un contexto.
      quedoLaImagen = claveDe(g);
      desarmar();
      return;
    }
    armada = claveDe(g);
    listaVestida = laLista();
    escenaArmada = escenaDe(g);
    medida = "";
    zona = null;
    lugarParaNombres = true;
    if (sobre.parentElement !== carta) {
      sobre.classList.remove("listo");
      carta.querySelector(".vit-marco")?.after(sobre);
    }
    if (leFalta() && !foto) {
      // Otro juego en la misma carta, que se arma de a pedazos: mientras, se ve la portada.
      sobre.classList.remove("listo");
      caja.classList.remove("vit-viva");
    }
    caja.classList.toggle("vit-parada", quieta);
    if (quieta) irALaCalma();
    else {
      dibujar();
      aparecer();
    }
    ultimoToque = performance.now();
    seguir();
  }

  /** La escena que muestra a toda la lista la rearma cuando se dejó de escribir, no con cada nombre. La de figuras le cambia la cara a una, en el acto. */
  function pasarLaGente(enElActo = false): void {
    clearTimeout(relojDeLaGente);
    if (!largada?.gente) return;
    // En un celular cada letra es otra persona que moldear: se espera a que se deje de escribir.
    if (enElActo && !sellando && !quieta) return largada.gente(gente);
    relojDeLaGente = window.setTimeout(() => {
      // Con Sellar en curso no se trabaja: si el toque termina sin sello, se hace después.
      if (sellando) return pasarLaGente();
      largada?.gente?.(gente);
      redibujar();
      // Lo que tardó en armarse no es que el aparato no alcance.
      ultimo = 0;
      recien = false;
      ritmo.pausa();
    }, DESPUES_DE_ESCRIBIR_MS);
  }

  /** Los nombres cortos de la lista, si cambió. Con más gente que figuras no hace falta ni armarlos. */
  function anotarGente(): void {
    // Un juego con tope mira solo a quienes dibuja, y cuántas más se ven detrás de ellas (las de la fuente del sapo). El que no tiene figuras (la rueda, la piñata) mira la lista entera.
    const tope = juego ? figurasPara(juego, gente.length) : 0, caras = [...(tope ? [...gente.slice(0, tope), distintasPara(juego as Game, gente.length)] : gente)].join("\n");
    if (caras !== clavesDeCaras) {
      clavesDeCaras = caras;
      pasarLaGente(tope > 0);
    }
    const clave = gente.length > 14 ? "muchos" : gente.join("\n");
    if (clave === clavesDeNombres) return;
    clavesDeNombres = clave;
    const formas = gente.length >= 2 && gente.length <= 14 ? formasDeNombres(gente) : [];
    cortos = formas.length > 0 ? [formas.map((f) => f.apellido), formas.map((f) => f.inicial)] : [];
    lugarParaNombres = true;
    zona = null;
  }

  /* ------------------------------------------------------------------- escuchas */
  const alTocarSellar = (enCurso: boolean): void => {
    if (enCurso === sellando) return;
    sellando = enCurso;
    if (enCurso) {
      // En el gesto solo se para. El contexto se devuelve en el turno siguiente, después de la pantalla completa, sin esperar al
      // sello. Si el toque ya terminó sin sellar, la escena se queda.
      cancelar();
      parar();
      clearTimeout(relojDeSoltar);
      relojDeSoltar = window.setTimeout(() => {
        if (sellando || op.bloqueada()) desarmar();
      }, 0);
    } else if (largada && juego && armada === claveDe(juego)) {
      seguir();
      // El toque canceló lo que se estaba haciendo: si era ropa nueva, se retoma.
      vestirSiHaceFalta();
    }
    else if (!quedaLaImagen()) programar(DESPUES_DEL_CAMBIO_MS);
  };
  const dejarDeOir = op.alSellar?.(alTocarSellar);
  const toque = (ev: Event): void => {
    const estaba = dormida();
    ultimoToque = performance.now();
    if (quieta && ev.type === "pointerdown" && largada && juego && !mirada && !cansan.has(juego) && sePuede() && op.seVe()) revivir();
    if (!estaba) return;
    seguir();
    void mirarLaBateria();
  };
  for (const tipo of ["pointerdown", "pointermove", "keydown"] as const) document.addEventListener(tipo, toque, { passive: true, signal: fuera.signal });
  const alCambiarElTema = (): void => {
    if (juego && largada && armada !== claveDe(juego)) programar(0);
  };
  const ojoDelTema = typeof MutationObserver === "function" ? new MutationObserver(alCambiarElTema) : null;
  ojoDelTema?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  /** Cambió el tamaño con la escena en pausa o dormida: se acomoda igual, con un cuadro. Andando, lo hace el cuadro que sigue. */
  const ojoDelTamano = typeof ResizeObserver === "function"
    ? new ResizeObserver(() => {
        if (largada && (quieta || !cuadroPedido) && sePuede() && medir() !== medida) terminar();
      })
    : null;
  ojoDelTamano?.observe(caja);
  /** Se pidió menos movimiento con la escena viva: vuelve la imagen en el acto. Si se saca, el 3D vuelve. */
  const alCambiarElMovimiento = (): void => {
    if (op.reducido()) dejarLaImagen();
    else {
      quedoLaImagen = "";
      if (!largada) programar(DESPUES_DEL_CAMBIO_MS);
    }
  };
  if (typeof matchMedia === "function") {
    matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", alCambiarElTema, { signal: fuera.signal });
    matchMedia("(prefers-reduced-motion: reduce)").addEventListener?.("change", alCambiarElMovimiento, { signal: fuera.signal });
  }

  // Con `?auditar=vitrina`, lo que mira `scripts/audit-vitrina.mjs`: el cuadro de una hora dada, dónde está cada figura y lo que
  // queda en la placa. Sin eso no existe.
  if (auditaCon("vitrina")) {
    (window as unknown as { __vitrina: unknown }).__vitrina = {
      juego: () => (largada ? juego : null),
      figuras: () => largada?.figuras ?? 0,
      foto(hora: number) {
        parar();
        t = hora;
        dibujar();
        for (let k = 0; k < 999 && largada?.falta?.(); k++) dibujar();
        return lienzo?.canvas.toDataURL("image/png") ?? "";
      },
      lugares: () => Array.from({ length: largada?.figuras ?? 0 }, (_, i) => (largada?.lugar ? largada.lugar(i) : largada?.cabeza(i)) ?? null),
      cuadros: () => cuadros,
      /** Lo mismo que oye la vitrina en el toque de Sellar. */
      sellar: (enCurso: boolean) => alTocarSellar(enCurso),
      memoria: () => (lienzo ? { ...lienzo.renderer.info.memory } : null),
      /** Con qué se dibuja: `scripts/audit-largadas.mjs` mira por acá la escena de verdad, pieza por pieza. */
      placa: () => lienzo?.renderer ?? null,
      seguir,
      hora: () => t,
    };
  }

  return {
    mostrar(nueva, g) {
      if (!vivo) return;
      gente = op.nombres();
      if (op.bloqueada()) {
        carta = nueva;
        juego = g;
        // El sorteo que sigue es otra oportunidad: lo que falló en este no lo deja en imagen para siempre.
        quedoLaImagen = "";
        cancelar();
        if (largada || lienzo) desarmar();
        return;
      }
      if (nueva === carta && g === juego) {
        if (!largada) {
          if (!enCamino && !quedaLaImagen()) programar(DESPUES_DE_ESCRIBIR_MS);
          return;
        }
        bajarElNombre();
        if (armada !== claveDe(g)) programarPorLaGente(g);
        else {
          anotarGente();
          // Sin nada nuevo, la que está quieta no se dibuja otra vez. Un aviso que corrió los botones también corre a las figuras.
          if (!quieta || !zona || medir() !== medida) redibujar();
          // Quien no entra en la escena también cuenta para cómo se viste el resto.
          vestirSiHaceFalta();
        }
        return;
      }
      carta = nueva;
      juego = g;
      // El último cuadro se va con la carta de antes. La escena ya se suelta, y el lienzo pasa a la nueva cuando esté lista.
      parar();
      soltarLaLargada();
      armada = "";
      caja.classList.remove("vit-viva");
      ponerLaFrase();
      programar(quieta ? QUIETA_DESPUES_DEL_CAMBIO_MS : DESPUES_DEL_CAMBIO_MS);
    },
    mirar() {
      if (!vivo) return;
      if (!op.seVe()) parar();
      else if (largada) {
        // Mientras no se veía pudo cambiar la gente: ese armado no se hizo.
        gente = op.nombres();
        if (juego && armada !== claveDe(juego)) programarPorLaGente(juego);
        else {
          anotarGente();
          vestirSiHaceFalta();
        }
        seguir();
        void mirarLaBateria();
      } else if (sePuede() && !quedaLaImagen()) programar(DESPUES_DEL_CAMBIO_MS);
    },
    soltar() {
      if (!vivo) return;
      vivo = false;
      cancelar();
      clearTimeout(relojDeSoltar);
      fuera.abort();
      dejarDeOir?.();
      ojoDelTema?.disconnect();
      ojoDelTamano?.disconnect();
      desarmar();
    },
  };
}
