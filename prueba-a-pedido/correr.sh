# Arma esta copia con las mismas banderas que el sitio publicado (son públicas: van en banderas.json) y corre los guiones que le pasen, uno detrás
# de otro. En la máquina de GitHub:   bash .tmp-agente/correr.sh .tmp-agente/en-vivo/a.mjs [.tmp-agente/en-vivo/b.mjs ...]
# Si dist-prod ya está (en la laptop), no lo arma de nuevo.
if [ ! -f dist-prod/index.html ]; then
  export VITE_ALTA=1 VITE_ALTA_PAGO=1 VITE_ANOTARSE_NUEVO=1 VITE_ANOTARSE_SIN_BILLETERA=1 VITE_CAMPANAS=1 VITE_CAMPANAS_CON_GOOGLE=1 VITE_CUENTA_AL_SORTEO=1 VITE_CUENTA_DEL_PREMIO=1 VITE_EQUIPOS=1
  export VITE_GRATIS_MES=1 VITE_GRATIS_MES_SORTEOS=5 VITE_GUARDAR_PERFIL=1 VITE_INGRESO_PLAN_B=1 VITE_INGRESO_PROPIO=1 VITE_LLAVE=1 VITE_MODOS=1 VITE_MUNDO=1 VITE_NOMBRES=1 VITE_PAGAR_CON_GOOGLE=1
  export VITE_PAGOS=1 VITE_RAMPA=premios VITE_REGALO=1 VITE_SITIO_NUEVO=1 VITE_SORTEO_SERVIDOR=1 VITE_STELLAR_NETWORK=mainnet VITE_VOTO_POR_CONTENIDO=1
  # Lo que cobra el sitio publicado (son públicas, las mismas de workers/sala/wrangler.toml y workers/patrocinio/wrangler.toml): el panel se porta distinto con ellas.
  export VITE_RETIRO_COSTO=0.50 VITE_RETIRO_CUENTA=GDMIGGM2J7GL24JL3UB5DLSTMMWFP5XTE3SDTTDZSPUFH7VMKFINKAO6 VITE_COMISION_PB=200 VITE_COMISION_MINIMO=1.50 VITE_COMISION_CUENTA=GDJFIZCMUKQM3GHSIJXZ5CR7S2HRJB5GO5NUA2I55HVUV54FW32M2HYM
  export VITE_GOOGLE_CLIENT_ID=integracion.apps.example.org VITE_CONFIG_NATIVE_IGNORE_WARNING=true VITE_PATROCINIO_URL_MAINNET=https://pm.tinkazo.app
  pnpm exec vite build --outDir dist-prod > .tmp-agente/armado.txt 2>&1 || { tail -40 .tmp-agente/armado.txt; exit 9; }
  echo "armado listo"
fi
# La sala propia corre con wrangler, que no está en el repositorio: se baja aparte y scripts/lib/wrangler-local.mjs lo busca en WRANGLER_JS.
if [ -n "$GITHUB_ACTIONS" ]; then
  T=$(cygpath -m "$RUNNER_TEMP" 2>/dev/null || echo "$RUNNER_TEMP")
  npm install --silent --no-audit --no-fund --prefix "$T/wr" wrangler@4.168.0
  export WRANGLER_JS="$T/wr/node_modules/wrangler/bin/wrangler.js"
fi
export CDP_PORT=${CDP_PORT:-9700}
fallo=0
for g in "$@"; do echo "=== $g"; node "$g" || { echo "salió con $?: $g"; fallo=1; }; done
exit $fallo
