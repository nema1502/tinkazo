import { entradaDeLaLista } from "../campana/en-curso";
import { cargaOpcional } from "../carga-opcional";
import { conDemo } from "../ensayo-modo";
import { anotarShow, esDePrueba, logoActual, logoPorHuella } from "../logo-guardado";
import type { Logo } from "../logo";
import { app } from "../state";
import { texto as t } from "../idioma";
import { AMARILLO, bandaDelShow } from "../logo-lugares";
import { logoSobreLoOscuro } from "../marca-de-empresa/puesta";
import { crearPieza, fondoDe, type OpcionesPieza } from "./logo-pieza";

/**
 * Dónde se ve el logo del sorteo que está en pantalla: la lista en grande, la
 * espera, el estadio, el resultado y el resultado en grande. Va arriba a la
 * izquierda, como la marca en una transmisión, salvo en el resultado en grande
 * de un solo ganador, donde va adentro de su tarjeta: no se mueve y nunca tapa
 * un nombre ni el QR (docs/ux.md, "El logo de la comunidad"). El tamaño de cada
 * lugar sale de la tabla de `logo-lugares.ts`. El de la foto y el de la página
 * de comprobar viven en `foto.ts` y `verify.ts`.
 *
 * El logo es el que había al sellar (`Frozen.logo`, su huella), no el de ahora:
 * cambiar de logo a la mitad de un evento no cambia el sorteo en curso. La
 * demo (`?demo=`) no lleva logo (`logoParaSellar`). Nunca se mira al ganador ni
 * a la semilla: el logo es igual para todas las semillas, no se mueve y nada
 * de lo que se ve depende del sorteo.
 *
 * El cartel que dibuja el juego no lleva logo: el lienzo del juego no se entera
 * de que hay uno, y el logo del estadio queda en la banda de arriba que el juego
 * nunca pisa con un nombre.
 */

/** El logo del sorteo en curso, o null: sin logo, o este navegador ya no lo tiene. */
export const logoDelSorteo = (): Logo | null => logoPorHuella(app.frozen?.logo);

/* ------------------------------------------------------------- el estadio */

/**
 * La escala con que la pieza entra en `libre` puntos. `medir(escala)` la dibuja y devuelve su ancho entero y el de la placa.
 * En fila (Hecho con al lado) se achica la placa en proporción a lo que le toca, porque la letra de Hecho con tiene un piso.
 * En columna (Hecho con debajo) alcanza con que la placa entre. Se vuelve a medir hasta que entra o llega al `piso`, y la
 * pieza queda dibujada con la escala que devuelve.
 */
export function escalaQueEntra(medir: (escala: number) => { pieza: number; placa: number }, libre: number, piso: number, columna: boolean): number {
  let k = 1;
  let m = medir(k);
  for (let i = 0; i < 6; i++) {
    if (m.pieza <= libre + 0.5 || k <= piso || m.placa <= 0) return k;
    const para = columna ? libre : libre - (m.pieza - m.placa);
    // En columna, si la placa ya entra, lo que no entra es Hecho con: achicar el logo no lo arregla.
    if (columna && m.placa <= libre + 0.5) return k;
    k = Math.max(piso, k * Math.max(0.05, para / m.placa));
    m = medir(k);
  }
  return k;
}

/** El aire entre el logo y lo que tiene a la derecha en la banda del show. */
const AIRE_BANDA = 12;
/** Lo más que se achica el logo del show para entrar: un cuadrado de unos 21 px. Más chico deja de leerse. */
const PISO_BANDA = 0.35;

/**
 * Lo que le queda libre al logo (`propio`) en su fila de la banda: el ancho de la banda menos lo que ocupan los que comparten
 * esa fila, cada uno con su aire. Lo que está en otra fila no cuenta: en el stand de un celular Sonido y Saltar bajan a una
 * fila propia. Lo que se estira para llenar la fila (el rótulo del stand) cuenta por lo que ocupa su texto, no por lo que se
 * estiró. El logo se mide con ancho cero, así queda en su fila y no empuja a nadie, y vuelve como estaba.
 */
