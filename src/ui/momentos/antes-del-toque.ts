import { sinGrabar } from "../../ensayo-modo";
import { t } from "../../i18n";
import { canonicalList, listHash } from "../../protocol/canonical";
import { bytesToHex } from "../../protocol/quicknet";
import { cobroPorUso } from "../../stellar/cobro-oficial";
import { hayModoOficial, network } from "../../stellar/config";
import { cuponGuardado } from "../../stellar/cupon-guardado";
import { estadoDelPatrocinio, ultimoEstado } from "../../stellar/patrocinador";
import { app } from "../../state";
import { avisarQueNoCargo } from "../aviso-no-cargo";
import { ponerLoQueDestraba } from "../boton-de-sellar";
import { laMesaManda, paginaDeLaMesa } from "./en-la-mesa";
import { sorteosQueQuedan, sorteosQueUsa } from "./lo-que-queda";
import { conSalida } from "../../carga-con-salida";

/**
 * Lo que la tecla de la mesa dice antes del toque (#626, docs/ux.md, principio 9): si algo que ya se sabe no va a dejar sellar, la
 * tecla lo nombra y su toque lo resuelve. Así, al tocar Sellar, no se abre nada nuevo.
 *
 * Solo mira lo que la página ya leyó con calma. Lo que no se sabe no frena, y si el servicio después dice que no, es un error que
 * frena de verdad (`decirSinSorteos`). Lo que se leyó hace más de un minuto (`FRESCO_MS`) puede haber cambiado, por un pago o un
 * cupón en otra pestaña: se vuelve a leer al volver a la página, y también cuando la tecla no iba a sellar y se la toca, antes de
 * mandar a nadie a sumar sorteos que ya tiene.
 *
 * - La billetera está en la otra red: la tecla dice Revisar tu billetera, y su toque vuelve a preguntarle y, si sigue ahí, abre el
 *   aviso de siempre, que dice qué pasa y cómo cambiarla.
 * - Con la cuenta de Google o de correo de siempre, en Oficial: el enlace trajo un cupón y la cuenta todavía no tiene acceso (Usar
 *   un cupón), a la cuenta le falta un paso o el acceso (Dejá tu cuenta lista), o los sorteos que quedan no alcanzan (Recibir mis
 *   sorteos del mes, si están para pedir, o Sumar sorteos).
 * - Con el ingreso propio, la tecla ya la escribe `src/ingreso/tecla.ts` (`data-momento`): acá no se toca.
 * - La red que falló la escribe `../red.ts` (`red-accion`): tampoco se toca.
 *
 * Nada de esto decide quién gana.
 */

export type QueDestraba = "otra-red" | "cupon" | "cuenta" | "del-mes" | "sumar";

const CLAVE: Readonly<Record<QueDestraba, string>> = {
  "otra-red": "momTeclaOtraRed",
  cupon: "cupoOfUsarCupon",
  cuenta: "clTitulo",
  "del-mes": "momTeclaDelMes",
  sumar: "cupoOfSumar",
};

/** El dibujo de la tecla según lo que dice. El candado es solo de sellar. */
export const ICONO_DE_LO_QUE_DESTRABA: Readonly<Record<QueDestraba, string>> = { "otra-red": "cuenta", cupon: "etiqueta", cuenta: "cuenta", "del-mes": "regalo", sumar: "mas" };

/** Lo último que se leyó de la cuenta con la página quieta (`../cuenta-lista-flujo.ts`): a cuál le falta un paso. */
let leFalta: string | null = null;
let selloSeguro: typeof import("../sello-seguro") | null = null;
let pidiendoElSeguro = false;

/**
 * El sello que el servicio frenó porque los sorteos no alcanzan: de qué cuenta y cuántos usaba. Lo dice el servicio en el toque, y
 * lo que la página había leído antes puede decir otra cosa: hasta que lleguen sorteos, manda esto.
 */
let sinAlcanzar: { cuenta: string | null; usaba: number } | null = null;

const tecla = (): HTMLButtonElement | null => document.getElementById("btn-freeze") as HTMLButtonElement | null;

/** Cuántas líneas se van a sellar: lo que cuenta el tope de cincuenta. */
const lineas = (): string[] => canonicalList((document.getElementById("ta") as HTMLTextAreaElement | null)?.value ?? "");

