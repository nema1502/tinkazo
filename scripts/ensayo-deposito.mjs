#!/usr/bin/env node
/**
 * El ensayo de los depósitos, sin dinero de verdad: en Base de prueba y Polygon de prueba calcula la cuenta de una persona, firma con una huella
 * imitada, le manda dólares de prueba, abre, cobra y comprueba los dos avisos. Después paga 20 centavos menos, la mitad, de más y dos veces. Todo con
 * el motor de verdad (`workers/patrocinio/src/qr-pack/ensayo-prueba.ts`).
 *
 *   ENSAYO_LLAVE_COBRO=0x... ENSAYO_LLAVE_PAGA=0x... node scripts/ensayo-deposito.mjs [--red base|polygon] [--cuentas]
 *
 * Son dos llaves hechas para esto, que nunca tuvieron dinero de verdad. La que cobra necesita comisión de prueba (0,001 ETH en Base de prueba y 2 POL
 * en Polygon de prueba). La que paga, comisión y 6 USDC de prueba en cada red. El fondo que completa lo que falta, que es otra cuenta y la
 * maneja la que cobra, 1 USDC de prueba en cada red. `--cuentas` dice las tres direcciones y termina, para cargarlas. Sale con 0 si todo salió bien, con 1 si algo salió mal y con 2 si falta algo para empezar. Se corre a mano antes de prender
 * (docs/operacion.md, El pack con un depósito), y no va en la revisión automática: depende de servidores ajenos.
 */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** `m`: los módulos del motor. `pedir`, `ahora` y `esperar` se cambian solo en su prueba. Devuelve con qué sale. */
export async function correr(m, { args, entorno, decir, pedir, ahora, esperar }) {
  const [llaveCobro, llavePaga] = [entorno.ENSAYO_LLAVE_COBRO ?? "", entorno.ENSAYO_LLAVE_PAGA ?? ""];
  const [cobra, paga] = [m.cuentaDeLaLlave(llaveCobro), m.cuentaDeLaLlave(llavePaga)];
  if (!cobra || !paga) {
    decir("Faltan ENSAYO_LLAVE_COBRO y ENSAYO_LLAVE_PAGA: dos llaves de prueba, de 32 bytes en hexadecimal.");
    return 2;
  }
  const pedida = args.includes("--red") ? `${args[args.indexOf("--red") + 1]}-de-prueba` : null;
  if (pedida && !m.REDES_DEL_ENSAYO.includes(pedida)) {
    decir("--red es base o polygon.");
    return 2;
  }
  decir(`Cobra: ${cobra}`);
  decir(`Fondo: ${m.cuentaDelFondo(cobra)}`);
  decir(`Paga:  ${paga}`);
  if (args.includes("--cuentas")) return 0;
  const mal = await m.ensayar({ llaveCobro, llavePaga, pedir, ahora, esperar, decir, ...(pedida ? { redes: [pedida] } : {}) });
  for (const x of mal) decir(`Salió mal: ${x}`);
  if (!mal.length) decir("Todo bien.");
  return mal.length ? 1 : 0;
}

async function cargar() {
  const { runnerImport } = await import("vite");
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const uno = async (ruta) => (await runnerImport(join(root, ruta), { root, configFile: false, logLevel: "error" })).module;
  return { ...(await uno("workers/patrocinio/src/qr-pack/firma-cobro.ts")), ...(await uno("workers/patrocinio/src/qr-pack/fondo.ts")), ...(await uno("workers/patrocinio/src/qr-pack/ensayo-prueba.ts")) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(
    await correr(await cargar(), {
      args: process.argv.slice(2),
      entorno: process.env,
      decir: (linea) => console.log(linea),
      pedir: (url, i) => fetch(url, { ...i, signal: AbortSignal.timeout(20_000) }),
      ahora: () => Date.now(),
      esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
    }),
  );
}
