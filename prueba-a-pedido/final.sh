VITE_MUNDO=1 pnpm exec vite build || exit 1
case $1 in
1) NW=3 PREMIO='1.er premio: Bici, 2.º premio: Termo, 3.er premio: Polera' EXTRA='&nw=3' N=24 JUEGOS=toborochi VISTAS=${V:-compu,cel,acostado} TAUS=2 node .tmp-agente/ganaron.mjs;;
2) for n in 3 8; do POSE=1 N=40 MARCA=-j$n EXTRA="&nw=$n" JUEGOS=race,sapo,trompo,pinata,wheel,guajojo,toborochi VISTAS=compu,cel TAUS=3.5 node .tmp-agente/fiesta.mjs; done;;
3) N=40 PREMIO=Bici MARCA=-c JUEGOS=guajojo VISTAS=compu,cel,acostado,chica TAUS=2,3.5 node .tmp-agente/fiesta.mjs;;
esac
