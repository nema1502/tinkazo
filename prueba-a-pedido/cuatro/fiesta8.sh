[ "$GITHUB_ACTIONS" = "true" ] || exit 9
sed -i 's/if (nw > 1) elegirComoSalen("deAUno");/if (nw > 1) elegirComoSalen(params.get("juntos") === "1" ? "juntos" : "deAUno");/' src/main.ts
grep -c 'params.get("juntos")' src/main.ts
VITE_MUNDO=1 VITE_SITIO_NUEVO=1 VITE_ANOTARSE_NUEVO=1 VITE_NOMBRES=1 pnpm exec vite build --logLevel error || exit 3
for j in "$@"; do node .tmp-agente/cuatro/fiesta8.mjs $j; done
exit 0