export function libreEnLaFila(arriba: HTMLElement, propio: HTMLElement, aire = AIRE_BANDA): number {
  const css = getComputedStyle(arriba);
  const antes = { width: propio.style.width, overflow: propio.style.overflow };
  propio.style.width = "0px";
  propio.style.overflow = "hidden";
  const e = propio.getBoundingClientRect(), medio = (e.top + e.bottom) / 2;
  let libre = arriba.clientWidth - (parseFloat(css.paddingLeft) || 0) - (parseFloat(css.paddingRight) || 0);
  for (const c of Array.from(arriba.children)) {
    if (c === propio || !(c instanceof HTMLElement)) continue;
    let r = c.getBoundingClientRect();
    if (r.width <= 0 || r.top > medio || r.bottom < medio) continue;
    if ((parseFloat(getComputedStyle(c).flexGrow) || 0) > 0) {
      const flex = c.style.flex;
      c.style.flex = "none";
      r = c.getBoundingClientRect();
      c.style.flex = flex;
    }
    libre -= r.width + aire;
  }
  Object.assign(propio.style, antes);
  return libre;
}

/**
 * El estadio es DOM y es uno solo (`#stadium .st-top`): lo usan los dos motores, así que no hace falta tocar los juegos.
 * Se mira cuándo se abre y se pone la pieza en lugar de la llama; al cerrarse se saca, para que un sorteo sin logo (o la
 * demo) no herede el de antes.
 *
 * El logo nunca se pisa con Sonido y Saltar (ni con el rótulo del ensayo o del stand): se mide lo que dejan libre en su fila
 * y el logo se achica hasta entrar, con su aire. Si ni en su piso entra con Hecho con Tinkazo, la banda vuelve a la llama:
 * el logo no sale sin la firma y nunca tapa un botón. Se vuelve a medir al cambiar el ancho, al girar el celular y cuando
 * cambian los botones (Sonido cambia de largo, otro idioma). Si cruza los 520 px se arma de nuevo en la forma del celular
 * (Hecho con debajo) o en la de la pantalla ancha (al lado).
 */
export function iniciarLogoEnElEstadio(): void {
  const estadio = document.getElementById("stadium");
  const arriba = estadio?.querySelector<HTMLElement>(".st-top");
  if (!estadio || !arriba) return;
  let angosta = innerWidth <= 520;
  let ajustar: (() => void) | null = null;
  const sacar = (): void => {
    arriba.querySelectorAll(".st-logo").forEach((e) => e.remove());
    arriba.classList.remove("con-logo", "sin-lugar");
    ajustar = null;
  };
  const poner = (): void => {
    const abierto = estadio.style.display === "block";
    const huella = abierto ? (app.frozen?.logo ?? "") : "";
    if ((arriba.dataset.logo ?? "") === huella) return;
    arriba.dataset.logo = huella;
    sacar();
    // La misma marca, en grande atrás de quienes ganan: baja mientras se juega y espera el golpe. Es un adorno: sin ella queda el logo de la
    // esquina, y que no baje no despierta ningún aviso en el momento del sorteo.
    // El show es oscuro: si la marca tiene una versión para eso, va esa.
    const suyo = huella ? logoDelSorteo() : null, logo = huella ? logoSobreLoOscuro(huella, suyo) : null;
    void cargaOpcional(import("./show/pancarta").then((m) => m.pancartaDe(suyo, logo)));
    if (!logo) return;
    const envoltorio = document.createElement("span");
    envoltorio.className = "st-logo";
    // En un celular, el lugar del celular de quien mira, con Hecho con Tinkazo debajo y los botones de la banda en letra
    // más chica (logo.css). En una pantalla ancha, el del show, con Hecho con al lado. La banda se mide ya en su forma con
    // logo: la llama se va y los botones se compactan.
    arriba.classList.add("con-logo");
    angosta = innerWidth <= 520;
    const op: OpcionesPieza = angosta
      ? { lugar: "celular", escala: 1, tope: 50, hecho: true }
      : { lugar: "show", escala: 1, tope: Math.max(24, bandaDelShow(innerWidth) - 20), hecho: true };
    op.alFallar = () => {
      // Sin el logo vuelve la llama: la banda nunca queda sin la marca.
      if (envoltorio.isConnected) sacar();
      // El show no avisa nada (es el momento del sorteo): queda anotado para la ventana Tu logo.
      anotarShow(huella, false);
    };
    let salio: boolean | null = null;
    const pieza = crearPieza(logo, op, () => ajustar?.());
    ajustar = (): void => {
      if (!pieza.isConnected || !pieza.medir || !estadio.isConnected) return;
      arriba.classList.remove("sin-lugar");
      // En el ensayo y en el stand angostos el logo no va (logo.css): no hay nada que medir. Queda anotado, así la ventana Tu
      // logo dice que ahí no salió: quien ensaya en un celular es quien quiere ver su logo. El sorteo de verdad no lo hereda:
      // su show mide desde cero y, si el logo sale, lo borra.
      if (getComputedStyle(envoltorio).display === "none") {
        if (salio !== false) anotarShow(huella, (salio = false));
        return;
      }
      const libre = libreEnLaFila(arriba, envoltorio);
      const placa = pieza.querySelector<HTMLElement>(".logo-placa");
      let ancho = 0;
      escalaQueEntra(
        (k) => {
          op.escala = k;
          pieza.medir?.();
          ancho = pieza.getBoundingClientRect().width;
          return { pieza: ancho, placa: placa?.getBoundingClientRect().width ?? 0 };
        },
        libre,
        PISO_BANDA,
        angosta,
      );
      // Ni en su piso entra con Hecho con: vuelve la llama hasta que haya lugar. Queda anotado para la ventana Tu logo, que
      // muestra en qué pantalla no salió. Se anota solo cuando cambia.
      const entra = ancho <= libre + 0.5;
      arriba.classList.toggle("sin-lugar", !entra);
      if (salio !== entra) anotarShow(huella, (salio = entra));
    };
    envoltorio.append(pieza);
    arriba.querySelector(".st-brand")?.after(envoltorio);
  };
  new MutationObserver(poner).observe(estadio, { attributes: true, attributeFilter: ["style"] });
  // Al cambiar el ancho o al girar el celular: de un lado de los 520 px se vuelve a medir, y si los cruza se arma de nuevo.
  let cuadro = 0;
  const alCambiar = (): void => {
    cancelAnimationFrame(cuadro);
    cuadro = requestAnimationFrame(() => {
      if (!arriba.dataset.logo) return;
      if ((innerWidth <= 520) !== angosta) {
        arriba.dataset.logo = "";
        poner();
      } else ajustar?.();
    });
  };
  addEventListener("resize", alCambiar);
  addEventListener("orientationchange", alCambiar);
  // Sonido cambia de largo al tocarlo, y los botones cambian con el idioma: el logo se mide otra vez.
  const botones = arriba.querySelector(".st-actions");
  if (botones && typeof ResizeObserver === "function") new ResizeObserver(alCambiar).observe(botones);
  poner();
}

