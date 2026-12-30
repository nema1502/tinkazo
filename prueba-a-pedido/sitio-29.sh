#!/bin/sh
pnpm typecheck > .tmp-agente/paso-tipos.txt 2>&1
echo "tipos: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-tipos.txt | tail -6
pnpm check:tipos-llave > .tmp-agente/paso-tipos-llave.txt 2>&1
echo "tipos-llave: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-tipos-llave.txt | tail -6
pnpm build > .tmp-agente/paso-armado.txt 2>&1
echo "armado: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-armado.txt | tail -6
node scripts/peso-participar.mjs > .tmp-agente/paso-peso-participar.txt 2>&1
echo "peso-participar: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-peso-participar.txt | tail -6
node scripts/peso-paginas.mjs > .tmp-agente/paso-peso-paginas.txt 2>&1
echo "peso-paginas: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-peso-paginas.txt | tail -6
node scripts/check-armado.mjs > .tmp-agente/paso-check-armado.txt 2>&1
echo "check-armado: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-check-armado.txt | tail -6
node scripts/check-politica-de-guiones.mjs dist > .tmp-agente/paso-guiones.txt 2>&1
echo "guiones: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-guiones.txt | tail -6
node scripts/check-glosario.mjs > .tmp-agente/paso-glosario.txt 2>&1
echo "glosario: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-glosario.txt | tail -6
node scripts/check-sin-prueba-de-llave.mjs dist > .tmp-agente/paso-sin-prueba.txt 2>&1
echo "sin-prueba: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-sin-prueba.txt | tail -6
node scripts/check-sin-entorno-del-sistema.mjs dist > .tmp-agente/paso-sin-entorno.txt 2>&1
echo "sin-entorno: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-sin-entorno.txt | tail -6
export VITE_NOMBRES=1 VITE_SITIO_NUEVO=1 VITE_MUNDO=1 VITE_ANOTARSE_NUEVO=1
pnpm exec vite build --outDir dist-cara-nombres > .tmp-agente/paso-armado-entero.txt 2>&1
echo "armado-entero: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-armado-entero.txt | tail -6
node scripts/peso-participar.mjs --dist dist-cara-nombres --cara-nueva > .tmp-agente/paso-peso-participar-entero.txt 2>&1
echo "peso-participar-entero: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-peso-participar-entero.txt | tail -6
node scripts/peso-paginas.mjs dist-cara-nombres --cara-nueva > .tmp-agente/paso-peso-paginas-entero.txt 2>&1
echo "peso-paginas-entero: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-peso-paginas-entero.txt | tail -6
node scripts/check-politica-de-guiones.mjs dist-cara-nombres > .tmp-agente/paso-guiones-entero.txt 2>&1
echo "guiones-entero: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-guiones-entero.txt | tail -6
node scripts/check-armado.mjs dist-cara-nombres > .tmp-agente/paso-check-armado-entero.txt 2>&1
echo "check-armado-entero: $?"
grep -iE "bytes|KB de|tope|error" .tmp-agente/paso-check-armado-entero.txt | tail -6