/** Lo que frenó el servicio sigue valiendo: la misma cuenta y una lista que usa esos sorteos o más. */
const siguenSinAlcanzar = (): boolean =>
  sinAlcanzar !== null && (paginaDeLaMesa().cuenta()?.address ?? null) === sinAlcanzar.cuenta && sorteosQueUsa(lineas().length) >= sinAlcanzar.usaba;

/** Donde `../sello-seguro.ts` guarda los sellos en duda. Va escrita acá para no bajar esa pieza: una prueba compara las dos. */
export const CLAVE_DE_LOS_SELLOS_EN_DUDA = "tinkazo.sello.pendiente";

/** ¿Puede haber un sello en duda? Sin nada guardado, no. Si el navegador no deja mirar, puede. */
function puedeHaberUnSelloEnDuda(): boolean {
  try {
    return localStorage.getItem(CLAVE_DE_LOS_SELLOS_EN_DUDA) !== null;
  } catch {
    return true;
  }
}

/**
 * Un sello de esta lista que se mandó y no se sabe si entró: el toque pregunta por él antes que nada, y la tecla no dice otra
 * cosa. La pieza que lo sabe baja aparte. Mientras baja, la tecla dice Sellar solo si hay algún sello guardado: sin ninguno no hay
 * duda, y la tecla ya dice lo que falta.
 */
function hayUnSelloEnDuda(direccion: string): boolean {
  if (!selloSeguro) {
    if (!pidiendoElSeguro && !puedeHaberUnSelloEnDuda()) return false;
    if (!pidiendoElSeguro) {
      pidiendoElSeguro = true;
      void conSalida(
        import("../sello-seguro"),
        (m) => {
          selloSeguro = m;
          repintar?.();
        },
        () => {
          pidiendoElSeguro = false;
        },
      );
    }
    return true;
  }
  return selloSeguro.leerPendiente(direccion, bytesToHex(listHash(lineas())), network.name, network.contractId ?? "") !== null;
}

/** Los sorteos gratis del mes están para pedir: lo dice el botón de siempre (`../cupo-patrocinio.ts`), a la vista o no. */
const hayDelMes = (): boolean => {
  const b = document.getElementById("cupo-recibir");
  return b !== null && b.style.display !== "none";
};

/** Lo que hay que destrabar ahora, o `null` si la tecla sella (o si la escribe otro). */
export function queDestraba(): QueDestraba | null {
  if (!laMesaManda() || sinGrabar() || app.frozen !== null) return null;
  const b = tecla();
  if (!b || b.dataset.momento !== undefined || b.classList.contains("red-accion")) return null;
  const pagina = paginaDeLaMesa();
  const cuenta = pagina.cuenta();
  if (!cuenta) return null;
  if (hayModoOficial && pagina.otraRed()) return "otra-red";
  if (network.name !== "mainnet" || cuenta.label === "Tinkazo" || !cobroPorUso()) return null;
  const e = ultimoEstado(cuenta.address);
  const oficial = e && e.rige !== "cerrado" ? e.oficial : undefined;
  const sinAcceso = oficial !== undefined && !oficial.acceso;
  const quedan = sorteosQueQuedan();
  const noAlcanzan = siguenSinAlcanzar() || (quedan !== null && quedan < sorteosQueUsa(lineas().length));
  if (!sinAcceso && !noAlcanzan && leFalta !== cuenta.address) return null;
  if (hayUnSelloEnDuda(cuenta.address)) return null;
  if (sinAcceso && cuponGuardado() !== null) return "cupon";
  if (sinAcceso || leFalta === cuenta.address) return "cuenta";
  return hayDelMes() ? "del-mes" : "sumar";
}

/** Con la cuenta lista desde su paso, el toque que la persona dio ahí (Sellar la lista) sigue: es el sello de siempre. */
const seguirSellando = (siguio: boolean): void => {
  if (siguio && laMesaManda() && app.frozen === null && queDestraba() === null) tecla()?.click();
};

/** Hasta cuándo vale lo que se leyó de los sorteos para mandar a la persona a otro lado en vez de sellar. */
export const FRESCO_MS = 60_000;

