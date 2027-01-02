/**
 * Pagar el pack con Mis dólares (#486), con la ventana y las piezas que ya compran eventos así (`src/ui/comprar.ts`, #725). Baja solo con
 * `VITE_COMPRA_CON_DOLARES`. Con la cuenta de Tinkazo, la de los dólares se abre aparte y la página sigue en su sesión. Con la de Google o de
 * correo de siempre, paga la misma que está adentro.
 */
import { type IdiomaDeComprar, montoDicho } from "../comprar-textos";
import { getLang } from "../i18n";
import { anotarLaConfirmada, cuentasDeLosDolares } from "../ingreso/la-de-los-dolares";
import { misDolaresAparte } from "../ingreso/mis-dolares";
import { cargarMisDolares } from "../ingreso/plata";
import { type OrdenDePago, type PagoDeOrden, type ResultadoDeAlta, orden, pago } from "../stellar/alta-api";
import { compraConDolaresActiva } from "../stellar/compra-config";
import { armarLaCompra } from "../stellar/compra-envio";
import { mirarPagos } from "../stellar/pago-portero";
import { configDelPortero } from "../stellar/patrocinio-config";
import { cuentaDelRetiro } from "../stellar/retiro-config";
import { entornoDelBuild } from "../stellar/venta-piloto";
import { type DepsDeComprar, abrirCompra, mirarDeFondo } from "../ui/comprar";
import type { PackALaVenta } from "./contrato";
import type { QuienCompra } from "./quien";

const idioma = (): IdiomaDeComprar => (getLang() === "en" ? "en" : "es");
const laBilletera = () => import("../stellar/wallet-pollar").then((m) => m.pollarWallet);
const SIN_RESPUESTA: ResultadoDeAlta<never> = { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };
const SIN_SESION: ResultadoDeAlta<never> = { ok: false, clave: "clErrSesion", vars: {}, motivo: "sin-token", estado: 0 };

function depsDe(q: QuienCompra, alListo: () => void): DepsDeComprar {
  const comun = {
    correo: q.correo,
    idioma,
    armar: (cuenta: string, o: OrdenDePago) => armarLaCompra(cuenta, o),
    comprar: async (xdr: string, pedido: Parameters<DepsDeComprar["comprar"]>[1]) => (await laBilletera()).comprar(xdr, pedido),
    alListo,
  };
  if (q.propia) {
    const volverA = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return {
      ...comun,
      cuenta: misDolaresAparte({ cuentas: () => cuentasDeLosDolares(q.persona), correo: q.correo, alConfirmar: (g) => anotarLaConfirmada(q.persona, g) }, laBilletera),
      // Un pack se pide sin cantidad: es una sola cosa.
      orden: async (producto): Promise<ResultadoDeAlta<OrdenDePago>> => (await (await import("../ui/llave-comprado")).loCompradoConLaLlave(volverA, 4_000))?.orden(producto) ?? SIN_RESPUESTA,
      pago: (id) => import("../ui/llave-comprado").then((m) => m.pagoConLaLlave(id, q.persona, q.sigue)),
    };
  }
  const con = async <T>(f: (token: string) => Promise<ResultadoDeAlta<T>>): Promise<ResultadoDeAlta<T>> => {
    const token = await q.token();
    return token ? f(token) : SIN_SESION;
  };
  return {
    ...comun,
    cuenta: { conVentana: () => false, abrir: async () => ({ que: "cuenta", cuenta: q.persona }) },
    orden: (producto) => con<OrdenDePago>((t) => orden(t, producto, { idioma: getLang() })),
    pago: (id) => con<PagoDeOrden>((t) => pago(t, id, { idioma: getLang() })),
  };
}

/** Si ahora se puede pagar así: la bandera y las piezas en el sitio, y que el servicio lo atienda. Nunca lanza. */
export async function seAtiendeConDolares(q: QuienCompra, alListo: () => void): Promise<boolean> {
  const url = configDelPortero().url;
  const cuenta = cuentaDelRetiro(entornoDelBuild());
  if (!compraConDolaresActiva() || !url || !cuenta) return false;
  const l = await mirarPagos(url, q.propia ? cuenta : q.persona).catch(() => null);
  if (l?.tipo !== "pagos" || l.pagos.compra !== true) return false;
  if (q.propia && (await (await import("../ui/llave-comprado")).conoceLoComprado())?.venta !== true) return false;
  // Lo que se pagó desde otra pestaña, o antes de recargar.
  void mirarDeFondo(depsDe(q, alListo));
  return true;
}

/** Compra el pack con los dólares. `true` si ya lo tiene. `reabrir` vuelve a la ventana del pack, con el precio leído de nuevo. */
export async function comprarConDolares(pack: PackALaVenta, q: QuienCompra, alListo: () => void, reabrir: () => void): Promise<boolean> {
  const fin = await abrirCompra({ producto: pack.id, cantidad: pack.eventos, total: pack.usdc, dias: pack.dias, tenia: null }, depsDe(q, alListo));
  if (fin.que === "de-nuevo") reabrir();
  if (fin.que === "cargar") {
    const falta = montoDicho(fin.falta, idioma(), "arriba");
    if (q.propia) cargarMisDolares({ falta, alVolver: reabrir });
    else void import("../ui/saldo").then((m) => m.abrirSaldo({ address: q.persona }, {}, { vista: "traer", falta, vigilar: true, alCerrar: (sigueEnOtra) => void (!sigueEnOtra && reabrir()) })).catch(() => undefined);
  }
  return fin.que === "listo";
}
