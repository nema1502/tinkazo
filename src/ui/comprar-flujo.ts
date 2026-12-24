/**
 * Comprar eventos con Mis dólares, con las piezas de verdad (#725): de dónde sale cada cosa y a dónde vuelve la persona. Lo bajan Sumar
 * sorteos (`cuenta-lista-flujo.ts`), la tecla y Tu cuenta con el ingreso propio (`src/ingreso/entrada.ts`), siempre con `import()` y detrás
 * del literal de `VITE_COMPRA_CON_DOLARES`.
 *
 * Hay dos caminos con la misma ventana:
 * - `sumarConLaPropia`: quien está adentro con la sesión propia. Los eventos quedan a su nombre y la cuenta de los dólares se abre aparte, sin
 *   cambiar la de la página.
 * - `misDolaresDeLaPagina`: quien está adentro con su cuenta de Google de siempre. Es la misma que paga.
 *
 * Nada de esto se abre en el momento del sorteo, y se ofrece solo si el servicio dice que atiende la compra ahora.
 */
import { type IdiomaDeComprar, montoDicho } from "../comprar-textos";
import { getLang } from "../i18n";
import { anotarLaConfirmada, cuentasDeLosDolares } from "../ingreso/la-de-los-dolares";
import { misDolaresAparte } from "../ingreso/mis-dolares";
import { cargarMisDolares } from "../ingreso/plata";
import { enPlenoMomento } from "../ingreso/resultado-cerrado";
import { esSesionPropia, hacerDeLaTecla } from "../ingreso/tecla";
import { cargarLlave } from "../llave/carga";
import type { OrdenDePago, PagoDeOrden, ResultadoDeAlta } from "../stellar/alta-api";
import { type Oferta, leerOferta, olvidarOferta } from "../stellar/alta-oferta";
import { compraConDolaresActiva } from "../stellar/compra-config";
import { armarLaCompra, loQueTiene } from "../stellar/compra-envio";
import { mirarPagos } from "../stellar/pago-portero";
import { configDelPortero } from "../stellar/patrocinio-config";
import { cuentaDelRetiro } from "../stellar/retiro-config";
import { leerSaldoDeDolares } from "../stellar/saldo-dolares";
import { entornoDelBuild } from "../stellar/venta-piloto";
import { type CuentaDeLosDolares, type DepsDeComprar, abrirCompra } from "./comprar";
import { compraEnCamino } from "./compra-en-camino";
import { tocaronLaCuentaQueSalio } from "./cuenta-tapada";
import type { LoCompradoConLaLlave } from "./llave-comprado";
import { type EleccionDeLaHoja, type FuentesDeLaHoja, abrirHojaDeSumar, conTope } from "./sumar-sorteos";
import { type LoDeMisDolares, TOPE_DE_LECTURA_MS } from "./sumar-sorteos-vista";
import { currentSession } from "./wallet-ui";

/**
 * Cuánto se espera saber si el servicio atiende la compra antes de abrir la hoja de la sesión propia. Sin respuesta a tiempo se abre la
 * pantalla de siempre: peor es una hoja que se abre y se cierra sola.
 */
export const TOPE_PARA_SABER_MS = 1_500;

const idioma = (): IdiomaDeComprar => (getLang() === "en" ? "en" : "es");

/** Si el servicio atiende la compra ahora. Sin saber la cuenta que va a pagar, se pregunta por la de cobros: la respuesta es la misma. */
async function laAtiende(cuenta: string | null): Promise<boolean> {
  const url = configDelPortero().url;
  const porQuien = cuenta ?? cuentaDelRetiro(entornoDelBuild());
  if (!url || !porQuien) return false;
  const l = await mirarPagos(url, porQuien);
  return l.tipo === "pagos" && l.pagos.compra === true;
}

/** Lo que tiene esa cuenta, o `null` si no se pudo leer. */
const loQueHay = async (cuenta: string): Promise<string | null> => loQueTiene(await leerSaldoDeDolares(cuenta));

/** Las piezas de la compra que cambian según quién está adentro. */
interface DeQuien {
  persona: string;
  correo: string;
  cuenta: CuentaDeLosDolares;
  orden: DepsDeComprar["orden"];
  pago: DepsDeComprar["pago"];
  alListo: () => void;
  /** Lleva a cargar lo que falta, y vuelve con lo elegido. */
  cargar: (falta: string, cantidad: number) => void;
  /** Abre otra vez la hoja, con esa cantidad. */
  deNuevo: (cantidad: number) => Promise<boolean>;
}

async function depsDe(q: DeQuien): Promise<DepsDeComprar> {
  const { pollarWallet } = await import("../stellar/wallet-pollar");
  return {
    persona: q.persona,
    correo: q.correo,
    idioma,
    cuenta: q.cuenta,
    orden: q.orden,
    pago: q.pago,
    armar: (cuenta, orden) => armarLaCompra(cuenta, orden),
    comprar: (xdr, pedido) => pollarWallet.comprar(xdr, pedido),
    termino: () => pollarWallet.laCompraTermino(),
    alListo: q.alListo,
  };
}

