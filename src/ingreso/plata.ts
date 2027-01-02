/**
 * Mis dólares en Tu cuenta (#854). Los dólares están en la cuenta de siempre de la persona, que se abre entrando otra vez con Google. El
 * saldo de una cuenta que ya es suya se puede leer sin entrar, así que Tu cuenta lo dice si llega. Con lo que no se sabe no dice nada.
 */
import { montoConCentavos } from "../campana/formato";
import { type ClaveDeComprar, DE_LA_CUENTA, type SinLaCuenta, lineaSinCobro, textoDeComprar } from "../comprar-textos";
import { getLang, t } from "../i18n";
import type { NetworkName } from "../stellar/config";
import { modoDeRampa } from "../stellar/cuenta-config";
import { stroopsDe } from "../stellar/pagos";
import { mirarCuenta, usdcDeLaRed } from "../stellar/usdc-cuenta";
import { retomarLaQuePaga, volverALaPropia } from "../ui/cuenta-que-paga";
import { abrirDialogo } from "../ui/dialogo";
import type { OpcionesDeSaldo } from "../ui/saldo";
import { currentSession } from "../ui/wallet-ui";
import { anotarLaConfirmada, cuentasDeLosDolares } from "./la-de-los-dolares";
import { misDolaresAparte, quedoUnaGuardada } from "./mis-dolares";
import { enPlenoMomento } from "./resultado-cerrado";
import { esSesionPropia, fotoDeLaLista, seTocoLaListaDesde } from "./tecla";
import { textoDelIngreso } from "./textos";
import { recargarPagina } from "../se-va";
import { conSuCorreo } from "../entrar-con-la-huella/enganche";

/** Cuánto vale haber tocado Mis dólares: si entra mucho después, entró para otra cosa. */
const VALE_MS = 10 * 60_000;

/**
 * Los dólares de su cuenta de siempre como se leen, o null si no tiene o no se sabe. Con más de una cuenta tampoco: Mis dólares abre una
 * sola, y ver ahí otro número parece plata que falta. Nunca lanza.
 */
export async function dolaresDe(red: NetworkName, cuentas: readonly string[], idioma: "es" | "en", mirar: typeof mirarCuenta = mirarCuenta): Promise<string | null> {
  const [cuenta, otra] = cuentas;
  if (!cuenta || otra) return null;
  try {
    const usdc = usdcDeLaRed(red);
    const l = await mirar(red, cuenta);
    if (l === "sin-red" || l === "no-existe") return null;
    const linea = l.saldos.find((s) => s.code === usdc.code && s.issuer === usdc.issuer);
    const tiene = linea ? stroopsDe(linea.saldo) : 0n;
    return tiene > 0n ? montoConCentavos(tiene, idioma) : null;
  } catch {
    return null;
  }
}

let dejar: (() => void) | null = null;

/**
 * Quien tocó Mis dólares quiere ver su plata, no la herramienta: cuando entra su cuenta de siempre se le abre. Si volvió a su sesión sin
 * entrar, si está sorteando o si hay otra ventana a la vista, no se abre nada. Con el resultado ya cerrado sí: es cuando más se la mira.
 */
export function abrirLaPlataAlEntrar(ahora: () => number = Date.now): void {
  dejar?.();
  const hasta = ahora() + VALE_MS;
  const alCambiar = (e: Event): void => {
    const quien: unknown = (e as CustomEvent<unknown>).detail;
    // Mientras se entra no hay nadie adentro.
    if (typeof quien !== "string") return;
    dejar?.();
    if (!/^G[A-Z2-7]{55}$/.test(quien) || ahora() > hasta || modoDeRampa() === "apagada") return;
    void import("../ui/saldo")
      .then((m) => {
        if (!enPlenoMomento() && !document.querySelector(".modal-back, .ent-velo, .cuenta-lista")) m.abrirSaldo({ address: quien });
      })
      .catch(() => undefined);
  };
  document.addEventListener("tinkazo:sesion", alCambiar);
  dejar = () => {
    document.removeEventListener("tinkazo:sesion", alCambiar);
    dejar = null;
  };
}

/* ------------------------------------------------------------------ ir y volver (#725) */

/** Las ventanas de la página: mientras haya una, la persona sigue en lo suyo. */
const VENTANAS = ".modal-back, .cuenta-lista, .in-ventana";
/** Cuánto sin ninguna ventana quiere decir que terminó: entre una y otra (Mandar, preparar la cuenta) pasa un momento. */
export const QUIETA_MS = 2_000;
const MIRAR_MS = 250;

