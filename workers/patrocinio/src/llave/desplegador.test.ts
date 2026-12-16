/** El cerrojo del desplegador: uno a la vez, sin cola, retenido hasta que lo mandado entra, y mirado también en la base. */
import { Account, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { firmanteDe } from "../servicio";
import { Desplegador } from "./desplegador";

const par = Keypair.random();
const firmante = await firmanteDe(par.secret());

/** Una promesa que se cumple a mano. */
function aMano(): { promesa: Promise<void>; cumplir: () => void } {
  let cumplir!: () => void;
  const promesa = new Promise<void>((r) => {
    cumplir = r;
  });
  return { promesa, cumplir };
}

describe("el cerrojo del desplegador", () => {
  it("uno a la vez: tomado, el segundo recibe null en el acto y no corre; se suelta al terminar", async () => {
    const d = new Desplegador({ cuenta: par.publicKey(), firmante });
    const a = aMano();
    let corrio = 0;
    const primero = d.tomar(1, async () => {
      corrio++;
      await a.promesa;
      return "uno";
    });
    expect(primero).not.toBeNull();
    expect(d.ocupado()).toBe(true);
    expect(d.tomadoDesde()).toBe(1);
    expect(
      d.tomar(2, async () => {
        corrio++;
        return "dos";
      }),
    ).toBeNull();
    a.cumplir();
    expect(await primero).toBe("uno");
    await d.libre();
    expect(d.ocupado()).toBe(false);
    expect(corrio).toBe(1);
    expect(await d.tomar(3, async () => "tres")).toBe("tres");
  });

  it("lo retenido lo mantiene tomado después de contestar, también si el trabajo lanza", async () => {
    const d = new Desplegador({ cuenta: par.publicKey(), firmante });
    const espera = aMano();
    const r = await d.tomar(1, async (retener) => {
      retener(espera.promesa);
      return "contestado";
    });
    expect(r).toBe("contestado");
    expect(d.ocupado()).toBe(true);
    espera.cumplir();
    await d.libre();
    expect(d.ocupado()).toBe(false);
    const otra = aMano();
    const t = d.tomar(2, async (retener) => {
      retener(otra.promesa);
      throw new Error("fallo");
    });
    await expect(t).rejects.toThrow("fallo");
    expect(d.ocupado()).toBe(true);
    otra.cumplir();
    await d.libre();
    expect(d.ocupado()).toBe(false);
  });

  it("la base también lo ocupa (una creación de antes de un reinicio), y si leerla falla cuenta como ocupado", async () => {
    let enLaBase: boolean | "falla" = true;
    const d = new Desplegador({
      cuenta: par.publicKey(),
      firmante,
      ocupadoEnLaBase: () => {
        if (enLaBase === "falla") throw new Error("base");
        return enLaBase;
      },
    });
    expect(d.tomar(1, async () => 1)).toBeNull();
    enLaBase = "falla";
    expect(d.tomar(1, async () => 1)).toBeNull();
    enLaBase = false;
    expect(await d.tomar(1, async () => 1)).toBe(1);
  });

  it("la llave tiene que ser la del desplegador, y firma la interna con ella", async () => {
    expect(() => new Desplegador({ cuenta: Keypair.random().publicKey(), firmante })).toThrow("desplegador-firmante");
    const d = new Desplegador({ cuenta: par.publicKey(), firmante });
    const tx = new TransactionBuilder(new Account(par.publicKey(), "7"), { fee: "100", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.bumpSequence({ bumpTo: "9" }))
      .setTimeout(60)
      .build();
    const { xdr, hash } = await d.firmar(tx);
    expect(hash).toBe(Buffer.from(tx.hash()).toString("hex"));
    const leida = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
    expect(leida.signatures).toHaveLength(1);
    expect(par.verify(leida.hash(), leida.signatures[0]?.signature as never)).toBe(true);
  });
});
