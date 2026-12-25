/**
 * El cupón y la compra en un aparato que sella con la llave (#552). Lo bajan `cuenta-lista-flujo.ts` (Sumar sorteos y Tengo un
 * cupón), `account.ts` (Tu cuenta) y `llave-sello.ts` (Te quedaste sin sorteos oficiales), siempre con `import()` y detrás del
 * literal de `import.meta.env.VITE_LLAVE`: sin la bandera el armado no lo lleva.
 *
 * - `conoceLoComprado`: lo que el portero atiende hoy con la llave, el cupón y la venta, y si junta en una bolsa lo de la llave y lo
 *   de la cuenta del proveedor (#570, que queda en el navegador para el camino de sello: `recordarBolsaUnica`) (ruta 14, sin sesión y con un tope de
 *   3 segundos). Si atiende algo, se recuerda 10 minutos en la pestaña (`recordarLoQueAtiende`, que Tu cuenta lee sin esperar). Si
 *   no atiende nada (sin la ruta, la llave apagada en el portero, una pausa) o no contestó, solo 2 minutos en la página: así nadie
 *   paga la espera dos veces, y un portero que se prende o sale de la pausa se nota enseguida. Sin nada que atienda, el sitio
 *   esconde el cupón y la compra en ese aparato, como antes. La página lo pregunta apenas sabe que el aparato sella con la llave
 *   (`llave-sello.ts`), así Tu cuenta ya lo tiene al abrirse.
 * - `loCompradoConLaLlave`: canjear, pedir una orden y preguntar por su pago a nombre de la cuenta de Tinkazo de quien está
 *   adentro, con la sesión del portero de la pestaña (o Confirmá que sos vos con Google, si no hay), y lo que se atiende. Con lo
 *   recordado, o con lo que el portero contestó en la página hace menos de 2 minutos, no espera (la pregunta sigue de fondo).
 *   Si no, espera la respuesta del portero, como mucho un segundo y medio: si no llegó, abre como antes, y la respuesta que llega
 *   después queda para la próxima vez.
 * - `pagoConLaLlave`: preguntar por una orden que ya se pidió, sin abrir nunca una ventana.
 * - `abrirCuponConLaLlave`: la ventana para escribir el cupón y usarlo con la llave.
 */
import { esc } from "../dom";
import { getLang, t } from "../i18n";
import { cargarLlave } from "../llave/carga";
import type { LoCompradoDeLaLlave } from "../llave/comprado";
import { loQueAtiendeRecordado, recordarBolsaUnica, recordarLoQueAtiende } from "../llave/sin-resolver";
import { type PagoDeOrden, type ResultadoDeAlta, textoDelError } from "../stellar/alta-api";
import { network } from "../stellar/config";
import { normalizar } from "../stellar/cupon-codigo";
import { cuponGuardado, olvidarCupon } from "../stellar/cupon-guardado";
import { abrirDialogo, botonPrincipal, lineaDeEstado } from "./dialogo";
import { accionesSinLista, laLlave } from "./llave-sello";

/** Lo que el portero atiende hoy con la llave. */
export interface LoQueAtiende {
  cupon: boolean;
  venta: boolean;
}

/** El cupón y la compra con la llave, con lo que el portero atiende: el sitio ofrece solo lo que dice `true`. */
export type LoCompradoConLaLlave = LoCompradoDeLaLlave & { ofrece: LoQueAtiende };

/** Cuánto se recuerda en la página que el portero no contestó: en ese rato no se le vuelve a preguntar. */
export const SIN_SABER_MS = 2 * 60_000;
/** Cuánto espera, como mucho, abrir Sumar sorteos o el cupón a que conteste el portero. */
export const ESPERA_AL_ABRIR_MS = 1_500;

const NADA: LoQueAtiende = Object.freeze({ cupon: false, venta: false });

let sinSaberHasta = 0;
/** Hasta cuándo se recuerda en la página que el portero no atiende nada: ni la pestaña ni 10 minutos. */
let nadaHasta = 0;
/** Lo último que contestó el portero en la página, y cuándo: lo que usa quien no espera, mientras sea de hace poco. */
let ultimoSabido: { atiende: LoQueAtiende; en: number } | null = null;
let preguntando: Promise<LoQueAtiende | null> | null = null;

const redDeLaPagina = (): string => (network.name === "mainnet" ? "mainnet" : "testnet");