/* ------------------------------------------------------------- el resultado */

/**
 * El logo arriba de quien ganó, en su propio renglón y a la izquierda (logo.css): a la derecha va el QR. Sin logo, el
 * resultado queda como siempre. Lo que tiene detrás es la
 * tarjeta del tema, no el amarillo de Ganó: un logo sin fondo decide su apoyo contra ese color, y otra vez al cambiar el tema.
 */
export function pintarLogoEnElResultado(): void {
  const sitio = document.getElementById("winner-logo");
  if (!sitio) return;
  sitio.replaceChildren();
  const logo = logoDelSorteo();
  if (logo) sitio.append(crearPieza(logo, { lugar: "gano", escala: 1, tope: 40, clase: "logo-resultado", superficie: () => fondoDe(sitio) }));
}

/** Lo saca (al empezar otro sorteo). */
export function quitarLogoDelResultado(): void {
  document.getElementById("winner-logo")?.replaceChildren();
}

/* ------------------------------------------------------------- la lista en grande, la espera y quien gana */

/**
 * La pieza de una pantalla en grande, para el principio de su barra de arriba, o null si no hay logo. `logo` es el de la
 * lista que se muestra (sellada o todavía no): por defecto, el del sorteo en curso. `alAbrir` avisa cuando ya se dibujó:
 * la vista vuelve a medir los nombres. `tope` es el 0,8 del cuerpo de la letra del nombre de quien gana: el nombre
 * siempre es más grande.
 */