/** Lo de la cuenta se leyó, pero hace rato: puede haber cambiado en otra pestaña. */
function lecturaVieja(): boolean {
  const g = paginaDeLaMesa().cuenta()?.address;
  return g !== undefined && ultimoEstado(g) !== null && ultimoEstado(g, { maxEdadMs: FRESCO_MS }) === null;
}

let releyendo: Promise<void> | null = null;

/** Vuelve a leer lo que le queda a la cuenta. La respuesta le llega a toda la página (`tinkazo:patrocinio`). Nunca lanza. */
function releer(): Promise<void> {
  const listo = (): void => {
    releyendo = null;
  };
  return (releyendo ??= estadoDelPatrocinio(paginaDeLaMesa().cuenta()?.address, { forzar: true }).then(listo, listo));
}

/**
 * El toque de una tecla que no iba a sellar, con una lectura de hace rato: primero se vuelve a leer, y la línea lo dice. Si sigue
 * faltando, se resuelve como siempre. Si ya alcanza no se abre nada ni se sella solo: la tecla pasa a decir Sellar, y la línea lo
 * cuenta.
 */
function mirarYDestrabar(b: HTMLButtonElement): void {
  b.setAttribute("aria-busy", "true");
  decirJuntoALaTecla("loginChecking");
  void releer().then(() => {
    b.removeAttribute("aria-busy");
    decirJuntoALaTecla(null);
    if (repintar === null) return;
    const que = queDestraba();
    if (que !== null && que !== "otra-red") destrabar(que);
    else if (que === null && sorteosQueQuedan() !== null) decirJuntoALaTecla("momYaPodes");
    repintar();
  });
}

/** Hace lo que la tecla dijo. */
function destrabar(que: QueDestraba): void {
  const b = tecla();
  if (que === "del-mes") {
    document.getElementById("cupo-recibir")?.click();
    return;
  }
  void conSalida(
    import("../cuenta-lista-flujo"),
    async (flujo) => {
      if (que === "sumar") {
        if (await flujo.abrirSumarSorteos()) sinAlcanzar = null;
        repintar?.();
        return;
      }
      const siguio = await flujo.abrirParaElError("sello", b, que === "cupon" ? { cupon: "escribir" } : {});
      if (siguio) leFalta = null;
      repintar?.();
      seguirSellando(siguio);
    },
    () => avisarQueNoCargo(),
  ).catch(() => undefined);
}

let repintar: (() => void) | null = null;

/**
 * Ata la tecla de la mesa: su texto y su toque. Los toques se escuchan antes que el sello (`mesa`, en la captura): con algo que
 * destrabar no se sella, se resuelve eso. `pintar` vuelve a escribir la tecla cuando se supo algo nuevo.
 */
