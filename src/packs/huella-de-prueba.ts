/** Un aparato con su huella, para las pruebas de la compra: firma de verdad con P-256, como el de una persona. No viaja en el sitio. */
import { p256 } from "@noble/curves/nist.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { textoDeLaConstancia } from "../cuenta-para-pagar/autorizacion";
import type { PorFirmar } from "../cuenta-para-pagar/contrato";
import { cuentaDe, duenoDe } from "../cuenta-para-pagar/direccion";
import { CAJA } from "../cuenta-para-pagar/red";
import { aBase64url } from "../llave/contrato-portero";

const texto = (s: string): Uint8Array => new TextEncoder().encode(s);
const junto = (...bs: Uint8Array[]): Uint8Array => Uint8Array.from(bs.flatMap((b) => [...b]));

export interface AparatoDePrueba {
  credencial: string;
  dueno: PorFirmar["duenos"][number];
  /** Cuántas veces se le pidió la huella, y el desafío de la última. */
  pedidas: Uint8Array[];
  /** No la pone, como quien cierra la ventana del aparato. */
  cancela: boolean;
  /** No abre nada ni contesta, como algún celular. */
  muda: boolean;
  get: CredentialsContainer["get"];
}

export function aparatoDePrueba(semilla: string, rpId = "localhost", origen = "http://localhost", aparato: "celular" | "compu" = "celular"): AparatoDePrueba {
  const secreta = sha256(texto(`secreta ${semilla}`));
  const id = sha256(texto(`credencial ${semilla}`)).slice(0, 16);
  const credencial = aBase64url(id);
  const esta: AparatoDePrueba = {
    credencial,
    dueno: { credencial, pub: duenoDe(p256.getPublicKey(secreta, false)), aparato },
    pedidas: [],
    cancela: false,
    muda: false,
    async get(o) {
      const k = o?.publicKey as PublicKeyCredentialRequestOptions;
      const desafio = new Uint8Array(k.challenge as ArrayBuffer);
      esta.pedidas.push(desafio);
      const suya = (k.allowCredentials ?? []).some((c) => aBase64url(new Uint8Array(c.id as ArrayBuffer)) === credencial);
      if (esta.muda) return new Promise<never>(() => undefined);
      if (esta.cancela || !suya) throw new DOMException("no", "NotAllowedError");
      const authenticatorData = junto(sha256(texto(rpId)), Uint8Array.of(5, 0, 0, 0, 0));
      const clientDataJSON = texto(JSON.stringify({ type: "webauthn.get", challenge: aBase64url(desafio), origin: origen, crossOrigin: false }));
      const signature = p256.sign(junto(authenticatorData, sha256(clientDataJSON)), secreta, { format: "der" });
      return { rawId: Uint8Array.from(id), type: "public-key", response: { authenticatorData, clientDataJSON: Uint8Array.from(clientDataJSON), signature: Uint8Array.from(signature) } } as unknown as Credential;
    },
  };
  return esta;
}

/** Lo que pide firmar el servicio, bien armado para esos aparatos. */
export function porFirmarDePrueba(duenos: readonly AparatoDePrueba[], cambios: Partial<PorFirmar> = {}): PorFirmar {
  const cuenta = cuentaDe(duenos.map((d) => d.dueno.pub));
  const numero = `0x${"ab".repeat(32)}`;
  const ahora = Date.now();
  return {
    estado: "firmar",
    que: "pago",
    orden: "7KQ2M9XA",
    producto: "eventos10",
    bs: "50",
    precio: { forma: "qr-bo", moneda: "BOB", monto: "50" },
    red: "polygon",
    cual: 0,
    redes: [],
    porQue: null,
    descuento: 0,
    monto: 4_100_000,
    cuenta,
    destino: CAJA,
    numero,
    desde: 0,
    hasta: Math.floor(ahora / 1_000) + 8 * 86_400,
    duenos: duenos.map((d) => d.dueno),
    vale: ahora + 110_000,
    conSaldo: false,
    tiene: 0,
    puedeQr: false,
    otraVez: false,
    ...(cambios.que === "constancia" ? { monto: 0, texto: textoDeLaConstancia(cuenta, numero) } : { texto: null }),
    ...cambios,
  };
}
