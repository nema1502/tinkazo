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
import { decirJuntoALaTecla, esSesionPropia, hacerDeLaTecla, loQueLeQueda } from "../ingreso/tecla";
import { mesRecibido, sePuedePedir } from "../pedir-eventos";
import type { OrdenDePago, PagoDeOrden, ResultadoDeAlta } from "../stellar/alta-api";
import { leerOferta, ofertaContesto, olvidarOferta } from "../stellar/alta-oferta";
import { compraConDolaresActiva } from "../stellar/compra-config";
import { comprasEnCamino } from "../stellar/compra-en-camino";
import { armarLaCompra, loQueTiene } from "../stellar/compra-envio";
import { mirarPagos } from "../stellar/pago-portero";
import { configDelPortero } from "../stellar/patrocinio-config";
import { cuentaDelRetiro } from "../stellar/retiro-config";
import { leerSaldoDeDolares } from "../stellar/saldo-dolares";
import { entornoDelBuild } from "../stellar/venta-piloto";
import { type CuentaDeLosDolares, type DepsDeComprar, abrirCompra, mirarDeFondo } from "./comprar";
import { tocaronLaCuentaQueSalio } from "./cuenta-tapada";
import type { LoCompradoConLaLlave } from "./llave-comprado";
import { type EleccionDeLaHoja, type FuentesDeLaHoja, TOPE_DE_MIS_DOLARES_MS, abrirHojaDeSumar, conTope } from "./sumar-sorteos";
import { type LoDeMisDolares, TOPE_DE_LECTURA_MS } from "./sumar-sorteos-vista";
import { currentSession } from "./wallet-ui";
import { conSuCorreo } from "../entrar-con-la-huella/enganche";

const idioma = (): IdiomaDeComprar => (getLang() === "en" ? "en" : "es");

/** Si el servicio atiende la compra ahora, o `null` si no contestó. Sin saber la cuenta que va a pagar, se pregunta por la de cobros: la respuesta es la misma. */
async function laAtiende(cuenta: string | null): Promise<boolean | null> {
  const url = configDelPortero().url;
  const porQuien = cuenta ?? cuentaDelRetiro(entornoDelBuild());
  if (!url || !porQuien) return false;
  const l = await mirarPagos(url, porQuien);
  return l.tipo === "sin-respuesta" ? null : l.tipo === "pagos" && l.pagos.compra === true;
}

/** Lo que tiene esa cuenta, o `null` si no se pudo leer a tiempo. */
const loQueHay = (cuenta: string): Promise<string | null> => conTope(leerSaldoDeDolares(cuenta).then(loQueTiene), TOPE_DE_LECTURA_MS, null);
/** Si hay una compra en camino en este navegador: la hoja lo dice, y deja seguir. */
const hayEnCamino = (): boolean => comprasEnCamino().length > 0;

/** Las piezas de la compra que cambian según quién está adentro. */
interface DeQuien {
  correo: string;
  cuenta: CuentaDeLosDolares;
  orden: DepsDeComprar["orden"];
  pago: DepsDeComprar["pago"];
  alListo: () => void;
  /** Lleva a cargar lo que falta, y vuelve con lo elegido. */
  cargar: (falta: string, cantidad: number) => void;
  /** Abre otra vez la hoja, con esa cantidad. */
  deNuevo: (cantidad: number | null) => Promise<boolean>;
}

/** La billetera del proveedor, bajada una sola vez. */
const laBilletera = () => import("../stellar/wallet-pollar").then((m) => m.pollarWallet);

/** La ventana se abre en el acto: lo que baja se espera adentro. */
function depsDe(q: DeQuien): DepsDeComprar {
  return {
    correo: q.correo,
    idioma,
    cuenta: q.cuenta,
    orden: q.orden,
    pago: q.pago,
    armar: (cuenta, orden) => armarLaCompra(cuenta, orden),
    comprar: async (xdr, pedido) => (await laBilletera()).comprar(xdr, pedido),
    alListo: q.alListo,
  };
}

/** Mira lo que quedó en camino, de otra pestaña o de antes de recargar. Si ya se pagó, la hoja no lo dice. Sigue de fondo. */
const mirarLoQueQuedo = (q: DeQuien): Promise<unknown> => conTope(mirarDeFondo(depsDe(q)), TOPE_DE_LECTURA_MS, null);

