import { avatar } from "../avatar";
import { lugarDeConfirmado } from "../confirmado/lugar";
import { esc } from "../dom";
import { getLang, onLangChange, t } from "../i18n";
import type { Idioma } from "../idioma";
import { alPintarLaPortada, elegirIdioma, getIdioma, hayPortugues } from "../idiomas/portada";
import { bolsaUnicaRecordada, hayCuentaGuardada, loQueAtiendeRecordado, unionPendiente } from "../llave/sin-resolver";
import { accountUrl, hayModoOficial, network } from "../stellar/config";
import { grifoApagado, grifoDisponible } from "../stellar/grifo";
import { PACES, currentPace, setPace, type Pace } from "../state";
import { isMuted, toggleSound } from "../sound";
import { LAST_DRAWS, drawRow, feeCovered, fmtBalance, initialOf, kindText, moneyLine, shortAddr } from "./account-model";
import { PERSONA } from "./cuenta-chip";
import { viaDe } from "./cuenta-abierta";
import { CLAVES_DE_VIA, ocultarCorreo } from "./cuenta-estado";
import { duracionDicha } from "./duracion";
import { conMundo } from "./espera-viva/eleccion";
import type { Entry } from "./history";
import { CAMBIARON_LOS_LUGARES, faltanLugaresDe } from "./lugares-por-ver";
import { contextoHorizon, revisarCarga } from "../stellar/carga";
import { leerCuenta } from "../stellar/cuenta-api";
import { modoDeRampa, planDelEquipo, urlDeCuenta } from "../stellar/cuenta-config";
import { type EstadoDeCuenta, con, monedasHtml, planHtml, saldoHtml, tienditaHtml } from "./monedas-vista";
import { pintarQr } from "./qr";
import { seAgranda } from "./qr-tocar";
import { altaActiva } from "../stellar/alta-config";
import { sinGrabar } from "../ensayo-modo";
import { avisarQueNoCargo } from "./aviso-no-cargo";
import { cerrarAlTocarElFondo } from "./fondo";
import { olvidarQueEntraParaElAviso } from "./aviso-anterior-a-la-vista";
import "./hoja.css";
import "./aparatos.css";

/**
 * El panel de la cuenta.
 *
 * Antes la cabecera era una dirección cortada, una insignia de red y un botón
 * de salir, y todo lo demás estaba desparramado por la página: la duración del
 * show al lado del botón de sortear, el sonido en otro lado, el historial
 * abajo de todo. Quien entraba con su cuenta no tenía dónde mirar "lo mío".
 *
 * Acá está todo junto: quién sos, en qué red, cuánto tenés, tus sorteos y las
 * preferencias. Se abre tocando tu nombre.
 *
 * Es una ventana de tres partes (19 de octubre de 2026): el encabezado y el pie
 * no se mueven y el cuerpo se recorre. Con diez sorteos en el historial la
 * tarjeta medía 679 px, y en una laptop de 632 la cortaba por arriba y por
 * abajo, con "Salir" y "Cancelar" pegados al borde. Ahora la tarjeta nunca es
 * más alta que la pantalla, y la ✕ y "Cerrar sesión" están siempre a la vista.
 *
 * No guarda nada nuevo. Lee lo que ya existe: la sesión, el saldo que se
 * consulta al conectar y el historial del navegador.
 */

/** Los idiomas, en las preferencias del panel: los mismos de la lista de la cabecera (`idiomas.ts`), con el portugués solo en la portada. */
const idiomasDelPanel = (): readonly Idioma[] => (hayPortugues() ? ["es", "en", "pt"] : ["es", "en"]);

export interface AccountView {
  address: string;
  name?: string;
  avatar?: string;
  label: string;
  /** XLM disponibles. `-1` si no se pudo preguntar. */
  balance: number;
  /** El saldo todavía viene en camino: el panel abre ya y lo completa después (`actualizarSaldo`). */
  cargando?: boolean;
  /** El correo de la cuenta de Google o de correo. Se muestra tapado ("n•••@gmail.com"), nunca entero. */
  mail?: string;
  onDisconnect: () => void;
  onFund: () => void;
}

type HistoryMod = typeof import("./history");

interface Open {
  view: AccountView;
  back: HTMLElement;
  card: HTMLElement;
  /** Quién la abrió: el foco vuelve ahí al cerrar. */
  returnTo: HTMLElement | null;
  onKey: (e: KeyboardEvent) => void;
  /** El historial de esta cuenta, cuando el módulo ya cargó. */
  hist: { mod: HistoryMod; list: Entry[] } | null;
  /** Para devolver "Copiado ✓" a "Copiar" aunque se vuelva a pintar. */
  copiedTimer: number;
  /** Las monedas, la tiendita y el plan de esta cuenta. `null` con las monedas apagadas (`VITE_MONEDAS`). */
  cuenta: EstadoDeCuenta | null;
  /** "Tus primeros dólares digitales llegaron", cuando se supo. */
  aviso: string;
  /** El código de la tiendita (el QR con la cuenta) está a la vista. */
  tiendaQr: boolean;
  /** Verificar la cuenta (#849): su lugar, que se vuelve a poner entero en cada pintada. */
  confirmado?: HTMLElement | null;
  /** El lugar de Avisame de novedades, el mismo mientras el panel esté abierto. */
  novedades?: HTMLElement;
  /** La lista de aparatos de la llave está abierta (#854): sigue abierta al volver a pintar. */
  aparatosAbiertos?: boolean;
}

