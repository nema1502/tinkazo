pnpm --filter "./packages/*" build > /dev/null 2>&1
node packages/check-built.mjs || exit 9
grep -n "function select(" -A22 packages/sdk/dist/index.js
cp packages/sdk/dist/index.js /tmp/i.js
# La cuenta rota adentro de lo armado: el paso tiene que frenar.
node -e 'const f="packages/sdk/dist/index.js",fs=require("fs");const s=fs.readFileSync(f,"utf8");const i=s.indexOf("function select(");const j=s.indexOf("return ",i);const k=s.indexOf(";",j);const v=s.slice(j+7,k);fs.writeFileSync(f,s.slice(0,j)+"return ["+"..."+"("+v+")].reverse()"+s.slice(k));'
node packages/check-built.mjs 2>&1 | grep -E "AssertionError|k=|result-mismatch|not the one|work once" | head -4
cp /tmp/i.js packages/sdk/dist/index.js
