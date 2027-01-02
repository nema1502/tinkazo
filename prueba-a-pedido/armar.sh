# Arma con las banderas publicadas mas las de los packs. Uso: bash .tmp-agente/armar.sh <carpeta> [VAR=valor ...]
D=$1; shift
export VITE_ALTA=1 VITE_ALTA_PAGO=1 VITE_ANOTARSE_NUEVO=1 VITE_ANOTARSE_SIN_BILLETERA=1 VITE_CAMPANAS=1 VITE_CAMPANAS_CON_GOOGLE=1 VITE_CUENTA_AL_SORTEO=1 VITE_CUENTA_DEL_PREMIO=1 VITE_EQUIPOS=1
export VITE_GRATIS_MES=1 VITE_GRATIS_MES_SORTEOS=5 VITE_GUARDAR_PERFIL=1 VITE_INGRESO_PLAN_B=1 VITE_INGRESO_PROPIO=1 VITE_LLAVE=1 VITE_MODOS=1 VITE_MUNDO=1 VITE_NOMBRES=1 VITE_PAGAR_CON_GOOGLE=1
export VITE_PAGOS=1 VITE_RAMPA=premios VITE_REGALO=1 VITE_SITIO_NUEVO=1 VITE_SORTEO_SERVIDOR=1 VITE_STELLAR_NETWORK=mainnet VITE_VOTO_POR_CONTENIDO=1
export VITE_GOOGLE_CLIENT_ID=integracion.apps.example.org VITE_CONFIG_NATIVE_IGNORE_WARNING=true VITE_PATROCINIO_URL_MAINNET=https://pm.tinkazo.app
[ -n "$CON_DOLARES" ] && export VITE_COMPRA_CON_DOLARES=1 VITE_VENTA_ABIERTA=1 VITE_RETIRO_COSTO=${COSTO:-0.50} VITE_RETIRO_CUENTA=$(grep -oE "CUENTA_COBROS *= *\"G[A-Z0-9]{55}" workers/patrocinio/wrangler.toml | tail -1 | grep -oE "G[A-Z0-9]{55}")
for v in "$@"; do export "$v"; done
pnpm exec vite build --outDir "$D" > ".tmp-agente/armado-$D.txt" 2>&1 || { tail -40 ".tmp-agente/armado-$D.txt"; exit 9; }
echo "armado $D"