let current: Open | null = null;

/** Un solo oyente para toda la vida de la página: `onLangChange` no se desuscribe. */
const repintarElAbierto = (): void => {
  if (current) paint(current);
};
onLangChange(repintarElAbierto);
alPintarLaPortada(repintarElAbierto);

/**
 * Se anotó un sorteo o se vio su último lugar (issue #663): la lista del panel abierto se pone al día sin volver a pintar lo
 * demás. Lo que se está escribiendo y el scroll quedan como estaban, y el foco vuelve al mismo botón de la lista.
 */
function ponerLosSorteos(): void {
  const s = current;
  const vieja = s?.card.querySelector<HTMLElement>('.acct-body > [aria-labelledby="acct-draws-h"]');
  if (!s?.hist || !vieja) return;
  s.hist.list = s.hist.mod.historyOf(s.view.address);
  const activo = document.activeElement;
  const foco = activo instanceof HTMLElement && vieja.contains(activo) ? (activo.closest<HTMLElement>("[data-k]")?.dataset.k ?? null) : null;
  vieja.insertAdjacentHTML("afterend", drawsHtml(s.hist.list));
  vieja.remove();
  if (foco) s.card.querySelector<HTMLElement>(`[aria-labelledby="acct-draws-h"] [data-k="${foco}"]`)?.focus({ preventScroll: true });
}
if (typeof document !== "undefined") for (const aviso of ["tinkazo:mis-sorteos", CAMBIARON_LOS_LUGARES]) document.addEventListener(aviso, ponerLosSorteos);

const CLOSE =
  '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const SIGN_OUT =
  '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4"/><path d="M16 8l4 4-4 4"/><path d="M20 12H9"/></svg>';

const reducedMotion = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Cierra el panel si está abierto. `restoreFocus: false` cuando lo que sigue ya se lleva el foco. `sale`: se cierra para salir de la
 * cuenta. Es el camino para entrar con otra, y lo que anotó Cambiar de cuenta del aviso del sorteo de antes sigue valiendo.
 */
export function closeAccount(restoreFocus = true, sale = false): void {
  const s = current;
  if (!s) return;
  current = null;
  if (!sale) olvidarQueEntraParaElAviso();
  clearTimeout(s.copiedTimer);
  document.removeEventListener("keydown", s.onKey, true);
  s.back.remove();
  if (!restoreFocus) return;
  // La cabecera se repinta con la sesión y con el idioma: si el botón que abrió
  // el panel ya no está, el foco vuelve al que lo reemplazó. Y en Safari y
  // Firefox de Mac un botón no recibe el foco al tocarlo: el foco estaba en la
  // página, no en el botón, y también vuelve al botón de la cabecera.
  const opener = s.returnTo && s.returnTo !== document.body && s.returnTo.isConnected ? s.returnTo : null;
  (opener ?? document.querySelector<HTMLElement>("#wallet-box .hello"))?.focus({ preventScroll: true });
}

/**
 * Llegó el saldo de la cuenta que tiene el panel abierto. El panel abre ya, sin esperarlo: hasta el 26 de octubre de
 * 2026 esperaba a la red (hasta 12 s) y el toque en la cuenta parecía no hacer nada.
 */
export function actualizarSaldo(address: string, balance: number): void {
  const s = current;
  if (!s || s.view.address !== address) return;
  s.view = { ...s.view, balance, cargando: false };
  paint(s);
}

export function openAccount(view: AccountView): void {
  if (current) {
    closeAccount();
    return;
  }

  const back = document.createElement("div");
  back.className = "modal-back acct-back";
  const card = document.createElement("div");
  card.className = "modal-card acct-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "acct-title");
  card.tabIndex = -1;
  back.appendChild(card);

  const s: Open = {
    view,
    back,
    card,
    returnTo: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    onKey: (e) => onKey(s, e),
    hist: null,
    copiedTimer: 0,
    cuenta: null,
    aviso: "",
    tiendaQr: false,
  };
  current = s;

  // Tocar el fondo cierra; tocar adentro, no.
  cerrarAlTocarElFondo(back, () => closeAccount());
  card.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-k]");
    if (el && card.contains(el)) act(s, el);
  });
  card.addEventListener("change", (e) => {
    const el = e.target;
    if (el instanceof HTMLSelectElement && el.dataset.k === "pace") {
      setPace(el.value as Pace);
      // El selector de la página muestra lo mismo: se mantienen sincronizados.
      const other = document.getElementById("pace") as HTMLSelectElement | null;
      if (other) other.value = el.value;
    }
  });
  // Google a veces rechaza la foto: sin ella, la letra o el dibujo de la casa.
  // `error` no sube por el árbol, pero sí se ve en la captura.
  card.addEventListener(
    "error",
    (e) => {
      const face = e.target instanceof HTMLImageElement ? e.target.closest(".acct-face") : null;
      if (face) face.outerHTML = faceHtml({ ...view, avatar: "" });
    },
    true,
  );

  document.addEventListener("keydown", s.onKey, true);
  paint(s);
  document.body.appendChild(back);
  card.focus({ preventScroll: true });

  // El historial se lee con el módulo ya cargado (el de la cabecera lo pidió al
  // conectar): casi siempre llega antes del primer cuadro.
  void import("./history").then((mod) => {
    if (current !== s) return;
    s.hist = { mod, list: mod.historyOf(view.address) };
    paint(s);
  });
  void iniciarMonedas(s);
}