function almacen(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

/** El almacén del navegador, donde queda el aviso de la bolsa única (`recordarBolsaUnica`), o null si no hay. */
function navegador(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * Lo que el portero atiende hoy con la llave, o null si no se sabe (no contestó, o la llave no se pudo bajar). Lo recordado no
 * pregunta, y una sola pregunta a la vez aunque la pidan varios. Nunca lanza.
 */
export function conoceLoComprado(): Promise<LoQueAtiende | null> {
  const red = redDeLaPagina();
  const recordado = loQueAtiendeRecordado(red, Date.now(), almacen());
  if (recordado) return Promise.resolve(recordado);
  if (Date.now() < nadaHasta) return Promise.resolve(NADA);
  if (Date.now() < sinSaberHasta) return Promise.resolve(null);
  preguntando ??= (async (): Promise<LoQueAtiende | null> => {
    try {
      await cargarLlave();
      const lp = laLlave();
      if (!lp) return null;
      const r = await lp.contexto.cliente.conoceLoComprado();
      if (r === "no-se-sabe") {
        sinSaberHasta = Date.now() + SIN_SABER_MS;
        return null;
      }
      const atiende = { cupon: r.cupon, venta: r.venta };
      ultimoSabido = { atiende, en: Date.now() };
      // La bolsa única (#570): con ella la página ofrece la llave también a quien ya usa la cuenta del proveedor. Sin ella se olvida.
      recordarBolsaUnica(red, r.bolsa === true, Date.now(), navegador());
      // Que no atiende nada se recuerda poco y solo en la página: puede ser el portero de antes o una pausa que termina.
      if (!r.cupon && !r.venta) nadaHasta = Date.now() + SIN_SABER_MS;
      else recordarLoQueAtiende(red, r, Date.now(), almacen());
      return atiende;
    } catch {
      sinSaberHasta = Date.now() + SIN_SABER_MS;
      return null;
    } finally {
      preguntando = null;
    }
  })();
  return preguntando;
}

/** Lo que el portero contestó en la página hace menos de `SIN_SABER_MS`, o null: algo más viejo ya no decide nada. */
function sabidoHacePoco(): LoQueAtiende | null {
  return ultimoSabido && Date.now() - ultimoSabido.en < SIN_SABER_MS ? ultimoSabido.atiende : null;
}

/**
 * Lo que el portero atiende: lo recordado, sin esperar. Si no hay nada recordado pero el portero contestó en la página hace menos
 * de 2 minutos, eso mismo, sin esperar, y la pregunta sigue de fondo. Si no, espera la respuesta como la primera vez, como mucho
 * `esperaMs`: si no llega, null, y la pregunta sigue de fondo para la próxima vez.
 */
export function loQueAtiendeYa(esperaMs: number = ESPERA_AL_ABRIR_MS): Promise<LoQueAtiende | null> {
  return new Promise((resolver) => {
    const pregunta = conoceLoComprado();
    const reloj = setTimeout(() => resolver(sabidoHacePoco()), sabidoHacePoco() ? 0 : esperaMs);
    void pregunta.then((r) => {
      clearTimeout(reloj);
      resolver(r ?? sabidoHacePoco());
    });
  });
}

/**
 * Pregunta de fondo lo que atiende el portero, para que esté cuando haga falta. Solo en la red principal, que es donde se ofrecen
 * el cupón y la compra. Sin esperar ni lanzar.
 */
export function adelantarLoComprado(): void {
  if (network.name === "mainnet") void conoceLoComprado();
}

/** La persona pidió probar de nuevo: lo que se recordaba porque el portero no contestó, o porque no atendía nada, se pregunta otra vez. */
export function volverAPreguntar(): void {
  sinSaberHasta = 0;
  nadaHasta = 0;
}

/** Para las pruebas: olvida lo que se supo en la página. */
export function olvidarLoSabido(): void {
  volverAPreguntar();
  ultimoSabido = null;
  preguntando = null;
}

/**
 * El cupón y la compra con la llave, con lo que el portero atiende, o null si no atiende nada, si no contestó dentro de
 * `esperaMs` o si la llave no se pudo bajar. `volverA` es a dónde vuelve el foco si hace falta confirmar con Google. Nunca lanza.
 */
export async function loCompradoConLaLlave(volverA: HTMLElement | null = null, esperaMs: number = ESPERA_AL_ABRIR_MS): Promise<LoCompradoConLaLlave | null> {
  try {
    const ofrece = await loQueAtiendeYa(esperaMs);
    if (!ofrece || (!ofrece.cupon && !ofrece.venta)) return null;
    const m = await cargarLlave();
    const lp = laLlave();
    if (!lp) return null;
    const red = lp.contexto.fila.nombre;
    const llave = m.loCompradoConLaSesion(lp.contexto.cliente, {
      sesion: () => lp.sesionConGoogle(accionesSinLista(volverA)),
      // Solo si sigue siendo la misma: mientras se pedía, esta pestaña pudo guardar otra.
      olvidar: (s) => {
        if (m.sesionGuardada(red, Date.now())?.sesion === s) m.olvidarSesion(red);
      },
      idioma: getLang,
    });
    return { ...llave, ofrece };
  } catch {
    return null;
  }
}

/**
 * Cómo está el pago de una orden de `persona`, con la sesión que ya hay en la pestaña. Corre sola, así que nunca pide confirmar con Google: sin
 * la sesión contesta `sin-token`. Tampoco depende de lo que el portero ofrezca hoy: con la venta y el cupón en pausa, un pago ya hecho se
 * sigue viendo. `sigueSiendo` dice si esa persona sigue adentro: con otra en la página no se lee su sesión, porque leerla con otro nombre la
 * borraría. Nunca lanza.
 */
export async function pagoConLaLlave(id: string, persona: string, sigueSiendo: () => boolean): Promise<ResultadoDeAlta<PagoDeOrden>> {
  const no = (motivo: string, clave: string): ResultadoDeAlta<PagoDeOrden> => ({ ok: false, clave, vars: {}, motivo, estado: 0 });
  try {
    const m = await cargarLlave();
    const lp = laLlave();
    if (!lp) return no("sin-red", "altaErrServicio");
    const red = lp.contexto.fila.nombre;
    const guardada = sigueSiendo() ? m.sesionGuardada(red, Date.now(), undefined, undefined, persona) : null;
    if (!guardada) return no("sin-token", "clErrSesion");
    const llave = m.loCompradoConLaSesion(lp.contexto.cliente, {
      sesion: async () => guardada.sesion,
      olvidar: (s) => {
        if (m.sesionGuardada(red, Date.now())?.sesion === s) m.olvidarSesion(red);
      },
      idioma: getLang,
    });
    return await llave.pago(id);
  } catch {
    return no("sin-red", "altaErrServicio");
  }
}

/**
 * Tengo un cupón, con la llave: un campo, Usar un cupón y la línea de lo que pasó. Con el cupón guardado en la pestaña (el del
 * enlace), ya escrito. Devuelve `true` si sumó sorteos (o el cupón ya estaba en la cuenta), al cerrar la ventana. Si se cierra con
 * el canje en camino, espera a que termine y dice lo que pasó: el portero lo suma igual.
 */
export function abrirCuponConLaLlave(llave: Pick<LoCompradoDeLaLlave, "canjear">): Promise<boolean> {
  return new Promise((resolver) => {
    let sumo = false;
    let corre = false;
    let cerrada = false;
    const d = abrirDialogo({
      titulo: t("altaTengoCupon"),
      onCerrar: () => {
        cerrada = true;
        if (!corre) resolver(sumo);
      },
    });
    d.card.classList.add("cupon-llave");
    d.cuerpo.innerHTML =
      `<section class="acct-sec"><label class="kicker" for="cupon-llave">${esc(t("altaCuponLabel"))}</label>` +
      `<input id="cupon-llave" class="saldo-bs" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="200" placeholder="••••-••••-••••" aria-describedby="cupon-llave-ayuda">` +
      `<p class="note" id="cupon-llave-ayuda">${esc(t("altaCuponAyuda"))}</p></section>`;
    const campo = d.cuerpo.querySelector<HTMLInputElement>("#cupon-llave") as HTMLInputElement;
    campo.setAttribute("autocorrect", "off");
    const guardado = cuponGuardado();
    if (guardado) campo.value = guardado;
    const estado = lineaDeEstado();
    const boton = botonPrincipal(t("cupoOfUsarCupon"));
    d.pie.append(estado, boton);
    const pintarBoton = (): void => {
      if (!sumo) boton.disabled = corre || normalizar(campo.value) === null;
    };
    pintarBoton();
    campo.addEventListener("input", () => {
      if (!corre && !sumo) estado.textContent = "";
      campo.removeAttribute("aria-invalid");
      pintarBoton();
    });
    const usar = async (): Promise<void> => {
      if (sumo) {
        d.cerrar();
        return;
      }
      const codigo = normalizar(campo.value);
      if (!codigo || corre) return;
      corre = true;
      pintarBoton();
      estado.textContent = t("altaRevisando");
      const r = await llave.canjear(codigo);
      corre = false;
      if (r.ok && cuponGuardado() === codigo) olvidarCupon();
      // Cerrada mientras corría: lo que pasó es la respuesta, y ya no hay ventana que pintar.
      if (cerrada) {
        resolver(r.ok);
        return;
      }
      if (!r.ok) {
        estado.textContent = textoDelError(r, t);
        campo.setAttribute("aria-invalid", "true");
        pintarBoton();
        return;
      }
      sumo = true;
      const n = r.datos.sorteosSumados;
      estado.textContent = r.datos.repetido || n < 1 ? t("altaErrLote") : n === 1 ? t("altaCuponOk1") : t("altaCuponOk").replace("{n}", String(n));
      campo.disabled = true;
      boton.disabled = false;
      boton.textContent = t("clSeguir");
      boton.focus({ preventScroll: true });
    };
    boton.addEventListener("click", () => void usar());
    campo.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        void usar();
      }
    });
    if (!guardado) campo.focus({ preventScroll: true });
  });
}
