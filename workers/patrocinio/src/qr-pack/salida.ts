/**
 * Lo que queda en la cuenta de alguien: verlo y mandarlo a otra cuenta suya. Es su plata, así que anda también con la venta cerrada, y la comisión
 * la paga el servicio. Usarlo en otra compra es una compra con `con: "saldo"` (`venta.ts`) o `con: "deposito"` (`venta-deposito.ts`).
 *
 * Puede estar en tres lugares: en la cuenta del QR, y en la de los depósitos en cada red. Se ven juntos, y se manda de a un lugar por vez: cada uno
 * es otra autorización.
 *
 * Con una compra que espera su huella también se puede. En la del QR, mandar esa plata la cierra sin entregar nada, y por unos días esa persona no
 * recibe otro QR. En la de los depósitos esa compra vuelve a esperar.
 */
import { resumenDelPago } from "../../../../src/cuenta-para-pagar/autorizacion";
import { type PorFirmar, leerFirmado } from "../../../../src/cuenta-para-pagar/contrato";
import { direccionBienEscrita, mismaCuenta } from "../../../../src/cuenta-para-pagar/direccion";
import { CAJA, FABRICA, VARIAS } from "../../../../src/cuenta-para-pagar/red";
import { CUENTA_DEL_DEPOSITO, CUENTA_DEL_QR, REDES, type RedDeDeposito } from "../../../../src/cuenta-para-pagar/redes";
import type { Respuesta } from "../servicio";
import { DIA, MINUTO, SEGUNDO } from "./frenos";
import type { Dueno, FilaSalida } from "./libro";
import { type VentaDePacks, dolares, r } from "./venta";
import type { LugarConSaldo } from "./venta-deposito";

const CERO = `0x${"0".repeat(40)}`;
const LETRAS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

type Lugar = Pick<LugarConSaldo, "cual" | "red">;
const mismo = (a: Lugar, b: Lugar): boolean => a.cual === b.cual && a.red === b.red;

/** Lo que tiene sin destino en la cuenta del QR. */
function delQr(v: VentaDePacks, persona: string): LugarConSaldo[] {
  const c = v.libro.cuenta(persona);
  const saldo = c ? Math.max(0, c.saldo - v.libro.comprometido(persona)) : 0;
  return saldo >= v.frenos.salidaMinima ? [{ cual: CUENTA_DEL_QR, red: "polygon", saldo, usd: dolares(Math.floor(saldo / 10_000) * 10_000), alcanza: v.alcanzaPara(persona, saldo) }] : [];
}
const lugaresDe = (v: VentaDePacks, persona: string): LugarConSaldo[] => [...delQr(v, persona), ...(v.deposito?.lugares(persona) ?? [])];

/** Lo que tiene sin destino, dónde, para qué alcanza y cómo va lo último que se mandó. */
export async function loQueQuedo(v: VentaDePacks, persona: string): Promise<Respuesta> {
  await Promise.all([v.mirarCuenta(persona, v.frenos.cadaMirandoMs), v.deposito?.mirarA(persona, v.frenos.cadaMirandoMs)]);
  const ultima = v.libro.salidasDe(persona).filter((s) => s.estado !== "preparada").at(-1);
  const lugares = lugaresDe(v, persona);
  const saldo = lugares.reduce((n, x) => n + x.saldo, 0);
  return r(200, {
    hay: lugares.length > 0,
    saldo,
    usd: dolares(Math.floor(saldo / 10_000) * 10_000),
    alcanza: [...new Set(lugares.flatMap((x) => x.alcanza))],
    lugares,
    salida: ultima ? { id: ultima.id, estado: ultima.estado === "pendiente" ? "cobrando" : ultima.estado, destino: ultima.destino, monto: ultima.monto, red: ultima.red } : null,
  });
}

function idAlAzar(): string {
  return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => LETRAS[b % 32]).join("");
}

const porFirmar = (s: FilaSalida, c: { cuenta: string; duenos: Dueno[] }): PorFirmar => ({
  estado: "firmar",
  que: "salida",
  orden: s.id,
  producto: "",
  bs: "",
  precio: { forma: "qr-bo", moneda: "BOB", monto: "" },
  red: s.red as RedDeDeposito,
  cual: s.cual,
  redes: [],
  porQue: null,
  descuento: 0,
  monto: s.monto,
  cuenta: c.cuenta,
  destino: s.destino,
  numero: s.numero,
  desde: 0,
  hasta: s.hasta,
  duenos: c.duenos,
  texto: null,
  vale: s.creada + 10 * MINUTO,
  conSaldo: false,
  tiene: 0,
  puedeQr: false,
  otraVez: false,
});

/** Cuántas mandó en el último día desde ese lugar. */
const deHoy = (v: VentaDePacks, persona: string, de: Lugar, ahora: number): number => v.libro.salidasDe(persona).filter((s) => mismo(s, de) && s.firmada !== null && s.firmada > ahora - DIA && s.estado !== "caida").length;

