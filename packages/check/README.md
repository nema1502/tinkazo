# tinkazo-check

A button for any web page. Next to whoever won, people tap **Check it** and see, right there, if the draw matches what the network holds.

[En español](README.es.md)

```html
<script type="module" src="tinkazo-check.js"></script>
<tinkazo-check receipt="https://tinkazo.app/verificar.html#..."></tinkazo-check>
```

While it looks, each of the four lines says so. The ticks come with the result, and only on what the result confirms: the list was saved before, the number is public, the math gives these names, the network has it.

It also looks for another draw with the same list, which is how someone could repeat a draw until the right person wins. If there is one, if it could not look, if what was saved says it is not the first draw for that group, or if the list has codes instead of names, it says so and never shows the four ticks. Codes are new in every draw, so there nobody can tell if the same people were in another one.

## Put it on your page

It is not published anywhere yet. Build it from this repository, with Node 24 and pnpm 11:

```bash
git clone https://github.com/nema1502/tinkazo.git
cd tinkazo
pnpm install
pnpm --filter "./packages/check" build
```

Copy **the two files** in `packages/check/dist` to the same folder of your site:

- `tinkazo-check.js` is the button, under 5 KB compressed. It is the only one your page loads.
- `tinkazo-check-more.js` does the checking, under 180 KB compressed. The button looks for it right next to itself, and only when someone taps.

**Build and copy the two files again when Tinkazo changes its contract.** The list of contracts travels inside them ([deployments.json](../../src/stellar/deployments.json)). An old copy does not know a new contract: it confirms nothing, and asks people to open the receipt at tinkazo.app. And it still trusts a contract that was replaced after it was built.

If your site keeps files cached for long, change the address of the first one when you copy them: `tinkazo-check.js?v=2`. The second one follows by itself, because the button asks for the exact one it was built with.

There is a page to try in [examples/index.html](examples/index.html), with a real draw and the same one with a name changed.

## The receipt

**Use the whole link**, with everything after the `#`. The short one (`tinkazo.app/c/...`) does not carry the list, and the button says so instead of checking, also in the console of your page before anyone taps. Open the short link, wait for the page to load and copy its address.

The receipt of an event with several draws is not checked here yet. The button says so and offers to open it at tinkazo.app.

For versions above v3 the button says the format is newer, not that it is an event. It offers to open the fragment at tinkazo.app without fetching the supplied URL.

**By default the link carries every name on the list, and it stays written in your page.** Anyone who looks at the code of the page can read them all, not only the winners. Use it only where those names can be seen.

With [codes](../sdk/README.md#inside-your-app), the link leaves every code in sight, and the name and the salt of the ones you already opened. To show no name, use the receipt from before the draw, or one prepared with `codes` and not opened. Never put the tickets or the file there. The button and `tinkazo:checked` give the name of the ones who came out if the link brings it and it gives their code. If not, the code stays. The event does not carry the list or the salts.

If the person writing the receipt is not you, put it with `setAttribute("receipt", link)` and not by pasting text into your HTML.

## What it can say

| `status` | What it means |
| --- | --- |
| `valid` | It matches what the network holds. Look at `repeated` too |
| `pending` | The list is saved and the result is not there yet |
| `not-sealed` | The math works out, but nobody saved the list before |
| `not-found` | The network does not have this draw |
| `unreachable` | It could not look. It says nothing about the draw, and it offers to try again |
| `invalid` | Something does not match, and it says what. If the only problem is `foreign-contract`, the button says that it could not confirm it and not to go by those names |

If the draw is from the test network, it says so. After each check the element sends `tinkazo:checked`, with the same result `Tinkazo.verify` gives in [`tinkazo`](../sdk/README.md) and one thing more, `repeated`:

```js
document.addEventListener("tinkazo:checked", (e) => console.log(e.detail.status, e.detail.repeated));
```

It also carries `round` (`number` and `url`), `hashHex` and `contract`, as `Tinkazo.verify` gives them.

| `repeated` | If there is another draw with the same list |
| --- | --- |
| `no` | There is no other in the contract |
| `yes` | There is another one. **Do not show it as if everything were fine** |
| `not-first` | None was found, and what was saved with the list says it is not the first draw for this group. **Do not show it as if everything were fine** |
| `not-in-latest` | There is no other among the latest 2000. Older ones were not looked at, and `onlyLatest` is `true` |
| `not-looked` | It could not look, or `status` is not `valid`. If what was saved says it is not the first draw, the button says that too |
| `coded` | The list has codes, and there is no other with the same ones among those looked at. **It does not mean that these people were in one draw only** |
| `sample` | It is the sample list of the site, which anyone saves when trying it |

`onlyLatest` is `true` when there are more draws than the latest 2000 and only those were looked at. It can come with `not-in-latest`, `coded` and `not-first`, and the button says it too.

If the link cannot be read, or the second file does not load, nothing was checked and there is no event.

## How it looks

It takes the font, its size and the color of the text from your page, so it works on light and dark ones. To change them:

```css
tinkazo-check {
  --tinkazo-check-color: #191919;
  --tinkazo-check-accent: #6c4ce0; /* the border of the buttons and the drawings */
  --tinkazo-check-background: #ffffff;
  --tinkazo-check-font: Georgia, serif;
}
```

- `lang="es"` or `lang="en"` sets the language. Without it, it uses the one of the page, also if it changes later, and English if it is not Spanish.
- `no-footer` takes out the line that says With Tinkazo.

There is no option to change the result or its words.

## If your page has a content policy

It works with `script-src 'self'`, with no `unsafe-inline` and no permission for styles. It has to be able to ask the network:

```
connect-src https://mainnet.sorobanrpc.com https://rpc.lightsail.network https://horizon.stellar.org https://soroban-testnet.stellar.org https://rpc.ankr.com https://horizon-testnet.stellar.org https://api.drand.sh https://api2.drand.sh https://api3.drand.sh https://drand.cloudflare.com
```

Those are all the addresses it talks to, and only after a tap. It uses no cookies, counts nothing and tells us nothing. Like any request, those services see the address of whoever asks. They do not get the names.

## Old browsers

Safari before 16.4 cannot open most receipts, and the button says that the browser is an old version. With a strict policy it shows with no styles there.

## What it does not do

- **It does not say if the list was right.** It checks that the list was saved before the number existed and that the names come from that number. Not that everyone was on it, nor that the prize was handed over.
- **It does not find every other draw.** It finds another one with exactly the same list, in the same contract, while the contract keeps it. With the names in another order it is another list. The page of the receipt shows more.
- **It does not vouch for the page it is on.** Whoever writes a page can draw a button that looks the same. To be sure, open the link of the receipt at tinkazo.app.

MIT. The two files carry at the top our license and the ones of the code by others that travels inside: the Stellar SDK (Apache 2.0) and noble (MIT), among others. Leave them there when you copy them.
