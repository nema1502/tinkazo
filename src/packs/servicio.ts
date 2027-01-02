/**
 * Lo que el sitio le pregunta al servicio por los packs (#486): qué se vende, preparar una compra con el QR, mandar la huella, cómo va, y lo que le
 * quedó a la persona en su cuenta. Nunca lanza.
 */
import { senalConPlazo } from "../senal-con-plazo";
import { type Firmado, type PorFirmar, leerPorFirmar } from "../cuenta-para-pagar/contrato";
import { type CompraDePack, type LoQueQuedo, type OfertaDePacks, leerCompraDePack, leerLoQueQuedo, leerOfertaDePacks } from "./contrato";

/** `sin-red`: no contestó, o no se entiende. `sesion`: hay que entrar de nuevo. Lo demás es el motivo del servicio. */
export type DelServicio<T> = { ok: true; datos: T } | { ok: false; motivo: string; reintentarEn?: number; desde?: number; aparato?: "celular" | "compu"; manda?: boolean };

export interface ServicioDePacks {
  oferta(token: string | null): Promise<DelServicio<OfertaDePacks>>;
  /** `visto`: el precio que se le mostró. Si ya no es ese, contesta `precio` y no hay compra. `con`: pagar con un QR, o con lo que ya tiene en su cuenta. Sin decirlo, lo que convenga. `correo`: para avisarle si no vuelve. `aca`: las huellas de este aparato, también si no hay ninguna. Si ninguna abre su cuenta, contesta `otro-aparato` antes de que pague nada, */
  preparar(token: string, producto: string, o?: { con?: "qr" | "saldo"; correo?: string; aca?: readonly string[]; visto?: { forma: string; monto: string } }): Promise<DelServicio<CompraDePack>>;
  firmar(token: string, f: Firmado): Promise<DelServicio<CompraDePack>>;
  estado(token: string, orden: string | null): Promise<DelServicio<CompraDePack>>;
  cuenta(token: string): Promise<DelServicio<LoQueQuedo>>;
  sacar(token: string, destino: string): Promise<DelServicio<PorFirmar>>;
  sacarFirmar(token: string, f: Firmado): Promise<DelServicio<LoQueQuedo>>;
}

const PLAZO_MS = 12_000;
/** Pedir el QR habla con el proveedor y puede tardar más. Repetirlo no hace otra compra. */
const PLAZO_DE_PEDIR_MS = 30_000;

export function servicioDePacks(url: string, pedir: typeof fetch = (...a) => fetch(...a)): ServicioDePacks {
  async function llamar<T>(ruta: string, token: string | null, leer: (cuerpo: unknown) => T | null, cuerpo?: unknown): Promise<DelServicio<T>> {
    try {
      const r = await pedir(`${url}${ruta}`, {
        method: cuerpo === undefined ? "GET" : "POST",
        cache: "no-store",
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }) },
        ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
        signal: senalConPlazo(cuerpo === undefined ? PLAZO_MS : PLAZO_DE_PEDIR_MS),
      });
      const x = (await r.json().catch(() => null)) as { motivo?: unknown; reintentarEn?: unknown; desde?: unknown; aparato?: unknown; manda?: unknown } | null;
      if (r.ok) {
        const datos = leer(x);
        return datos === null ? { ok: false, motivo: "sin-red" } : { ok: true, datos };
      }
      if (r.status === 401) return { ok: false, motivo: "sesion" };
      const motivo = typeof x?.motivo === "string" ? x.motivo : r.status === 404 ? "apagado" : "sin-red";
      return { ok: false, motivo, ...(typeof x?.reintentarEn === "number" ? { reintentarEn: x.reintentarEn } : {}), ...(typeof x?.desde === "number" ? { desde: x.desde } : {}), ...(x?.aparato === "celular" || x?.aparato === "compu" ? { aparato: x.aparato } : {}), ...(x?.manda === true ? { manda: true } : {}) };
    } catch {
      return { ok: false, motivo: "sin-red" };
    }
  }
  return {
    oferta: (token) => llamar("/v1/alta/precios?pagar=1", token, leerOfertaDePacks),
    preparar: (token, producto, o = {}) => llamar("/v1/packs/qr/preparar", token, leerCompraDePack, { producto, ...o }),
    firmar: (token, f) => llamar("/v1/packs/qr/firmar", token, leerCompraDePack, f),
    cuenta: (token) => llamar("/v1/packs/cuenta", token, leerLoQueQuedo),
    sacar: (token, destino) => llamar("/v1/packs/sacar/preparar", token, leerPorFirmar, { destino }),
    sacarFirmar: (token, { orden, ...f }) => llamar("/v1/packs/sacar/firmar", token, leerLoQueQuedo, { id: orden, ...f }),
    estado: (token, orden) => llamar(`/v1/packs/qr/estado${orden ? `?orden=${encodeURIComponent(orden)}` : ""}`, token, leerCompraDePack),
  };
}
