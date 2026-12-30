# Before connecting

In Node or with a bundler, import just `tinkazo/offline`. On a static page use `dist/offline.js` as a module. No network, account, wallet, DOM or graphics engine is needed.

```js
import { reviewDraw, listGames, recommendGames } from "tinkazo/offline"

const options = { what: "Workshop", people: ["Lía", "Sol", "Milo"], winners: 1, alternates: 1 }
const review = reviewDraw(options)
const catalog = listGames()
if (!review.errors.length) {
  const games = recommendGames({ entries: review.entries, winners: 1, alternates: 1 })
}
```

`reviewDraw` checks the list, text and places using the test network rules of `seal`. Pass the same `language` as when connecting (default `"en"`). It returns unique `people`, total `entries`, `places` including alternates and whether this is a turn `order`. Counts or settings not yet known are `null`. In `errors` and `warnings`, each `code` comes with one-based row `positions`, never names. Duplicates accepted with `once` or `add` give a warning. On confirmation, `seal` checks the inputs again and still needs authorization and network availability. A review reserves nothing.

`listGames` includes hidden catalog games (`hidden`). `recommendGames` ranks only visible games like the site selector. It counts entries and adds winners and alternates. For turns use `{ entries: 8, order: true }` without winners. Invalid counts throw an error with a code. Counts alone cannot check the distribution per person. The status is `incompatible`, `discouraged`, `neutral` or `recommended`. The game does not decide the result.
