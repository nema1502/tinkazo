/** @typedef {import("tinkazo").Ticket} Ticket */
/** @typedef {{ tickets: readonly Ticket[], receipt?: string, result?: string }} Saved */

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

/**
 * One campaign per store. Run campaign() before enabling the start button.
 * @param {() => Promise<import("tinkazo").Tinkazo>} connect
 * @param {(receipt: string) => Promise<import("tinkazo").Verification>} verify
 * @param {Saved | undefined} saved
 * @param {(state: Saved) => void | Promise<void>} save
 */
export async function play(connect, verify, saved, save) {
  if (saved !== undefined && (!saved || saved.tickets?.length !== draw.people.length)) {
    throw new Error("Check the saved tickets before continuing.");
  }
  let receipt = saved?.result;
  if (!receipt) {
    const client = await connect();
    if (!saved) {
      const sealed = await client.seal({
        ...draw,
        onTickets: tickets => save({ tickets }),
      });
      if (!sealed.tickets) throw new Error("Missing tickets.");
      saved = { tickets: sealed.tickets, receipt: sealed.receipt };
      await save(saved);
    }
    const { tickets } = saved;
    let link = saved.receipt;
    if (!link) {
      const matches = await client.earlier(tickets);
      if (matches.length !== 1) throw new Error("Check the previous seal. Do not start another draw.");
      link = matches[0].id;
    }
    const sealed = await client.resume(link, { tickets });
    const result = await sealed.draw();
    if (!result.recorded) throw new Error("Result not recorded yet. Resume to retry.");
    receipt = result.receipt;
    await save({ tickets, receipt: saved.receipt ?? sealed.receipt, result: receipt });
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