export function atarLoDeAntesDelToque(mesa: HTMLElement, pintar: () => void, deshacer: Array<() => void>): void {
  repintar = pintar;
  laLinea();
  ponerLoQueDestraba(() => {
    const que = queDestraba();
    return que === null ? null : CLAVE[que];
  });
  const alTocar = (e: Event): void => {
    const b = tecla();
    if (!b || !(e.target instanceof Element) || !b.contains(e.target)) return;
    if (b.getAttribute("aria-busy") === "true") {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    decirJuntoALaTecla(null);
    const que = queDestraba();
    // En la otra red el toque es el de siempre: vuelve a preguntarle a la billetera y, si sigue ahí, dice cómo cambiarla.
    if (que === null || que === "otra-red") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (lecturaVieja()) mirarYDestrabar(b);
    else destrabar(que);
  };
  mesa.addEventListener("click", alTocar, true);
  // Al volver a la página (de pagar o de canjear en otra pestaña), lo que quedó viejo se lee de nuevo. Nunca con un sello en curso.
  const alVolver = (): void => {
    if (document.visibilityState === "hidden" || !laMesaManda() || sinGrabar() || app.frozen !== null || tecla()?.disabled === true || !lecturaVieja()) return;
    void releer();
  };
  document.addEventListener("visibilitychange", alVolver);
  window.addEventListener("focus", alVolver);
  const alSaberDeLaCuenta = (e: Event): void => {
    const d = (e as CustomEvent<{ cuenta?: string; falta?: boolean } | null>).detail;
    if (typeof d?.cuenta === "string") {
      if (d.falta) leFalta = d.cuenta;
      else if (leFalta === d.cuenta) leFalta = null;
      // Una lectura nueva del servicio dice que ya alcanzan: lo que frenó antes no vale más.
      if (e.type === "tinkazo:patrocinio" && sinAlcanzar?.cuenta === d.cuenta && (sorteosQueQuedan() ?? 0) >= sinAlcanzar.usaba) sinAlcanzar = null;
    }
    pintar();
  };
  const eventos = ["tinkazo:cuenta-leida", "tinkazo:patrocinio", "tinkazo:sesion"] as const;
  // El que avisa termina de escribir lo suyo (la línea del cupo) en el mismo turno: se pinta después.
  const alAviso = (e: Event): void => {
    alSaberDeLaCuenta(e);
    queueMicrotask(pintar);
  };
  for (const n of eventos) document.addEventListener(n, alAviso);
  deshacer.push(() => {
    mesa.removeEventListener("click", alTocar, true);
    document.removeEventListener("visibilitychange", alVolver);
    window.removeEventListener("focus", alVolver);
    tecla()?.removeAttribute("aria-busy");
    for (const n of eventos) document.removeEventListener(n, alAviso);
    ponerLoQueDestraba(null);
    repintar = null;
    sinAlcanzar = null;
    document.getElementById("mesa-linea")?.remove();
  });
}

/**
 * La línea junto a la tecla (`#mesa-linea`). Está desde que se arma la mesa, vacía cuando no hay nada que decir: un lector de
 * pantalla anuncia lo que se escribe en una región que ya estaba, y no una que aparece ya escrita.
 */
function laLinea(): HTMLElement | null {
  const estaba = document.getElementById("mesa-linea");
  if (estaba) return estaba;
  const lugar = document.querySelector("#tecla .sellar-acciones");
  if (!lugar) return null;
  const linea = document.createElement("p");
  linea.id = "mesa-linea";
  linea.className = "note mesa-linea";
  linea.dataset.ico = "info";
  linea.setAttribute("role", "status");
  lugar.before(linea);
  return linea;
}

/** Escribe la línea junto a la tecla, o la vacía. Se va con el toque siguiente, o antes si deja de ser cierta (`ajustarLaLinea`). */
function decirJuntoALaTecla(clave: string | null): void {
  const linea = laLinea();
  if (!linea) return;
  if (clave === null) {
    delete linea.dataset.i;
    if (linea.textContent !== "") linea.textContent = "";
    return;
  }
  linea.dataset.i = clave;
  linea.textContent = t(clave);
}

/** Lo que dice la línea ahora, o vacío: la barra de lo que sigue lo repite cuando la tecla no se ve. */
export const loQueDiceLaLinea = (): string => document.getElementById("mesa-linea")?.textContent ?? "";

/**
 * La línea se vacía cuando deja de ser cierta. Que no alcanzan: llegaron sorteos, entró otra cuenta o la lista ya usa menos. Que ya se
 * puede sellar: la tecla volvió a decir otra cosa.
 */
export function ajustarLaLinea(): void {
  const clave = document.getElementById("mesa-linea")?.dataset.i;
  const b = tecla();
  if (clave === "momSinSorteos" && !siguenSinAlcanzar()) decirJuntoALaTecla(null);
  if (clave === "momYaPodes" && (queDestraba() !== null || b?.dataset.i !== "freeze" || b.dataset.frenoMesa === "1")) decirJuntoALaTecla(null);
}

/**
 * El sello no salió porque los sorteos no alcanzan y no se sabía antes del toque: la línea lo dice, y la tecla pasa a decir Sumar
 * sorteos o Recibir mis sorteos del mes, aunque lo último que leyó la página dijera que alcanzaban. Nunca una ventana en el toque.
 * La cuenta del ingreso propio no pasa por acá: sella solo con su llave, y su tecla la escribe `src/ingreso/tecla.ts`.
 */
export function decirSinSorteos(): void {
  sinAlcanzar = { cuenta: paginaDeLaMesa().cuenta()?.address ?? null, usaba: sorteosQueUsa(lineas().length) };
  decirJuntoALaTecla("momSinSorteos");
  repintar?.();
}
