pnpm build > /dev/null 2>&1
pnpm exec vite preview --port 4342 --strictPort > /dev/null 2>&1 &
S=$!
sleep 4
timeout 480 node scripts/audit-delatores.mjs pinata --semillas 80 --paralelo 4 --base http://localhost:4342 | tail -45
kill $S
