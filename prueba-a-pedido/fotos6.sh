npx --yes wrangler@4.168.0 --version
export npm_config_cache="$(npm config get cache)"
bash .tmp-agente/correr.sh
echo "sigue"
node .tmp-agente/fotos-vuelta6.mjs "$@"
