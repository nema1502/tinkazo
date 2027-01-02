/**
 * Lo que queda en la cuenta de alguien: verlo y mandarlo a otra cuenta suya. Es su plata, así que anda también con la venta cerrada, y la comisión
 * la paga el servicio. Usarlo en otra compra es una compra con `con: "saldo"` (`venta.ts`).
 *
 * Con una compra que espera su huella también se puede, y se dice antes cuál es (`espera`, y `producto` en lo que se firma): mandar esa plata la
 * cierra sin entregar nada, y por unos días esa persona no recibe otro QR. Se cierra cuando la red muestra que salió. Mientras va, esa compra
 * espera, y si no sale sigue donde estaba.
 */
import { resumenDelPago } from "../../../../src/cuenta-para-pagar/autorizacion";
import { type PorFirmar, leerFirmado } from "../../../../src/cuenta-para-pagar/contrato";
import { direccionBienEscrita, mismaCuenta } from "../../../../src/cuenta-para-pagar/direccion";
import { CAJA, DOLAR, FABRICA, VARIAS } from "../../../../src/cuenta-para-pagar/red";
import type { Respuesta } from "../servicio";
import { DIA, MINUTO, SEGUNDO } from "./frenos";
import { sonSueltos } from "./productos";
import type { FilaCompra, FilaCuenta, FilaSalida } from "./libro";
import { type VentaDePacks, dolares, r } from "./venta";

const CERO = `0x${"0".repeat(40)}`;
const LETRAS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

const libreDe = (v: VentaDePacks, c: FilaCuenta): number => Math.max(0, c.saldo - v.libro.comprometido(c.persona));

/** Lo que tiene sin destino, para qué alcanza y cómo va lo último que se mandó. */
export async function loQueQuedo(v: VentaDePacks, persona: string): Promise<Respuesta> {
  await v.mirarCuenta(persona, v.frenos.cadaMirandoMs);
  const cuenta = v.libro.cuenta(persona);
  const ultima = v.libro.salidasDe(persona).filter((s) => s.estado !== "preparada").at(-1);
  const libre = cuenta ? libreDe(v, cuenta) : 0;
  const hay = libre >= v.frenos.salidaMinima;
  const espera = v.libro.enToque(persona);
  // Para saber si alcanza para algún pack hay que saber si hoy se vende.
  if (hay) await v.afueraPronto();
  return r(200, {
    hay,
    saldo: libre,
    usd: dolares(Math.floor(libre / 10_000) * 10_000),
    alcanza: hay ? v.alcanzaPara(persona, libre) : [],
    espera: espera?.producto ?? null,
    ...(espera && sonSueltos(espera.trae) ? { sueltos: true } : {}),
    salida: ultima ? { id: ultima.id, estado: ultima.estado === "pendiente" ? "cobrando" : ultima.estado, destino: ultima.destino, monto: ultima.monto } : null,
  });
}

function idAlAzar(): string {
  return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => LETRAS[b % 32]).join("");
}
const numeroAlAzar = (): string => `0x${[...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;

/** `espera`: la compra que espera su toque con esa plata, si hay. */
const porFirmar = (s: FilaSalida, c: FilaCuenta, espera: FilaCompra | null, ahora: number): PorFirmar => ({
  estado: "firmar",
  que: "salida",
  orden: s.id,
  producto: espera?.producto ?? "",
  bs: "",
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
  ahora,
  sueltos: espera !== null && sonSueltos(espera.trae),
});

/** Cuántas se mandó en el último día. */
const deHoy = (v: VentaDePacks, persona: string, ahora: number): number => v.libro.salidasDe(persona).filter((s) => s.firmada !== null && s.firmada > ahora - DIA && s.estado !== "caida").length;

export async function preparar(v: VentaDePacks, persona: string, destino: unknown): Promise<Respuesta> {
  const espera = v.freno(persona, "preparar", v.frenos.prepararPorHora);
  if (espera !== null) return r(429, { motivo: "intentos", reintentarEn: espera });
  const cuenta = v.libro.cuenta(persona);
  // No se manda a un contrato de los que usa la venta, ni a la cuenta de donde sale: se perdería o volvería al mismo lugar.
  const ajena = direccionBienEscrita(destino) && ![DOLAR, CAJA, FABRICA, VARIAS, CERO, v.d.cfg.cobro, cuenta?.cuenta ?? CERO].some((x) => mismaCuenta(x, destino));
  if (!ajena) return r(400, { motivo: "destino" });
  if (!cuenta) return r(409, { motivo: "nada" });
  await v.mirarCuentas([persona]);
  const ahora = v.d.reloj();
  if (v.libro.salidasDe(persona).some((s) => s.estado === "pendiente" || s.estado === "cobrando")) return r(409, { motivo: "en-curso" });
  if (deHoy(v, persona, ahora) >= v.frenos.salidasPorDia) return r(429, { motivo: "intentos", reintentarEn: ahora + DIA });
  const hoy = v.libro.cuenta(persona) as FilaCuenta;
  const monto = libreDe(v, hoy);
  if (monto < v.frenos.salidaMinima) return r(409, { motivo: "nada" });
  const id = idAlAzar();
  v.libro.anotarSalida({ id, persona, destino: destino as string, monto, numero: numeroAlAzar(), hasta: Math.floor((ahora + DIA) / SEGUNDO) }, ahora);
  return r(200, { ...porFirmar(v.libro.salida(id) as FilaSalida, hoy, v.libro.enToque(persona), ahora) });
}

export async function firmar(v: VentaDePacks, persona: string, datos: unknown): Promise<Respuesta> {
  const espera = v.freno(persona, "firmar", v.frenos.firmarPorHora);
  if (espera !== null) return r(429, { motivo: "intentos", reintentarEn: espera });
  const o = datos && typeof datos === "object" ? (datos as Record<string, unknown>) : {};
  const f = leerFirmado({ ...o, orden: o.id ?? o.orden });
  if (!f) return r(400, { motivo: "forma" });
  const s = v.libro.salida(f.orden);
  const cuenta = v.libro.cuenta(persona);
  if (!s || s.persona !== persona || !cuenta) return r(404, { motivo: "orden" });
  if (s.estado !== "preparada") return loQueQuedo(v, persona);
  if (f.monto !== s.monto) return r(409, { motivo: "otra-vez" });
  const bien = await v.comprobar(cuenta, resumenDelPago(porFirmar(s, cuenta, null, v.d.reloj())), f);
  if (bien === "perdido") return r(409, { motivo: "otro-aparato" });
  if (bien === "huella") return r(422, { motivo: "huella" });
  if (bien === "red") return r(503, { motivo: "red" });
  const ahora = v.d.reloj();
  // Ni más ni menos que lo que vio: si en el medio llegó el pago de una compra, mandar lo de antes se la llevaría sin decirlo.
  if (v.libro.salida(s.id)?.estado !== "preparada" || libreDe(v, v.libro.cuenta(persona) as FilaCuenta) !== s.monto) return r(409, { motivo: "otra-vez" });
  v.d.cupos.transaccion(() => {
    v.libro.cambiarSalida(s.id, { estado: "pendiente", firma: bien.firma, lugar: bien.lugar, firmada: ahora });
    v.libro.llevarse(s);
  });
  v.d.registrar("qr-pack", { resultado: "salida" });
  v.d.hayTrabajo();
  return loQueQuedo(v, persona);
}
