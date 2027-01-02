#!/bin/sh
# Arma el sitio como el publicado, con la empresa y su cuenta prendidas (docs/operacion.md), y corre el recorrido. Los servicios son de
# mentira: ninguna de estas direcciones recibe un pedido. Lo que se le pase va al recorrido (scripts/recorrido-empresa.mjs).
set -e
v() { sed -n "s/^$1 = \"\(.*\)\"[[:space:]]*$/\1/p" "$2" | tail -1; }
export VITE_STELLAR_NETWORK=mainnet VITE_ALTA=1 VITE_ALTA_PAGO=1 VITE_SORTEO_SERVIDOR=1 VITE_REGALO=1 VITE_GRATIS_MES=1 VITE_GRATIS_MES_SORTEOS=5 VITE_CUENTA_AL_SORTEO=1 VITE_LLAVE=1 VITE_INGRESO_PROPIO=1
export VITE_CAMPANAS=1 VITE_CAMPANAS_CON_GOOGLE=1 VITE_ANOTARSE_SIN_BILLETERA=1 VITE_CUENTA_DEL_PREMIO=1 VITE_ANOTARSE_NUEVO=1 VITE_GUARDAR_PERFIL=1 VITE_EQUIPOS=1 VITE_MODOS=1 VITE_MUNDO=1 VITE_NOMBRES=1 VITE_INGRESO_PLAN_B=1
export VITE_PAGOS=1 VITE_PAGAR_CON_GOOGLE=1 VITE_VOTO_POR_CONTENIDO=1 VITE_RAMPA=premios VITE_SITIO_NUEVO=1 VITE_RETIRO_COSTO=0.50 VITE_RETIRO_COSTO_ANTES=0.50 VITE_PREMIO_COSTO=1.99 VITE_PATROCINIO_URL_MAINNET=https://pm.tinkazo.app
export VITE_EVENTO_EMPRESA_PRECIO=6.99 VITE_EVENTO_EMPRESA_PERSONAS=250 VITE_POLLAR_PUBLISHABLE_KEY=pub_mainnet_ejemplo VITE_POLLAR_PUBLISHABLE_KEY_MAINNET=pub_mainnet_ejemplo
VITE_GOOGLE_CLIENT_ID=cliente-de-prueba.apps.example.org
VITE_COMISION_CUENTA=$(v COMISION_CUENTA workers/sala/wrangler.toml)
VITE_RETIRO_CUENTA=$(v CUENTA_COBROS workers/patrocinio/wrangler.toml)
export VITE_GOOGLE_CLIENT_ID VITE_COMISION_CUENTA VITE_RETIRO_CUENTA VITE_EMPRESA_PROPIA="${VITE_EMPRESA_PROPIA-piloto}"
pnpm exec vite build --outDir dist-empresa --emptyOutDir --logLevel error
[ "$1" = "--solo-armar" ] || node scripts/recorrido-empresa.mjs --dist dist-empresa "$@"
