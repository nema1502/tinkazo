/**
 * A draw inside your own service. Your app says who is in, and gets back who won and a receipt to show.
 *
 *   node server.mjs
 *
 * To try it, in another terminal. It is the same on Windows, Mac and Linux:
 *
 *   node -e "fetch('http://127.0.0.1:8787/draws', { method: 'POST', body: JSON.stringify({ campaign: 'december', what: '2 vouchers', people: ['Ana', 'Beto', 'Nora', 'Hugo'], winners: 2 }) }).then((r) => r.text()).then(console.log)"
 *
 * Then open http://127.0.0.1:8787/draws/december in a browser. In about a minute it says who won.
 *
 * What it takes care of: one draw per campaign, however many times it is asked for and whatever fails in between. Asking again after
 * a failure picks up the draw that was already sealed. Several campaigns at once are fine: their lists are sealed one by one. For
 * the same reason, do not sign with the same account from two servers. It seals names or ids: with codes you would also have to keep
 * `sealed.tickets`, so it says no to `codes`. What is yours to add: who may call it, and load() and save(), with
 * your database. With them, a draw that a restart cut short goes on by itself. Without them, a restart forgets every draw.
 *
 * "unrecorded" means the winners are known and cannot change, and the network does not have the result yet, for example because your account
 * ran out of balance. `notRecorded` says why. Fix it and ask again, or restart: it records that same result.
 */
import { createServer } from "node:http";
import { Tinkazo, TinkazoError, keySigner } from "tinkazo";

// With your own account every draw of yours can be told apart. Without the key, a throwaway one of the test network.
const port = Number(process.env.PORT ?? 8787);
const signer = process.env.STELLAR_SECRET ? keySigner(process.env.STELLAR_SECRET) : undefined;
const tinkazo = await Tinkazo.connect({ network: "testnet", ...(signer ? { signer } : {}) });
if (tinkazo.lowBalance) console.warn(`${tinkazo.address} has little balance left. Give it some before the next draw.`);

/** Every draw that was saved: [[campaign, draw], ...]. A draw is plain data that fits in JSON, and it has the list inside. */
async function load() {
  return [];
}
/** Keeps a draw, over the one with the same campaign. It has to be on disk when this ends: right after, the list may be sealed. */
async function save(campaign, draw) {}

/**
 * campaign => { ask, sealing, sent, shown }. `ask` holds the list, `sealing` is a seal on its way and `sent` is one that may have gone in:
 * { at, by, after }, with the account and the number of the last draw of that list there was before. Only `shown` leaves this server.
 */
const draws = new Map(await load());

/** Seals go one at a time, until it is known how each one ended. So a restart leaves one on its way at most. */
let turn = Promise.resolve();
function inTurn(work) {
  const mine = turn.then(work);
  turn = mine.catch(() => {});
  return mine;
}

/** The draws of this same list, in any order, that were for the same thing. The latest one comes first. */
async function sealedLike({ people, repeated, what, order }) {
  const said = String(what).normalize("NFC").replace(/\s+/g, " ").trim();
  // An order is sealed with a word before the text: "Turns: ...".
  return (await tinkazo.earlier(people, { repeated })).filter((d) => d.what === said || (order === true && d.what.endsWith(`: ${said}`)));
}

/** The draw of a seal nobody knows the end of: from the same account, after the ones there were, and not the one of another campaign. */
async function findSealed(draw, { by, after }) {
  const found = await sealedLike(draw.ask);
  const others = [...draws.values()].filter((other) => other !== draw);
  const mine = found.filter((d) => d.organizer === by && Number(d.id) > after && !others.some((other) => other.shown.id === d.id)).at(-1);
  if (!mine) return undefined;
  // If it could also be the one of another campaign with the same list, it does not guess.
  for (const { ask, shown, sealing, sent } of others) {
    const seal = sealing ?? sent;
    if (!seal || shown.id || seal.by !== by || Number(mine.id) <= seal.after) continue;
    if ((await sealedLike(ask)).some((d) => d.id === mine.id)) {
      throw new TinkazoError("seal-unconfirmed", "Another campaign with the same list does not know either if it was sealed.", "Ask for that one again, and then for this one.");
    }
  }
  return mine;
}

/** Seals the list. What is needed to find it again is saved before it is sent. */
function sealNow(campaign, draw) {
  return inTurn(async () => {
    const { people, repeated } = draw.ask;
    const [before] = await tinkazo.earlier(people, { repeated });
    const seal = { at: Date.now(), by: tinkazo.address, after: Number(before?.id ?? 0) };
    try {
      draw.sealing = seal;
      await save(campaign, draw);
      const sealed = await tinkazo.seal(draw.ask);
      draw.shown = sealedView(sealed);
      return sealed;
    } catch (e) {
      if (e instanceof TinkazoError && e.details.transaction) draw.sent = { ...seal, transaction: e.details.transaction, at: Date.now() };
      throw e;
    } finally {
      // From here on the answer is known: the receipt, the transaction, or that nothing was sealed.
      draw.sealing = undefined;
      await save(campaign, draw).catch(console.error);
    }
  });
}

