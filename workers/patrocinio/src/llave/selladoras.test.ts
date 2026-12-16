/**
 * Las selladoras, sin red: el cerrojo de cada una (en la memoria y en la base), el grupo que toma la primera libre, y la firma
 * con la llave del Worker agregada a cada cuenta.
 */
import { Account, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { firmanteDe } from "../servicio";
import { sqlDePrueba } from "../sqlite-prueba";
import { GrupoDeSelladoras, MARGEN_SELLADORA_S, Selladora, TurnosDeSobres, anotarPendiente, asegurarSelladoras, selladoraOcupadaEnLaBase, selladorasTomadas, soltarPendiente } from "./selladoras";
import { crearTablasDeLlave } from "./tablas-llave";

const T = Date.UTC(2026, 11, 9, 12, 0, 0);
const TS = Math.floor(T / 1000);
const S1 = Keypair.random().publicKey();
const S2 = Keypair.random().publicKey();
const LLAVE = Keypair.random();

async function montar() {
  const sql = sqlDePrueba();
  crearTablasDeLlave(sql);
  asegurarSelladoras(sql, [S1, S2], T);
  let ahora = T;
  const grupo = new GrupoDeSelladoras({ cuentas: [S1, S2], firmante: await firmanteDe(LLAVE.secret()), sql, reloj: () => ahora });
  return { sql, grupo, correr: (ms: number) => (ahora += ms) };
}

describe("el cerrojo de cada selladora", () => {
  it("en la base: tomada mientras su sello pendiente puede entrar (max_time más el margen), y libre al soltarlo", async () => {
    const m = await montar();
    expect(selladoraOcupadaEnLaBase(m.sql, S1, T)).toBe(false);
    anotarPendiente(m.sql, S1, "aa".repeat(32), TS + 60, T);
    expect(selladoraOcupadaEnLaBase(m.sql, S1, T)).toBe(true);
    expect(selladoraOcupadaEnLaBase(m.sql, S1, (TS + 60 + MARGEN_SELLADORA_S) * 1000)).toBe(true);
    expect(selladoraOcupadaEnLaBase(m.sql, S1, (TS + 60 + MARGEN_SELLADORA_S + 1) * 1000)).toBe(false);
    expect(selladorasTomadas(m.sql, T)).toBe(1);
    // Soltar otro hash no la suelta: solo el suyo.
    soltarPendiente(m.sql, "bb".repeat(32), T);
    expect(selladoraOcupadaEnLaBase(m.sql, S1, T)).toBe(true);
    soltarPendiente(m.sql, "aa".repeat(32), T);
    expect(selladoraOcupadaEnLaBase(m.sql, S1, T)).toBe(false);
    expect(selladorasTomadas(m.sql, T)).toBe(0);
  });

  it("asegurar las filas no pisa un pendiente que ya estaba", async () => {
    const m = await montar();
    anotarPendiente(m.sql, S1, "aa".repeat(32), TS + 60, T);
    asegurarSelladoras(m.sql, [S1, S2], T + 1);
    expect(selladoraOcupadaEnLaBase(m.sql, S1, T)).toBe(true);
  });

  it("si la base no se puede leer, cuenta como tomada", async () => {
    const s = new Selladora({ cuenta: S1, firmante: await firmanteDe(LLAVE.secret()), ocupadoEnLaBase: () => {
      throw new Error("base rota");
    } });
    expect(s.ocupado()).toBe(true);
    expect(s.tomar(T, async () => 1)).toBeNull();
  });

  it("firma con la llave del Worker, que no es la maestra de la cuenta", async () => {
    const m = await montar();
    const s = m.grupo.selladoras[0] as Selladora;
    const tx = new TransactionBuilder(new Account(S1, "1"), { fee: "100", networkPassphrase: "Test SDF Network ; September 2015" })
      .addOperation(Operation.bumpSequence({ bumpTo: "5" }))
      .setTimeout(0)
      .build();
    const firmada = await s.firmar(tx);
    expect(firmada.hash).toBe(Buffer.from(tx.hash()).toString("hex"));
    expect(LLAVE.verify(Buffer.from(tx.hash()), tx.signatures[0]?.signature as never)).toBe(true);
  });
});

describe("el grupo", () => {
  it("toma la primera libre; con las dos tomadas en la memoria, null en el acto y sin correr nada", async () => {
    const m = await montar();
    let soltar1!: () => void;
    let soltar2!: () => void;
    const usadas: string[] = [];
    const t1 = m.grupo.tomar(T, async (s, retener) => {
      usadas.push(s.cuenta);
      retener(new Promise<void>((r) => (soltar1 = r)));
      return 1;
    });
    const t2 = m.grupo.tomar(T, async (s, retener) => {
      usadas.push(s.cuenta);
      retener(new Promise<void>((r) => (soltar2 = r)));
      return 2;
    });
    expect(await t1).toBe(1);
    expect(await t2).toBe(2);
    expect(usadas).toEqual([S1, S2]);
    let corrio = false;
    expect(
      m.grupo.tomar(T, async () => {
        corrio = true;
        return 3;
      }),
    ).toBeNull();
    expect(corrio).toBe(false);
    expect(m.grupo.libres()).toBe(0);
    // Lo retenido termina: la primera queda libre.
    soltar1();
    await (m.grupo.selladoras[0] as Selladora).libre();
    expect(m.grupo.libres()).toBe(1);
    expect(await m.grupo.tomar(T, async (s) => s.cuenta)).toBe(S1);
    soltar2();
  });

  it("una selladora con un sello pendiente en la base no se toma, aunque la memoria esté vacía (el objeto se reinició)", async () => {
    const m = await montar();
    anotarPendiente(m.sql, S1, "aa".repeat(32), TS + 60, T);
    expect(await m.grupo.tomar(T, async (s) => s.cuenta)).toBe(S2);
    anotarPendiente(m.sql, S2, "cc".repeat(32), TS + 60, T);
    expect(m.grupo.tomar(T, async (s) => s.cuenta)).toBeNull();
    // Pasado el vencimiento más el margen, ya no puede entrar: libre.
    m.correr((60 + MARGEN_SELLADORA_S + 1) * 1000);
    expect(await m.grupo.tomar(T, async (s) => s.cuenta)).toBe(S1);
  });

  it("una lista vacía o con una cuenta repetida no arma el grupo", async () => {
    const firmante = await firmanteDe(LLAVE.secret());
    const sql = sqlDePrueba();
    expect(() => new GrupoDeSelladoras({ cuentas: [], firmante, sql, reloj: () => T })).toThrow("selladoras-cuentas");
    expect(() => new GrupoDeSelladoras({ cuentas: [S1, S1], firmante, sql, reloj: () => T })).toThrow("selladoras-cuentas");
  });
});

describe("los turnos de un sobre entre la ruta y la alarma", () => {
  const H = "ab".repeat(32);
  const tanda = () => new Promise((r) => setTimeout(r, 0));

  it("mientras la ruta decide, la alarma no reenvía ese sobre (los demás, sí); después, sí", async () => {
    const t = new TurnosDeSobres();
    let soltar = (): void => undefined;
    const decision = t.decidir(H, () => new Promise<string>((r) => (soltar = () => r("decidido"))));
    await tanda();
    const enviados: string[] = [];
    expect(await t.reenviar(H, () => true, async () => void enviados.push(H))).toBe(false);
    expect(await t.reenviar("cd".repeat(32), () => true, async () => void enviados.push("otro"))).toBe(true);
    soltar();
    expect(await decision).toBe("decidido");
    expect(await t.reenviar(H, () => true, async () => void enviados.push(H))).toBe(true);
    expect(enviados).toEqual(["otro", H]);
  });

  it("la ruta espera el reenvío que ya estaba en vuelo antes de decidir, aunque ese reenvío falle", async () => {
    for (const falla of [false, true]) {
      const t = new TurnosDeSobres();
      const orden: string[] = [];
      let soltar = (): void => undefined;
      const reenvio = t.reenviar(H, () => true, async () => {
        await new Promise<void>((r) => (soltar = r));
        orden.push("reenviado");
        if (falla) throw new Error("rpc-corte");
      });
      const decision = t.decidir(H, async () => {
        orden.push("decide");
        return 1;
      });
      await tanda();
      expect(orden).toEqual([]);
      soltar();
      expect(await decision).toBe(1);
      if (falla) await expect(reenvio).rejects.toThrow("rpc-corte");
      else expect(await reenvio).toBe(true);
      expect(orden, String(falla)).toEqual(["reenviado", "decide"]);
    }
  });

  it("si la fila releída justo antes de mandar ya no corresponde, no se manda nada; la relectura corre en el mismo tramo, después de los turnos", async () => {
    const t = new TurnosDeSobres();
    const orden: string[] = [];
    expect(await t.reenviar(H, () => (orden.push("relee"), false), async () => void orden.push("manda"))).toBe(false);
    expect(orden).toEqual(["relee"]);
    // Mientras la ruta decide no se llega ni a releer.
    let soltar = (): void => undefined;
    const decision = t.decidir(H, () => new Promise<void>((r) => (soltar = r)));
    await tanda();
    expect(await t.reenviar(H, () => (orden.push("relee"), true), async () => void orden.push("manda"))).toBe(false);
    expect(orden).toEqual(["relee"]);
    soltar();
    await decision;
    expect(await t.reenviar(H, () => (orden.push("relee"), true), async () => void orden.push("manda"))).toBe(true);
    expect(orden).toEqual(["relee", "relee", "manda"]);
  });

  it("dos reenvíos del mismo sobre a la vez: sale uno solo", async () => {
    const t = new TurnosDeSobres();
    let n = 0;
    let soltar = (): void => undefined;
    const primero = t.reenviar(H, () => true, async () => {
      n++;
      await new Promise<void>((r) => (soltar = r));
    });
    expect(await t.reenviar(H, () => true, async () => void n++)).toBe(false);
    soltar();
    expect(await primero).toBe(true);
    expect(n).toBe(1);
  });

  it("el grupo trae sus turnos, y un grupo nuevo (el objeto que se reinició) arranca sin ninguno", async () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    const firmante = await firmanteDe(Keypair.random().secret());
    const g = new GrupoDeSelladoras({ cuentas: [Keypair.random().publicKey()], firmante, sql, reloj: () => 1 });
    expect(g.turnos).toBeInstanceOf(TurnosDeSobres);
    let soltar = (): void => undefined;
    const decision = g.turnos.decidir(H, () => new Promise<void>((r) => (soltar = r)));
    await tanda();
    expect(await g.turnos.reenviar(H, () => true, async () => undefined)).toBe(false);
    const nuevo = new GrupoDeSelladoras({ cuentas: [Keypair.random().publicKey()], firmante, sql, reloj: () => 1 });
    expect(await nuevo.turnos.reenviar(H, () => true, async () => undefined)).toBe(true);
    soltar();
    await decision;
  });
});
