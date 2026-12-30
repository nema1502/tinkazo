# Running it on your computer

[En español](en-tu-compu.md)

## The site

You need Node 24 and pnpm 11.

```bash
git clone --depth 1 https://github.com/nema1502/tinkazo.git
cd tinkazo
cp .env.example .env.local
pnpm install
pnpm dev          # http://localhost:5173
```

It opens in Test mode, on Stellar's test network. The Pollar key in `.env.local` is optional. Without it there is no Google sign-in, and you can use the Varial wallet or the test account that the browser creates.

### The look of the published site

Four variables turn it on. Without them you get the previous one.

```bash
VITE_MUNDO=1 VITE_SITIO_NUEVO=1 VITE_ANOTARSE_NUEVO=1 VITE_NOMBRES=1 pnpm dev
```

To check the build before taking screenshots or running audits, use the same four variables at build time:

```bash
VITE_MUNDO=1 VITE_SITIO_NUEVO=1 VITE_ANOTARSE_NUEVO=1 VITE_NOMBRES=1 pnpm build
pnpm preview
```

Open the URL printed by `pnpm preview` and go to the draw tool from the home page. If you see the previous design, rebuild: setting variables only when serving cannot change an existing build. `node scripts/audit-ui.mjs --exigir-mundo --sin-juegos` checks what people see, and fails if the build has the previous design.

On Windows, put the four variables in `.env.local`, one per line, then run the commands without the prefix. You can compare those four with the [public flags](https://tinkazo.app/banderas.json). You don't need to copy flags for other services.

### Before you send a change

```bash
pnpm typecheck
pnpm vitest run src/protocol  # only the tests for the draw itself
pnpm test                     # all of them, it can take more than half an hour
pnpm build
```

To run only some of the tests, put a folder or a file after `pnpm vitest run`. The pull request runs them all.

How branches, commits and reviews work is in [CONTRIBUTING.md](../CONTRIBUTING.md), in Spanish.

## The contract

You need Rust with the `wasm32v1-none` target.

```bash
cargo test --workspace
cargo build --release --target wasm32v1-none -p tinkazo-raffle
```

## The packages

```bash
pnpm --filter "./packages/*" build
node packages/mcp/demo.mjs    # a whole draw on the test network, with made-up people
```

## Useful parameters

| Parameter | What it does |
|---|---|
| `?lang=en` or `?lang=es` | The language |
| `?theme=light` or `?theme=dark` | The colors |
| `?red=prueba` or `?red=oficial` | Test or Live mode |
| `?demo=race` | A sample draw that saves nothing. Also `sapo`, `trompo`, `pinata`, `wheel`, `guajojo`, `toborochi` and `bolillas` |
| `?instant=1` | No animations |
| `?pose=1` | A still scene of the game |
| `?motor=3d`, `?motor=2d` or `?motor=clasico` | The 3D games, the 2D drawings or the previous engine. For testing: the last two only work on your own computer or together with `?auditar=` |
| `?grifo=0` | In Test mode, turns off the free test money, to try a truly empty account. `?grifo=1` turns it back on |

## Where things are

| Folder or file | What it is |
|---|---|
| `index.html`, `verificar.html` | The home page with the tool, and the page that redoes a draw |
| `evento.html`, `vivo.html` | All the draws of an event on one page, and the show on the phone of whoever is watching |
| `lista.html` | The list, to look at before it is sealed |
| `src/protocol/` | The list, the selection, drand and the proof |
| `src/stellar/` | The network, the wallets and the contract |
| `src/games/` | The games and what they share |
| `src/ui/mundo/`, `src/juntos/` | The tool's screen, and the live night |
| `contracts/raffle/` | The contract, in Rust |
| `contracts/raffle-v3/` | The next version, not on the main network |
| `packages/` | Draws from a program or an assistant, on the test network |
| `workers/` | The Cloudflare services, one per folder |
| `examples/drand-randomness/` | A short contract to copy |
| `docs/` | Protocol, architecture, threats, deployments and games |
| `scripts/` | Deployment and the automated checks |
