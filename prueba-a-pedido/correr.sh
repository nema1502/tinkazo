# Solo en la máquina de GitHub: acá no se abre ningún navegador, y traer main con historia corta recorta la de todas las copias.
if [ -z "$GITHUB_ACTIONS" ]; then echo "acá no: solo en GitHub"; exit 7; fi
# Arma esta copia con las mismas banderas que el sitio publicado (son públicas: van en banderas.json) y corre los guiones que le pasen, uno detrás
# de otro. En la máquina de GitHub:   bash .tmp-agente/correr.sh .tmp-agente/en-vivo/a.mjs [.tmp-agente/en-vivo/b.mjs ...]
# Si dist-prod ya está (en la laptop), no lo arma de nuevo.
if [ ! -f dist-prod/index.html ]; then
  export VITE_ALTA=1 VITE_ALTA_PAGO=1 VITE_ANOTARSE_NUEVO=1 VITE_ANOTARSE_SIN_BILLETERA=1 VITE_CAMPANAS=1 VITE_CAMPANAS_CON_GOOGLE=1 VITE_CUENTA_AL_SORTEO=1 VITE_CUENTA_DEL_PREMIO=1 VITE_EQUIPOS=1
  export VITE_GRATIS_MES=1 VITE_GRATIS_MES_SORTEOS=5 VITE_GUARDAR_PERFIL=1 VITE_INGRESO_PLAN_B=1 VITE_INGRESO_PROPIO=1 VITE_LLAVE=1 VITE_MODOS=1 VITE_MUNDO=1 VITE_NOMBRES=1 VITE_PAGAR_CON_GOOGLE=1
  export VITE_PAGOS=1 VITE_RAMPA=premios VITE_REGALO=1 VITE_SITIO_NUEVO=1 VITE_SORTEO_SERVIDOR=1 VITE_STELLAR_NETWORK=mainnet VITE_VOTO_POR_CONTENIDO=1
  export VITE_GOOGLE_CLIENT_ID=integracion.apps.example.org VITE_CONFIG_NATIVE_IGNORE_WARNING=true VITE_PATROCINIO_URL_MAINNET=https://pm.tinkazo.app
  if [ -n "$CON_MAIN" ]; then
    git worktree add -f --detach ../de-main 5847c523ab6787e525d0be15c80f7e29c85eca46 > /dev/null 2>&1 || echo 'no está la base'
    ( cd ../de-main && git log -1 --format="main es %h" && pnpm install --frozen-lockfile --prefer-offline > /dev/null 2>&1 && pnpm exec vite build --outDir dist-prod > armado.txt 2>&1 || tail -30 armado.txt ) && mv ../de-main/dist-prod ./dist-main && echo "main armado"
  fi
  pnpm exec vite build --outDir dist-prod > .tmp-agente/armado.txt 2>&1 || { tail -40 .tmp-agente/armado.txt; exit 9; }
  echo "armado listo"
fi
export CDP_PORT=${CDP_PORT:-9700}
fallo=0
for g in "$@"; do echo "=== $g"; node "$g" || { echo "salió con $?: $g"; fallo=1; }; done
exit $fallo
