// Rompe una protección por vez y mira que las pruebas fallen.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const D = "workers/patrocinio/src/llave/";
const casos = [
  ["un solo uso", D + "codigo-por-correo.ts", "SET usado = 1", "SET usado = 0"],
  ["espera del buzón", D + "codigo-por-correo.ts", "conocida ? -Infinity : desde(delBuzon, 0, ESPERA_ENTRE_CODIGOS_MS)", "-Infinity"],
  ["hora del buzón", D + "codigo-por-correo.ts", "conocida || primera ? -Infinity : desde(delBuzon, CODIGOS_POR_HORA - 1, HORA_MS)", "-Infinity"],
  ["la primera vez no mira la hora", D + "codigo-por-correo.ts", "conocida || primera ? -Infinity", "conocida ? -Infinity"],
  ["la primera vez llega al techo", D + "codigo-por-correo.ts", "(primera ? TECHO_POR_BUZON_Y_DIA : CODIGOS_POR_BUZON_Y_DIA)", "CODIGOS_POR_BUZON_Y_DIA"],
  ["el que ya pidió no llega al techo", D + "codigo-por-correo.ts", "(primera ? TECHO_POR_BUZON_Y_DIA : CODIGOS_POR_BUZON_Y_DIA)", "TECHO_POR_BUZON_Y_DIA"],
  ["conocida pasa el buzón", D + "codigo-por-correo.ts", "if (!conocida && this.van(clave.buzon", "if (this.van(clave.buzon"],
  ["lo suyo del día", D + "codigo-por-correo.ts", "this.van(clave.suyo, dia) >= CODIGOS_POR_DIA_Y_CONEXION", "false"],
  ["parte de la conexión", D + "codigo-por-correo.ts", "this.van(clave.conexion, dia) < hoy.porConexion", "true"],
  ["la reserva es de conocidas", D + "codigo-por-correo.ts", "!(conocida && hoy.reserva", "!(hoy.reserva"],
  ["reserva por buzón", D + "codigo-por-correo.ts", "this.van(clave.reservaDelBuzon, dia) < RESERVA_POR_BUZON", "true"],
  ["reserva por conexión", D + "codigo-por-correo.ts", "this.van(clave.reservaDeLaConexion, dia) < RESERVA_POR_CONEXION", "true"],
  ["hay reserva", D + "rutas-correo.ts", "deTodos < c.porDia - guardados", "deTodos < c.porDia"],
  ["red entera en IPv6", D + "freno-de-grupo.ts", "slice(0, 3)", "slice(0, 4)"],
  ["conexión nueva por la red", D + "codigo-por-correo.ts", "red: `red:${q.buzon}:${q.red}`", "red: `red:${q.buzon}:${q.grupo}`"],
  ["fase por todos los que salen", D + "rutas-correo.ts", "deTodos >= paraCualquiera(c.porDia)", "h.nuevos >= paraCualquiera(c.porDia)"],
  ["aviso de la mitad", D + "rutas-correo.ts", "h.intentados * 2 < c.porDia && ", ""],
  ["sujeto en perdida", D + "rutas-identidad.ts", "desde, c.claves.sesion)), ...sujetoDeLaUnida(id) }", "desde, c.claves.sesion)) }"],
  ["sujeto en crear", D + "crear.ts", "id.emitido)), ...sujetoDeLaUnida(id) }", "id.emitido)) }"],
  ["sujeto de perdida en el sitio", "src/llave/pagina.ts", "const suyo = res.cuerpo.sujeto ?? sujeto;", "const suyo = sujeto;"],
  ["sujeto de crear en el sitio", "src/llave/pagina.ts", "sujeto: r.sesion.sujeto ?? token.sujeto, google", "sujeto: token.sujeto, google"],
  ["creación a medias", "src/llave/aparato.ts", " && sujetoDeLaCuenta(c.fila.nombre, deEste, c.almacen) !== creacion.guardada.sujeto", ""],
  ["cuentas de antes", D + "formas-de-entrar.ts", " OR persona IN (SELECT persona FROM formas_sueltas WHERE forma = ?)", " OR persona = ?"],
  ["huella propia al soltar", D + "personas.ts", "por.get(p) ?? null, p)", "null, p)"],
  ["cupón por buzón", D + "comprado.ts", ", ...delMismoBuzon(sql, p.persona)]", "]"],
  ["cupón y proveedor", D + "comprado.ts", "buzon ? [buzon] : []", "[]"],
  ["exporte", D + "rutas-correo.ts", "      incompleto.push(tabla);", "      throw e;"],
  ["vuelta al proveedor", "src/llave/contrato-correo.ts", '"no-existe", "tope",', '"no-existe",'],
];
for (const [nombre, archivo, de, a] of casos) {
  const antes = readFileSync(archivo, "utf8");
  if (antes.split(de).length !== 2) { console.log(`NO SE PUDO ${nombre}`); continue; }
  writeFileSync(archivo, antes.replace(de, a));
  const r = spawnSync("pnpm", ["exec", "vitest", "run", ...["rutas-correo", "formas-a-mano", "personas", "crear", "comprado"].map((x) => `${D}${x}.test.ts`), "src/llave/ingreso.test.ts", "src/llave/pagina.test.ts", "src/llave/aparato.test.ts", "src/llave/estado.test.ts", "src/llave/contrato-correo.test.ts"], { encoding: "utf8" });
  writeFileSync(archivo, antes);
  console.log(`${r.status === 0 ? "NO LO VIO" : "lo vio"}: ${nombre} ${/Tests .*/.exec(r.stdout)?.[0] ?? "sin cuenta"}`);
}
