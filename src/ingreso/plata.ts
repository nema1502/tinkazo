/**
 * Mis dólares en Tu cuenta (#854). Los dólares están en la cuenta de siempre de la persona, que se abre entrando otra vez con Google. El
 * saldo de una cuenta que ya es suya se puede leer sin entrar, así que Tu cuenta lo dice si llega. Con lo que no se sabe no dice nada.
 */
import { montoConCentavos } from "../campana/formato";
import { type ClaveDeComprar, textoDeComprar } from "../comprar-textos";
import { getLang } from "../i18n";
import type { NetworkName } from "../stellar/config";
import { modoDeRampa } from "../stellar/cuenta-config";
import { stroopsDe } from "../stellar/pagos";
import { mirarCuenta, usdcDeLaRed } from "../stellar/usdc-cuenta";
import { elegirLaQuePagaYVolver, hayLaQuePaga, retomarLaQuePaga, soltarLaGuardada, volverALaPropia } from "../ui/cuenta-que-paga";
import { abrirDialogo, botonPrincipal } from "../ui/dialogo";
import type { OpcionesDeSaldo } from "../ui/saldo";
import { currentSession } from "../ui/wallet-ui";
import { anotarLaConfirmada, cuentasDeLosDolares, esDeLaPersona } from "./la-de-los-dolares";
import { enPlenoMomento } from "./resultado-cerrado";
import { esSesionPropia, fotoDeLaLista } from "./tecla";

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
        if (!enPlenoMomento() && !document.querySelector(".modal-back, .cuenta-lista")) m.abrirSaldo({ address: quien });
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

/** Espera a que no quede ninguna ventana abierta por un rato seguido. */
async function hastaQueNoHayaVentanas(pausa: (ms: number) => Promise<void>): Promise<void> {
  for (let quieta = 0; quieta < QUIETA_MS; quieta += MIRAR_MS) {
    await pausa(MIRAR_MS);
    if (document.querySelector(VENTANAS)) quieta = -MIRAR_MS;
  }
}

let yendo = false;
/** La guardada no sirvió en esta página: la próxima vez, la ventana de Google. */
let laGuardadaNoSirve = false;

/** Al tocar Mis dólares se va a abrir la ventana de Google. */
export const seAbreGoogle = (persona: string | null): boolean => laGuardadaNoSirve || cuentasDeLosDolares(persona).length === 0 || !hayLaQuePaga();

/**
 * No se pudo abrir su cuenta sin ventana, o eligió la de otra persona: qué correo elegir, con el botón que abre Google. El toque nuevo es el
 * que deja abrir su ventana.
 */
function pedirQueElija(titulo: ClaveDeComprar, correo: string, seguir: () => void): void {
  const idioma = getLang() === "en" ? "en" : "es";
  const d = abrirDialogo({ titulo: textoDeComprar(titulo, idioma) });
  d.card.dataset.hoja = "elegir-cuenta";
  if (correo) {
    const p = document.createElement("p");
    p.className = "in-plata";
    p.textContent = textoDeComprar("cdElegi", idioma, { correo });
    d.cuerpo.append(p);
  }
  const b = botonPrincipal(textoDeComprar("cdElegir", idioma));
  b.addEventListener("click", () => {
    d.cerrar();
    seguir();
  });
  d.pie.append(b);
  b.focus({ preventScroll: true });
}

/**
 * Mis dólares, y volver: abre la cuenta de los dólares (sin ventana si quedó abierta en este navegador), su saldo, y cuando la persona cierra
 * todo la página vuelve sola a su sesión. Con `falta`, abre directo la dirección para cargar y dice cuánto. `alVolver` corre con la sesión
 * propia otra vez en la página, también si cerró Google, salvo que mientras tanto se haya puesto a cambiar la lista: una hoja encima le
 * robaría lo que está haciendo. Nunca en el momento del sorteo. Nunca lanza.
 *
 * La cuenta que se elige en Google tiene que ser suya (`esDeLaPersona`). La que había quedado guardada se cierra antes, porque el proveedor la
 * devolvería sin preguntar. Con la de otra persona no se abre ningún saldo ni ninguna dirección: se cierra, y se dice cuál elegir. Si la
 * guardada no sirve, también se dice, con el botón que abre Google: ningún toque queda sin respuesta.
 */
export async function irAMisDolares(o: { falta?: string; alVolver?: () => void } = {}, pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Promise<void> {
  const persona = currentSession()?.address ?? null;
  const correo = currentSession()?.mail ?? "";
  const lista = fotoDeLaLista();
  let falta: ClaveDeComprar | null = null;
  if (yendo || persona === null || !esSesionPropia(currentSession()) || enPlenoMomento() || modoDeRampa() === "apagada") return;
  yendo = true;
  try {
    const conVentana = seAbreGoogle(persona);
    // En el acto, sin esperar nada: el navegador deja abrir la ventana de Google solo en el mismo toque.
    if (conVentana) soltarLaGuardada();
    const cuenta = conVentana ? await elegirLaQuePagaYVolver() : await retomarLaQuePaga((g) => cuentasDeLosDolares(persona).includes(g));
    laGuardadaNoSirve = cuenta === null && !conVentana;
    if (laGuardadaNoSirve) falta = "cdElegirT";
    const suCorreo = (): string => (currentSession()?.address === cuenta ? (currentSession()?.mail ?? "") : "");
    const esSuya = cuenta !== null && (!conVentana || (await esDeLaPersona({ cuenta, cuentas: cuentasDeLosDolares(persona), correo, suCorreo, pausa })));
    if (cuenta !== null && !esSuya) {
      volverALaPropia();
      await hastaQueVuelva(persona, pausa);
      soltarLaGuardada();
      falta = "cdOtraT";
    }
    if (cuenta !== null && esSuya) {
      anotarLaConfirmada(persona, cuenta);
      const [m] = await Promise.all([import("../ui/saldo"), import("../ui/mandar-usdc")]);
      // La cuenta puede abrir sola su paso de una vez: el saldo espera a que termine.
      if (document.querySelector(VENTANAS)) await hastaQueNoHayaVentanas(pausa);
      const opciones: OpcionesDeSaldo = o.falta === undefined ? {} : { vista: "traer", falta: o.falta, vigilar: true };
      if (currentSession()?.address === cuenta && !enPlenoMomento()) m.abrirSaldo({ address: cuenta }, {}, opciones);
      await hastaQueNoHayaVentanas(pausa);
      volverALaPropia();
      await hastaQueVuelva(persona, pausa);
    }
    if (falta === null && currentSession()?.address === persona && fotoDeLaLista() === lista) o.alVolver?.();
  } catch {
    volverALaPropia();
  } finally {
    yendo = false;
  }
  if (falta !== null && currentSession()?.address === persona && !enPlenoMomento()) pedirQueElija(falta, correo, () => void irAMisDolares(o, pausa));
}

/** La vuelta baja lo suyo y espera a la página quieta: se la espera un momento, y sin ella no se sigue. */
async function hastaQueVuelva(persona: string, pausa: (ms: number) => Promise<void>): Promise<void> {
  for (let i = 0; i < 40 && currentSession()?.address !== persona; i++) await pausa(MIRAR_MS);
}

/** Cargar lo que falta para una compra, y volver a ella (`src/ui/comprar-flujo.ts`). */
export const cargarMisDolares = (o: { falta: string; alVolver: () => void }): void => void irAMisDolares(o);