/** Espera a que no quede ninguna ventana abierta por un rato seguido, o a que `basta`. */
async function hastaQueNoHayaVentanas(pausa: (ms: number) => Promise<void>, basta = (): boolean => false): Promise<void> {
  for (let quieta = 0; !basta() && quieta < QUIETA_MS; quieta += MIRAR_MS) {
    await pausa(MIRAR_MS);
    if (document.querySelector(VENTANAS)) quieta = -MIRAR_MS;
  }
}

/**
 * Abre el saldo y espera a que la persona termine. `true`: lo cerró ella, así que se vuelve en el acto. `false`: del saldo pasó a otra cosa
 * (Mandar, o dejar la cuenta lista a medias), y ya no queda ninguna ventana.
 */
async function hastaQueCierreElSaldo(abrir: (alCerrar: (sigueEnOtra: boolean) => void) => void, pausa: (ms: number) => Promise<void>): Promise<boolean> {
  let loCerro = false;
  const cierre = new Promise<void>((r) => {
    abrir((sigueEnOtra) => {
      if (sigueEnOtra) return;
      loCerro = true;
      r();
    });
  });
  await Promise.race([cierre, hastaQueNoHayaVentanas(pausa, () => loCerro)]);
  return loCerro;
}

let yendo = false;

/** Al tocar Mis dólares se va a abrir la ventana de Google. */
export const seAbreGoogle = (): boolean => !quedoUnaGuardada();

/**
 * Abre la cuenta de los dólares y la pone en la página, con una sola ventana que dice qué está pasando desde el toque. La cuenta se abre
 * aparte (`mis-dolares.ts`): hasta que está abierta y se sabe que es suya, la página sigue con la de siempre. Si algo no sale, la misma
 * ventana dice qué pasó y lo vuelve a probar. Si lo que falló es una descarga, ofrece volver a cargar la página: el navegador recuerda esa
 * falla, y probar de nuevo no serviría nunca. Devuelve su dirección, o null si la persona cerró la ventana: entonces no cambió nada.
 */
function abrirSuCuenta(persona: string, correo: string, billetera: Promise<typeof import("../stellar/wallet-pollar")>, loQueBaja: Promise<unknown>, pausa: (ms: number) => Promise<void>, conToque = false): Promise<string | null> {
  return new Promise((listo) => {
    const idioma = getLang() === "en" ? "en" : "es";
    const tx = (clave: ClaveDeComprar): string => textoDeComprar(clave, idioma, { correo });
    const suya = misDolaresAparte(
      { cuentas: () => cuentasDeLosDolares(persona), correo, alConfirmar: (g) => anotarLaConfirmada(persona, g) },
      () => billetera.then((m) => m.pollarWallet),
      pausa,
    );
    let abierta = true;
    let noBajo = false;
    loQueBaja.catch(() => {
      noBajo = true;
    });
    // La misma forma que la ventana de comprar (`comprar.css`, que baja con Tu cuenta abierta).
    const d = abrirDialogo({
      titulo: textoDelIngreso("inMisDolares", idioma),
      forma: "hoja",
      onCerrar: () => {
        abierta = false;
        listo(null);
      },
    });
    d.card.dataset.hoja = "mis-dolares";
    d.card.classList.add("comprar-hoja");
    const dibujo = document.createElement("span");
    dibujo.className = "compra-dibujo";
    dibujo.setAttribute("aria-hidden", "true");
    const zona = document.createElement("div");
    zona.className = "compra-dice";
    zona.setAttribute("role", "status");
    const titulo = document.createElement("strong");
    const linea = document.createElement("p");
    zona.append(titulo, linea);
    d.cuerpo.append(dibujo, zona);
    // También se oye al abrirse, como en la de comprar.
    zona.id = "compra-dice";
    d.card.setAttribute("aria-describedby", zona.id);
    const otraVez = document.createElement("button");
    otraVez.type = "button";
    otraVez.className = "tecla";
    otraVez.addEventListener("click", () => (otraVez.dataset.accion === "recargar" ? recargarPagina() : void probar()));
    d.pie.append(otraVez);

    const pintar = (dice: string, sigue: string, boton: string | null): void => {
      titulo.textContent = dice;
      linea.textContent = sigue;
      dibujo.classList.toggle("compra-espera", boton === null);
      if (boton === null) delete dibujo.dataset.ico;
      else dibujo.dataset.ico = "historial";
      d.pie.hidden = boton === null;
      otraVez.textContent = boton ?? "";
      (boton === null ? d.card : otraVez).focus({ preventScroll: true });
    };
    const noSalio = (que: SinLaCuenta): void => {
      const recargar = noBajo && que === "sin-red";
      otraVez.dataset.accion = recargar ? "recargar" : "probar";
      pintar(tx(DE_LA_CUENTA[que].titulo), lineaSinCobro(que, idioma, correo), recargar ? t("loginRecargar") : tx(DE_LA_CUENTA[que].boton));
    };

    async function probar(): Promise<void> {
      const google = suya.conVentana();
      pintar(tx(google ? "cdGoogleT" : "cdAbriendoT"), tx(google ? "cdGoogleL" : "cdPagandoL"), null);
      const a = await suya.abrir();
      if (!abierta) return;
      if (a.que !== "cuenta") return noSalio(a.que);
      pintar(tx("cdAbriendoT"), tx("cdPagandoL"), null);
      const bajo = await loQueBaja.then(() => true, () => false);
      const puesta = bajo ? await retomarLaQuePaga((g) => g === a.cuenta, { yaAbierta: a.cuenta, sigue: () => abierta && !enPlenoMomento(), esElResultado: () => !enPlenoMomento() }) : null;
      if (puesta !== null) listo(puesta);
      // Salió o entró otra persona mientras se abría: no hay nada que volver a probar.
      if (puesta !== null || currentSession()?.address !== persona) return d.cerrar();
      if (abierta) noSalio("sin-red");
    }
    // Recién confirmó en otra ventana (#557): el navegador no dejaría abrir esta sin un toque, así que queda su botón, con qué cuenta elegir.
    if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && conToque && suya.conVentana()) noSalio("elegir");
    else void probar();
  });
}