/** Lo que sigue a la hoja cuando se eligió Con Mis dólares. `true` si sumó. */
export async function seguirConMisDolares(e: Extract<EleccionDeLaHoja, { que: "mis-dolares" | "cargar" }>, q: DeQuien): Promise<boolean> {
  if (e.que === "cargar") {
    q.cargar(e.falta, e.cantidad);
    return false;
  }
  const fin = await abrirCompra({ producto: e.producto.id, cantidad: e.cantidad, total: e.total, dias: e.producto.dias, tenia: e.tenia }, depsDe(q));
  if (fin.que === "cargar") q.cargar(fin.falta, e.cantidad);
  if (fin.que === "de-nuevo") return q.deNuevo(e.cantidad);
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
  reabrir: (cantidad: number | null) => Promise<boolean>;
}): { fuente: NonNullable<FuentesDeLaHoja["misDolares"]>; quien: DeQuien } | null {
  if (!compraConDolaresActiva() || enPlenoMomento()) return null;
  const quien: DeQuien = {
    correo: o.correo,
    // Ya está abierta: es la de la página.
    cuenta: { conVentana: () => false, abrir: async () => ({ que: "cuenta", cuenta: o.cuenta }) },
    orden: (p, n) => o.orden(p, n),
    pago: o.pago,
    alListo: o.alListo,
    cargar: (falta, cantidad) =>
      void import("./saldo")
        .then((m) =>
          m.abrirSaldo({ address: o.cuenta }, {}, {
            vista: "traer",
            falta: montoParaCargar(falta),
            vigilar: true,
            // Solo si lo cerró: si pasó a Mandar o a dejar su cuenta lista, la hoja iría encima de lo que pidió.
            alCerrar: (sigueEnOtra) => void (!sigueEnOtra && !enPlenoMomento() && o.reabrir(cantidad)),
          }),
        )
        .catch(() => undefined),
    deNuevo: o.reabrir,
  };
  return {
    quien,
    fuente: {
      cantidad: o.cantidad,
      enCamino: hayEnCamino,
      async leer() {
        // El saldo se pide a la vez, pero si el servicio no atiende no se lo espera.
        const saldo = loQueHay(o.cuenta);
        const [atiende] = await Promise.all([laAtiende(o.cuenta), mirarLoQueQuedo(quien)]);
        if (atiende === null) return "sin-respuesta";
        return atiende ? { saldo: await saldo, ventana: false, correo: o.correo } : null;
      },
    },
  };
}

/** Lo que falta, para el título de la dirección para cargar: redondeado para arriba, así alcanza. */
const montoParaCargar = (falta: string): string => montoDicho(falta, idioma(), "arriba");

/** Una sola a la vez: dos toques no abren dos. */
let abriendo: Promise<boolean | null> | null = null;

/** Lo que está a la vista por encima de la página: con algo abierto, la hoja no va encima. */
const OTRA_VENTANA = ".modal-back, .cuenta-lista, .in-ventana";

