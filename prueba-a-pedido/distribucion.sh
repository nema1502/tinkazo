#!/bin/sh
# La entrega de los paquetes instalada afuera, y el contrato HTTP con su comprobador.
pnpm --filter "./packages/sdk" --filter "./packages/check" build > .tmp-agente/dist-armado.txt 2>&1
echo "armado: $?"
node packages/distribution/test.mjs > .tmp-agente/dist-prueba.txt 2>&1
echo "instalado afuera: $?"
tail -40 .tmp-agente/dist-prueba.txt
python3 packages/api/check.py
echo "contrato: $?"