/** With the receipt and the same people, tinkazo.resume() finishes the draw after a restart. */
const sealedView = ({ id, drawsAt, receipt }) => ({ status: "sealed", id, drawsAt, receipt });

/** Seals the list, or picks up what was already sealed. While a seal may have gone in, it never sends another one. */
async function seal(campaign, draw) {
  const { people, repeated } = draw.ask;
  // Always with the people too: the receipt alone does not say who each id is.
  if (draw.shown.receipt) return tinkazo.resume(draw.shown.receipt, { people, repeated });
  if (draw.sent) {
    try {
      return await tinkazo.resume(draw.sent.transaction, { people, repeated });
    } catch (e) {
      const { status, knownSince } = e instanceof TinkazoError && e.code === "draw-not-found" ? e.details : {};
      if (status === "NOT_FOUND" && knownSince > draw.sent.at) {
        // After about a week the network forgets the transaction, not the draw: it may be among the latest ones.
        const sealed = await findSealed(draw, draw.sent);
        // It may be older than those: sealing again could leave two, so this one is for you to look at.
        if (!sealed) throw e;
        return tinkazo.resume(sealed.id, { people, repeated });
      }
      // The network says it failed, or two minutes went by and it is not there: it did not go in, and it cannot any more.
      if (status !== "FAILED" && !(status === "NOT_FOUND" && Date.now() - draw.sent.at > 120_000)) throw e;
      draw.sent = undefined;
    }
  }
  if (draw.sealing) {
    // The server stopped right there, so nobody knows if the list was sealed. In three minutes it went in, or it cannot any more.
    const left = draw.sealing.at + 180_000 - Date.now();
    let sealed = await findSealed(draw, draw.sealing);
    if (!sealed && left > 0) {
      await new Promise((resolve) => setTimeout(resolve, left));
      sealed = await findSealed(draw, draw.sealing);
    }
    if (sealed) return tinkazo.resume(sealed.id, { people, repeated });
    // Only the latest draws can be looked at, so after a while not finding it proves nothing. This one is for you to look at.
    if (left < -3_600_000) throw new TinkazoError("seal-unconfirmed", "The server stopped while it was sealing, too long ago to know if the list was sealed.", "Look for the draw before you ask for it as another campaign.");
  }
  // Nothing went in. It may wait its turn for a while: a restart in between does not forget that it was asked for.
  draw.sealing = undefined;
  await save(campaign, draw);
  return sealNow(campaign, draw);
}

async function run(campaign, draw) {
  try {
    const sealed = await seal(campaign, draw);
    // Winners that were already shown stay there while the result is recorded.
    draw.shown = { ...draw.shown, ...sealedView(sealed) };
    await save(campaign, draw);
    const { winners, alternates, receipt, recorded, notRecorded } = await sealed.draw();
    draw.shown = { ...draw.shown, status: recorded ? "done" : "unrecorded", winners, alternates, receipt, ...(notRecorded ? { notRecorded } : {}) };
  } catch (e) {
    const known = e instanceof TinkazoError;
    draw.shown = { ...draw.shown, status: "failed", error: known ? { code: e.code, message: e.message, fix: e.fix } : { code: "unexpected" } };
  }
  await save(campaign, draw).catch(console.error);
}

function start(campaign, ask) {
  const before = draws.get(campaign);
  if (before && !["failed", "unrecorded"].includes(before.shown.status)) return before.shown;
  // After a failure, the list that counts is the first one that may have been sealed, not the one that comes now.
  const sealed = before?.shown.receipt || before?.sent || before?.sealing;
  // Everything that was asked for goes to seal(), which says no to what it does not know instead of sealing with another rule.
  const draw = sealed ? before : { ask };
  const { error, notRecorded, ...rest } = draw.shown ?? {};
  draw.shown = { ...rest, status: "sealing" };
  draws.set(campaign, draw);
  void run(campaign, draw);
  return draw.shown;
}

// What a restart cut short goes on from where it was.
for (const [campaign, draw] of draws) if (!["done", "failed"].includes(draw.shown.status)) void run(campaign, draw);

async function body(request) {
  let text = "";
  for await (const piece of request) {
    text += piece;
    if (text.length > 1_000_000) throw new Error("too big");
  }
  return JSON.parse(text);
}

createServer(async (request, response) => {
  const reply = (status, value) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
  const { pathname } = new URL(request.url, "http://localhost");
  try {
    if (request.method === "POST" && pathname === "/draws") {
      const { campaign, ...ask } = await body(request);
      if (typeof campaign !== "string" || !campaign) return reply(400, { error: "campaign is missing" });
      if (ask.codes) return reply(400, { error: "this server does not keep tickets, so it cannot seal with codes" });
      const draw = start(campaign, ask);
      return reply(draw.status === "sealing" ? 202 : 200, draw);
    }
    if (request.method === "GET" && pathname.startsWith("/draws/")) {
      const draw = draws.get(decodeURIComponent(pathname.slice("/draws/".length)));
      return draw ? reply(200, draw.shown) : reply(404, { error: "there is no such draw" });
    }
    reply(404, { error: "not found" });
  } catch {
    reply(400, { error: "the request could not be read" });
  }
}).listen(port, "127.0.0.1", () => console.log(`Listening on http://127.0.0.1:${port}`));