export function piezaEnGrande(
  lugar: "lista" | "espera" | "gano" | "ganoCel",
  alAbrir: () => void,
  op: { logo?: Logo | null; tope?: () => number; enTarjeta?: boolean; alFallar?: () => void; papel?: string } = {},
): (HTMLElement & { medir?: () => void; soltar?: () => void }) | null {
  const suyo = op.logo === undefined ? logoDelSorteo() : op.logo;
  // En la escena de noche va la versión para lo oscuro, si la marca tiene una.
  const logo = op.papel && op.logo === undefined ? logoSobreLoOscuro(app.frozen?.logo, suyo) : suyo;
  if (!logo) return null;
  // Estas pantallas siguen al tema: lo que el logo tiene detrás es el papel, claro u oscuro, y se mira otra vez al cambiarlo.
  // Adentro de la tarjeta de quien gana, el amarillo, y sin Hecho con: ese queda solo, arriba a la izquierda (`hechoConTinkazo`).
  // La escena de quien ganó (`show/`) es siempre de noche y dice el suyo (`papel`).
  const papel = (): string => op.papel ?? (getComputedStyle(document.documentElement).getPropertyValue("--paper").trim() || "#fff6e9");
  const extra = { ...(op.tope ? { tope: op.tope } : {}), ...(op.alFallar ? { alFallar: op.alFallar } : {}) };
  // En la espera la barra de arriba es fija y crece con el logo: la capa le reserva su alto (`--alto-barra`, logo.css), así
  // la barra nunca pisa el primer renglón. La barra también cambia de alto por otras cosas (otro idioma, otro juego, el sello
  // que llega): se mira mientras la espera está abierta y se vuelve a reservar.
  let mirada: ResizeObserver | null = null;
  const reservar = (): void => {
    const barra = lugar === "espera" ? pieza.closest<HTMLElement>(".espera-top") : null;
    if (!barra) return;
    barra.closest<HTMLElement>(".espera")?.style.setProperty("--alto-barra", `${Math.ceil(barra.offsetHeight)}px`);
    if (mirada || typeof ResizeObserver !== "function") return;
    mirada = new ResizeObserver(() => (pieza.isConnected ? reservar() : mirada?.disconnect()));
    mirada.observe(barra);
  };
  const pieza = crearPieza(
    logo,
    op.enTarjeta
      ? { lugar, hecho: false, superficie: AMARILLO, clase: "logo-tarjeta", ...extra }
      : { lugar, hecho: true, superficie: papel, clase: lugar === "espera" ? "logo-espera" : "logo-sala", ...extra },
    () => {
      reservar();
      alAbrir();
    },
  );
  const medir = (): void => (pieza.isConnected ? (pieza.medir?.(), reservar()) : removeEventListener("resize", medir));
  addEventListener("resize", medir);
  // Quien la saca de la página la puede soltar ya. Si no, se suelta sola con el próximo cambio de tamaño.
  return Object.assign(pieza, { soltar: () => removeEventListener("resize", medir) });
}

/** La llama de Tinkazo, la misma de la cabecera del show: marcado fijo, nunca algo que venga de afuera. */
const LLAMA =
  '<svg viewBox="-1 -3 24 28" aria-hidden="true"><rect x="2" y="11" width="16" height="7"/><rect x="15" y="3" width="4" height="10"/>' +
  '<rect x="14" y="0" width="8" height="4"/><rect x="20" y="-2" width="2" height="3"/><rect x="3" y="18" width="2.5" height="6"/>' +
  '<rect x="8" y="18" width="2.5" height="6"/><rect x="12.5" y="18" width="2.5" height="6"/><rect x="16" y="18" width="2.5" height="6"/>' +
  '<rect x="0" y="9" width="3" height="4"/></svg>';

/**
 * Hecho con Tinkazo solo, en dos renglones y con la llama a la izquierda: va arriba a la izquierda cuando el logo está
 * adentro de la tarjeta de quien gana. Con la llama se lee como una firma y no como un renglón suelto.
 */
export function hechoConTinkazo(): HTMLElement {
  const h = document.createElement("span");
  h.className = "logo-hecho sola";
  const llama = document.createElement("i");
  llama.className = "logo-llama";
  llama.innerHTML = LLAMA;
  h.append(llama);
  const a = document.createElement("small");
  a.dataset.i = "logoHechoCon";
  a.textContent = t("logoHechoCon");
  const b = document.createElement("b");
  b.textContent = "Tinkazo";
  h.append(a, " ", b);
  return h;
}

/**
 * El logo de la lista que se muestra: la sellada lleva el suyo, y la que todavía no se selló, el que está puesto para el
 * próximo sorteo. Salvo la lista de una campaña de empresa (`hash`, la huella con que se sellaría): esa se sella con el
 * de la empresa o sin ninguno (`logo-del-sello.ts`), y la lista en grande no puede mostrar uno que después no va.
 */
export function logoDeLaLista(hash?: string): Logo | null {
  if (app.frozen) return logoDelSorteo();
  if (conDemo() && !esDePrueba()) return null;
  const campana = hash === undefined ? null : entradaDeLaLista(hash);
  return campana ? logoPorHuella(campana.logo) : (logoActual()?.logo ?? null);
}