/** `cual` y `red` dicen de dónde. Sin eso, del primer lugar donde haya. */
export async function preparar(v: VentaDePacks, persona: string, p: { destino: unknown; cual?: unknown; red?: unknown }): Promise<Respuesta> {
  const espera = v.freno(persona, "preparar", v.frenos.prepararPorHora);
  if (espera !== null) return r(429, { motivo: "intentos", reintentarEn: espera });
  const suyas = [v.libro.cuenta(persona), ...v.libro.cuentasRed(persona)].flatMap((c) => c?.cuenta ?? []);
  // No se manda a un contrato de los que usa la venta, ni a una cuenta de donde sale: se perdería o volvería al mismo lugar.
  const { destino } = p;
  const ajena = direccionBienEscrita(destino) && ![...Object.values(REDES).map((x) => x.dolar), CAJA, FABRICA, VARIAS, CERO, v.d.cfg.cobro, ...suyas].some((x) => mismaCuenta(x, destino));
  if (!ajena) return r(400, { motivo: "destino" });
  if (!suyas.length) return r(409, { motivo: "nada" });
  await Promise.all([v.libro.cuenta(persona) ? v.mirarCuentas([persona]) : null, v.libro.cuentasRed(persona).length ? v.deposito?.mirar([persona]) : null]);
  const ahora = v.d.reloj();
  if (v.libro.salidasDe(persona).some((s) => s.estado === "pendiente" || s.estado === "cobrando")) return r(409, { motivo: "en-curso" });
  const lugares = lugaresDe(v, persona);
  const de = p.cual === undefined && p.red === undefined ? lugares[0] : lugares.find((x) => x.cual === p.cual && x.red === p.red);
  if (!de) return r(409, { motivo: "nada" });
  if (deHoy(v, persona, de, ahora) >= v.frenos.salidasPorDia) return r(429, { motivo: "intentos", reintentarEn: ahora + DIA });
  const id = idAlAzar();
  v.libro.anotarSalida({ id, persona, destino: destino as string, monto: de.saldo, numero: v.otroNumero(), hasta: Math.floor((ahora + DIA) / SEGUNDO), red: de.red, cual: de.cual }, ahora);
  const s = v.libro.salida(id) as FilaSalida;
  return r(200, { ...porFirmar(s, v.libro.deDondeSale(s) as { cuenta: string; duenos: Dueno[] }) });
}

export async function firmar(v: VentaDePacks, persona: string, datos: unknown): Promise<Respuesta> {
  const espera = v.freno(persona, "firmar", v.frenos.firmarPorHora);
  if (espera !== null) return r(429, { motivo: "intentos", reintentarEn: espera });
  const o = datos && typeof datos === "object" ? (datos as Record<string, unknown>) : {};
  const f = leerFirmado({ ...o, orden: o.id ?? o.orden });
  if (!f) return r(400, { motivo: "forma" });
  const s = v.libro.salida(f.orden);
  const cuenta = s && v.libro.deDondeSale(s);
  const red = s && v.redDe(s.red);
  if (!s || s.persona !== persona || !cuenta || !red) return r(404, { motivo: "orden" });
  if (s.estado !== "preparada") return loQueQuedo(v, persona);
  if (f.monto !== s.monto) return r(409, { motivo: "otra-vez" });
  const bien = await v.comprobar(cuenta, resumenDelPago({ ...porFirmar(s, cuenta), red: s.red }), f, red);
  if (bien === "huella") return r(422, { motivo: "huella" });
  if (bien === "red") return r(503, { motivo: "red" });
  const ahora = v.d.reloj();
  // Mientras se comprobaba pudo usarse en otra cosa.
  const queda = lugaresDe(v, persona).find((x) => mismo(x, s))?.saldo ?? 0;
  if (v.libro.salida(s.id)?.estado !== "preparada" || queda < s.monto) return r(409, { motivo: "otra-vez" });
  v.d.cupos.transaccion(() => {
    v.libro.cambiarSalida(s.id, { estado: "pendiente", firma: bien.firma, lugar: bien.lugar, firmada: ahora });
    if (s.cual === CUENTA_DEL_DEPOSITO) return;
    // Lo que esperaba su huella se queda sin su plata: esa compra termina sin entregar nada.
    for (const c of v.libro.comprasDe(persona)) if (c.forma === "qr-bo" && c.estado === "toque" && c.resuelto === null) v.libro.cambiarCompra(c.orden, { estado: "vencida", resuelto: "mandada", ref: s.id, hecho: ahora, correo: null, proxima: null });
  });
  if (s.cual === CUENTA_DEL_DEPOSITO) v.deposito?.decidirLoDe(persona);
  v.d.registrar("qr-pack", { resultado: "salida" });
  v.d.hayTrabajo();
  return loQueQuedo(v, persona);
}
