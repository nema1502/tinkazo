#!/bin/sh
# Diez veces seguidas las pruebas nuevas, cada archivo solo.
for f in src/n.test.ts src/nombre/campo.test.ts src/nombre/en-la-noche.test.ts src/nombre/evento-y-campana.test.ts src/nombre/red.test.ts src/nombre/reglas.test.ts workers/enlaces/src/cuantos.test.ts workers/enlaces/src/nombres.test.ts src/juntos/celular.test.ts src/juntos/invitar.test.ts src/ui/sala-noche.test.ts; do
  bien=0
  for i in 1 2 3 4 5 6 7 8 9 10; do
    if pnpm exec vitest run "$f" > .tmp-agente/uno.log 2>&1; then bien=$((bien+1)); else grep -E "FAIL|Error" .tmp-agente/uno.log | head -8; fi
  done
  echo "$f: $bien de 10"
done