/**
 * La única vuelta (#725): la página queda otra vez con la cuenta que tenía antes de ir a los dólares. Todos los caminos terminan acá, hayan
 * salido como hayan salido. Si la página nunca cambió de cuenta, no hace nada.
 */
async function volverALaDeAntes(persona: string, pausa: (ms: number) => Promise<void>): Promise<void> {
  volverALaPropia();
  // De cerca: mientras no volvió, la tecla de Sellar no anda.
  for (let i = 0; i < 200 && currentSession()?.address !== persona; i++) await pausa(50);
}

/**
 * Mis dólares, y volver: abre la cuenta de los dólares, su saldo, y cuando la persona lo cierra la página vuelve sola a su sesión, en el acto.
 * Con `falta`, abre directo la dirección para cargar y dice cuánto. `alVolver` corre con la sesión propia otra vez en la página, y solo si lo
 * último que hizo la persona fue cerrar el saldo: si del saldo pasó a otra cosa, o se puso a cambiar la lista, una hoja encima le robaría lo
 * que está haciendo. Nunca en el momento del sorteo, y con la cuenta de los dólares en la página no se sella (`deVisitaEnLosDolares`). Nunca lanza.
 */
export async function irAMisDolares(o: { falta?: string; alVolver?: () => void } = {}, pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Promise<void> {
  const confirma = (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && !yendo && !enPlenoMomento() && modoDeRampa() !== "apagada" && !currentSession()?.mail;
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && confirma && !(await conSuCorreo(currentSession(), "dolares"))) return;
  const s = currentSession();
  if (yendo || !s || !esSesionPropia(s) || enPlenoMomento() || modoDeRampa() === "apagada") return;
  yendo = true;
  const lista = fotoDeLaLista();
  let loCerro = false;
  try {
    const billetera = import("../stellar/wallet-pollar");
    const loQueBaja = Promise.all([import("../ui/saldo"), import("../ui/mandar-usdc"), billetera]);
    const cuenta = await abrirSuCuenta(s.address, s.mail ?? "", billetera, loQueBaja, pausa, ...((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") ? [confirma] : []));
    if (cuenta !== null) {
      const [m] = await loQueBaja;
      // La cuenta puede abrir sola su paso de una vez: el saldo espera a que termine.
      if (document.querySelector(VENTANAS)) await hastaQueNoHayaVentanas(pausa);
      const { falta } = o;
      const opciones: OpcionesDeSaldo = falta === undefined ? {} : { vista: "traer", falta, vigilar: true };
      if (currentSession()?.address === cuenta && !enPlenoMomento()) {
        loCerro = await hastaQueCierreElSaldo((alCerrar) => m.abrirSaldo({ address: cuenta }, {}, { ...opciones, alCerrar }), pausa);
      }
    }
  } catch {
    /* se vuelve igual */
  } finally {
    await volverALaDeAntes(s.address, pausa);
    yendo = false;
  }
  if (loCerro && currentSession()?.address === s.address && !seTocoLaListaDesde(lista)) o.alVolver?.();
}

/** Cargar lo que falta para una compra, y volver a ella (`src/ui/comprar-flujo.ts`). */
export const cargarMisDolares = (o: { falta: string; alVolver: () => void }): void => void irAMisDolares(o);
