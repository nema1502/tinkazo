/**
 * Los ejemplos, como los usa quien instala el paquete: compilados contra los tipos que viajan con él y, el de una app que ya existe, corrido
 * contra lo armado, no contra el código. La red es la de mentira de las pruebas.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const at = (...p) => join(fileURLToPath(new URL(".", import.meta.url)), "sdk", ...p);

/** La otra biblioteca que usa el ejemplo, donde la dejaría instalar el paquete. */
function withStellar(folder, from) {
  mkdirSync(join(folder, "node_modules", "@stellar"), { recursive: true });
  symlinkSync(resolve(from.resolve("@stellar/stellar-sdk"), "..", "..", ".."), join(folder, "node_modules", "@stellar", "stellar-sdk"), "junction");
}

/** Todos los ejemplos en TypeScript y los de offline.md, en los dos idiomas, con los tipos que viajan con el paquete. */
export function checkTypes() {
  const from = createRequire(at("package.json"));
  const folder = mkdtempSync(join(tmpdir(), "tinkazo-tipos-"));
  try {
    withStellar(folder, from);
    const files = readdirSync(at("examples")).filter((f) => f.endsWith(".ts"));
    for (const f of files) cpSync(at("examples", f), join(folder, f));
    // El de los veinte códigos es un archivo de JavaScript con sus tipos escritos, y otro en TypeScript que lo usa.
    for (const f of ["app.ts", "campaign.js"]) cpSync(at("examples", "community", f), join(folder, "community", f));
    files.push("community/app.ts");
    for (const doc of ["offline.md", "offline.es.md"]) {
      const [, code] = readFileSync(at(doc), "utf8").replaceAll("\r\n", "\n").split(/^```(?:js)?$/m);
      assert.match(code ?? "", /reviewDraw\(/, `${doc} no trae su ejemplo`);
      files.push(`${doc}.ts`);
      writeFileSync(join(folder, `${doc}.ts`), code);
    }
    const dist = at("dist").replace(/\\/g, "/");
    const paths = { tinkazo: [`${dist}/index.d.ts`], "tinkazo/offline": [`${dist}/offline.d.ts`] };
    writeFileSync(
      join(folder, "tsconfig.json"),
      JSON.stringify({ compilerOptions: { target: "es2022", module: "esnext", moduleResolution: "bundler", strict: true, exactOptionalPropertyTypes: true, allowJs: true, checkJs: true, noEmit: true, skipLibCheck: true, types: [], lib: ["es2022", "dom"], paths }, files }),
    );
    execFileSync(process.execPath, [join(dirname(from.resolve("typescript/package.json")), "bin", "tsc"), "-p", folder], { stdio: "inherit" });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** `built` es lo armado, `net` una red de mentira recién hecha y `contract` el contrato de esa red. */
export async function checkExample(built, net, contract) {
  const from = createRequire(at("package.json"));
  const { Contract, FeeBumpTransaction, Keypair, Operation, TransactionBuilder } = await import(pathToFileURL(from.resolve("@stellar/stellar-sdk")).href);
  const folder = mkdtempSync(join(tmpdir(), "tinkazo-app-"));
  try {
    withStellar(folder, from);
    cpSync(at("examples", "your-app.ts"), join(folder, "your-app.ts"));

    const pack = join(folder, "node_modules", "tinkazo");
    mkdirSync(pack, { recursive: true });
    writeFileSync(join(pack, "package.json"), '{"name":"tinkazo","type":"module","main":"index.js"}');
    writeFileSync(join(pack, "index.js"), "export const { TINKAZO_CONTRACT, Tinkazo, keySigner } = globalThis.__built;\n");
    const wires = { clock: net.clock };
    const withNet = (name) => (...a) => built.Tinkazo[name](...a.slice(0, name === "connect" ? 0 : 1), { ...a[name === "connect" ? 0 : 1], fetch: net.fetch }, wires);
    globalThis.__built = { TINKAZO_CONTRACT: built.TINKAZO_CONTRACT, keySigner: built.keySigner, Tinkazo: { connect: withNet("connect"), finish: withNet("finish"), verify: withNet("verify") } };
    const { drawOnServer, finishOnServer, paidByServer, payFee, sealInBrowser, takeOnServer, toPeople, walletSigner } = await import(pathToFileURL(join(folder, "your-app.ts")).href);

    const [organizer, sponsor, server] = [Keypair.random(), Keypair.random(), Keypair.random()];
    net.cuentaSinSaldo(organizer.publicKey());
    for (const k of [sponsor, server]) await net.fetch(`https://friendbot.example.org/?addr=${k.publicKey()}`);
    const rows = ["user_x,1", "aB3xK9", "ab3xk9", "ana@example.org", "88812"].map((id, i) => ({ id, name: `Person ${i}`, done: i * 7 }));
    // Quien se pone un nombre que no se ve no puede frenar el sorteo de todos.
    const unseen = ["\u3164", "\u200b", "\u2800", " \t", "\ufe0f"].map((name, i) => ({ id: `unseen-${i}`, name, done: 1 }));
    const people = toPeople([...rows, ...unseen]);
    assert.deepEqual(people.map((p) => p.entries), [7, 10, 10, 10, 1, 1, 1, 1, 1]);
    assert.deepEqual(people.filter((p) => "name" in p).map((p) => p.name), ["Person 1", "Person 2", "Person 3", "Person 4"]);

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
      saidNo: () => false,
    });
    const what = "Una polera";
    // Los papeles quedan guardados antes de mandar nada: con la página cerrada a la mitad, con ellos se encuentra el sello.
    const kept = [];
    const shown = [];
    const inPage = await globalThis.__built.Tinkazo.connect({ signer: wallet });
    const sent = JSON.parse(JSON.stringify(await sealInBrowser(inPage, what, people, (t) => void kept.push(net.entraron().length, JSON.stringify(t)), (text) => void shown.push(text))));
    assert.match(shown[0], /^Checking that the list was sealed\. \d+ seconds/);
    assert.deepEqual(kept, [0, JSON.stringify(sent.tickets)]);
    const [found] = await inPage.earlier(JSON.parse(kept[1]));
    assert.equal((await inPage.resume(found.id, { tickets: JSON.parse(kept[1]) })).what, what);
    const take = (given, agreed, now = net.clock.now()) => takeOnServer(given, agreed, server.secret(), now);
    await take(sent, { what, people });
    // Lo mismo si la lista que se acordó no pasó por toPeople.
    await take(sent, { what, people: people.map((p) => ({ ...p, name: p.name ?? unseen.find((u) => u.id === p.id).name })) });
    // El texto se sella con sus espacios en orden: el de la campaña puede tener uno de más.
    await take(sent, { what: " Una  polera\n", people });
    await assert.rejects(take(sent, { what: "Otra cosa", people }), /not the draw/);
    await assert.rejects(take(sent, { what, people: people.slice(1) }), /not the people/);
    await assert.rejects(take(sent, { what, people }, net.clock.now() + 3_600_000), /too late/);
    const { drawsAt } = await (await globalThis.__built.Tinkazo.connect()).resume(sent.receipt, { tickets: sent.tickets });
    await take(sent, { what, people }, drawsAt.getTime() - 15_000);
    await assert.rejects(take(sent, { what, people }, drawsAt.getTime() - 14_000), /too late/);
    // Uno que sale dentro de mucho: el contrato deja esperar hasta un mes, y este paquete nunca.
    await take(sent, { what, people }, drawsAt.getTime() - 5 * 60_000);
    await assert.rejects(take(sent, { what, people }, drawsAt.getTime() - 5 * 60_000 - 1), /too far ahead/);
    // Un comprobante con la transacción de otro sorteo, o sin ninguna: el que saldría de ahí se comprobaría como falso, o dejaría de poder comprobarse.
    const { decodeProof, encodeFragment } = net.proof;
    const [page, fragment] = sent.receipt.split("#");
    const { stx, ...bare } = await decodeProof(fragment);
    const foreign = await (await globalThis.__built.Tinkazo.connect()).seal({ what, people, winners: 1 });
    for (const more of [{ stx: foreign.transaction }, { stx: "ab".repeat(32) }, {}]) await assert.rejects(take({ ...sent, receipt: `${page}#${await encodeFragment({ ...bare, ...more })}` }, { what, people }), /how it was sealed/);
    // El número del sorteo y su transacción también se leen, pero con ellos no se lo puede terminar.
    for (const receipt of [found.id, stx]) await assert.rejects(take({ ...sent, receipt }, { what, people }), /Send the receipt/);
    // Un no de la persona, como lo diga su billetera, se sabe en el momento. Una falla no: ahí pudo haberse mandado.
    const closed = new Error("Closed by modal");
    for (const [no, more] of [[true, /Nothing was sealed/], [false, /may have gone in|Nothing was sealed/]]) {
      const says = walletSigner({ address: () => sponsor.publicKey(), sign: () => Promise.reject(closed), saidNo: (e) => no && e === closed });
      const from = net.clock.now();
      await assert.rejects((await globalThis.__built.Tinkazo.connect({ signer: says })).seal({ what, people, winners: 1 }), (e) => e.code === "signer-failed" && more.test(e.fix));
      assert.equal(net.clock.now() - from < 5_000, no);
    }
    await take({ ...sent, receipt: `${page}#${await encodeFragment({ ...bare, stx })}` }, { what, people });
    // El código sale del id, así que el nombre de un papel puede decir cualquier cosa.
    await assert.rejects(take({ ...sent, tickets: sent.tickets.map((t, i) => (i ? t : { ...t, name: "Otra persona" })) }, { what, people }), /not the people/);
    // Un navegador que hace trampa, con el paquete cambiado: la misma persona con dos códigos, o más premios de los que se acordaron.
    const cheat = await globalThis.__built.Tinkazo.connect();
    const other = await cheat.seal({ what, people, winners: 1, codes: true });
    const twice = [...sent.tickets, other.tickets.find((t) => t.id === people[0].id)];
    const sealCodes = (tickets, winners) => cheat.seal({ what, people: tickets.map((t) => ({ name: t.code, entries: t.entries })), winners, sameCanWinTwice: true });
    await assert.rejects(take({ receipt: (await sealCodes(twice, 1)).receipt, tickets: twice }, { what, people }), /not the people/);
    await assert.rejects(take({ receipt: (await sealCodes(sent.tickets, 2)).receipt, tickets: sent.tickets }, { what, people }), /not the draw/);
    const before = net.entraron().length;
    const result = await finishOnServer(sent, server.secret());
    assert.ok(people.some((p) => p.id === result.winners[0].id && (p.name ?? p.id) === result.winners[0].name));
    const steps = net.entraron().map((e) => [e.metodo, e.de, e.paga]);
    assert.deepEqual([steps[0], ...steps.slice(before)], [
      ["seal", organizer.publicKey(), sponsor.publicKey()],
      ["draw", server.publicKey(), server.publicKey()],
    ]);

    const saved = [];
    const again = await drawOnServer("Otra polera", people, { organizer: organizer.secret(), feePayer: sponsor.secret() }, async (t) => void saved.push(...t));
    assert.equal(saved.length, people.length);
    assert.equal((await globalThis.__built.Tinkazo.verify(again.receipt)).status, "valid");

    // La comisión la paga el servidor de la app, que mira lo que firma: cualquiera le puede mandar cualquier cosa.
    assert.equal(built.TINKAZO_CONTRACT, contract);
    const allowed = { organizers: new Set([organizer.publicKey()]) };
    let asked = "";
    const feePayer = paidByServer(sponsor.publicKey(), (xdr) => payFee((asked = xdr), sponsor.secret(), allowed));
    const paid = await (await globalThis.__built.Tinkazo.connect({ signer: built.keySigner(organizer.secret()), feePayer })).seal({ what: "Una gorra", people, winners: 1 });
    assert.deepEqual(net.entraron().at(-1), { hash: paid.transaction, de: organizer.publicKey(), paga: sponsor.publicKey(), metodo: "seal" });
    // Sin saldo para la cuenta que graba, el resultado lo firma quien organiza, y también se lo paga el servidor.
    net.antes = (p) => (new URL(p.url).host === "friendbot.example.org" ? 429 : undefined);
    const dry = await (await globalThis.__built.Tinkazo.connect({ signer: built.keySigner(organizer.secret()), feePayer, automaticSigner: true })).seal({ what: "Un termo", people, winners: 1 });
    const seal = asked;
    const told = await dry.draw();
    assert.equal(told.recorded, false);
    const recorded = await dry.record();
    assert.deepEqual([recorded.recorded, recorded.winners], [true, told.winners]);
    assert.deepEqual(net.entraron().at(-1), { hash: recorded.transaction, de: organizer.publicKey(), paga: sponsor.publicKey(), metodo: "draw" });
    net.antes = () => undefined;
    asked = seal;
    const inner = TransactionBuilder.fromXDR(asked, passphrase).innerTransaction;
    const bump = (payer, fee, tx) => TransactionBuilder.buildFeeBumpTransaction(payer, fee, tx, passphrase).toXDR();
    const changed = (change) => {
      const builder = TransactionBuilder.cloneFrom(inner, { networkPassphrase: passphrase });
      change(builder);
      const tx = builder.build();
      tx.sign(organizer);
      return bump(sponsor.publicKey(), "10000", tx);
    };
    const pay = (xdr, more = {}) => payFee(xdr, sponsor.secret(), { ...allowed, ...more });
    await pay(asked);
    await assert.rejects(pay(inner.toXDR()), /not a fee/);
    await assert.rejects(pay(bump(server.publicKey(), "10000", inner)), /not a fee/);
    await assert.rejects(pay(bump(sponsor.publicKey(), "50000000", inner)), /not a fee/);
    await assert.rejects(pay(changed((b) => b.clearOperations().addOperation(Operation.bumpSequence({ bumpTo: "1" })))), /not a seal/);
    await assert.rejects(pay(changed((b) => b.clearOperations().addOperation(new Contract(contract).call("cancel")))), /not a seal/);
    await assert.rejects(pay(changed((b) => b.clearOperations().addOperation(new Contract("CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW").call("seal")))), /not a seal/);
    await assert.rejects(pay(asked, { organizers: new Set([server.publicKey()]) }), /not one of yours/);
  } finally {
    delete globalThis.__built;
    rmSync(folder, { recursive: true, force: true });
  }
}
