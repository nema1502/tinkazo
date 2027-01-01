#!/bin/sh
set -u
pnpm exec vite build > .tmp-agente/b0.txt 2>&1 || tail -30 .tmp-agente/b0.txt
node scripts/peso-participar.mjs; echo "salida participar $?"
node scripts/peso-paginas.mjs | grep -i "vivo\|herramienta\|PASA\|participar\|index"; echo "--"
VITE_SITIO_NUEVO=1 VITE_MUNDO=1 VITE_ANOTARSE_NUEVO=1 pnpm exec vite build --outDir dist-cara-entera > .tmp-agente/b1.txt 2>&1 || tail -30 .tmp-agente/b1.txt
node scripts/peso-participar.mjs --dist dist-cara-entera --cara-nueva; echo "salida participar cara $?"
node scripts/peso-paginas.mjs dist-cara-entera --cara-nueva > .tmp-agente/p1.txt 2>&1; echo "salida paginas cara $?"; grep -i "vivo\|herramienta\|PASA" -A3 .tmp-agente/p1.txt
VITE_NOMBRES=1 VITE_SITIO_NUEVO=1 VITE_MUNDO=1 VITE_ANOTARSE_NUEVO=1 pnpm exec vite build --outDir dist-cara-nombres > .tmp-agente/b2.txt 2>&1 || tail -30 .tmp-agente/b2.txt
node scripts/peso-participar.mjs --dist dist-cara-nombres --cara-nueva; echo "salida participar nombres $?"
node scripts/peso-paginas.mjs dist-cara-nombres --cara-nueva > .tmp-agente/p2.txt 2>&1; echo "salida paginas nombres $?"; grep -i "vivo\|herramienta\|PASA" -A3 .tmp-agente/p2.txt
exit 0
