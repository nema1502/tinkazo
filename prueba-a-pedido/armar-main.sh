#!/bin/bash
# Arma main en .tmp-agente/main-dist, para comparar antes y ahora en GitHub sin abrir el sitio publicado.
# Se copia al .tmp-agente/ de la copia y se llama en la misma orden: bash .tmp-agente/armar-main.sh && pnpm build && node .tmp-agente/fotos.mjs
# Las variables VITE_ que lleve la orden valen también para este armado.
set -e
AQUI=$(pwd)
[ -f "$AQUI/.tmp-agente/main-dist/index.html" ] && exit 0
git fetch --quiet --no-tags --depth=1 https://github.com/nema1502/tinkazo.git main
rm -rf "$AQUI/.main-fuente"
git worktree add --quiet --detach "$AQUI/.main-fuente" FETCH_HEAD
( cd "$AQUI/.main-fuente" && pnpm install --frozen-lockfile --prefer-offline --silent && pnpm exec vite build --outDir "$AQUI/.tmp-agente/main-dist" --emptyOutDir --logLevel error )
git worktree remove --force "$AQUI/.main-fuente"
echo "main armado en .tmp-agente/main-dist"