/** Lo que sigue a la hoja cuando se eligió Con Mis dólares. `true` si sumó. */
export async function seguirConMisDolares(e: Extract<EleccionDeLaHoja, { que: "mis-dolares" | "cargar" }>, q: DeQuien): Promise<boolean> {
  if (e.que === "cargar") {
    q.cargar(e.falta, e.cantidad);
    return false;
  }
  const fin = await abrirCompra({ producto: e.producto.id, cantidad: e.cantidad, total: e.total, dias: e.producto.dias, tenia: e.tenia }, await depsDe(q));
  if (fin.que === "cargar") q.cargar(fin.falta, e.cantidad);
  if (fin.que === "de-nuevo") return q.deNuevo(e.cantidad);
  return fin.que === "listo";
}

/** Si quedó una compra en camino de esa persona, la ventana que la sigue, en lugar de la hoja. `null` si no hay ninguna. */
export async function retomarLaCompra(q: DeQuien): Promise<boolean | null> {
  const c = compraEnCamino(q.persona);
  if (!c) return null;
  const fin = await abrirCompra({ retomar: c }, await depsDe(q));
  if (fin.que === "cargar") q.cargar(fin.falta, c.cantidad);
  if (fin.que === "de-nuevo") return q.deNuevo(c.cantidad);
  return fin.que === "listo";
}

/** Con la cuenta de Google de siempre en la página: lo que la hoja necesita y cómo se sigue. `null` si acá no se ofrece. */
export function misDolaresDeLaPagina(o: {
  cuenta: string;
  correo: string;
  cantidad: number | null;
  orden: (producto: string, cantidad?: number) => Promise<ResultadoDeAlta<OrdenDePago>>;
  pago: (id: string) => Promise<ResultadoDeAlta<PagoDeOrden>>;
  alListo: () => void;
  reabrir: (cantidad: number) => Promise<boolean>;
}): { fuente: NonNullable<FuentesDeLaHoja["misDolares"]>; quien: DeQuien } | null {
  if (!compraConDolaresActiva() || enPlenoMomento()) return null;
  return {
    fuente: {
      cantidad: o.cantidad,
      async leer() {
        // El saldo se pide a la vez, pero si el servicio no atiende no se lo espera.
        const saldo = loQueHay(o.cuenta).catch(() => null);
        return (await laAtiende(o.cuenta)) ? { saldo: await saldo, ventana: false, correo: o.correo } : null;
      },
    },
    quien: {
      persona: o.cuenta,
      correo: o.correo,
      // Ya está abierta: es la de la página.
      cuenta: { conVentana: () => false, abrir: async () => ({ que: "cuenta", cuenta: o.cuenta }) },
      orden: (p, n) => o.orden(p, n),
      pago: o.pago,
      alListo: o.alListo,
      cargar: (falta, cantidad) =>
        void import("./saldo").then((m) => m.abrirSaldo({ address: o.cuenta }, {}, { vista: "traer", falta: montoParaCargar(falta), vigilar: true, alCerrar: () => void o.reabrir(cantidad) })).catch(() => undefined),
      deNuevo: o.reabrir,
    },
  };
}

/** Lo que falta, para el título de la dirección para cargar: redondeado para arriba, así alcanza. */
const montoParaCargar = (falta: string): string => montoDicho(falta, idioma(), "arriba");

/** Una sola a la vez: dos toques no abren dos. */
let abriendo: Promise<boolean | null> | null = null;

/**
 * Sumar eventos con la sesión propia: la hoja con Con Mis dólares y el cupón. `null` si acá no se ofrece (la bandera, el servicio, la venta o
 * el momento del sorteo), y quien llama sigue como antes. `true` si sumó. Nunca lanza.
 */
export function sumarConLaPropia(cantidad: number | null = null): Promise<boolean | null> {
  abriendo ??= laPropia(cantidad)
    .catch((e: unknown) => {
      console.warn("[tinkazo] no se pudo abrir la compra con Mis dólares", e);
      return null;
    })
    .finally(() => {
      abriendo = null;
    });
  return abriendo;
}

