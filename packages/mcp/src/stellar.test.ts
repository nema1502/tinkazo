import { Keypair } from "@stellar/stellar-sdk";
import { expect, it } from "vitest";
import { redDeMentira } from "../../pruebas/red-de-mentira";
import { stellarOperation } from "./stellar";

it("lee el último bloque, una cuenta, una transacción y los avisos del contrato", async () => {
  const red = redDeMentira();
  const leer = (op: string, a?: unknown, b?: unknown): Promise<any> => stellarOperation(op, a, b, { fetch: red.fetch, clock: red.clock });
  expect(await leer("ledger")).toMatchObject({ ledger: expect.any(Number), protocol: 30, closedAt: expect.stringMatching(/Z$/) });

  const cuenta = Keypair.random().publicKey();
  expect(await leer("account", cuenta)).toEqual({ address: cuenta, exists: false });
  await red.fetch(`https://friendbot.example.org/?addr=${cuenta}`);
  expect(await leer("account", cuenta)).toMatchObject({ exists: true, balances: [{ asset: "XLM", balance: "10000.0000000" }] });
  expect(await leer("transaction", "a".repeat(64))).toMatchObject({ found: false });

  red.sellarAfuera({ listHash: "ab".repeat(32), count: 3, numWinners: 1, meta: "x" });
  const avisos = await leer("events", { limit: 5 });
  expect(avisos.events).toHaveLength(1);
  expect(avisos.events[0]).toMatchObject({ topics: ["sealed", "1"], value: { list_hash: "ab".repeat(32) } });

  // Vienen del más viejo al más nuevo: para llegar a los últimos se sigue el cursor hasta que no vuelve.
  for (let i = 0; i < 4; i++) red.sellarAfuera({ listHash: "ab".repeat(32), count: 3, numWinners: 1, meta: "x" });
  const vistos: string[] = [];
  let pagina = await leer("events", { limit: 2 });
  for (;;) {
    vistos.push(...pagina.events.map((e: { topics: string[] }) => e.topics[1]));
    if (!pagina.cursor) break;
    pagina = await leer("events", { limit: 2, cursor: pagina.cursor });
  }
  expect(vistos).toEqual(["1", "2", "3", "4", "5"]);
  expect((await leer("events", { limit: 5 })).cursor).toBe("5");

  // Con el máximo para atrás también está el que entró en el último bloque.
  await red.clock.sleep(12_000 * 5_000);
  red.sellarAfuera({ listHash: "ab".repeat(32), count: 3, numWinners: 1, meta: "x" });
  expect((await leer("events", { ledgers: 10_000 })).events.map((e: { topics: string[] }) => e.topics[1])).toEqual(["6"]);
  expect((await leer("events", { ledgers: 1 })).events).toHaveLength(1);

  await expect(leer("account", Keypair.random().secret())).rejects.toMatchObject({ code: "option-invalid" });
  await expect(leer("events", { contract: "x" })).rejects.toMatchObject({ code: "option-invalid" });
  await expect(leer("events", { url: "https://example.org" })).rejects.toMatchObject({ code: "option-unknown" });
  await expect(leer("ledger", { network: "https://example.org" })).rejects.toMatchObject({ code: "option-invalid" });
  // Solo se habla con los servidores de siempre.
  expect([...new Set(red.pedidos.map((p) => new URL(p.url).host))].sort()).toEqual(["friendbot.example.org", "horizon-testnet.stellar.org", "soroban-testnet.stellar.org"]);
});
