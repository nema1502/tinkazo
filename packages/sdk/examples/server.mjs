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
 * a failure picks up the draw that was already sealed. Several campaigns at once are fine: one Tinkazo sends its seals one by one. For
 * the same reason, do not sign with the same account from two servers. What is yours to add: who may call it, and keeping `draws` in your database,
 * so a restart does not forget them.
 */
import { createServer } from "node:http";
import { Tinkazo, TinkazoError, keySigner } from "tinkazo";

// With your own account every draw of yours can be told apart. Without the key, a throwaway one of the test network.
const port = Number(process.env.PORT ?? 8787);
const signer = process.env.STELLAR_SECRET ? keySigner(process.env.STELLAR_SECRET) : undefined;
const tinkazo = await Tinkazo.connect({ network: "testnet", ...(signer ? { signer } : {}) });

/** campaign => { ask, sent, shown }. `ask` holds the list and `sent` the seal on its way. Only `shown` leaves this server. */
const draws = new Map();

/** Seals the list, or picks up what was already sealed. While a seal may have gone in, it never sends another one. */
async function seal(draw) {
  if (draw.shown.receipt) return tinkazo.resume(draw.shown.receipt);
  if (draw.sent) {
    try {
      return await tinkazo.resume(draw.sent.transaction, { people: draw.ask.people });
    } catch (e) {
      const { status, knownSince } = e instanceof TinkazoError && e.code === "draw-not-found" ? e.details : {};
      if (status === "NOT_FOUND" && knownSince > draw.sent.at) {
        // After about a week the network forgets the transaction, not the draw: it is among the latest ones, sealed at that time.
        const sealed = (await tinkazo.earlier(draw.ask.people)).find((d) => Math.abs(d.sealedAt - draw.sent.at) < 600_000);
        // It may be older than those: sealing again could leave two, so this one is for you to look at.
        if (!sealed) throw e;
        return tinkazo.resume(sealed.id, { people: draw.ask.people });
      }
      // The network says it failed, or two minutes went by and it is not there: it did not go in, and it cannot any more.
      if (status !== "FAILED" && !(status === "NOT_FOUND" && Date.now() - draw.sent.at > 120_000)) throw e;
      draw.sent = undefined;
    }
  }
  return tinkazo.seal(draw.ask);
}

async function run(draw) {
  try {
    const sealed = await seal(draw);
    // Save sealed.receipt: with it, tinkazo.resume(sealed.receipt) finishes the draw after a restart.
    draw.shown = { status: "sealed", id: sealed.id, drawsAt: sealed.drawsAt, receipt: sealed.receipt };
    const { winners, receipt } = await sealed.draw();
    draw.shown = { ...draw.shown, status: "done", winners, receipt };
  } catch (e) {
    const known = e instanceof TinkazoError;
    if (known && e.details.transaction) draw.sent = { transaction: e.details.transaction, at: Date.now() };
    draw.shown = { ...draw.shown, status: "failed", error: known ? { code: e.code, message: e.message, fix: e.fix } : { code: "unexpected" } };
  }
}

function start(campaign, { what, people, winners }) {
  const before = draws.get(campaign);
  if (before && before.shown.status !== "failed") return before.shown;
  // After a failure, the list that counts is the first one that may have been sealed, not the one that comes now.
  const sealed = before?.shown.receipt || before?.sent;
  const draw = sealed ? before : { ask: { what, people, winners } };
  const { error, ...rest } = draw.shown ?? {};
  draw.shown = { ...rest, status: "sealing" };
  draws.set(campaign, draw);
  void run(draw);
  return draw.shown;
}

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