/**
 * Sumar eventos con la sesión propia: la hoja con todo lo que suma, Con Mis dólares y el cupón, o pedir más si no le queda ninguno. Se abre en
 * el acto, y lo que tarda (si el servicio atiende la compra, lo que cuesta, lo que tiene) se ve adentro. `null` si acá no corresponde (la
 * bandera, la venta o quien está adentro), y quien llama sigue como antes. `true` si sumó. Nunca lanza.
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
  if (!s || !esSesionPropia(s) || !compraConDolaresActiva()) return null;
  // En el momento del sorteo no se abre nada, tampoco la pantalla de antes. Con la cuenta de quien ya salió en otra pestaña no se compra: se
  // dice, como en Sumar sorteos (#718).
  if (enPlenoMomento() || document.querySelector(OTRA_VENTANA) || tocaronLaCuentaQueSalio()) return false;
  const persona = s.address;
  /** Quien entró con la huella no lo trae (#557): se confirma recién al elegir pagar con Mis dólares, y desde ahí es el de la sesión. */
  let suCorreo = s.mail ?? "";
  const correo = (): string => {
    const hoy = (import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") ? currentSession() : null;
    if (hoy?.address === persona && hoy.mail) suCorreo = hoy.mail;
    return suCorreo;
  };
  const volverA = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  /** Mientras se preparaba o con la hoja abierta salió, entró otra persona o empezó un sorteo: no se abre nada más. */
  const sigue = (): boolean => currentSession()?.address === persona && !enPlenoMomento();
  // Ya mismo: al tocar la tecla, Google se abre en ese toque.
  laBilletera().catch(() => undefined);
  const cuentas = (): readonly string[] => cuentasDeLosDolares(persona);
  const cuenta = misDolaresAparte({ cuentas, get correo() { return correo(); }, alConfirmar: (g) => anotarLaConfirmada(persona, g) }, laBilletera);
  /** Lo comprado va a nombre de la persona, con su sesión. Si el servicio no contestó, el pedido siguiente vuelve a preguntar. */
  let llave: LoCompradoConLaLlave | null = null;
  const laLlave = async (): Promise<LoCompradoConLaLlave | null> => (llave ??= await import("./llave-comprado").then((m) => m.loCompradoConLaLlave(volverA, TOPE_DE_MIS_DOLARES_MS)));
  const quien: DeQuien = {
    get correo() {
      return correo();
    },
    cuenta,
    orden: async (p, n) => (await laLlave())?.orden(p, n) ?? { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 },
    // Corre sola: con otra cuenta en la página (la de los dólares, por ejemplo) no pregunta, y nunca pide confirmar con Google.
    pago: (id) => import("./llave-comprado").then((m) => m.pagoConLaLlave(id, persona, () => currentSession()?.address === persona)),
    alListo: () => hacerDeLaTecla("releer"),
    cargar: (falta, n) => cargarMisDolares({ falta: montoParaCargar(falta), alVolver: () => void sumarConLaPropia(n) }),
    // Todo se pregunta otra vez, también lo que se recordaba porque no había contestado.
    deNuevo: async (n) => {
      olvidarOferta();
      await import("./llave-comprado").then((m) => m.volverAPreguntar());
      return (await laPropia(n)) === true;
    },
  };
  const e = await abrirHojaDeSumar({
    desde: "cuenta",
    venta: true,
    cupon: true,
    qrActiva: true,
    puedePrueba: () => false,
    // Los del mes se piden antes de llegar acá, en su tecla o en Tu cuenta.
    regalo: async () => null,
    oferta: async () => {
      const o = await leerOferta();
      return o.paquetes.length > 0 || ofertaContesto() ? o : null;
    },
    acceso: async () => true,
    recibir: async () => "error",
    ...((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && sePuedePedir()
      ? { pedir: { leer: async () => (loQueLeQueda(persona) === 0 ? { mes: mesRecibido(persona, Date.now()) } : null), puede: () => !enPlenoMomento() } }
      : {}),
    misDolares: {
      cantidad,
      enCamino: hayEnCamino,
      solo: true as const,
      async leer(): Promise<LoDeMisDolares | "sin-respuesta" | null> {
        // Sin ninguna cuenta conocida, o con más de una, no se sabe con cuál va a pagar: no se dice ningún número, y al confirmar con
        // Google se ve si alcanza. Decir que no tiene nada lo mandaría a cargar una y otra vez.
        const suyas = cuentas();
        const conocida = suyas.length === 1 ? (suyas[0] as string) : null;
        const [atiende, l, saldo] = await Promise.all([laAtiende(conocida), laLlave(), conocida ? loQueHay(conocida) : null, mirarLoQueQuedo(quien)]);
        if (atiende === false || !sigue()) return null;
        // Sin la llave: no atiende nada, o no contestó, que no es lo mismo.
        const vende = l ? l.ofrece.venta : (await import("./llave-comprado").then((m) => m.conoceLoComprado())) ? false : null;
        if (vende === false) return null;
        return atiende && vende ? { saldo, ventana: cuenta.conVentana() || ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && correo() === ""), correo: correo() } : "sin-respuesta";
      },
    },
  });
  if (!sigue()) return false;
  if (e.que === "cupon") {
    const l = await laLlave().catch(() => null);
    if (!sigue()) return false;
    if (!l?.ofrece.cupon) {
      decirJuntoALaTecla("inCuponNoAhora", idioma());
      return false;
    }
    const sumo = await import("./llave-comprado").then((m) => m.abrirCuponConLaLlave(l));
    if (sumo) hacerDeLaTecla("releer");
    return sumo;
  }
  if (e.que === "de-nuevo") return quien.deNuevo(e.cantidad);
  // Cargar confirma por su cuenta (`irAMisDolares`). Con la otra ventana de Google por abrir hace falta un toque nuevo, y con un Ahora no
  // quedan a mano el cupón y lo demás: en los dos casos, otra vez la hoja con lo elegido.
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && e.que === "mis-dolares" && correo() === "") {
    const confirmo = await conSuCorreo(s, "comprar");
    if (!sigue()) return false;
    if (!confirmo || correo() === "" || cuenta.conVentana()) return laPropia(e.cantidad);
  }
  return e.que === "mis-dolares" || e.que === "cargar" ? seguirConMisDolares(e, quien) : false;
}
