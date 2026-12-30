import { mantenerDespierta, soltarDespierta } from "./despierta";
import { conSalida, conSusEstilos } from "../carga-con-salida";
import { ocultarPunteroQuieto } from "./puntero";
import { esc } from "../dom";
import { t } from "../i18n";
import { listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import { previewUrl } from "../protocol/proof";
import { repetidos } from "../buscar";
import { conMundo } from "../games/cara";
import { siguePudiendo } from "../juntos/a-tiempo";
import { app } from "../state";
import { parseNames } from "./participants";
import { pintarQr } from "./qr";
import { seAgranda } from "./qr-tocar";
import { tabAdentro } from "./tab-adentro";
import { claveDelSello, sinSelloAhora } from "./sin-sello-textos";
import { contar } from "../contar";
import { contar as contarPersonas, cuentaParaMostrar, seCuentaPorPersona } from "../participaciones";
import { modesVisible } from "../modos/bandera";
import { etiquetaDe } from "../equipos/etiquetas";
import { logoDeLaLista, piezaEnGrande } from "./logo-sorteo";
import { LEGIBLE } from "../games/pixi/letra";
import { copiarTexto, esCelular, mandarTexto } from "./mandar";
import { nombresActivo } from "../nombre/bandera";

/**
 * La lista a la vista de la sala, antes de sellar.
 *
 * El sello impide cambiar la lista después, no armarla mal desde el
 * principio: alguien puede estar dos veces, o faltar. Esto la pone en el
 * proyector, numerada y con los repetidos marcados, y con un QR para que cada
 * uno se busque en su celular. Abajo va el principio de la huella: cuando se
 * selle, la huella del sorteo tiene que empezar igual, y cualquiera de la sala
 * lo puede comparar con lo que vio.
 *
 * Con la lista ya sellada muestra la sellada, con su huella, y lo dice: la
 * espera sirve para que cada uno se busque. Hasta el 21 de octubre de 2026
 * leía el cuadro y decía siempre "antes de sellar", aunque el cuadro hubiera
 * cambiado después del sello (buscador de detalles, D01).
 */
/** Un teléfono: ahí nadie proyecta. Una laptop con la ventana baja mide lo mismo, pero se maneja con el mouse. */
export const enUnTelefono = (): boolean => esCelular() && Math.min(innerWidth, innerHeight) < 520;

/** La letra más chica de la lista proyectada: 19 px, y en una pantalla más grande que 1080 crece con ella. */
const letraMinima = (): number => Math.max(19, Math.round(Math.min(innerWidth, innerHeight) * 0.0176));

/**
 * La letra de la lista, lo más grande que entre sin dejar a nadie afuera. Con
 * dieciocho nombres usaba medio proyector, y con sesenta, a 1280 × 720, se
 * veían cuarenta y dos (revisiones del 16 de octubre de 2026). Las columnas
 * se miden en em, así que crecen con la letra.
 */
export function encajar(ol: HTMLElement): void {
  // Al probar una letra que no entra aparecía la barra de abajo, le sacaba alto a la lista y ya no se iba: con doce nombres en
  // una ventana baja, el último quedaba fuera, al costado. Mientras se mide no hay barra.
  ol.style.overflowX = "hidden";
  buscarLetra(ol);
  ol.style.overflowX = "";
}

function buscarLetra(ol: HTMLElement): void {
  const entra = (): boolean => ol.scrollHeight <= ol.clientHeight + 1 && ol.scrollWidth <= ol.clientWidth + 1;
  // La regla de la letra de la sala (docs/marca.md): 2,6 % del alto, 28 px en 1080. Si con ella entran todos, la
  // lista usa la más grande que entre. Si no, la baja hasta la mínima: verlos a todos juntos vale más que esperar.
  // Recién cuando con la mínima tampoco entran, en el proyector se recorre por filas.
  const antes = ol.scrollTop;
  ol.removeAttribute("data-tramos");
  const enTelefono = enUnTelefono();
  const minima = enTelefono ? 11 : letraMinima();
  const piso = Math.max(minima, Math.round(innerHeight * LEGIBLE.fraccionSec));
  let chico = minima;
  let grande = Math.max(46, Math.round(innerHeight * 0.06));
  const entraCon = (letra: number): boolean => {
    ol.style.fontSize = `${letra}px`;
    return entra();
  };
  if (entraCon(piso)) chico = piso;
  else if (enTelefono || entraCon(minima)) grande = piso;
  else {
    ol.setAttribute("data-tramos", "");
    ol.style.fontSize = `${piso}px`;
    ol.scrollTop = antes;
    marcarCortadas(ol);
    return;
  }
  while (grande - chico > 1) {
    const medio = Math.floor((chico + grande) / 2);
    if (entraCon(medio)) chico = medio;
    else grande = medio;
  }
  ol.style.fontSize = `${chico}px`;
}

/** Las teclas que desplazan una lista con el foco puesto. */
const MUEVEN_LA_LISTA = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "];

/**
 * Dónde empieza el tramo que sigue: en la primera fila que ahora no se ve entera, así ningún nombre queda partido en los dos tramos.
 * Una fila más alta que la pantalla se recorre de a tres cuartos.
 */
function tramoQueSigue(ol: HTMLElement): number {
  const caja = ol.getBoundingClientRect().top + ol.clientTop, abajo = caja + ol.clientHeight;
  const cortada = [...ol.children].map((li) => li.getBoundingClientRect()).find((r) => r.bottom > abajo + 1);
  const baja = cortada ? Math.floor(cortada.top - caja) : 0;
  return ol.scrollTop + (baja > 1 ? baja : Math.ceil(ol.clientHeight * 0.75));
}

/**
 * La fila que el borde corta no se ve por la mitad: queda en blanco (el CSS), y se lee entera en el tramo que sigue o en el de antes.
 * Una más alta que la lista se ve siempre. Es solo la vista: un lector de pantalla las sigue leyendo todas.
 */
function marcarCortadas(ol: HTMLElement): void {
  if (!ol.hasAttribute("data-tramos")) return;
  const arriba = ol.getBoundingClientRect().top + ol.clientTop, alto = ol.clientHeight, abajo = arriba + alto;
  const filas = [...ol.children].map((li) => ({ li, r: li.getBoundingClientRect() }));
  for (const { li, r } of filas) {
    const cruza = (borde: number): boolean => r.top < borde - 1 && r.bottom > borde + 1;
    li.toggleAttribute("data-cortada", r.height <= alto && (cruza(arriba) || cruza(abajo)));
  }
}

/**
 * La lista que no entra pasa sola, un tramo cada ocho segundos. Un reloj por pantalla, no por cada cambio de tamaño. Quien la mueve a
 * mano (el dedo, la rueda o el teclado puesto en ella) la frena hasta cerrar. Las teclas se oyen en la lista: las que se escriben en un
 * campo no la mueven y no la frenan.
 */
export function pasarPorTramos(ol: HTMLElement): () => void {
  const avanzar = (): void => {
    if (!ol.hasAttribute("data-tramos") || !ol.clientHeight) return;
    const fin = ol.scrollHeight - ol.clientHeight;
    if (fin <= 1) return;
    const vuelve = ol.scrollTop >= fin - 1;
    const top = vuelve ? 0 : Math.min(fin, tramoQueSigue(ol));
    const salto = vuelve || matchMedia("(prefers-reduced-motion: reduce)").matches;
    ol.scrollTo({ top, behavior: salto ? "instant" : "smooth" });
  };
  const reloj = window.setInterval(avanzar, 8000);
  const parar = (): void => {
    window.clearInterval(reloj);
    ol.removeEventListener("pointerdown", parar);
    ol.removeEventListener("wheel", parar);
    ol.removeEventListener("keydown", tecla);
  };
  const tecla = (e: KeyboardEvent): void => {
    if (MUEVEN_LA_LISTA.includes(e.key)) parar();
  };
  // También cuando la mueve una persona: por eso no se suelta al frenar.
  ol.addEventListener("scroll", () => marcarCortadas(ol), { passive: true });
  ol.addEventListener("pointerdown", parar);
  ol.addEventListener("wheel", parar, { passive: true });
  ol.addEventListener("keydown", tecla);
  return parar;
}

export async function mostrarLista(desde?: HTMLElement | null): Promise<void> {
  const sellada = app.frozen;
  const names = sellada ? sellada.names : parseNames();
  if (names.length < 2) return;
  // El contador del embudo (src/contar.ts): que se mostró, nada de la lista.
  contar("list_shown", {});
  if (conMundo()) {
    const aTiempo = siguePudiendo();
    const grande = await conSalida(conSusEstilos(import("../juntos/mundo/pantalla")), (m) => m, () => null);
    // Mientras bajaba se tocó Sellar o Sortear, o ya sale el juego.
    if (!aTiempo()) return;
    if (grande) return grande.abrirPantalla(desde ?? null, { lista: true });
    // No bajó: la lista no necesita internet, y sale la de siempre, que ya está acá.
  }
  const prize = sellada ? sellada.prize : ((document.getElementById("prize") as HTMLInputElement | null)?.value.trim() ?? "");
  const hash = sellada ? sellada.listHash : bytesToHex(listHash(names));
  const rep = repetidos(names);
  // Sin sello (la red no dejó sellar) la lista está cerrada, no sellada: la sala no debe creer que se puede comprobar.
  const sin = sinSelloAhora(sellada);
  const titulo = t(sellada ? claveDelSello("tituloDeLaSala", sin) : "salaT");
  // Con varias participaciones por persona, el título de la sala dice las dos cuentas. Antes del sello manda
  // la cuenta del cuadro (`cuentaParaMostrar`); la lista ya sellada se cuenta con la regla de todos
  // (`seCuentaPorPersona`), como la espera, las bases y la verificación. Sin los modos: cada línea, una
  // persona, salvo un reparto entero, antes y después de sellar.
  const modos = modesVisible();
  const { personas, participaciones } = sellada ? contarPersonas(names, seCuentaPorPersona(names, modos)) : cuentaParaMostrar(names, modos);
  const cuenta =
    personas === participaciones
      ? t("salaN").replace("{n}", String(participaciones))
      : t("salaPart").replace("{n}", String(personas)).replace("{k}", String(participaciones));

  // Quien la abrió: el botón de la ficha o, con la lista sellada, el de la espera. Al cerrar, el foco vuelve ahí. Lo dice
  // quien llama, porque un toque no siempre deja el foco en el botón.
  const abrio = desde ?? (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null);
  const back = document.createElement("div");
  back.className = "sala";
  back.setAttribute("role", "dialog");
  back.setAttribute("aria-modal", "true");
  back.setAttribute("aria-label", titulo);
  back.innerHTML =
    `<div class="sala-top">` +
    `<div><span class="sticker">${esc(titulo)}</span>` +
    `<h2>${esc(cuenta)}</h2>` +
    `<p class="sala-huella mono">${esc(t("salaHuella"))} <b>${esc(hash.slice(0, 12))}</b>…</p></div>` +
    // La dirección con nombre y cuántos entraron van arriba: el recuadro del QR queda entero, que se escanea desde las sillas.
    (nombresActivo() ? `<div class="sala-nom"></div>` : "") +
    `<button class="ghost" type="button" data-cerrar>${esc(t("salaCerrar"))}</button>` +
    `</div>` +
    `<div class="sala-body">` +
    `<ol class="sala-nombres">` +
    names
      .map((n, i) => `<li${rep.has(i) ? ' class="rep"' : ""}>${esc(etiquetaDe(n))}${rep.has(i) ? ` <em>${esc(t("salaRep"))}</em>` : ""}</li>`)
      .join("") +
    `</ol>` +
    `<aside class="sala-qr"><img alt="" /><p>${esc(t("salaQr"))}</p>` +
    `<div class="sala-qr-acciones"><button class="ghost mini" type="button" data-mandar data-ico="compartir">${esc(t("salaMandar"))}</button>` +
    `<button class="ghost mini" type="button" data-copiar data-ico="copiar">${esc(t("salaCopiarEnlace"))}</button></div></aside>` +
    `</div>` +
    `<p class="sala-pie${sin ? " sin-sello" : ""}">${esc(t(sellada ? claveDelSello("pieDeLaSala", sin) : "salaPie"))}</p>`;
  const soltarPuntero = ocultarPunteroQuieto(back);
  document.body.appendChild(back);
  mantenerDespierta("lista-grande");
  // El logo de la comunidad, arriba a la izquierda: la misma esquina que va a tener en el show.
  // Con la huella con que se sellaría: la lista de una campaña de empresa no lleva el logo de la comunidad. Cuando el logo
  // termina de abrirse los nombres se miden otra vez: si la barra de arriba cambió de alto, la letra se ajusta.
  const logo = piezaEnGrande("lista", () => requestAnimationFrame(() => back.isConnected && ajustar()), { logo: logoDeLaLista(hash) });
  if (logo) back.querySelector(".sala-top")?.prepend(logo);
  const ol = back.querySelector<HTMLElement>(".sala-nombres");
  const ajustar = (): void => {
    if (ol) encajar(ol);
  };
  ajustar();
  addEventListener("resize", ajustar);
  // La placa del nombre y cuántos entraron aparecen después y agrandan la barra de arriba: con menos lugar, la letra se mide otra vez.
  const mirador = typeof ResizeObserver === "function" ? new ResizeObserver(ajustar) : null;
  if (ol) mirador?.observe(ol);
  const pararTramos = ol && pasarPorTramos(ol);

  /** Pone el enlace de la noche, y otra vez si cambia: el de antes ya no se actualiza. Hasta que el QR de la lista esté, nada. */
  let elDeLaNoche: () => void = () => undefined;
  const alCambiarElEnlace = (): void => elDeLaNoche();
  document.addEventListener("tinkazo:juntos-enlace", alCambiarElEnlace);

  const cerrar = (evento?: Event): void => {
    document.removeEventListener("tinkazo:show", cerrar);
    back.remove();
    soltarDespierta("lista-grande");
    document.dispatchEvent(new Event("tinkazo:destapar"));
    document.removeEventListener("tinkazo:juntos-enlace", alCambiarElEnlace);
    soltarPuntero();
    removeEventListener("keydown", tecla);
    pararTramos?.();
    removeEventListener("resize", ajustar);
    mirador?.disconnect();
    if (evento?.type === "tinkazo:show") return;
    // El foco vuelve al botón que la abrió, y no al cuerpo de la página.
    (abrio?.isConnected ? abrio : document.getElementById("btn-sala"))?.focus({ preventScroll: true });
  };
  const tecla = (e: KeyboardEvent): void => {
    if (e.key === "Escape") return cerrar();
    // Con el código agrandado encima, el teclado es de él.
    if (!document.querySelector("dialog[open]")) tabAdentro(e, back);
  };
  document.addEventListener("tinkazo:show", cerrar);
  addEventListener("keydown", tecla);
  back.querySelector<HTMLButtonElement>("[data-cerrar]")?.addEventListener("click", cerrar);
  back.querySelector<HTMLButtonElement>("[data-cerrar]")?.focus();

  // El QR lleva la misma lista al celular de cada uno, para buscarse. La sellada
  // lo dice también allá: "antes de sellar" ya no es cierto (lista.ts).
  const enlace = new URL(await previewUrl(names, prize));
  // La página de la lista no conoce el juego: solo Teleférico necesita saberlo para mostrar la cabina de cada nombre.
  if (app.game === "teleferico") enlace.searchParams.set("juego", "teleferico");
  // "sin": lo que el celular de cada uno lee tampoco dice "sellada" (lista.ts).
  if (sellada) enlace.searchParams.set("sellada", sin ? "sin" : "1");
  // Con los modos a la vista y un reparto, el celular cuenta igual que el proyector: la página de la lista no
  // conoce la bandera de quien organiza y lee el modo de la dirección. Sin los modos, el enlace queda como siempre.
  if (modos && seCuentaPorPersona(names, true)) enlace.searchParams.set("modo", "varias");
  let url = enlace.toString();
  // Para mandarlo al grupo del evento, si alguien no puede escanear: en un toque, el menú del teléfono o WhatsApp con el
  // mensaje escrito (docs/ux.md, principio 10). Si solo se pudo copiar, lo dice. Si no salió nada, el enlace queda a la
  // vista y elegido, nunca en un prompt del navegador.
  let mensaje = "salaMandarMsg";
  const mandar = back.querySelector<HTMLButtonElement>("[data-mandar]");
  mandar?.addEventListener("click", () => {
    void mandarTexto(t(mensaje).replace("{enlace}", () => url)).then((r) => {
      if (r === "native" || r === "whatsapp") mandar.textContent = t("salaEnviado");
      else if (r === "copy") mandar.textContent = t("salaCopiado");
      else if (r === null) enlaceAMano(mandar, url);
    });
  });
  // Copiar enlace, al lado: para quien usa otra app, un correo o Luma. Se copia en el mismo gesto.
  const copiar = back.querySelector<HTMLButtonElement>("[data-copiar]");
  copiar?.addEventListener("click", () => {
    void copiarTexto(url).then((ok) => {
      if (ok) copiar.textContent = t("salaCopiado");
      else enlaceAMano(copiar, url);
    });
  });
  back.dataset.url = url;
  const img = back.querySelector<HTMLImageElement>(".sala-qr img");
  seAgranda(img, "lista");
  const listo = img ? await pintarQr(img, url, Math.min(260, innerWidth * 0.2)) : false;
  // El enlace de la noche (`juntos/`) reemplaza al de la lista en cuanto está: en el mismo enlace cada quien se busca y
  // después ve el sorteo. Uno solo para mandar y para escanear. Si no sale, queda el de la lista, como siempre.
  elDeLaNoche = (): void =>
    void ponerElDeLaNoche(back, (conNombre) => {
      url = conNombre;
      mensaje = "jvMandarMsg";
      ajustar();
    });
  elDeLaNoche();
  // Sin QR, Mandar al grupo se queda: es la otra forma de llegar a la lista.
  if (!listo) back.querySelectorAll(".sala-qr img, .sala-qr p").forEach((e) => e.remove());
  ajustar();
}

/**
 * Pone el QR de la noche en el recuadro de la lista en grande. Si acá no se sigue en vivo o no salió, queda el de la lista. `alCambiar`: lo
 * que hay que mandar desde ahora. Se avisa apenas el QR es el de la noche, y otra vez si se le pone o se le saca un nombre.
 */
async function ponerElDeLaNoche(back: HTMLElement, alCambiar: (url: string) => void): Promise<void> {
  try {
    const m = await import("../juntos/sala");
    if (!m.sePuedeSeguir()) return;
    const enlace = await m.pedirElEnlace();
    const caja = back.querySelector<HTMLElement>(".sala-qr");
    if (!enlace || !caja || !back.isConnected) return;
    let img = caja.querySelector("img");
    let pie = caja.querySelector<HTMLElement>("p");
    // Con una lista muy larga, el QR de la lista no entraba y se había ido: el de la noche entra siempre.
    if (!img) {
      img = document.createElement("img");
      img.alt = "";
      caja.prepend(img);
    }
    if (!pie) {
      pie = document.createElement("p");
      img.after(pie);
    }
    const lado = Math.max(200, Math.min(innerWidth * 0.24, innerHeight * 0.44));
    if (!(await pintarQr(img, enlace, lado))) return;
    pie.textContent = t("jvSalaQr");
    seAgranda(img, "seguir");
    back.dataset.url = enlace;
    alCambiar(enlace);
    // La dirección con nombre para quien la escribe a mano, y cuántos ya entraron (`nombre/en-la-noche.ts`).
    const arriba = nombresActivo() ? back.querySelector(".sala-nom") : null;
    if (!arriba) return;
    const n = await import("../nombre/en-la-noche").catch(() => null);
    if (n && back.isConnected) n.ponerEnLaLista(arriba, () => back.isConnected, (conNombre) => alCambiar(conNombre ?? back.dataset.url ?? enlace));
  } catch {
    /* sin el en vivo queda el enlace de la lista */
  }
}

/** El enlace en un campo debajo del botón, ya elegido, para copiarlo a mano: uno solo, aunque se toque de nuevo. */
function enlaceAMano(boton: HTMLButtonElement, url: string): void {
  let campo = boton.parentElement?.querySelector<HTMLInputElement>("input.sala-a-mano") ?? null;
  if (!campo) {
    campo = document.createElement("input");
    campo.className = "sala-a-mano";
    campo.readOnly = true;
    campo.setAttribute("aria-label", t("salaMandar"));
    // Debajo de Mandar y de Copiar, en su renglón: no se mete entre los dos botones.
    (boton.parentElement ?? boton).append(campo);
  }
  campo.value = url;
  campo.select();
}
