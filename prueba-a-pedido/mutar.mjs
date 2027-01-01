// Saca cada arreglo y mira que alguna prueba falle. Corre en GitHub.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const casos = [
  ["pagina: no mira la otra pestana", "src/llave/pagina.ts", "if (otraPestanaSellaHasta(red, cuentas, ahora(), almacen(), pestanaId) !== null) {", "if (false) {", "src/llave/pagina.test.ts"],
  ["pagina: cada lectura suma una espera", "src/llave/pagina.ts", "if (esperandoLaCalma || porOlvidar.size === 0) return;", "if (porOlvidar.size === 0) return;", "src/llave/pagina.test.ts"],
  ["pagina: la ultima lectura no corrige", "src/llave/pagina.ts", "else porOlvidar.delete(c.cuenta);", "", "src/llave/pagina.test.ts"],
  ["pagina: el rechazo espera", "src/llave/pagina.ts", "      olvidarCuenta(red, r.sello.cuenta, almacen());\n      porOlvidar", "      porOlvidar", "src/llave/pagina.test.ts"],
  ["pagina: el rechazo sin marca", "src/llave/pagina.ts", 'if (r.motivo === "llave-perdida") olvidarLasPerdidas(', 'if (false) olvidarLasPerdidas(', "src/llave/pagina.test.ts"],
  ["pagina: no avisa que la perdio", "src/llave/pagina.ts", "if (!cuentaDeEsteAparato()) o.alPerderLaCuenta?.();", "", "src/llave/pagina.test.ts"],
  ["entrada: no mira la otra pestana", "src/ingreso/entrada.ts", "const laUsaOtra = marcadas.length > 0 &&", "const laUsaOtra = false &&", "src/ingreso/entrada.test.ts"],
  ["entrada: suma esperas", "src/ingreso/entrada.ts", "if (esperandoALaOtra) return;", "", "src/ingreso/entrada.test.ts"],
  ["tecla: dice el motivo dos veces", "src/ingreso/tecla.ts", 'if (!document.querySelector("#seal-status-motivo[data-perdida]")) ', "", "src/ingreso/entrada.test.ts"],
  ["tecla: interrumpe a quien escribe", "src/ingreso/tecla.ts", "if (escribeEnUnCampo()) return decirlaAlDejarDeEscribir", "if (false) return decirlaAlDejarDeEscribir", "src/ingreso/entrada.test.ts"],
  ["tecla: suma esperas al escribir", "src/ingreso/tecla.ts", "if (esperaba) return;", "", "src/ingreso/entrada.test.ts"],
  ["tecla: al salir, en el acto", "src/ingreso/tecla.ts", "const alSalir = (): void => en(PAUSA_AL_SALIR_MS, () => (escribeEnUnCampo() ? otraPausa() : terminar()));", "const alSalir = (): void => terminar();", "src/ui/llave-sello.test.ts"],
  ["sello: dice el motivo con el sorteo a la vista", "src/ui/llave-sello.ts", "    !conservarLaCuenta() &&\n    !enElMomento() &&\n    document", "    document", "src/ui/llave-sello.test.ts"],
  ["espera: no vence", "src/llave/otra-pestana.ts", "reloj = setTimeout(mirar, Math.max(0, hasta - ahora()) + MARGEN_MS);", "", "src/llave/otra-pestana.test.ts"],
  ["espera: no suelta", "src/llave/otra-pestana.ts", 'if (conVentana) window.removeEventListener("storage", alCambiar);', "", "src/llave/otra-pestana.test.ts"],
  ["freeze: el segundo rechazo no olvida", "src/ui/freeze.ts", "await olvidarLoLeidoDeLaCuenta(session.address);", "", "src/ui/freeze-proteger.test.ts"],
  ["flujo: olvida la de otra cuenta", "src/ui/cuenta-lista-flujo.ts", "if (!cuenta || cuenta !== cual) return;", "if (!cuenta) return;", "src/ui/cuenta-lista-flujo-quieta.test.ts"],
  ["paso: dos lecturas al proteger", "src/ui/cuenta-lista.ts", '    aplicar({ ...st.est, proteccion: "lista" });\n    void leer(true);', '    aplicar({ ...st.est, proteccion: "lista" });\n    void leer(true);\n    void leer(true);', "src/ui/cuenta-lista.test.ts"],
];
let mal = 0;
for (const [nombre, archivo, a, b, prueba] of casos) {
  const antes = readFileSync(archivo, "utf8");
  const s = antes.replace(/\r\n/g, "\n");
  if (s.split(a).length !== 2) { console.log(`NO ESTA   ${nombre}`); mal++; continue; }
  writeFileSync(archivo, s.replace(a, () => b));
  let cayo = "";
  try { execSync(`pnpm exec vitest run ${prueba}`, { stdio: "pipe", timeout: 170000 }); }
  catch (e) { cayo = [...new Set(`${e.stdout}`.match(/FAIL .*/g) ?? [`sin FAIL: ${e.message.slice(0, 80)}`])].join("\n            "); }
  writeFileSync(archivo, antes);
  if (!cayo) mal++;
  console.log(`${cayo ? "falla bien" : "PASA IGUAL"} ${nombre}\n            ${cayo}`);
}
console.log(mal ? `${mal} sin cubrir` : "todo cubierto");
process.exit(mal ? 1 : 0);