async function laPropia(cantidad: number | null): Promise<boolean | null> {
  const s = currentSession();
  if (!s || !esSesionPropia(s) || !compraConDolaresActiva() || enPlenoMomento()) return null;
  // Con la cuenta de quien ya salió en otra pestaña no se compra: se dice, como en Sumar sorteos (#718).
  if (tocaronLaCuentaQueSalio()) return false;
  const persona = s.address;
  const correo = s.mail ?? "";
  const volverA = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  /** Mientras se preparaba o con la hoja abierta salió, entró otra persona o empezó un sorteo: no se abre nada más. */
  const sigue = (): boolean => currentSession()?.address === persona && !enPlenoMomento();
  const cuentas = (): readonly string[] => cuentasDeLosDolares(persona);
  const suyas = cuentas();
  // Sin ninguna cuenta conocida, o con más de una, no se sabe con cuál va a pagar: no se dice ningún número, y al confirmar con Google se ve
  // si alcanza. Decir que no tiene nada lo mandaría a cargar una y otra vez.
  const conocida = suyas.length === 1 ? (suyas[0] as string) : null;
  const enCaminoYa = compraEnCamino(persona) !== null;
  // Primero lo que decide si esto se ofrece, sin esperar a lo que baja: si no, la pantalla de siempre se abre sin una hoja en el medio.
  const loQueBaja = Promise.all([import("../stellar/wallet-pollar"), cargarLlave(), import("./llave-comprado")]);
  loQueBaja.catch(() => undefined);
  const saldo = enCaminoYa || !conocida ? null : loQueHay(conocida).catch(() => null);
  if (!enCaminoYa && !(await conTope(laAtiende(conocida), TOPE_PARA_SABER_MS, false))) return sigue() ? null : false;
  const [{ pollarWallet }, , comprado] = await loQueBaja;
  if (!sigue()) return false;
  const cuenta = misDolaresAparte({ cuentas, correo, alConfirmar: (g) => anotarLaConfirmada(persona, g) }, pollarWallet);
  // Lo comprado va a nombre de la persona, con su sesión. Si el servicio no contestó, el pedido siguiente vuelve a preguntar.
  let llave: LoCompradoConLaLlave | null = null;
  let seVende = true;
  if (!enCaminoYa) {
    const [l, oferta] = await Promise.all([comprado.loCompradoConLaLlave(volverA), conTope<Oferta | null>(leerOferta(), TOPE_PARA_SABER_MS, null)]);
    llave = l;
    seVende = l?.ofrece.venta === true && (oferta === null || oferta.paquetes.some((p) => p.unidad));
  }
  if (!seVende) return sigue() ? null : false;
  if (!sigue()) return false;
  const conLaLlave = async <T>(f: (l: LoCompradoConLaLlave) => Promise<ResultadoDeAlta<T>>): Promise<ResultadoDeAlta<T>> => {
    llave ??= await comprado.loCompradoConLaLlave(volverA);
    return llave ? f(llave) : { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };
  };
  const quien: DeQuien = {
    persona,
    correo,
    cuenta,
    orden: (p, n) => conLaLlave((l) => l.orden(p, n)),
    // Corre sola: con otra cuenta en la página (la de los dólares, por ejemplo) no pregunta, y nunca pide confirmar con Google.
    pago: (id) => comprado.pagoConLaLlave(id, persona, () => currentSession()?.address === persona),
    alListo: () => hacerDeLaTecla("releer"),
    cargar: (falta, n) => cargarMisDolares({ falta: montoParaCargar(falta), alVolver: () => void sumarConLaPropia(n) }),
    deNuevo: (n) => {
      olvidarOferta();
      return laPropia(n).then((r) => r === true);
    },
  };
  const enCamino = await retomarLaCompra(quien);
  if (enCamino !== null) return enCamino;
  // La que estaba en camino terminó mientras esto bajaba: se empieza de nuevo, preguntando lo que se había salteado.
  if (enCaminoYa) return laPropia(cantidad);
  const e = await abrirHojaDeSumar({
    desde: "cuenta",
    venta: true,
    cupon: llave?.ofrece.cupon === true,
    qrActiva: true,
    puedePrueba: () => false,
    regalo: async () => null,
    oferta: () => leerOferta(),
    acceso: async () => true,
    recibir: async () => "error",
    misDolares: {
      cantidad,
      soloPara: true,
      async leer(): Promise<LoDeMisDolares | null> {
        // El cupón está en la misma hoja: al saldo no se lo espera más que a lo demás. Sin él no se dice cuánto hay.
        const [oferta, tiene] = await Promise.all([leerOferta(), saldo ? conTope(saldo, TOPE_DE_LECTURA_MS, null) : null]);
        if (!oferta.paquetes.some((p) => p.unidad) || !sigue()) return null;
        return { saldo: tiene, ventana: cuenta.conVentana(), correo, solo: true };
      },
    },
  });
  if (e.que === "no-se-ofrece") return sigue() ? null : false;
  if (!sigue()) return false;
  if (e.que === "cupon") {
    const sumo = llave !== null && (await comprado.abrirCuponConLaLlave(llave));
    if (sumo) hacerDeLaTecla("releer");
    return sumo;
  }
  return e.que === "mis-dolares" || e.que === "cargar" ? seguirConMisDolares(e, quien) : false;
}
