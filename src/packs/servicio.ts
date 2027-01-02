/**
 * Lo que el sitio le pregunta al servicio por los packs (#486): qué se vende, preparar una compra con el QR, mandar la huella, cómo va, y lo que le
 * quedó a la persona en su cuenta. Nunca lanza.
 */
import { senalConPlazo } from "../senal-con-plazo";
import { type Firmado, type PorFirmar, leerPorFirmar } from "../cuenta-para-pagar/contrato";
import type { RedDeDeposito } from "../cuenta-para-pagar/redes";
import { type CompraDePack, type LoQueQuedo, type LugarConAlgo, type OfertaDePacks, leerCompraDePack, leerLoQueQuedo, leerOfertaDePacks } from "./contrato";

/** `sin-red`: no contestó, o no se entiende. `sesion`: hay que entrar de nuevo. Lo demás es el motivo del servicio. */
export type DelServicio<T> = { ok: true; datos: T } | { ok: false; motivo: string; reintentarEn?: number; desde?: number };

export interface ServicioDePacks {
  oferta(token: string | null): Promise<DelServicio<OfertaDePacks>>;
  /** `visto`: el precio que se le mostró. Si ya no es ese, contesta `precio` y no hay compra. `con`: pagar con un QR, o con lo que ya tiene en su cuenta. Sin decirlo, lo que convenga. `correo`: para avisarle si no vuelve. */
  preparar(token: string, producto: string, o?: { con?: "qr" | "saldo" | "deposito"; red?: RedDeDeposito; correo?: string; visto?: { forma: string; monto: string } }): Promise<DelServicio<CompraDePack>>;
  firmar(token: string, f: Firmado): Promise<DelServicio<CompraDePack>>;
  /** `buscar`: la persona volvió a mirar, y conviene ver si mandó otra cosa. */
  estado(token: string, orden: string | null, buscar?: boolean): Promise<DelServicio<CompraDePack>>;
  cuenta(token: string): Promise<DelServicio<LoQueQuedo>>;
  /** `de`: de cuál de sus cuentas y en qué red. */
  sacar(token: string, destino: string, de?: Pick<LugarConAlgo, "cual" | "red">): Promise<DelServicio<PorFirmar>>;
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
      const x = (await r.json().catch(() => null)) as { motivo?: unknown; reintentarEn?: unknown; desde?: unknown } | null;
      if (r.ok) {
        const datos = leer(x);
        return datos === null ? { ok: false, motivo: "sin-red" } : { ok: true, datos };
      }
      if (r.status === 401) return { ok: false, motivo: "sesion" };
      const motivo = typeof x?.motivo === "string" ? x.motivo : r.status === 404 ? "apagado" : "sin-red";
      return { ok: false, motivo, ...(typeof x?.reintentarEn === "number" ? { reintentarEn: x.reintentarEn } : {}), ...(typeof x?.desde === "number" ? { desde: x.desde } : {}) };
    } catch {
      return { ok: false, motivo: "sin-red" };
    }
  }
  return {
    oferta: (token) => llamar("/v1/alta/precios?pagar=1", token, leerOfertaDePacks),
    preparar: (token, producto, o = {}) => llamar("/v1/packs/qr/preparar", token, leerCompraDePack, { producto, ...o }),
    firmar: (token, f) => llamar("/v1/packs/qr/firmar", token, leerCompraDePack, f),
    cuenta: (token) => llamar("/v1/packs/cuenta", token, leerLoQueQuedo),
    sacar: (token, destino, de) => llamar("/v1/packs/sacar/preparar", token, leerPorFirmar, { destino, ...(de ? { cual: de.cual, red: de.red } : {}) }),
    sacarFirmar: (token, { orden, ...f }) => llamar("/v1/packs/sacar/firmar", token, leerLoQueQuedo, { id: orden, ...f }),
    estado: (token, orden, buscar) => {
      const q = new URLSearchParams({ ...(orden ? { orden } : {}), ...(buscar ? { buscar: "1" } : {}) }).toString();
      return llamar(`/v1/packs/qr/estado${q ? `?${q}` : ""}`, token, leerCompraDePack);
    },
  };
}
