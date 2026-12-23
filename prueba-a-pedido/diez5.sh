bien=0
for i in 1 2 3 4 5 6 7 8 9 10; do pnpm exec vitest run src/evento-cuenta.test.ts src/evento-en-las-paginas.test.ts src/stellar/alta-oferta.test.ts src/ui/cupo-patrocinio.test.ts src/ui/cuenta-lista-bienvenida.test.ts src/ui/modo-ui.test.ts src/ui/red-patrocinio.test.ts src/llave/vista.test.ts src/llave/pagina.test.ts workers/patrocinio/src/eventos.test.ts > v.log 2>&1 && bien=$((bien+1)) || sed -n "/Failed Tests/,\$p" v.log | head -40; grep -aE "Tests |Duration" v.log; done
echo "VUELTAS EN VERDE $bien de 10"
