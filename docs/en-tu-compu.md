# Correrlo en tu compu

[In English](local.en.md)

## El sitio

Hace falta Node 24 y pnpm 11.

```bash
git clone --depth 1 https://github.com/nema1502/tinkazo.git
cd tinkazo
cp .env.example .env.local
pnpm install
pnpm dev          # http://localhost:5173
```

Abre en el modo Prueba, sobre la red de prueba de Stellar. La llave de Pollar en `.env.local` es opcional. Sin ella no aparece la entrada con Google, y podés usar la billetera Varial o la cuenta de prueba que crea el navegador.

### La cara del sitio publicado

Se prende con cuatro variables. Sin ellas se ve la anterior.

```bash
VITE_MUNDO=1 VITE_SITIO_NUEVO=1 VITE_ANOTARSE_NUEVO=1 VITE_NOMBRES=1 pnpm dev
```

Para revisar el armado que vas a capturar o auditar, usá las mismas cuatro variables al construir:

```bash
VITE_MUNDO=1 VITE_SITIO_NUEVO=1 VITE_ANOTARSE_NUEVO=1 VITE_NOMBRES=1 pnpm build
pnpm preview
```

Abrí la dirección que imprime `pnpm preview` y entrá a la herramienta desde la portada. Si ves la cara anterior, volvé a armar: poner las variables solo al servir no cambia lo ya construido. `node scripts/audit-ui.mjs --exigir-mundo --sin-juegos` revisa lo que se ve, y falla si el armado trae la cara anterior.

En Windows, escribí las cuatro en `.env.local`, una por renglón, y ejecutá los comandos sin el prefijo. Podés cotejar esas cuatro con [las banderas públicas](https://tinkazo.app/banderas.json). No hace falta copiar las de otros servicios.

### Antes de mandar un cambio

```bash
pnpm typecheck
pnpm vitest run src/protocol  # solo las pruebas del sorteo en sí
pnpm test                     # todas, puede tardar más de media hora
pnpm build
```

Para correr solo algunas, poné una carpeta o un archivo después de `pnpm vitest run`. El pedido las corre todas.

Cómo van las ramas, los commits y la revisión está en [CONTRIBUTING.md](../CONTRIBUTING.md).

## El contrato

Hace falta Rust con el target `wasm32v1-none`.

```bash
cargo test --workspace
cargo build --release --target wasm32v1-none -p tinkazo-raffle
```

## Los paquetes

```bash
pnpm --filter "./packages/*" build
node packages/mcp/demo.mjs    # un sorteo entero en la red de prueba, con gente inventada
```

## Parámetros útiles

| Parámetro | Qué hace |
|---|---|
| `?lang=en` o `?lang=es` | El idioma |
| `?theme=light` o `?theme=dark` | Los colores |
| `?red=prueba` o `?red=oficial` | El modo Prueba u Oficial |
| `?demo=race` | Un sorteo de ejemplo que no guarda nada. También `sapo`, `trompo`, `pinata`, `wheel`, `guajojo`, `toborochi` y `bolillas` |
| `?instant=1` | Sin animaciones |
| `?pose=1` | Una escena fija del juego |
| `?motor=3d`, `?motor=2d` o `?motor=clasico` | Los juegos en 3D, los dibujos en 2D o el motor anterior. Para probar: los dos últimos andan solo en tu compu o junto con `?auditar=` |
| `?grifo=0` | En el modo Prueba, apaga la plata de prueba, para probar con una cuenta vacía de verdad. `?grifo=1` la vuelve a prender |

Los juegos que salieron del selector siguen abriendo con `?demo=` y su identificador, que está en [juegos.md](juegos.md).

## Dónde está cada cosa

| Carpeta o archivo | Qué es |
|---|---|
| `index.html`, `verificar.html` | La portada con la herramienta, y la página que rehace un sorteo |
| `evento.html`, `vivo.html` | Los sorteos de un evento en una sola página, y el show en el celular de quien mira |
| `lista.html` | La lista, para mirarla antes de sellar |
| `src/protocol/` | La lista, la selección, drand y el comprobante |
| `src/stellar/` | La red, las billeteras y el contrato |
| `src/games/` | Los juegos y lo que comparten |
| `src/ui/mundo/`, `src/juntos/` | La pantalla de la herramienta, y la noche en vivo |
| `contracts/raffle/` | El contrato, en Rust |
| `contracts/raffle-v3/` | La versión que sigue, que no está en la red principal |
| `packages/` | Sorteos desde un programa o un asistente, en la red de prueba |
| `workers/` | Los servicios de Cloudflare, uno por carpeta |
| `examples/drand-randomness/` | Un contrato corto para copiar |
| `docs/` | Protocolo, arquitectura, amenazas, despliegues y juegos |
| `scripts/` | El despliegue y los controles automáticos |
