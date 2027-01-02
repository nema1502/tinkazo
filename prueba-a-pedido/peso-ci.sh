mal=0
p() { node scripts/peso-participar.mjs --dist $1 $2 > s.txt 2>&1 || { echo "MAL participar $1"; mal=1; }; grep -E "^Entrada|PASA|Pantallas de|Código solo" s.txt; }
g() { node scripts/peso-paginas.mjs $1 $2 > s.txt 2>&1 || { echo "MAL paginas $1"; tail -5 s.txt; mal=1; }; }
c() { node scripts/check-politica-de-guiones.mjs $1 > /dev/null || { echo "MAL politica $1"; mal=1; }; node scripts/check-armado.mjs $1 > s.txt 2>&1 || { echo "MAL armado $1"; tail -5 s.txt; mal=1; }; }
echo "== dist"; pnpm build > b.txt 2>&1 || { tail -20 b.txt; mal=1; }; p dist; g dist; c dist
node scripts/check-lore.mjs > s.txt 2>&1 || echo "lore: $(tail -2 s.txt)"; for x in "check-glosario.mjs" "check-sin-prueba-de-llave.mjs dist" "check-sin-entorno-del-sistema.mjs dist"; do node scripts/$x > s.txt 2>&1 || { echo "MAL $x"; tail -4 s.txt; mal=1; }; done
echo "== cara nueva"; VITE_ANOTARSE_NUEVO=1 pnpm exec vite build --outDir dist-cara-nueva > /dev/null 2>&1; p dist-cara-nueva --cara-nueva
echo "== cara entera"; VITE_SITIO_NUEVO=1 VITE_MUNDO=1 VITE_ANOTARSE_NUEVO=1 pnpm exec vite build --outDir dist-cara-entera > /dev/null 2>&1; p dist-cara-entera --cara-nueva; g dist-cara-entera --cara-nueva; c dist-cara-entera
echo "== cara nombres"; VITE_NOMBRES=1 VITE_SITIO_NUEVO=1 VITE_MUNDO=1 VITE_ANOTARSE_NUEVO=1 pnpm exec vite build --outDir dist-cara-nombres > /dev/null 2>&1; p dist-cara-nombres --cara-nueva; g dist-cara-nombres --cara-nueva; c dist-cara-nombres
echo "== nombres"; VITE_VIDEO_DESCARGA=0 VITE_NOMBRES=1 pnpm exec vite build --outDir dist-nombres > /dev/null 2>&1; p dist-nombres; g dist-nombres; node scripts/check-politica-de-guiones.mjs dist-nombres > /dev/null || { echo MAL; mal=1; }
node --input-type=module -e "const {gzipSync}=await import('node:zlib');const fs=await import('node:fs');for(const d of ['dist','dist-cara-nueva','dist-cara-entera','dist-cara-nombres','dist-nombres'])for(const f of fs.readdirSync(d+'/assets'))if(/^(participar|despues|conectar-persona)-.*\.js$/.test(f))console.log('BYTES',d,f,gzipSync(fs.readFileSync(d+'/assets/'+f),{level:9}).length)"
echo "fin mal=$mal"; exit $mal
