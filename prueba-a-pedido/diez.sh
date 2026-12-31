#!/bin/sh
for i in 1 2 3 4 5 6 7 8 9 10; do
pnpm exec vitest run src/bolillas-sin-lo-viejo.test.ts src/state.test.ts scripts/lib/delatores-grabador.test.mjs src/games/pixi/bolillas-plan.test.ts src/games/pixi/bolillas-plano.test.ts src/games/pixi/bolillas-nombres.test.ts src/games/pixi/bolillas-grilla.test.ts src/games/tres/bolillas-3d.test.ts src/games/tres/bolillas-3d-aparato.test.ts || exit 1
echo "VUELTA $i BIEN"
done
