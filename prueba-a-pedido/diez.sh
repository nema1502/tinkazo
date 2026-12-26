#!/bin/sh
# diez.sh <archivo> [patron]
f=$1; bien=0
for i in 1 2 3 4 5 6 7 8 9 10; do
  if [ -n "$2" ]; then pnpm exec vitest run "$f" -t "$2" > .tmp-agente/d.txt 2>&1; else pnpm exec vitest run "$f" > .tmp-agente/d.txt 2>&1; fi
  if [ $? = 0 ]; then bien=$((bien+1)); else echo "FALLO $i"; grep -E "FAIL|Error:|expected|QUEDO|Tests " .tmp-agente/d.txt | head -12; fi
done
echo "RESULTADO $f: $bien de 10"
