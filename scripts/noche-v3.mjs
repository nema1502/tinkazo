#!/usr/bin/env node
/**
 * Una noche entera del contrato v3 en la red de prueba pública, con cuentas nuevas y los números de drand de verdad.
 *
 *   node scripts/noche-v3.mjs [--guardar carpeta] [--salida carpeta]
 *
 *   --guardar   deja ahí las llaves de las cuentas de la noche y el evento con su secreto. Tiene que estar afuera de cualquier
 *               repositorio. Sin esto, las llaves viven solo en la memoria de la corrida.
 *   --salida    deja ahí el resumen, los números de cada transacción y el recibo. Nada de eso es secreto.
 *
 * La aplicación (src/evento-v3) abre, sella tres tandas, graba y cierra. En el medio se manda lo que tiene que fallar, y cada cosa falla
 * con su error y sin cambiar nada. Al terminar se rehace el evento desde la red con otras dos cuentas, se miran la hora que lee el
 * contrato, el número de sala y la clave durable, y se arma el recibo: tal cual da verde, y con una cosa cambiada, rojo.
 *
 * Es otra cosa que scripts/ensayo-v3.mjs, que corre en una red propia y no habla con ninguna pública. Acá no se elige la red: es la de
 * prueba, con el contrato de src/stellar/deployments.json, y si la red contesta que es otra no se crea ni una cuenta. Tarda unos cinco
 * minutos y no hace falta instalar nada fuera del repositorio.
 *
 * Salidas: 0 todo dio, 1 algo quedó en rojo o no se pudo mirar, 2 una opción mal escrita.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { FALLA_DE_USO, correrLaNoche } from "./lib/noche-v3/correr.mjs";

let opciones;
try {
  ({ values: opciones } = parseArgs({ options: { guardar: { type: "string" }, salida: { type: "string" } } }));
} catch (e) {
  console.error(`${e.message}\n${FALLA_DE_USO}`);
  process.exit(2);
}

const empezo = Date.now();
const decir = (texto) => console.log(`${String(Math.round((Date.now() - empezo) / 1000)).padStart(5)} s  ${texto}`);
let fin;
try {
  fin = await correrLaNoche({ decir, guardar: opciones.guardar });
} catch (e) {
  if (process.env.NOCHE_TRAZA) console.error(e);
  fin = { bien: false, texto: `Se cortó: ${e.message}`, datos: { corte: String(e.message) } };
}
const resumen = `## Una noche en la red de prueba\n\n**${fin.bien ? "En verde" : "En rojo"}**, en ${((Date.now() - empezo) / 60_000).toFixed(1).replace(".", ",")} minutos.\n\n${fin.texto}\n`;
console.log(`\n${resumen}`);
if (opciones.salida) {
  const carpeta = resolve(opciones.salida);
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(join(carpeta, "noche.md"), resumen);
  writeFileSync(join(carpeta, "noche.json"), `${JSON.stringify(fin.datos, (_, v) => (typeof v === "bigint" ? String(v) : v), 1)}\n`);
  if (fin.recibo) writeFileSync(join(carpeta, "recibo.json"), `${JSON.stringify(fin.recibo, null, 1)}\n`);
}
process.exit(fin.bien ? 0 : 1);