/** Avisame de novedades, con su sesión del proveedor. Escondido hasta saber que su correo está guardado. */
function lasNovedades(idioma: "es" | "en", cuenta: string): HTMLElement {
  const lugar = document.createElement("div");
  lugar.className = "in-novedades";
  lugar.lang = idioma;
  lugar.hidden = true;
  void Promise.all([import("../ingreso/novedades"), import("../ingreso/contacto"), import("../stellar/wallet-pollar")])
    .then(([n, c, w]) => n.ponerNovedades(lugar, "", idioma, c.novedadesConElProveedor(cuenta, () => w.pollarWallet.tokenDeSesion())))
    .catch(() => undefined);
  return lugar;
}

/** Avisó una vez que llegaron los primeros dólares (sin monedas no hay otro lugar donde recordarlo). */
const claveDeAviso = (address: string): string => `tinkazo.carga.${address}`;

/**
 * Lo que el panel trae del Worker de la cuenta (el saldo de monedas, la tiendita y el plan) y la primera carga:
 * si todavía no se cumplió, mira por Horizon si llegaron los primeros dólares digitales y, si llegaron, lo dice y
 * le pide al Worker las monedas. Todo detrás de las banderas; con ellas apagadas el panel queda como siempre.
 */
async function iniciarMonedas(s: Open): Promise<void> {
  const base = urlDeCuenta();
  const address = s.view.address;
  if (base) {
    s.cuenta = "cargando";
    paint(s);
    const v = await leerCuenta(base, address);
    if (current !== s) return;
    s.cuenta = v ?? "error";
    paint(s);
  }
  if (modoDeRampa() === "apagada") return;
  const yaCargo = typeof s.cuenta === "object" && s.cuenta !== null && (s.cuenta.hechos.primera_carga ?? 0) > 0;
  let avisada = false;
  try {
    avisada = !base && localStorage.getItem(claveDeAviso(address)) !== null;
  } catch {
    /* sin almacenamiento, se avisa cada vez */
  }
  if (yaCargo || avisada) return;
  const r = await revisarCarga(address, { horizon: contextoHorizon(), base });
  if (current !== s || r.estado !== "llego") return;
  s.aviso = r.monedas > 0 ? `${t("saldoLlego")}. ${con(t("saldoLlegoMonedas"), { n: r.monedas })}` : t("saldoLlego");
  if (!base) {
    try {
      localStorage.setItem(claveDeAviso(address), "1");
    } catch {
      /* sin almacenamiento, se avisa cada vez */
    }
  }
  paint(s);
  if (base) {
    const v = await leerCuenta(base, address);
    if (current === s && v) {
      s.cuenta = v;
      paint(s);
    }
  }
}

/* ---------------------------------------------------------------- teclado */

const FOCUSABLE = 'a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

function onKey(s: Open, e: KeyboardEvent): void {
  // Con otra pantalla encima (la de Google, la del aparato) el teclado es de ella.
  if (s.card.parentElement?.hasAttribute("inert")) return;
  if (e.key === "Escape") {
    e.preventDefault();
    closeAccount();
    return;
  }
  if (e.key !== "Tab") return;
  // La trampa de foco: Tab no se escapa a la página de atrás, ni siquiera si el
  // foco se perdió (se repintó el panel, o se cerró un selector).
  const items = [...s.card.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) {
    e.preventDefault();
    s.card.focus({ preventScroll: true });
    return;
  }
  const on = document.activeElement;
  if (!(on instanceof Node) || !s.card.contains(on)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  } else if (e.shiftKey && (on === first || on === s.card)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && on === last) {
    e.preventDefault();
    first.focus();
  }
}

/* ---------------------------------------------------------------- acciones */

