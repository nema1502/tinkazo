/**
 * En un aparato nuevo, quien entró con una llave que su sistema copió ahí (#557): ese aparato queda listo para sellar con la misma cuenta,
 * sin otra huella y sin que nazca otra. Lo que se comprueba es la respuesta que la persona acaba de dar al entrar: `usarLlaveExistente` de
 * la llave la recibe en lugar de pedir un desbloqueo, y mira todo lo demás igual que siempre (la firma, el nacimiento y la cuenta en la red).
 *
 * Nunca lanza. Si no sale, el aparato queda como estaba: la tecla ofrece prepararlo.
 */
import type { RespuestaDeLaLlave } from "../entrar-con-la-huella/pedir";
import { deBase64url } from "../entrar-con-la-huella/contrato";
import type { cargarLlave } from "../llave/carga";
import type { SesionPropia } from "./sesion-propia";

type Modulo = Awaited<ReturnType<typeof cargarLlave>>;
type Contexto = NonNullable<ReturnType<Modulo["contextoDelArmado"]>>;

export async function adoptarLaQueEntro(l: { m: Modulo; ctx: Contexto }, s: Pick<SesionPropia, "sesion">, persona: string, r: RespuestaDeLaLlave): Promise<boolean> {
  try {
    const [rawId, authenticatorData, clientDataJSON, signature, firmado] = [r.credentialId, r.authenticatorData, r.clientDataJSON, r.firma, r.firmado].map((x) => deBase64url(x));
    if (!rawId || !authenticatorData || !clientDataJSON || !signature || firmado?.length !== 32) return false;
    const e = await l.ctx.cliente.estado(s.sesion);
    if (e.tipo !== "ok") return false;
    const { ctx } = l;
    const respuesta = { rawId: rawId.buffer, type: "public-key", response: { authenticatorData: authenticatorData.buffer, clientDataJSON: clientDataJSON.buffer, signature: signature.buffer } } as unknown as Credential;
    const hecho = await l.m.usarLlaveExistente(
      {
        fila: ctx.fila,
        rp: ctx.rp,
        desplegador: ctx.desplegador,
        cliente: ctx.cliente,
        rpc: ctx.rpc,
        fuentes: { rpc: ctx.rpcUrls, horizon: ctx.horizon },
        persona: () => persona,
        // Los 32 bytes que ya firmó, en lugar de otros al azar, y su respuesta, en lugar de otra ventana.
        azar: { getRandomValues: <T extends ArrayBufferView | null>(x: T): T => ((x as unknown as Uint8Array).set(firmado), x) },
        credenciales: { get: () => Promise.resolve(respuesta), create: () => Promise.reject(new DOMException("", "NotAllowedError")) },
      },
      e.cuerpo.llaves.filter((x) => x.credentialId === r.credentialId),
    );
    return hecho.tipo === "lista";
  } catch {
    return false;
  }
}
