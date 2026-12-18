import { esc } from "../dom";
import { t } from "../i18n";
import { listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import { previewUrl } from "../protocol/proof";
import { repetidos } from "../buscar";
import { app } from "../state";
import { parseNames } from "./participants";
import { pintarQr } from "./qr";
import { claveDelSello, sinSelloAhora } from "./sin-sello-textos";
import { contar } from "../contar";
import { contar as contarPersonas, cuentaParaMostrar, seCuentaPorPersona } from "../participaciones";
import { modesVisible } from "../modos/bandera";
import { etiquetaDe } from "../equipos/etiquetas";
import { logoDeLaLista, piezaEnGrande } from "./logo-sorteo";
import { LEGIBLE } from "../games/pixi/letra";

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
/**
 * La letra de la lista, lo más grande que entre sin dejar a nadie afuera. Con
 * dieciocho nombres usaba medio proyector, y con sesenta, a 1280 × 720, se
 * veían cuarenta y dos (revisiones del 16 de octubre de 2026). Las columnas
 * se miden en em, así que crecen con la letra.
 */
function encajar(ol: HTMLElement): void {
  const entra = (): boolean => ol.scrollHeight <= ol.clientHeight + 1 && ol.scrollWidth <= ol.clientWidth + 1;
  // La regla de la letra de la sala (docs/marca.md): 2,6 % del alto, 28 px en 1080. Si con ella entran todos, la
  // lista usa la más grande que entre; si no (200 personas), baja hasta que entren, como siempre.
  const piso = Math.max(11, Math.round(innerHeight * LEGIBLE.fraccionSec));
  let chico = 11;
  let grande = Math.max(46, Math.round(innerHeight * 0.06));
  ol.style.fontSize = `${piso}px`;
  if (entra()) chico = piso;
  else grande = piso;
  while (grande - chico > 1) {
    const medio = Math.floor((chico + grande) / 2);
    ol.style.fontSize = `${medio}px`;
    if (entra()) chico = medio;
    else grande = medio;
  }
  ol.style.fontSize = `${chico}px`;
}

export async function mostrarLista(desde?: HTMLElement | null): Promise<void> {
  const sellada = app.frozen;
  const names = sellada ? sellada.names : parseNames();
  if (names.length < 2) return;
  // El contador del embudo (src/contar.ts): que se mostró, nada de la lista.
  contar("list_shown", {});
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
    `<button class="ghost" type="button" data-cerrar>${esc(t("salaCerrar"))}</button>` +
    `</div>` +
    `<div class="sala-body">` +
    `<ol class="sala-nombres">` +
    names
      .map((n, i) => `<li${rep.has(i) ? ' class="rep"' : ""}>${esc(etiquetaDe(n))}${rep.has(i) ? ` <em>${esc(t("salaRep"))}</em>` : ""}</li>`)
      .join("") +
    `</ol>` +
    `<aside class="sala-qr"><img alt="" /><p>${esc(t("salaQr"))}</p>` +
    `<button class="ghost mini" type="button" data-copiar>${esc(t("salaCopiar"))}</button></aside>` +
    `</div>` +
    `<p class="sala-pie${sin ? " sin-sello" : ""}">${esc(t(sellada ? claveDelSello("pieDeLaSala", sin) : "salaPie"))}</p>`;
  document.body.appendChild(back);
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

  const cerrar = (): void => {
    back.remove();
    removeEventListener("keydown", tecla);
    removeEventListener("resize", ajustar);
    // El foco vuelve al botón que la abrió, y no al cuerpo de la página.
    (abrio?.isConnected ? abrio : document.getElementById("btn-sala"))?.focus({ preventScroll: true });
  };
  const tecla = (e: KeyboardEvent): void => {
    if (e.key === "Escape") cerrar();
  };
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
  const url = enlace.toString();
  // Para pegarlo en el grupo del evento, si alguien no puede escanear.
  const copiar = back.querySelector<HTMLButtonElement>("[data-copiar]");
  copiar?.addEventListener("click", () => {
    void navigator.clipboard?.writeText(url).then(
      () => (copiar.textContent = t("salaCopiado")),
      () => window.prompt(t("salaCopiar"), url),
    );
  });
  back.dataset.url = url;
  const img = back.querySelector<HTMLImageElement>(".sala-qr img");
  const listo = img ? await pintarQr(img, url, Math.min(260, innerWidth * 0.2)) : false;
  if (!listo) back.querySelector(".sala-qr")?.remove();
  ajustar();
}