function act(s: Open, el: HTMLElement): void {
  switch (el.dataset.k) {
    case "x":
      closeAccount();
      break;
    case "copy":
      void copy(s, el);
      break;
    case "sound": {
      toggleSound();
      const on = !isMuted();
      el.classList.toggle("on", on);
      el.setAttribute("aria-checked", String(on));
      el.textContent = t(on ? "acctSoundOn" : "acctSoundOff");
      break;
    }
    case "lang":
      // Con `elegirIdioma` y no `setLang`: así se recuerda para la próxima visita,
      // igual que en la lista de la cabecera.
      for (const l of idiomasDelPanel()) if (el.dataset.v === l) elegirIdioma(l);
      break;
    case "fund":
      closeAccount();
      s.view.onFund();
      break;
    case "mode":
      closeAccount(false);
      void import("./modo-ui").then((m) => m.abrirHojaDeModo());
      break;
    case "saldo":
      closeAccount();
      void import("./saldo").then((m) => m.abrirSaldo({ address: s.view.address }));
      break;
    case "plan": {
      const vence = typeof s.cuenta === "object" && s.cuenta !== null ? (s.cuenta.plan?.vence ?? null) : null;
      closeAccount();
      void import("./plan").then((m) => m.abrirPlan({ address: s.view.address, vence }));
      break;
    }
    case "canjear":
      closeAccount();
      void import("./canje").then((m) => m.abrirCanje());
      break;
    case "sumar":
      // La hoja Sumar sorteos, abierta desde Tu cuenta: el foco vuelve al botón de la cuenta al cerrarla. Tu cuenta se
      // cierra recién cuando bajó lo que abre la hoja y la sesión de la cuenta sigue viva: si no, queda abierta y se dice.
      void import("./cuenta-lista-flujo")
        .then((m) => {
          if (!m.aplica()) {
            avisarQueNoCargo();
            return false;
          }
          closeAccount();
          return m.abrirSumarSorteos({ desde: "cuenta" });
        })
        .catch(() => avisarQueNoCargo());
      break;
    case "cupon":
      void import("./cuenta-lista-flujo")
        .then((m) => {
          if (!m.aplica()) {
            avisarQueNoCargo();
            return false;
          }
          closeAccount();
          // Desde Tu cuenta nadie está sellando: el campo del cupón se abre como al entrar, con Seguir al final.
          return m.abrirElCupon("cuenta");
        })
        .catch(() => avisarQueNoCargo());
      break;
    case "tienda-qr":
      s.tiendaQr = !s.tiendaQr;
      paint(s);
      break;
    case "all":
      closeAccount();
      // La pestaña se abre por la dirección (main.ts): el scroll solo no
      // cambiaba de pestaña y el clic no llevaba a ningún lado.
      if (location.hash !== "#mis-sorteos") location.hash = "#mis-sorteos";
      requestAnimationFrame(() =>
        document.getElementById("sec-history")?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" }),
      );
      break;
    case "csv":
      s.hist?.mod.downloadCsv(s.view.address);
      break;
    case "out":
      closeAccount(false, true);
      s.view.onDisconnect();
      break;
  }
}

/** Copia la dirección entera. Sin permiso del navegador, la deja a la vista y elegida. */
async function copy(s: Open, btn: HTMLElement): Promise<void> {
  const text = s.view.address;
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    // Sin contexto seguro o sin permiso: la vía vieja.
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
      s.card.appendChild(ta);
      ta.select();
      ok = document.execCommand("copy");
      ta.remove();
    } catch {
      ok = false;
    }
  }
  if (current !== s) return;
  if (!ok) {
    // Que se pueda copiar a mano: la dirección entera, elegida.
    const addr = s.card.querySelector<HTMLElement>(".acct-short");
    if (addr) {
      addr.textContent = text;
      addr.classList.add("full");
      const r = document.createRange();
      r.selectNodeContents(addr);
      const sel = getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
    }
    return;
  }
  // El panel pudo repintarse mientras el navegador contestaba (llegó el
  // historial, cambió el idioma): se marca el botón que está, no el que se tocó.
  const now = s.card.querySelector<HTMLElement>('[data-k="copy"]') ?? btn;
  now.focus({ preventScroll: true });
  mark(s, now);
  clearTimeout(s.copiedTimer);
  s.copiedTimer = window.setTimeout(() => {
    const b = s.card.querySelector<HTMLElement>('[data-k="copy"]');
    if (b) unmark(b);
  }, 2200);
}

function mark(s: Open, btn: HTMLElement): void {
  (btn.firstElementChild ?? btn).textContent = t("acctCopied");
  btn.classList.add("done");
  const live = s.card.querySelector(".acct-live");
  if (live) live.textContent = t("acctCopied");
}

function unmark(btn: HTMLElement): void {
  (btn.firstElementChild ?? btn).textContent = t("acctCopy");
  btn.classList.remove("done");
}

/* ------------------------------------------------------------------ pintar */

/** La cara: la foto de la cuenta, y sin foto la letra del nombre o el dibujo de su dirección. Con la cara nueva, el ícono de una persona. */
function faceHtml(v: AccountView): string {
  const name = v.name?.trim() ?? "";
  if (v.avatar) return `<span class="acct-face"><img src="${esc(v.avatar)}" alt="" referrerpolicy="no-referrer"></span>`;
  if (name) return `<span class="acct-face initial" aria-hidden="true">${esc(initialOf(name))}</span>`;
  if (conMundo()) return `<span class="acct-face initial con-icono" aria-hidden="true">${PERSONA}</span>`;
  return `<span class="acct-face"><img src="${esc(avatar(v.address, 88))}" alt=""></span>`;
}

function paceName(p: Pace): string {
  return t(p === "rapido" ? "paceFast" : p === "normal" ? "paceNormal" : "paceEpic");
}

/**
 * Si este aparato guarda una cuenta de sellar de la llave de quien está adentro (detrás de `VITE_LLAVE`). Con la unión de su cuenta
 * de siempre pendiente (#570) sella por el camino de siempre (`caminoDeSello`), y Tu cuenta es la de siempre. Nunca lanza.
 */
