# Before connecting

In Node or with a bundler, import just `tinkazo/offline`. On a static page use `dist/offline.js` as a module. No network, account, wallet, DOM or graphics engine is needed.

```js
import { reviewDraw, listGames, recommendGames } from "tinkazo/offline"

const options = { what: "Workshop", people: ["Lía", "Sol", "Milo"], winners: 1, alternates: 1 }
const review = reviewDraw(options)
const catalog = listGames()
if (review.ok) {
  const games = recommendGames({ entries: review.entries, winners: 1, alternates: 1 })
}
```

`reviewDraw` checks the list, text and places using the test network rules of `seal`. Pass the same `language` as when connecting (default `"en"`). It returns unique `people`, total `entries`, `places` including alternates and whether this is a turn `order`. With `ok: true` they are all there. With `ok: false`, `errors` says why and what is not yet known is `null`. In `errors` and `warnings`, each `code` comes with one-based row `positions`, never names. Duplicates accepted with `once` or `add` give a warning. On confirmation, `seal` checks the inputs again and still needs authorization and network availability. A review reserves nothing.

`listGames` includes hidden catalog games (`hidden`). `recommendGames` ranks only visible games like the site selector. It counts entries and adds winners and alternates. For turns use `{ entries: 8, order: true }` without winners. Invalid counts throw an error with a code. Counts alone cannot check the distribution per person. The `status` is `incompatible`, `discouraged`, `neutral` or `recommended`, and `ideal` is true if the game looks its best with that many entries. The game does not decide the result.

When a game is `incompatible` or `discouraged`, `reason` says why and `limit` has its number. Otherwise both are `null`.

| `reason` | What happens | `limit` |
| --- | --- | --- |
| `too-few-entries` | The game needs more entries | The least it takes |
| `too-many-entries` | They do not all fit in the game | The most it takes |
| `too-many-winners` | It cannot show that many winners plus alternates | The most it takes |
| `too-many-turns` | It cannot show that many turns | The most it takes |
| `not-for-turns` | The game speaks of prizes, and turns have none | `null` |
