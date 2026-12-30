# Community day: one free Testnet draw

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

Serve over HTTPS or localhost. Click **Start or resume**, then reload and
click again. The same receipt should open. The button loads the verifier on
demand. For this single-tab demo local storage belongs to one campaign only.
Use a dedicated origin and fictional data. Clearing storage loses recovery.

## TypeScript with your own UI

Use the built local package as `tinkazo` in an ES module project. Copy
`app.ts` and `campaign.js`, enable `allowJs`, show `game` and call
`await run(store)` from your app. Keep the two result arrays separate and
in order. This is a separate demo unless you provide the same saved state.

For a service, run the campaign on the server from the start. Give it a
private durable store with one writer per campaign. Commit each save before
resolving. Load returns undefined **only** for a new campaign. Throw on a
read failure. A worker can call run again after the page closes. If only
tickets survived, allow two minutes for the seal to appear. Investigate
missing or ambiguous matches instead of clearing the store and sealing again.
Do not trust state supplied by a browser as the server's campaign record.

## Local check

From the repository root, run
`pnpm exec vitest run packages/sdk/examples/community/community.test.mjs`.
The test uses the project's simulated network. No live HTTP API is required.
