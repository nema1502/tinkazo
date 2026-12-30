import { cargaOpcional } from "../../carga-opcional";
import { conLargo } from "../../dom";
import { getLang, t } from "../../i18n";
import { ESTANTES, nombreDe } from "../../premios-vivos/catalogo";
import { cualPremio } from "../../premios-vivos/cual";
import type { Dibujo } from "../../premios-vivos/dibujos";
import { conMonto, etiquetaDeMonto, llevaMonto, montoDe, MONTOS } from "../../premios-vivos/montos";
import { premioSvg } from "../../premios-vivos/svg";
import { app, juegoQueSeJuega, setSorteoPorArmar, type Game } from "../../state";
import { topeDeGanadores } from "../../stellar/config";
import { PAUSA_DEL_TACHO_MS, lugaresDe, moverFila, renglonesDeLosLugares, textoDelContador } from "../momentos/premios-filas";
import { describirCon } from "../describir";
import { premioActual, recortar } from "../premios";
import { comoSalen } from "../como-salen";
import { juegoDelPremio, juegosParaElPremio, mudarJuegoDelPremio, ponerJuegoDelPremio, type Gente } from "../juego-por-premio";
import { losPremiosVanDeAUno, puedenIrDeAUno } from "../premios-de-a-uno";
import { isTurnOrder } from "../../modos/turnos";
import { cerrarTira, crearCarta, flechasDeLaCarta, nombreDelJuego, tocarCarta, vestirCarta, type DeLaCarta } from "../show/carta-juego";
import { ts } from "../show/textos";
import { bajarComo } from "./aparte";
import type { LoQueSale } from "./como-salen-ventana";
import { alIrse, animar, anunciar, azar, boton, campoDe, decir, dibujar, enDosPartes, lineaConVuelta, nodo, pum, quieto, REBOTE, reponerLoEscrito } from "./piezas";
import { conUnoMas, cuantosEntran, escribirPremios, leerPremios, losQueEsperan, premiosFijos, sacarLosQueEsperan, totalDe, type Premio } from "./premios-pagina";
import { llenar, tx } from "./textos";
import { crearVentana, yaSeToco, type Ventana } from "./ventana";

/**
 * Los premios (#773): la repisa, donde flotan los elegidos con su dibujo, y la ventana para elegirlos. Un toque suma, otro toque a
 * lo mismo suma otro, y el premio vuela a su lugar. Se ordenan arrastrando, o con las flechas desde su asa. El de arriba es el 1:
 * el mayor, que sale al final.
 *
 * El dato no vive acá: se lee y se escribe en los campos de siempre (`premios-pagina.ts`). El dibujo sale de la palabra que escribió
 * la persona, en su aparato, y no entra en lo que se sella.
 */
export interface Premios {
  ventana: Ventana;
  /** Vuelve a leer los premios de la página. */
  pintar(personas: number): void;
  soltar(): void;
}

const comparable = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/**
 * Deja un renglón igual a otro sin cambiar sus botones por otros: confirmar un nombre con Tab o tocando el más de al lado lo vuelve a
 * pintar en medio de ese toque, y ni el foco ni el toque se pierden.
 */
function igualar(viejo: Element, nuevo: Element): void {
  for (const a of viejo.getAttributeNames()) if (!nuevo.hasAttribute(a)) viejo.removeAttribute(a);
  // La foto de una carta que ya se pidió sin esperar (`../show/carta-juego.ts`) sigue así: con la espera de nuevo, en un iPhone quedaba sin foto.
  for (const a of nuevo.getAttributeNames()) if (a !== "loading") viejo.setAttribute(a, nuevo.getAttribute(a) as string);
  // Lo que se está escribiendo no se pisa.
  if (viejo instanceof HTMLInputElement && viejo !== document.activeElement) viejo.value = (nuevo as HTMLInputElement).value;
  // Un dibujo se cambia entero, y lo que tiene otra forma también.
  const van = nuevo.children;
  if (van.length && van.length === viejo.children.length && nuevo.className !== "mu-cosa") [...van].forEach((h, i) => igualar(viejo.children[i] as Element, h));
  else if (!viejo.isEqualNode(nuevo)) viejo.replaceChildren(...nuevo.childNodes);
}

/** La línea de siempre que avisa que el premio de ese lugar trae un dato de una persona (`../premio-publico.ts`). Vacía si no. */
const loPublico = (lugar: number): string => document.getElementById(`prize-publico-${lugar}`)?.textContent ?? "";

