# Community day: one free Testnet draw

[En español](README.es.md)

For a page or a service that draws with **codes** and has to pick up the same
draw after a cut, even if only the tickets were saved. To draw with names see
[web.html](../web.html). If you already hold the receipt and your own list, see
[resume.ts](../resume.ts). For an app with a wallet, [your-app.ts](../your-app.ts).

Twenty fictional guests, two winners and one alternate. The page recommends the
llama race before connecting. It shows verified codes, not a game player.
The receipt opens the hosted verifier. It reveals the IDs of the three people
selected. Never pass the private tickets to the button or put them in a URL.

## Static HTML

With both packages built from the same revision, copy these files into one
empty directory outside the repository:

- `index.html` and `campaign.js` from here
- `offline.js` and `tinkazo.browser.js` from `packages/sdk/dist`
- `tinkazo-check.js` and `tinkazo-check-more.js` from `packages/check/dist`

Serve over HTTPS or localhost. Click **Start or resume**: it takes about a
minute. Then reload and click again. The same receipt should open. The page gets
ready when it opens, not when you click, and if it cannot it says so right
there. The button loads the verifier on demand. For this single-tab demo local
storage belongs to one campaign only. Use a dedicated origin and fictional data.
Clearing storage loses recovery.

## TypeScript with your own UI

Use the built local package as `tinkazo` in an ES module project. Copy
`app.ts` and `campaign.js`, enable `allowJs` and show `game`. Call `prepare()`
when your screen opens and `await run(store)` to draw. Keep the
two result arrays separate and in order. This is a separate demo unless you
provide the same saved state.

For a service, run the campaign on the server from the start. Give it a
private durable store with one writer per campaign. Commit each save before
resolving. Load returns undefined **only** for a new campaign. Throw on a
read failure. Save every field you are given. A worker can call run again after
the page closes. If the receipt was not saved, run looks for the seal by its
transaction and by its tickets, and never seals again in that same call.

Save gets undefined when nothing was sealed and it cannot go in any more: at
once if it was never sent, and three minutes later if nobody knew. It also gets
it when the test network was erased, and the error says `erased: true`. The next
run starts over. If the error says `lost: true`, more than a quarter of an hour
went by and it is not known if that list was sealed. The record stays, with its
tickets, and run does not start another draw until you set it aside: look into
it first. Any other error keeps the record too: call run again instead of
clearing the store. Do
not trust state supplied by a browser as the server's campaign record.

## Local check

From the repository root, run
`pnpm exec vitest run packages/sdk/examples/community/community.test.mjs`.
The test uses the project's simulated network. No live HTTP API is required.
This example is not published. The `tinkazo` package is on npm.