function esteAparatoSella(persona: string): boolean {
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  try {
    const red = network.name === "mainnet" ? "mainnet" : "testnet";
    return hayCuentaGuardada(red, localStorage, persona) && !unionPendiente(red, persona, localStorage);
  } catch {
    return false;
  }
}

/**
 * Si Tu cuenta puede llevar Preparar este celular (#570): con Google, en Oficial, con el aviso de la bolsa única y sin una cuenta de
 * la llave en este aparato. Lo demás (el aparato, la cuenta del proveedor) lo mira `llaveEnElPanel`. Nunca lanza.
 */
function prepararEnTuCuenta(view: AccountView): boolean {
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return false;
  if (network.name !== "mainnet" || viaDe(view.label) !== "google") return false;
  try {
    return bolsaUnicaRecordada("mainnet", Date.now(), localStorage) && !hayCuentaGuardada("mainnet", localStorage, view.address);
  } catch {
    return false;
  }
}

/**
 * Si el portero atiende el cupón o la compra con la llave (#552), como se pintó la última vez: null hasta la primera vez que se
 * mira en esta página. Se pregunta de fondo al pintar Tu cuenta en un aparato que sella con la llave, y si cambia, Tu cuenta se
 * vuelve a pintar.
 */
let loCompradoConLlave: { cupon: boolean; venta: boolean } | null = null;
const NADA_CON_LLAVE = { cupon: false, venta: false };
let preguntandoLoComprado = false;

/**
 * Lo que se pinta: lo último que se supo en la página o, la primera vez, lo que el portero contestó en esta pestaña hace menos de
 * 10 minutos (`llave-comprado.ts` lo recuerda). Así Tu cuenta no pinta sin Sumar sorteos y los suma un momento después. Detrás
 * del literal de la bandera: sin la llave el armado no lo lleva. Nunca lanza.
 */
function ofreceConLlave(): { cupon: boolean; venta: boolean } {
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return NADA_CON_LLAVE;
  if (loCompradoConLlave === null) {
    try {
      loCompradoConLlave = loQueAtiendeRecordado(network.name === "mainnet" ? "mainnet" : "testnet", Date.now(), sessionStorage) ?? NADA_CON_LLAVE;
    } catch {
      loCompradoConLlave = NADA_CON_LLAVE;
    }
  }
  return loCompradoConLlave;
}

/** Si Tengo un cupón sale en Tu cuenta: siempre que sale Sumar sorteos, salvo en un aparato con la llave cuyo portero no canjea hoy. */
function cuponALaVista(view: AccountView): boolean {
  return !esteAparatoSella(view.address) || ofreceConLlave().cupon;
}

/**
 * Sumar sorteos y Tengo un cupón, debajo de la red y el saldo: en la red principal, con una cuenta de Google o de correo,
 * el acceso por cupón a la vista y fuera de la demo, el ensayo y el stand. En un aparato que sella con la llave salen si el
 * portero tiene el cupón y la compra con la llave: van a nombre de la cuenta de Tinkazo y se sellan con la llave. Si no los
 * tiene (o todavía no se sabe), no salen, como antes. Salen aunque la venta esté cerrada: la hoja tiene el regalo si toca, el
 * cupón y el QR Muy pronto.
 */
function sumarALaVista(view: AccountView): boolean {
  if (network.name !== "mainnet") return false;
  const via = viaDe(view.label);
  if (via !== "google" && via !== "email") return false;
  if (!altaActiva() || sinGrabar()) return false;
  if (!esteAparatoSella(view.address)) return true;
  const o = ofreceConLlave();
  return o.cupon || o.venta;
}

/**
 * Pregunta de fondo si el portero tiene el cupón y la compra con la llave y, si cambió lo que se pintó, cambia solo la fila de
 * Sumar sorteos (`ponerSumar`). Si no se sabe (no contestó a tiempo), sigue lo último que se supo.
 */