/** `decirAfuera`: un momento, arriba. `dejarDicho`: arriba de la tecla, mientras valga. `deTodos`: el juego que va para el que no eligió el suyo. */
export function montarPremios(repisa: HTMLElement, hoja: HTMLElement, decirAfuera: (texto: string) => void, dejarDicho: (texto: string) => void, deTodos: () => Game = () => app.game): Premios {
  let personas = 0;
  let pintada = "";
  let estante = 0;
  /** Lo último que se sacó, mientras se pueda volver atrás. */
  let sacado: { lugar: number; premio: Premio } | null = null;
  /** Los que esperan porque todavía no hay gente para todos, y cuántos ganaban la última vez que se miró. */
  let esperan = losQueEsperan();
  let cuantosEran = totalDe(leerPremios());
  /** El renglón que acaba de llegar a uno: su menos espera un momento antes de volverse el tacho. */
  let quietito = -1;
  let relojTacho = 0;
  const fuera = new AbortController();
  const en = { signal: fuera.signal };
  /** A qué tiempo parpadea y flota cada uno. */
  const pausas = new Map<string, string>();
  const pausa = (premio: string): string => {
    const ya = pausas.get(premio);
    if (ya) return ya;
    const p = `${(-azar() * 4).toFixed(2)}s`;
    pausas.set(premio, p);
    return p;
  };
  const cual = (premio: string): Dibujo => (premio.trim() ? cualPremio(premio, getLang()) : "sorpresa");
  const cosa = (d: Dibujo, clase = "mu-cosa"): HTMLElement => {
    const c = nodo("span", clase);
    c.setAttribute("aria-hidden", "true");
    dibujar(c, premioSvg(d));
    return c;
  };
  const cuantosDice = (n: number): string => textoDelContador(n, 0, 1, (k) => t(k));

  /* ------------------------------------------------------------------ la repisa */
  function pintarRepisa(nuevo = -1): void {
    const premios = leerPremios();
    const ahora = JSON.stringify([premios, getLang(), premiosFijos()]);
    if (ahora === pintada) return;
    pintada = ahora;
    const foco = repisa.contains(document.activeElement);
    repisa.replaceChildren(
      ...premios.map((p, i) => {
        const b = boton("mu-premio"), nombre = p.premio.trim() || t("momMasPremio");
        b.dataset.lugar = String(i);
        b.style.setProperty("--pv-pausa", pausa(p.premio));
        b.setAttribute("aria-label", tx("premioDe", { premio: nombre, cuantos: cuantosDice(p.cuantos) }));
        b.append(cosa(cual(p.premio)));
        if (p.cuantos > 1) b.append(nodo("span", "mu-x", `x${p.cuantos}`));
        b.append(enDosPartes("mu-n", nombre));
        return b;
      }),
    );
    if (!premiosFijos()) {
      const mas = boton("mu-premio mu-mas", "", "mundo-premio-mas"), hueco = nodo("span", "mu-hueco");
      hueco.dataset.ico = "mas";
      mas.setAttribute("aria-label", premios.length ? t("momOtroPremio") : tx("momPremios"));
      mas.append(hueco, nodo("span", "mu-n", t("momMasPremio")));
      repisa.append(mas);
    }
    if (foco) (repisa.querySelector<HTMLElement>("#mundo-premio-mas, button"))?.focus({ preventScroll: true });
    const suyo = repisa.children[nuevo];
    if (suyo) {
      void animar(suyo, [{ transform: "translateY(-60px) scale(.5)", opacity: 0 }, { transform: "none", opacity: 1 }], 420, { easing: REBOTE });
      suyo.scrollIntoView?.({ block: "nearest", inline: "center" });
    }
  }
  repisa.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    ventana.abrir();
    // Se abre desde el primero, y tocar un premio la abre en ese renglón.
    ventana.cuerpo.scrollTop = 0;
    const li = orden.children[Number(b.dataset.lugar ?? -1)];
    li?.scrollIntoView?.({ block: "nearest" });
    pum(li?.querySelector(".mu-cosa"));
  }, en);

  /* ----------------------------------------------------------------- la ventana */
  const ventana = crearVentana("mundo-premios", "modoSorteo", { conListo: true, vuelve: "mundo-premio-mas", alSalir, alAbrir: () => { sacado = null; pintarOrden(); pintarEstantes(); }, alCerrar: () => { cerrarTira(); pintarRepisa(); repisa.scrollLeft = 0; decirLoQueFalta(); } });
  const orden = nodo("ol", "mu-orden");
  orden.id = "mundo-premios-orden";
  orden.setAttribute("aria-describedby", "momento-ordenar-ayuda");
  /** Con premios distintos, cuál es el mayor y cuándo sale. */
  const elMayor = decir(nodo("p", "mu-el-uno"), "elUno");
  decir(orden, "seSortea", "aria");
  const { linea, volver, avisar } = lineaConVuelta("mundo-premio-deshacer");
  const espera = nodo("p", "mu-linea mu-esperan"), esperaDice = nodo("span"), quitar = decir(boton("mu-chip", "", "mundo-premios-quitar"), "noVan");
  espera.setAttribute("role", "status");
  quitar.hidden = true;
  espera.append(esperaDice, quitar);
  const otro = nodo("form", "mu-otro"), marco = nodo("label", "mu-campo"), dibujoOtro = nodo("span", "mu-cosa"), escribe = campoDe("mundo-premio-nombre", "busca", "buscaAria"), sumar = decir(boton("mu-boton", "mas"), "sumarEste", "aria");
  otro.autocomplete = "off";
  dibujoOtro.setAttribute("aria-hidden", "true");
  escribe.maxLength = 60;
  sumar.type = "submit";
  marco.append(dibujoOtro, escribe);
  otro.append(marco, sumar);
  const estantes = nodo("div", "mu-estantes"), cosas = nodo("div", "mu-cosas"), nada = nodo("p", "mu-nada");
  estantes.setAttribute("role", "group");
  decir(estantes, "estantes", "aria");
  cosas.setAttribute("role", "group");
  decir(cosas, "unToque", "aria");
  nada.setAttribute("role", "status");
  // La tira de juegos se cuelga acá, debajo de su renglón.
  ventana.cuerpo.style.position = "relative";
  // Arriba de la lista: debajo, con tres premios ya quedaba fuera de la vista.
  ventana.cuerpo.append(elMayor, orden, linea, espera, otro, estantes, nada, cosas);
  // Cómo salen, debajo de la repisa y, en la ventana, entre la lista y Listo: se ve sin abrir ni recorrer nada (#854).
  // Baja aparte (aparte.ts): se arma cuando hay algo que elegir y ya llegó.
  let salen: ((q: LoQueSale | null) => void) | null = null;
  function pintarComoSalen(): void {
    const q = comoSaldrian();
    if (salen) salen(q);
    else if (q) void cargaOpcional(bajarComo()).then((m) => {
      if (!m || salen) return;
      salen = m.montarComoSalen(ventana.cuerpo, repisa, pintarOrden);
      pintarComoSalen();
      decirLoQueFalta();
    });
  }
  hoja.append(ventana.caja);

  const tope = (): number => cuantosEntran(personas);
  const textoDelTope = (): string => (personas >= 2 && personas <= topeDeGanadores() ? llenar(t("momHayPersonas"), { n: personas }) : llenar(t("momHastaPremios"), { n: topeDeGanadores() }));
  /** Los nombres de unos premios, los que entran en un renglón, y cuántos más son. */
  function cuales(lugares: readonly string[], letras = 48): string {
    const todos = renglonesDeLosLugares(lugares).map((p) => `${p.premio.trim() || t("momMasPremio")}${p.cuantos > 1 ? ` x${p.cuantos}` : ""}`), van: string[] = [];
    for (const p of todos) {
      if (van.length && van.join(", ").length + p.length > letras) break;
      van.push(p);
    }
    const faltan = todos.length - van.length;
    return `${van.join(", ")}${faltan ? ` ${tx("standYMas", { n: faltan })}` : ""}`;
  }
  /**
   * Lo que hay que saber antes de sellar, dicho mientras valga: el premio que trae un dato de una persona, en su renglón, y los que
   * esperan gente, debajo. Con la ventana cerrada, las dos cosas arriba de la tecla.
   */
  let arriba = "";
  function decirLoQueFalta(): void {
    const libres = !premiosFijos(), premios = leerPremios();
    const hay = esperan.length > 0 && libres, dice = hay ? `${personas >= 2 ? `${tx("recorte", { n: tope() })} ` : ""}${tx("esperan", { cuales: cuales(esperan) })}` : "";
    if (esperaDice.textContent !== dice) esperaDice.textContent = dice;
    quitar.hidden = !dice;
    let lugar = 1, publico = "";
    premios.forEach((p, i) => {
      const suyo = loPublico(lugar), renglon = orden.children[i], li = renglon?.querySelector(".mu-publica");
      if (suyo && !publico) publico = `${p.premio.trim()}. ${suyo}`;
      if (li && li.textContent !== suyo) li.textContent = suyo;
      if (li) describirCon(renglon?.querySelector("input") as HTMLInputElement, li.id, !!suyo);
      lugar += p.cuantos;
    });
    // Afuera va corto. Que algunos van más cortos o sin nombre va arriba de la tecla si entra. Si no entra se dice una vez arriba de todo, un
    // momento: sellado ya no se arregla.
    const corto = (libres && document.getElementById("prize-corto")?.dataset.afuera) || "";
    const afuera = (corto = ""): void => dejarDicho([publico, corto, hay ? tx("esperan", { cuales: cuales(esperan, 24) }) : ""].filter(Boolean).join(" "));
    afuera(corto);
    const borde = (cual: string): DOMRect | undefined => hoja.querySelector(cual)?.getBoundingClientRect();
    if (corto && (borde(".mu-escena")?.bottom ?? 0) > (borde("#momento-mesa")?.top ?? 0) + 1) {
      afuera();
      if (corto === arriba || ventana.abierta() || yaSeToco()) return;
      decirAfuera(corto);
    }
    arriba = corto;
  }
  addEventListener("resize", decirLoQueFalta, en);
  quitar.addEventListener("click", () => {
    sacarLosQueEsperan();
    mirarLosQueEsperan();
    decirLoQueFalta();
    ventana.caja.querySelector<HTMLElement>(":scope > .mu-tecla")?.focus({ preventScroll: true });
  }, en);
  // Las líneas de siempre cambian solas, un momento después de escribir el premio o la lista.
  const vigia = new MutationObserver(decirLoQueFalta);
  for (const id of ["premio-campo", "prize-lugares", "prize-corto"]) {
    const campos = document.getElementById(id);
    if (campos) vigia.observe(campos, { childList: true, subtree: true, characterData: true });
  }
  const arribas = (): Map<string, number> => new Map([...orden.children].map((li) => [(li as HTMLElement).dataset.premio ?? "", li.getBoundingClientRect().top]));

  /* El juego de cada premio, cuando van de a uno. El mismo para todos, salvo el que tenga el suyo. */
  /** Quienes juegan por un premio, sin los que ganaron los `antes` que salen primero: como en el show. */
  const gente = (antes = 0): Gente => ({ quedan: Math.max(2, personas - antes), todos: Math.max(2, personas), premios: totalDe(leerPremios()) });
  const juegoDe = (premio: string, antes = 0): Game => juegoDelPremio(premio, gente(antes), deTodos());
  /** Cuántos salen antes que los de ese renglón: los de abajo. */
  const antesDe = (i: number): number => totalDe(leerPremios().slice(i + 1));
  /** Lo que se sellaría con esos premios: con eso se sabe si van de a uno. */
  function elSorteo(premios: readonly Premio[]): Parameters<typeof losPremiosVanDeAUno>[0] | null {
    if (!premios.length || premiosFijos()) return null;
    const total = totalDe(premios), n = Math.max(personas, total), escrito = premioActual();
    return { personas: n, premios: total, premio: escrito, turnos: isTurnOrder(n, total, escrito), deCampana: false };
  }
  function laCarta(premio: string, nombre: string, antes: number): HTMLButtonElement {
    const b = crearCarta(), g = juegoDe(premio, antes);
    vestirCarta(b, g, ts("cartaDelPremio", { premio: nombre, juego: nombreDelJuego(g) }), juegosParaElPremio(gente(antes)).some((x) => x !== g));
    return b;
  }
  const deLaCarta = (carta: HTMLElement): DeLaCarta | null => {
    const li = carta.closest<HTMLElement>("li"), premio = li?.dataset.premio;
    if (!li || premio === undefined) return null;
    const antes = (): number => antesDe(Math.max(0, leerPremios().findIndex((p) => p.premio === premio)));
    return {
      juegos: () => juegosParaElPremio(gente(antes())),
      actual: () => juegoDe(premio, antes()),
      // El mismo que los demás no queda anotado: si después cambia el de todos, este lo sigue.
      elegir: (g) => ponerJuegoDelPremio(premio, g === deTodos() ? null : g),
      vestir: () => pintarOrden(),
      colgar(tira) {
        const { cuerpo } = ventana;
        cuerpo.append(tira);
        tira.style.top = `${li.getBoundingClientRect().bottom - cuerpo.getBoundingClientRect().top + cuerpo.scrollTop + 8}px`;
        tira.scrollIntoView?.({ block: "nearest" });
      },
      raiz: ventana.caja,
      dice: (g) => anunciar(`${premio}, ${ts("ahoraCon", { juego: nombreDelJuego(g) })}`),
    };
  };

  function renglon(p: Premio, i: number, lleno: boolean, conCarta: boolean): HTMLLIElement {
    const li = nodo("li", "mu-tarjeta"), nombre = p.premio.trim() || t("momMasPremio"), d = cual(p.premio);
    li.dataset.premio = p.premio;
    li.style.setProperty("--pv-pausa", pausa(p.premio));
    const asa = boton("mu-asa");
    asa.setAttribute("aria-label", tx("mover", { premio: nombre }));
    asa.append(nodo("b", "", String(i + 1)), nodo("i"));
    const input = nodo("input");
    input.value = p.premio;
    input.maxLength = 60;
    input.autocomplete = "off";
    input.placeholder = t("momMasPremio");
    input.setAttribute("enterkeyhint", "done");
    input.setAttribute("aria-label", tx("nombre"));
    const cont = nodo("div", "mu-cont"), tacho = p.cuantos <= 1 && quietito !== i, menos = boton("", tacho ? "borrar" : "menos"), dice = nodo("output", "", String(p.cuantos)), mas = boton("", "mas");
    menos.dataset.hace = "menos";
    menos.setAttribute("aria-label", tacho ? tx("sacarA", { nombre }) : tx("winnersMenos"));
    if (p.cuantos <= 1 && !tacho) menos.setAttribute("aria-disabled", "true");
    mas.dataset.hace = "mas";
    mas.setAttribute("aria-label", tx("winnersMas"));
    if (lleno) mas.setAttribute("aria-disabled", "true");
    cont.append(menos, dice, mas);
    const montos = nodo("div", "mu-montos");
    montos.hidden = !llevaMonto(d);
    // Está siempre, vacía: el lector dice lo que cambia en una línea que ya estaba. La escribe decirLoQueFalta.
    const publica = nodo("p", "mu-publica", orden.children[i]?.querySelector(".mu-publica")?.textContent ?? "");
    publica.id = `mundo-premio-${i + 1}-publico`;
    publica.setAttribute("role", "status");
    li.append(asa, cosa(d), input, cont, montos, publica);
    if (llevaMonto(d)) {
      const ahora = montoDe(d, p.premio, getLang());
      montos.setAttribute("role", "group");
      montos.setAttribute("aria-label", t("tramoMonto"));
      for (const m of MONTOS[d][getLang()]) {
        const b = boton("");
        b.textContent = d === "usdc" ? String(m) : etiquetaDeMonto(d, m, getLang());
        b.dataset.monto = String(m);
        b.setAttribute("aria-label", etiquetaDeMonto(d, m, getLang()));
        b.setAttribute("aria-pressed", String(m === ahora));
        montos.append(b);
      }
    }
    if (conCarta) li.append(laCarta(p.premio, nombre, antesDe(i)));
    if (premiosFijos()) for (const x of li.querySelectorAll<HTMLInputElement | HTMLButtonElement>("input, button")) x.disabled = true;
    return li;
  }

  /** Con qué se dibujó el orden: si nada cambió, un renglón a medio mover o con el cursor adentro no se toca. */
  let ordenPintado = "";
  const elOrden = (): string => JSON.stringify([leerPremios(), tope(), getLang(), premiosFijos(), leerPremios().map((p, i) => juegoDe(p.premio, antesDe(i))), personas]);
  /** Los premios que se están armando, con el juego que se juega de verdad. `null` si no hay nada que elegir: salen como siempre. */
  function comoSaldrian(): LoQueSale | null {
    const premios = leerPremios(), sorteo = elSorteo(premios), { todos, premios: total = 1 } = gente();
    if (!sorteo || !puedenIrDeAUno(sorteo)) return null;
    return { lugares: lugaresDe(premios).reverse(), escrito: sorteo.premio, personas: personas >= 2 ? sorteo.personas : null, deTodos: juegoQueSeJuega(deTodos(), todos, total), juegoDe };
  }
  // El selector de duración promete lo de esta gente y este juego, también con un solo premio. Si van de a uno, lo del primero que sale.
  setSorteoPorArmar(() => {
    if (premiosFijos()) return null;
    const q = comoSaldrian();
    if (q && comoSalen(q.escrito) === "deAUno") return { juego: q.juegoDe(q.lugares[0] ?? "", 0), personas: q.personas, premios: 1, porPremio: true, juegos: q.lugares.map(q.juegoDe) };
    const { todos, premios } = gente(), total = Math.max(1, premios ?? 1);
    return { juego: juegoQueSeJuega(deTodos(), todos, total), personas: personas >= 2 ? Math.max(personas, total) : null, premios: total };
  });
  function pintarOrden(antes?: Map<string, number>): void {
    ordenPintado = elOrden();
    const premios = leerPremios(), total = premios.length ? totalDe(premios) : 0;
    const sorteo = elSorteo(premios), conCarta = sorteo !== null && losPremiosVanDeAUno(sorteo), lis = premios.map((p, i) => renglon(p, i, total >= tope(), conCarta));
    lis.forEach((li, i) => (orden.children[i] ? igualar(orden.children[i], li) : orden.append(li)));
    while (orden.children.length > lis.length) orden.lastElementChild?.remove();
    pintarComoSalen();
    decirLoQueFalta();
    elMayor.hidden = new Set(premios.map((p) => comparable(p.premio))).size < 2;
    ventana.numero.textContent = String(total);
    ventana.numero.hidden = total === 0;
    if (premios.length && total >= tope() && !sacado) avisar(textoDelTope());
    else if (!sacado) avisar("");
    if (antes) {
      for (const li of orden.children) {
        const y = antes.get((li as HTMLElement).dataset.premio ?? ""), corre = y === undefined ? 0 : y - li.getBoundingClientRect().top;
        if (corre) void animar(li, [{ transform: `translateY(${corre}px)` }, { transform: "none" }], 260);
      }
    }
  }

  /** Escribe los premios nuevos en la página y vuelve a pintar las dos cosas. */
  function poner(premios: readonly Premio[], nuevo = -1): boolean {
    const antes = arribas();
    if (!escribirPremios(premios.length ? premios : [{ premio: "", cuantos: 1 }])) return false;
    mirarLosQueEsperan();
    pintarOrden(antes);
    pintarRepisa(nuevo);
    return true;
  }

  /**
   * Los premios se pueden elegir antes de tener gente. Con las primeras dos personas entran dos, y los demás no se pierden: la mesa los
   * guarda y los vuelve a poner a medida que la lista crece (`../momentos/premios-filas.ts`), también después de recargar. Acá se dice
   * cuáles esperan. Devuelve los que volvieron ahora, que van debajo de los que ya estaban.
   */
  function mirarLosQueEsperan(): string[] {
    const antes = esperan, eran = cuantosEran;
    esperan = premiosFijos() ? [] : losQueEsperan();
    cuantosEran = totalDe(leerPremios());
    const volvieron = antes.length - esperan.length;
    return volvieron > 0 && cuantosEran === eran + volvieron ? antes.slice(0, volvieron) : [];
  }

  /** El premio salta de donde lo tocaste a su renglón. */
  function volar(de: Element | null, a: Element | null, d: Dibujo, li: Element | null): void {
    if (!de || !(a instanceof HTMLElement) || quieto()) return;
    const x = de.getBoundingClientRect(), y = a.getBoundingClientRect(), v = cosa(d, "mu-vuelo"), lado = 54;
    ventana.caja.append(v);
    a.style.opacity = "0";
    const caja = ventana.caja.getBoundingClientRect();
    const en2 = (r: DOMRect): string => `translate(${r.left - caja.left}px, ${r.top - caja.top}px) scale(${(r.width || lado) / lado})`;
    const medio = `translate(${(x.left + y.left) / 2 - caja.left}px, ${Math.min(x.top, y.top) - caja.top - 90}px) scale(1.5) rotate(180deg)`;
    void animar(v, [{ transform: en2(x) }, { transform: medio, offset: 0.5 }, { transform: `${en2(y)} rotate(360deg)` }], 430, { easing: "cubic-bezier(.35, .1, .4, 1)" }).then(() => {
      v.remove();
      a.style.opacity = "";
      pum(a);
      void animar(li, [{ transform: "scale(1.03, .94)" }, { transform: "none" }], 220);
    });
  }

  const guardar = reponerLoEscrito(escribe);
  /** Lo escrito a mano que todavía no se sumó. */
  let sinSumar = escribe.value !== "";
  alIrse(() => guardar(sinSumar), en);

  /** Devuelve si entró. */
  function agregar(nombre: string, desde: Element | null): boolean {
    sinSumar = false;
    const limpio = recortar(nombre.trim().replace(/\s+/g, " "));
    if (!limpio) {
      escribe.focus();
      return false;
    }
    sacado = null;
    const r = conUnoMas(leerPremios(), limpio, tope());
    if (!r) {
      avisar(textoDelTope());
      return false;
    }
    if (!poner(r.premios, r.nuevo ? r.lugar : -1)) return false;
    const li = orden.children[r.lugar] ?? null;
    li?.scrollIntoView?.({ block: "nearest" });
    volar(desde, li?.querySelector(".mu-cosa") ?? null, cual(limpio), li);
    if (!r.nuevo) pum(li?.querySelector("output"));
    anunciar(`${limpio}, ${cuantosDice(r.premios[r.lugar]?.cuantos ?? 1)}`);
    return true;
  }

  /**
   * Quien escribió su premio y tocó Listo quiso sumarlo. Un pedazo del nombre de algo que está en los estantes puede ser una búsqueda:
   * no se suma, y se dice. Ahí, y si no entra uno más, la ventana queda abierta con el porqué, y el toque que sigue la cierra.
   */
  function alSalir(): boolean {
    const busca = comparable(escribe.value), nombres = TODO.map((d) => comparable(nombreDe(d, getLang())));
    if (!sinSumar || !busca || premiosFijos()) return true;
    if (!nombres.includes(busca) && nombres.some((n) => n.includes(busca))) {
      sinSumar = false;
      sacado = null;
      avisar(tx("sinSumar", { premio: escribe.value.trim() }));
      linea.scrollIntoView?.({ block: "nearest" });
      return false;
    }
    if (!agregar(escribe.value, null)) return false;
    escribe.value = "";
    return true;
  }

  function sacar(i: number): void {
    const premio = leerPremios()[i];
    if (!premio) return;
    void animar(orden.children[i], [{ transform: "none", opacity: 1 }, { transform: "translateX(70px) rotate(6deg)", opacity: 0 }], 170, { easing: "ease-in" }).then(() => {
      // Mientras salía pudo irse otro: se busca dónde quedó.
      const premios = leerPremios(), es = (p?: Premio): boolean => p?.premio === premio.premio, lugar = es(premios[i]) ? i : premios.findIndex(es);
      if (lugar < 0) return;
      sacado = { lugar, premio };
      if (!poner(premios.filter((_, k) => k !== lugar))) return;
      avisar(premio.premio.trim() ? llenar(t("momSacado"), { premio: premio.premio.trim() }) : llenar(t("momSacadoN"), { n: lugar + 1 }), true);
      volver.focus({ preventScroll: true });
    });
  }
  volver.addEventListener("click", () => {
    const s = sacado;
    if (!s) return;
    const premios = leerPremios(), lugar = Math.min(s.lugar, premios.length);
    if (premios.length && totalDe(premios) + s.premio.cuantos > tope()) return avisar(textoDelTope(), true);
    sacado = null;
    poner([...premios.slice(0, lugar), s.premio, ...premios.slice(lugar)], lugar);
    orden.children[lugar]?.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
  }, en);

  const lugarDe = (el: Element | null): number => (el ? [...orden.children].indexOf(el.closest("li") as Element) : -1);
  const enfocar = (i: number, que: string): void => orden.children[i]?.querySelector<HTMLElement>(que)?.focus({ preventScroll: true });

  orden.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button"), i = lugarDe(b), premios = leerPremios(), p = premios[i];
    if (!b || !p) return;
    if (b.classList.contains("cj-carta")) {
      const d = deLaCarta(b);
      if (d) tocarCarta(b, e, d);
      return;
    }
    const con = (cambio: Partial<Premio>): Premio[] => premios.map((x, k) => (k === i ? { ...x, ...cambio } : x));
    if (b.dataset.monto) {
      const d = cual(p.premio);
      if (!llevaMonto(d)) return;
      sacado = null;
      const nuevo = conMonto(d, getLang(), Number(b.dataset.monto));
      mudarJuegoDelPremio(p.premio, nuevo);
      poner(con({ premio: nuevo }));
      enfocar(i, `[data-monto="${b.dataset.monto}"]`);
      pum(orden.children[i]?.querySelector(".mu-cosa"));
      return;
    }
    const hace = b.dataset.hace;
    if (!hace) return;
    if (hace === "mas") {
      if (totalDe(premios) >= tope()) return avisar(textoDelTope());
      sacado = null;
      poner(con({ cuantos: p.cuantos + 1 }));
    } else if (p.cuantos <= 1) {
      // Quien baja con toques seguidos no saca el premio con el toque de más.
      if (quietito === i) return;
      return sacar(i);
    } else {
      sacado = null;
      if (p.cuantos === 2) {
        quietito = i;
        clearTimeout(relojTacho);
        relojTacho = window.setTimeout(() => {
          quietito = -1;
          pintarOrden();
        }, PAUSA_DEL_TACHO_MS);
      }
      poner(con({ cuantos: p.cuantos - 1 }));
    }
    enfocar(i, `[data-hace="${hace}"]`);
    pum(orden.children[i]?.querySelector("output"));
  }, en);

  // El nombre se cambia tocándolo. Vacío, vuelve el de antes: para sacarlo está el tacho.
  orden.addEventListener("change", (e) => {
    const input = e.target, i = input instanceof HTMLInputElement ? lugarDe(input) : -1, premios = leerPremios(), p = premios[i];
    if (!(input instanceof HTMLInputElement) || !p) return;
    const nombre = recortar(input.value.trim().replace(/\s+/g, " "));
    if (!nombre) input.value = p.premio;
    else if (nombre !== p.premio) {
      sacado = null;
      input.value = nombre;
      mudarJuegoDelPremio(p.premio, nombre);
      poner(premios.map((x, k) => (k === i ? { ...x, premio: nombre } : x)));
    }
  }, en);

  function mover(de: number, a: number): void {
    const premios = leerPremios();
    if (!(de in premios) || !(a in premios) || de === a) return;
    sacado = null;
    quietito = -1;
    poner(moverFila(premios, de, a));
    anunciar(llenar(t("momFilaMovida"), { premio: premios[de]?.premio ?? "", n: a + 1, total: premios.length }));
  }
  orden.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement && e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      // Al asa, y no a la nada: el teclado del celular se guarda, y con el lector se sigue desde el mismo renglón.
      return enfocar(lugarDe(e.target), ".mu-asa");
    }
    const carta = (e.target as Element).closest<HTMLElement>(".cj-carta"), suya = carta && deLaCarta(carta);
    if (suya) return flechasDeLaCarta(e, suya);
    const asa = (e.target as Element).closest(".mu-asa"), paso = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (!asa || !paso) return;
    e.preventDefault();
    const i = lugarDe(asa);
    if (!(i + paso in orden.children)) return;
    mover(i, i + paso);
    enfocar(Math.min(i + paso, orden.children.length - 1), ".mu-asa");
  }, en);

  // Arrastrar: la tarjeta sigue al dedo y las demás le hacen lugar. Con el dedo, desde el asa. Con el mouse, desde cualquier parte.
  orden.addEventListener("pointerdown", (e) => {
    const el = e.target as Element, li = el.closest<HTMLElement>("li");
    if (!li || e.button || premiosFijos() || el.closest("input, .mu-cont, .mu-montos, .cj-carta")) return;
    if (e.pointerType !== "mouse" && !el.closest(".mu-asa")) return;
    const lis = [...orden.children] as HTMLElement[], de = lis.indexOf(li), y0 = e.clientY;
    const paso = lis[1] && lis[0] ? lis[1].offsetTop - lis[0].offsetTop : li.offsetHeight;
    const centros = lis.map((x) => x.offsetTop + x.offsetHeight / 2);
    let a = de, movio = false;
    const seguir = (ev: PointerEvent): void => {
      const d = ev.clientY - y0;
      if (!movio && Math.abs(d) < 4) return;
      if (!movio) {
        movio = true;
        li.setPointerCapture?.(ev.pointerId);
        li.classList.add("mu-vuela");
        orden.classList.add("mu-moviendo");
      }
      li.style.transform = `translateY(${d}px) scale(1.03) rotate(-1deg)`;
      const centro = (centros[de] ?? 0) + d;
      a = lis.filter((x, i) => i !== de && (centros[i] ?? 0) + (i < de ? -1 : 1) * (x.offsetHeight / 4) < centro).length;
      lis.forEach((x, i) => {
        if (x === li) return;
        const corre = de < a && i > de && i <= a ? -1 : de > a && i < de && i >= a ? 1 : 0;
        x.style.transform = corre ? `translateY(${corre * paso}px)` : "";
      });
    };
    const dejar = (ev: PointerEvent): void => {
      li.removeEventListener("pointermove", seguir);
      li.removeEventListener("pointerup", dejar);
      li.removeEventListener("pointercancel", dejar);
      orden.classList.remove("mu-moviendo");
      if (!movio) return;
      if (ev.type === "pointerup" && a !== de) {
        mover(de, a);
        pum(orden.children[a]?.querySelector(".mu-asa b"));
      } else pintarOrden(arribas());
    };
    li.addEventListener("pointermove", seguir);
    li.addEventListener("pointerup", dejar);
    li.addEventListener("pointercancel", dejar);
  }, en);

  /* ---------------------------------------------------------------- los estantes */
  const queHay = (e: (typeof ESTANTES)[number] | undefined): Dibujo[] => Object.keys(e?.cosas ?? {}) as Dibujo[];
  const TODO = ESTANTES.flatMap(queHay);
  function pintarEstantes(entra = true): void {
    const busca = comparable(escribe.value), idioma = getLang(), dado = busca ? cual(escribe.value) : null;
    const van = busca ? TODO.filter((d) => comparable(nombreDe(d, idioma)).includes(busca) || (d === dado && dado !== "sorpresa")) : queHay(ESTANTES[estante]);
    dibujar(dibujoOtro, premioSvg(dado ?? "sorpresa"));
    estantes.replaceChildren(
      ...ESTANTES.map((e, i) => {
        const b = boton("");
        b.dataset.estante = String(i);
        b.style.setProperty("--pv-pausa", `${-i}s`);
        b.setAttribute("aria-pressed", String(!busca && i === estante));
        b.append(cosa(e.dibujo), nodo("span", "", e.nombre[idioma]));
        return b;
      }),
    );
    cosas.replaceChildren(
      ...van.map((d) => {
        const b = boton("");
        b.dataset.cosa = d;
        b.style.setProperty("--pv-pausa", `${(-azar() * 4).toFixed(1)}s`);
        b.append(cosa(d), conLargo(nodo("span", "", nombreDe(d, idioma))));
        return b;
      }),
    );
    nada.textContent = busca && van.length === 0 ? tx("noEsta") : "";
    if (entra) [...cosas.children].forEach((b, i) => void animar(b, [{ transform: "translateY(16px) scale(.8)", opacity: 0 }, { transform: "none", opacity: 1 }], 240, { delay: Math.min(i, 16) * 16, easing: REBOTE }));
  }
  estantes.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    estante = Number(b.dataset.estante);
    escribe.value = "";
    pintarEstantes();
    const suyo = estantes.children[estante] as HTMLElement | undefined;
    suyo?.focus({ preventScroll: true });
    pum(suyo?.querySelector(".mu-cosa"));
  }, en);
  cosas.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    const d = b.dataset.cosa as Dibujo;
    agregar(llevaMonto(d) ? conMonto(d, getLang()) : nombreDe(d, getLang()), b.querySelector(".mu-cosa"));
  }, en);
  escribe.addEventListener("input", () => {
    sinSumar = true;
    const antes = dibujoOtro.innerHTML;
    pintarEstantes(false);
    if (dibujoOtro.innerHTML !== antes) pum(dibujoOtro.firstElementChild);
  }, en);
  otro.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!agregar(escribe.value, dibujoOtro)) return;
    escribe.value = "";
    pintarEstantes();
  }, en);

  return {
    ventana,
    pintar(n) {
      personas = n;
      const vuelven = mirarLosQueEsperan(), abierta = ventana.abierta();
      pintarRepisa();
      if (abierta && elOrden() !== ordenPintado) pintarOrden();
      else {
        pintarComoSalen();
        decirLoQueFalta();
      }
      // Donde se ve: con la ventana abierta, en ella.
      if (vuelven.length) (abierta ? avisar : decirAfuera)(tx("volvieron", { cuales: cuales(vuelven) }));
    },
    soltar() {
      setSorteoPorArmar(null);
      clearTimeout(relojTacho);
      vigia.disconnect();
      guardar(sinSumar);
      fuera.abort();
      ventana.caja.remove();
      repisa.replaceChildren();
    },
  };
}
