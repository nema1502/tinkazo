/** @typedef {import("tinkazo").Ticket} Ticket */
/**
 * What to keep until the end. `at` is when the seal was tried, `transaction` is there if it was sent and nobody knows yet if it went in, and
 * `lost` if too much time went by to know it.
 * @typedef {{ tickets: readonly Ticket[], at?: number, transaction?: string, lost?: true, receipt?: string, result?: string }} Saved
 */

const places = { winners: 2, alternates: 1 };
const draw = {
  what: "Community day",
  people: Array.from({ length: 20 }, (_, i) => ({ id: "guest-" + (i + 1) })),
  codes: true,
  ...places,
};

/** @param {typeof import("tinkazo/offline")} offline */
export function campaign(offline) {
  const review = offline.reviewDraw(draw);
  if (!review.ok || !review.entries) throw new Error("Check the list and places.");
  const game = offline.recommendGames({ entries: review.entries, ...places }).find(g => g.id === "race");
  if (!game || game.status === "incompatible") throw new Error("Choose another game.");
  return game;
}

/** After this long, a seal went in or it cannot any more. */
const SETTLED = 3 * 60_000;
/** earlier() only looks at the latest draws, so after this long not finding one proves nothing. */
const AMONG_THE_LATEST = 15 * 60_000;
/** The test network is erased from time to time, and its draws with it. Before this long, not finding a sealed draw is only a slow network. */
const ERASED = 24 * 60 * 60_000;

const lost = () => Object.assign(new Error("Too much time went by to know if the list was sealed. Set this record aside and look for that draw before starting another."), { lost: true });

/**
 * The draw that was being sealed when the page closed or the network went down. If it cannot have gone in any more, it forgets the tickets
 * and says so: the next try starts over.
 * @param {import("tinkazo").Tinkazo} client
 * @param {Saved} saved
 * @param {(state: Saved | undefined) => void | Promise<void>} save
 */
async function pickUp(client, { tickets, transaction, at = 0 }, save) {
  let failed = false;
  let remembered = false;
  if (transaction) {
    const sealed = await client.resume(transaction, { tickets }).catch(e => {
      const { status, knownSince } = e?.code === "draw-not-found" ? e.details : {};
      if (status !== "FAILED" && status !== "NOT_FOUND") throw e;
      failed = status === "FAILED";
      // The network forgets a transaction after about a week. Until then, not having it means it never went in.
      remembered = knownSince <= at;
    });
    if (sealed) return sealed;
  }
  if (!failed) {
    // Each draw has its own codes, so these tickets can only find their own.
    const matches = await client.earlier(tickets);
    if (matches.length > 1) throw new Error("Check the previous seal. Do not start another draw.");
    if (matches[0]) return client.resume(matches[0].id, { tickets });
    const waited = Date.now() - at;
    if (waited <= SETTLED) throw new Error("It is not known yet if the list was sealed. Try again in three minutes.");
    if (!remembered && waited > AMONG_THE_LATEST) {
      // The tickets stay: they are the only way to look for that draw.
      await save({ tickets, at, ...(transaction && { transaction }), lost: true });
      throw lost();
    }
  }
  await save(undefined);
  throw new Error("Nothing was sealed. Start again.");
}

/**
 * One campaign per store. Run campaign() before enabling the start button.
 * @param {() => Promise<import("tinkazo").Tinkazo>} connect
 * @param {(receipt: string) => Promise<import("tinkazo").Verification>} verify
 * @param {Saved | undefined} saved
 * @param {(state: Saved | undefined) => void | Promise<void>} save  With undefined, forget what was saved: nothing was sealed, or the test network was erased.
 */
export async function play(connect, verify, saved, save) {
  if (saved !== undefined && (!saved || saved.tickets?.length !== draw.people.length)) {
    throw new Error("Check the saved tickets before continuing.");
  }
  // It never starts another draw on its own: whoever keeps the record sets it aside first.
  if (saved?.lost) throw lost();
  let receipt = saved?.result;
  if (!receipt) {
    const client = await connect();
    let sealed;
    /** @type {Saved} */
    let kept;
    if (!saved) {
      /** @type {readonly Ticket[]} */
      let tickets = [];
      const at = Date.now();
      sealed = await client.seal({
        ...draw,
        // Before it is sent: if the page closes now, these tickets find the draw.
        onTickets: made => save({ tickets: tickets = made, at }),
      }).catch(async e => {
        // Without a transaction nothing was sent, so there is no draw to look for with these tickets.
        const transaction = e?.details?.transaction;
        await save(transaction ? { tickets, at: Date.now(), transaction } : undefined);
        throw e;
      });
      if (!sealed.tickets) throw new Error("Missing tickets.");
      kept = { tickets: sealed.tickets, at, receipt: sealed.receipt };
      await save(kept);
    } else if (saved.receipt) {
      const { tickets, at = 0 } = saved;
      sealed = await client.resume(saved.receipt, { tickets }).catch(async e => {
        if (e?.code !== "draw-not-found" || Date.now() - at <= ERASED) throw e;
        await save(undefined);
        throw Object.assign(new Error("The test network was erased, and that draw with it. Start again."), { erased: true });
      });
      kept = saved;
    } else {
      sealed = await pickUp(client, saved, save);
      // From here on the receipt is enough, however long the next cut lasts.
      kept = { tickets: saved.tickets, at: saved.at ?? Date.now(), receipt: sealed.receipt };
      await save(kept);
    }
    const result = await sealed.draw();
    if (!result.recorded) throw new Error("Result not recorded yet. Resume to retry.");
    receipt = result.receipt;
    saved = { ...kept, result: receipt };
    await save(saved);
  }
  const check = await verify(receipt);
  const codes = new Set(saved?.tickets.map(t => t.code));
  if (!check.valid || check.network !== "testnet" || check.what !== draw.what || check.entries !== draw.people.length ||
      check.winners.length !== places.winners || check.alternates.length !== places.alternates ||
      check.problems.length || ![...check.winners, ...check.alternates].every(w => w.code && codes.has(w.code))) {
    throw new Error("Could not confirm all three places.");
  }
  return { receipt, winners: check.winners, alternates: check.alternates };
}