function preguntarLoComprado(s: Open): void {
  if (!(import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba")) return;
  if (preguntandoLoComprado) return;
  preguntandoLoComprado = true;
  void import("./llave-comprado")
    .then((m) => m.conoceLoComprado())
    .then((r) => {
      preguntandoLoComprado = false;
      if (r === null) return;
      const antes = ofreceConLlave();
      if (r.cupon === antes.cupon && r.venta === antes.venta) return;
      loCompradoConLlave = { cupon: r.cupon, venta: r.venta };
      if (s.card.isConnected) ponerSumar(s);
    })
    .catch(() => {
      preguntandoLoComprado = false;
    });
}

/**
 * Pone, cambia o saca la fila de Sumar sorteos sin volver a pintar Tu cuenta: va donde la pinta `paint`, debajo de la red y el
 * saldo (y de la parte de la llave, si ya está). Lo demás del panel, lo que se está escribiendo y el scroll quedan como estaban, y
 * si el foco estaba en la fila vieja pasa al mismo botón de la nueva.
 */
function ponerSumar(s: Open): void {
  const cuerpo = s.card.querySelector<HTMLElement>(".acct-body");
  if (!cuerpo) return;
  const vieja = cuerpo.querySelector<HTMLElement>(":scope > .acct-sumar");
  const activo = document.activeElement;
  const foco = vieja && activo instanceof HTMLElement && vieja.contains(activo) ? (activo.closest<HTMLElement>("[data-k]")?.dataset.k ?? null) : null;
  const html = sumarALaVista(s.view) ? sumarHtml(cuponALaVista(s.view)) : "";
  const scroll = cuerpo.scrollTop;
  if (vieja) {
    if (html) vieja.insertAdjacentHTML("afterend", html);
    vieja.remove();
  } else if (html) {
    const antes = cuerpo.querySelector(":scope > .ll-panel-lugar") ?? cuerpo.querySelector(":scope > .acct-sec");
    if (antes) antes.insertAdjacentHTML("afterend", html);
    else cuerpo.insertAdjacentHTML("afterbegin", html);
  }
  cuerpo.scrollTop = scroll;
  if (foco) cuerpo.querySelector<HTMLElement>(`:scope > .acct-sumar [data-k="${foco}"]`)?.focus({ preventScroll: true });
}

function sumarHtml(conCupon = true): string {
  return (
    `<div class="hoja acct-sumar">` +
    `<button type="button" class="cuadro" data-k="sumar" data-ico="mas">${esc(t("cupoOfSumar"))}</button>` +
    (conCupon ? `<button type="button" class="cuadro" data-k="cupon" data-ico="etiqueta">${esc(t("altaTengoCupon"))}</button>` : "") +
    `</div>`
  );
}

/**
 * Arma todo el contenido de la tarjeta. Se llama al abrir, cuando llega el
 * historial y cuando cambia el idioma: conserva dónde estaba el scroll y qué
 * botón tenía el foco, así que cambiar de idioma no hace perder el lugar.
 */
function paint(s: Open): void {
  const { view, card } = s;
  const body = card.querySelector<HTMLElement>(".acct-body");
  const scroll = body?.scrollTop ?? 0;
  const prefsAbiertas = card.querySelector<HTMLDetailsElement>(".acct-prefs-caja")?.open === true;
  // La parte de la llave se arma después, ya pintado lo demás: si todavía no está, vale lo que se supo antes.
  const lineaDeAparatos = card.querySelector(".ll-panel-listo");
  if (lineaDeAparatos) s.aparatosAbiertos = lineaDeAparatos.getAttribute("aria-expanded") === "true";
  const active = document.activeElement;
  const focoEnLaLlave = active instanceof HTMLElement && active.closest(".ll-panel") !== null && card.contains(active) ? active : null;
  // Lo que ya armó la llave se guarda entero si es de la misma cuenta y en el mismo idioma (#854).
  const deQuienEsLaLlave = `${getLang()} ${view.address}`;
  const laLlaveYaArmada = [...card.querySelectorAll<HTMLElement>(".ll-panel-lugar")].find((x) => x.dataset.de === deQuienEsLaLlave);
  const focoEnLoSuyo = active instanceof HTMLElement && s.confirmado?.contains(active) ? active : null;
  const focoEnNovedades = active instanceof HTMLElement && s.novedades?.contains(active) ? active : null;
  const focusKey = active instanceof HTMLElement && card.contains(active) ? active.closest<HTMLElement>("[data-k]") : null;
  const keep = focusKey ? `[data-k="${focusKey.dataset.k}"]${focusKey.dataset.v ? `[data-v="${focusKey.dataset.v}"]` : ""}` : "";

  const name = view.name?.trim() ?? "";
  const title = name || kindText(view.label);

  const mainnet = network.name === "mainnet";
  // Con el saldo en camino no se afirma nada: ni el número, ni "saldo sin leer", ni el botón de conseguir XLM.
  const money = view.cargando ? { balance: null, fund: false } : moneyLine(view.label, view.balance, network.name, grifoDisponible());
  const balance = view.cargando
    ? feeCovered(view.label)
      ? ""
      : `<span class="acct-badge" aria-busy="true" aria-label="${esc(t("acctCargando"))}" title="${esc(t("acctCargando"))}">…</span>`
    : money.balance === null
      ? ""
      : `<span class="acct-badge">${esc(money.balance === "unknown" ? t("acctUnknown") : fmtBalance(money.balance))}</span>`;
  // Por dónde entró, y el correo tapado: "Entraste con Google, n•••@gmail.com". La cuenta de prueba y Freighter ya se
  // llaman así arriba: no se repite.
  const correo = ocultarCorreo(view.mail);
  const via0 = viaDe(view.label), porDonde = via0 === "freighter" && view.label !== "Freighter" ? view.label : t(CLAVES_DE_VIA[via0].larga);
  const linea = correo ? `${porDonde}, ${correo}` : porDonde;
  const via = linea === title ? "" : `<p class="acct-via" title="${esc(linea)}">${esc(linea)}</p>`;
  // `?grifo=0`: que el panel también lo diga, además de la insignia de la cabecera.
  const sinGrifo = grifoApagado
    ? `<span class="acct-badge sin-grifo" title="${esc(t("grifoOffHint"))}">${esc(t("acctNoTap"))}</span>`
    : "";
  const fund = money.fund ? `<button type="button" class="mini solid" data-k="fund">${esc(t("fundGet"))}</button>` : "";

  const muted = isMuted();
  const pace = (Object.keys(PACES) as Pace[])
    .map((p) => `<option value="${p}"${p === currentPace() ? " selected" : ""}>${esc(paceName(p))}, ${duracionDicha(p)}</option>`)
    .join("");

  card.innerHTML =
    `<div class="acct-head">${faceHtml(view)}` +
    `<div class="acct-id"><h2 id="acct-title" class="sr-only">${esc(t("acctTitle"))}</h2>` +
    `<p class="acct-name" title="${esc(title)}">${esc(title)}</p>${via}` +
    `<p class="acct-addr"><span class="acct-short mono" title="${esc(view.address)}">${esc(shortAddr(view.address))}</span>` +
    `<button type="button" class="acct-copy" data-k="copy" aria-label="${esc(t("acctCopyAria"))}"><span>${esc(t("acctCopy"))}</span></button>` +
    `<span class="acct-live sr-only" role="status" aria-live="polite"></span></p></div>` +
    `<button type="button" class="acct-x" data-k="x" aria-label="${esc(t("acctClose"))}">${CLOSE}</button></div>` +
    `<div class="acct-body">` +
    // La red y el saldo.
    `<section class="acct-sec"><div class="acct-badges">` +
    (hayModoOficial
      ? `<button type="button" class="acct-badge net${mainnet ? " main" : ""}" data-k="mode">${esc(t(mainnet ? "acctNetMain" : "acctNetTest"))}</button>`
      : `<span class="acct-badge net${mainnet ? " main" : ""}">${esc(t(mainnet ? "acctNetMain" : "acctNetTest"))}</span>`) + `${sinGrifo}${balance}</div>` +
    (fund ? `<div class="acct-badges">${fund}</div>` : "") +
    `</section>` +
    (sumarALaVista(view) ? sumarHtml(cuponALaVista(view)) : "") +
    // Cargar saldo, monedas, tiendita y plan del equipo: cada una detrás de su bandera (nada sale con todas apagadas).
    (modoDeRampa() === "apagada" ? "" : saldoHtml({ aviso: s.aviso }, t)) +
    (s.cuenta === null ? "" : monedasHtml(s.cuenta, t) + tienditaHtml(s.cuenta, { idioma: getLang(), qr: s.tiendaQr }, t)) +
    (s.cuenta === null ? "" : planHtml(s.cuenta, { idioma: getLang(), sePuedeComprar: planDelEquipo() !== null, sorteos: sorteosConPlan(s) }, t)) +
    // Tus sorteos: los últimos y dos salidas.
    (s.hist ? drawsHtml(s.hist.list) : "") +
    // Las preferencias y el explorador, plegados al final (#854): lo que se toca una vez no tapa lo de todos los días.
    `<details class="mas acct-prefs-caja"${prefsAbiertas ? " open" : ""}><summary data-k="prefs">${esc(t("acctPrefs"))}</summary>` +
    `<div class="acct-prefs">` +
    `<div class="acct-pref"><span class="kicker" id="acct-snd-l">${esc(t("acctSound"))}</span>` +
    `<button type="button" role="switch" class="mini acct-snd${muted ? "" : " on"}" data-k="sound" aria-checked="${!muted}" aria-labelledby="acct-snd-l">${esc(t(muted ? "acctSoundOff" : "acctSoundOn"))}</button></div>` +
    `<div class="acct-pref pace"><label class="kicker" for="acct-pace">${esc(t("acctPace"))}</label>` +
    `<select id="acct-pace" class="mono" data-k="pace">${pace}</select></div>` +
    `<div class="acct-pref"><span class="kicker" id="acct-lang-l">${esc(t("acctLang"))}</span>` +
    `<div class="langs acct-langs" role="group" aria-labelledby="acct-lang-l">` +
    idiomasDelPanel()
      .map((l) => `<button type="button" data-k="lang" data-v="${l}" lang="${l === "pt" ? "pt-BR" : l}" aria-pressed="${l === getIdioma()}" class="${l === getIdioma() ? "on" : ""}">${l.toUpperCase()}</button>`).join("") +
    `</div></div>` +
    `<a class="acct-link" data-k="explorer" href="${esc(accountUrl(view.address))}" target="_blank" rel="noopener">${esc(t("fundExplorer"))}</a>` +
    `</div></details>` +
    `</div>` +
    `<div class="acct-foot"><button type="button" class="acct-out" data-k="out">${SIGN_OUT}<span>${esc(t("acctSignOut"))}</span></button></div>`;

  const newBody = card.querySelector<HTMLElement>(".acct-body");
  // La llave de quien organiza (detrás de VITE_LLAVE, apagada: el armado borra esto): Sellás con este celular y sus aparatos. Sin
  // una cuenta de sellar guardada en este aparato esa parte no sale, así que tampoco se baja.
  // Sin ella, Preparar este celular si se le ofrece acá (#570).
  // Si ya estaba armada, vuelve la misma: su lista de aparatos no se pide otra vez, y el foco sigue en el botón donde estaba.
  if (newBody && laLlaveYaArmada && esteAparatoSella(view.address)) {
    newBody.querySelector(".acct-sec")?.after(laLlaveYaArmada);
    if (focoEnLaLlave && laLlaveYaArmada.contains(focoEnLaLlave)) focoEnLaLlave.focus({ preventScroll: true });
  } else if ((import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && newBody && (esteAparatoSella(view.address) || prepararEnTuCuenta(view))) void import("./llave-sello").then((m) => {
    m.llaveEnElPanel(newBody);
    const lugar = newBody.querySelector<HTMLElement>(".ll-panel-lugar");
    if (lugar) lugar.dataset.de = deQuienEsLaLlave;
    if (s.aparatosAbiertos) newBody.querySelector<HTMLElement>(".ll-panel-listo")?.click();
    // Lo que tenía el foco se volvió a armar: sigue en la línea de los aparatos, si nadie lo movió mientras tanto.
    if (focoEnLaLlave && document.activeElement === document.body) newBody.querySelector<HTMLElement>(".ll-panel-listo")?.focus({ preventScroll: true });
  }).catch(() => undefined);
  // Verificar la cuenta (#849), solo a quien entró con Google o con su correo: con su llave apagada, el armado borra esto.
  if (import.meta.env.VITE_IDENTIDAD === "1" && newBody) {
    s.confirmado ??= lugarDeConfirmado(view, network.name);
    // Siempre debajo de la llave y de lo que suma sorteos, que pueden llegar después y se ponen más arriba: al repintar no se cruzan.
    if (s.confirmado) (newBody.querySelector(":scope > .acct-sumar") ?? newBody.querySelector(":scope > .ll-panel-lugar") ?? newBody.querySelector(".acct-sec"))?.after(s.confirmado);
    focoEnLoSuyo?.focus({ preventScroll: true });
  }
  // Avisame de novedades (issue 861), para quien entró con la cuenta del proveedor y quedó guardado: al final, y el mismo al repintar.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && import.meta.env.VITE_LLAVE === "1" && newBody && mainnet && (via0 === "email" || via0 === "google")) {
    const idioma = getLang() === "en" ? "en" : "es";
    if (s.novedades?.lang !== idioma) s.novedades = lasNovedades(idioma, view.address);
    newBody.append(s.novedades);
    focoEnNovedades?.focus({ preventScroll: true });
  }
  // El cupón y la compra con la llave (#552): si todavía no se sabe si el portero los tiene, se pregunta de fondo.
  if ((import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && esteAparatoSella(view.address)) preguntarLoComprado(s);
  if (newBody) newBody.scrollTop = scroll;
  // El código de la tiendita: la cuenta, en QR, para mostrarla en el stand.
  const qr = card.querySelector<HTMLImageElement>("img.tienda-qr");
  seAgranda(qr, "cuenta");
  if (qr) void pintarQr(qr, view.address, 176).then((ok) => ok || qr.remove());
  if (keep) card.querySelector<HTMLElement>(keep)?.focus({ preventScroll: true });
}

/** Cuántos sorteos propios lleva la cuenta desde que empezó el plan (los que el historial conoce), o null si no se sabe. */
function sorteosConPlan(s: Open): number | null {
  const plan = typeof s.cuenta === "object" && s.cuenta !== null ? s.cuenta.plan : null;
  if (!plan || !s.hist) return null;
  return s.hist.list.filter((e) => e.sealedAt * 1000 >= plan.inicio).length;
}

function drawsHtml(list: Entry[]): string {
  const head = `<section class="acct-sec" aria-labelledby="acct-draws-h"><h3 class="kicker" id="acct-draws-h">${esc(t("histTitle"))}</h3>`;
  if (list.length === 0) return `${head}<p class="acct-empty">${esc(t("acctEmpty"))}</p><div class="acct-more"><button type="button" class="mini" data-k="all">${esc(t("acctVerMis"))}</button></div></section>`;
  const rows = list
    .slice(0, LAST_DRAWS)
    // El sorteo en pantalla con lugares por mostrar no ofrece su comprobante, que nombra a todos (issue #641). En duda sí:
    // esos lugares ya no se muestran, y con él se revisa (issue #663).
    .map((e) => (faltanLugaresDe(e) && !e.noCoincide ? { ...drawRow(e), proof: null } : drawRow(e)))
    .map((r) => {
      const proof = r.proof
        ? `<a class="acct-proof" href="${esc(r.proof)}" target="_blank" rel="noopener" aria-label="${esc(t("acctProofOf").replace("{sorteo}", r.title))}">${esc(t("histProof"))} ↗</a>`
        : "";
      return (
        `<li class="acct-row"><div class="acct-rt"><b class="acct-rtitle" title="${esc(r.title)}">${esc(r.title)}</b>` +
        `<span class="acct-rmeta">${esc(r.meta)}</span></div>${proof}</li>`
      );
    })
    .join("");
  return (
    `${head}<ul class="acct-rows">${rows}</ul>` +
    `<div class="acct-more"><button type="button" class="mini" data-k="all">${esc(t("acctSeeAllN").replace("{n}", String(list.length)))}</button>` +
    `<button type="button" class="mini" data-k="csv">${esc(t("histCsv"))}</button></div></section>`
  );
}
