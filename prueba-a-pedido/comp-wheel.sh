pnpm build > /dev/null 2>&1
pnpm exec vite preview --port 4340 --strictPort > /dev/null 2>&1 &
S=$!
sleep 4
node scripts/audit-comprension.mjs wheel --pantallas 390 --gente 8,18,60 --semillas 8 --detalle .tmp-agente/comp-wheel.json --base http://localhost:4340
kill $S
