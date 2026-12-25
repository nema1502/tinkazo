/**
 * El ejemplo para una app que ya existe, como lo usa quien instala el paquete: compilado contra los tipos que viajan con él y corrido
 * contra lo armado, no contra el código. La red es la de mentira de las pruebas.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const at = (...p) => join(fileURLToPath(new URL(".", import.meta.url)), "sdk", ...p);

/** `built` es lo armado y `net` una red de mentira recién hecha. */
export async function checkExample(built, net) {
  const from = createRequire(at("package.json"));
  const { FeeBumpTransaction, Keypair, TransactionBuilder } = await import(pathToFileURL(from.resolve("@stellar/stellar-sdk")).href);
  const folder = mkdtempSync(join(tmpdir(), "tinkazo-app-"));
  try {
    const dist = at("dist").replace(/\\/g, "/");
    cpSync(at("examples", "your-app.ts"), join(folder, "your-app.ts"));
    writeFileSync(
      join(folder, "tsconfig.json"),
      JSON.stringify({ compilerOptions: { target: "es2022", module: "esnext", moduleResolution: "bundler", strict: true, exactOptionalPropertyTypes: true, noEmit: true, types: [], lib: ["es2022", "dom"], paths: { tinkazo: [`${dist}/index.d.ts`] } }, files: ["your-app.ts"] }),
    );
    execFileSync(process.execPath, [join(dirname(from.resolve("typescript/package.json")), "bin", "tsc"), "-p", folder], { stdio: "inherit" });

    const pack = join(folder, "node_modules", "tinkazo");
    mkdirSync(pack, { recursive: true });
    writeFileSync(join(pack, "package.json"), '{"name":"tinkazo","type":"module","main":"index.js"}');
    writeFileSync(join(pack, "index.js"), "export const { Tinkazo, keySigner } = globalThis.__built;\n");
    const wires = { clock: net.clock };
    const withNet = (name) => (...a) => built.Tinkazo[name](...a.slice(0, name === "connect" ? 0 : 1), { ...a[name === "connect" ? 0 : 1], fetch: net.fetch }, wires);
    globalThis.__built = { keySigner: built.keySigner, Tinkazo: { connect: withNet("connect"), finish: withNet("finish"), verify: withNet("verify") } };
    const { drawOnServer, finishOnServer, sealInBrowser, takeOnServer, toPeople, walletSigner } = await import(pathToFileURL(join(folder, "your-app.ts")).href);

    const [organizer, sponsor, server] = [Keypair.random(), Keypair.random(), Keypair.random()];
    net.cuentaSinSaldo(organizer.publicKey());
    for (const k of [sponsor, server]) await net.fetch(`https://friendbot.example.org/?addr=${k.publicKey()}`);
    const rows = ["user_x,1", "aB3xK9", "ab3xk9", "ana@example.org", "88812"].map((id, i) => ({ id, name: `Person ${i}`, done: i * 7 }));
    const people = toPeople(rows);
    assert.deepEqual(people.map((p) => p.entries), [7, 10, 10, 10]);

    // Una billetera que patrocina: firma la persona y otra cuenta envuelve la transacción y paga.
    const passphrase = "Test SDF Network ; September 2015";
    const wallet = walletSigner({
      address: () => organizer.publicKey(),
      sign: async (xdr) => {
        const tx = TransactionBuilder.fromXDR(xdr, passphrase);
        tx.sign(organizer);
        const outer = TransactionBuilder.buildFeeBumpTransaction(sponsor, "10000", tx, passphrase);
        outer.sign(sponsor);
        assert.ok(outer instanceof FeeBumpTransaction);
        return outer.toXDR();
      },
    });
    const what = "Una polera";
    const sent = JSON.parse(JSON.stringify(await sealInBrowser(await globalThis.__built.Tinkazo.connect({ signer: wallet }), what, people)));
    const take = (given, agreed, now = net.clock.now()) => takeOnServer(given, agreed, server.secret(), now);
    await take(sent, { what, people });
    await assert.rejects(take(sent, { what: "Otra cosa", people }), /not the draw/);
    await assert.rejects(take(sent, { what, people: people.slice(1) }), /not the people/);
    await assert.rejects(take(sent, { what, people }, net.clock.now() + 3_600_000), /too late/);
    // Un navegador que hace trampa, con el paquete cambiado: la misma persona con dos códigos, o más premios de los que se acordaron.
    const cheat = await globalThis.__built.Tinkazo.connect();
    const other = await cheat.seal({ what, people, winners: 1, codes: true });
    const twice = [...sent.tickets, other.tickets.find((t) => t.id === people[0].id)];
    const sealCodes = (tickets, winners) => cheat.seal({ what, people: tickets.map((t) => ({ name: t.code, entries: t.entries })), winners, sameCanWinTwice: true });
    await assert.rejects(take({ receipt: (await sealCodes(twice, 1)).receipt, tickets: twice }, { what, people }), /not the people/);
    await assert.rejects(take({ receipt: (await sealCodes(sent.tickets, 2)).receipt, tickets: sent.tickets }, { what, people }), /not the draw/);
    const before = net.entraron().length;
    const result = await finishOnServer(sent, server.secret());
    assert.ok(people.some((p) => p.id === result.winners[0].id && p.name === result.winners[0].name));
    const steps = net.entraron().map((e) => [e.metodo, e.de, e.paga]);
    assert.deepEqual([steps[0], ...steps.slice(before)], [
      ["seal", organizer.publicKey(), sponsor.publicKey()],
      ["draw", server.publicKey(), server.publicKey()],
    ]);

    const saved = [];
    const again = await drawOnServer("Otra polera", people, { organizer: organizer.secret(), feePayer: sponsor.secret() }, async (t) => void saved.push(...t));
    assert.equal(saved.length, people.length);
    assert.equal((await globalThis.__built.Tinkazo.verify(again.receipt)).status, "valid");
  } finally {
    delete globalThis.__built;
    rmSync(folder, { recursive: true, force: true });
  }
}
