#!/usr/bin/env node
/**
 * Corre `probar.mjs` contra el Worker de la sala levantado en esta máquina con `wrangler dev`, con todo lo de afuera imitado
 * (ver `entrada.mjs`): sin red, sin secretos reales, sin tocar la nube.
 *
 *   node workers/sala/prueba-local/correr.mjs                lo de Tus campañas, una campaña de personas y el lugar del día (unos 5 minutos)
 *   node workers/sala/prueba-local/correr.mjs --completo     la prueba de siempre y además todo lo anterior (unos 8 minutos)
 *   node workers/sala/prueba-local/correr.mjs --solo-personas  solo la campaña de personas (`personas.mjs`, un minuto)
 *   node workers/sala/prueba-local/correr.mjs --solo-lugar   solo el lugar del día y la activación (`lugar.mjs`, un minuto)
 *
 * Las llaves salen al azar en cada corrida y no se guardan: la de firmar queda en el entorno de la prueba y la pública en la
 * configuración temporal, dentro de `.wrangler/prueba-local/` (que git ignora). Termina con error si algo falló.
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { ed25519 } from "@noble/curves/ed25519.js";
import { Keypair } from "@stellar/stellar-sdk/base";
import { POR_DIA, losDeLaPrueba, probarApagado, probarPrendido } from "./lugar.mjs";
import { CLIENTE, VIDA_MS, probarPersonas } from "./personas.mjs";
import { AQUI, RAIZ, SALA, levantar } from "./servidor.mjs";

const completo = process.argv.includes("--completo");
const soloLugar = process.argv.includes("--solo-lugar");
const soloPersonas = process.argv.includes("--solo-personas");
const hexa = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const secreta = ed25519.utils.randomSecretKey();
const publica = hexa(ed25519.getPublicKey(secreta));
const carpeta = join(RAIZ, ".wrangler", "prueba-local", `corrida-${Date.now()}`);
mkdirSync(carpeta, { recursive: true });

let servidor = null;
const apagar = () => servidor?.apagar();
// Fuera de Windows wrangler vive en su propio grupo: si este guion muere por cualquiera de estas señales, hay que apagarlo acá.
for (const senal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(senal, () => {
    apagar();
    process.exit(130);
  });
}

/** `probar.mjs` contra la sala con su configuración de siempre. Devuelve su código. */
async function probarLaSala() {
  servidor = await levantar({
    main: join(AQUI, "entrada.mjs"),
    persistir: join(carpeta, "almacen"),
    carpeta,
    extra: {
      VIDA_PRUEBA_MS: "600000",
      LLAVE_CAMPANAS_PRUEBA: publica,
      // Un valor inventado en el momento: la sala solo lo usa para armar el cliente del proveedor, que acá es una imitación.
      POLLAR_SECRETO: `prueba-local-${hexa(crypto.getRandomValues(new Uint8Array(12)))}`,
    },
  });
  console.log(`wrangler dev arriba en ${servidor.base} (pid ${servidor.pid}, ${servidor.wrangler})`);
  const args = [join(SALA, "probar.mjs"), servidor.base, completo ? "--tus-campanas" : "--solo-tus-campanas"];
  const codigo = await new Promise((listo) => {
    const hijo = spawn(process.execPath, args, {
      stdio: "inherit",
      env: { ...process.env, CAMPANA_LLAVE_PRUEBA: hexa(secreta) },
    });
    hijo.on("exit", (c) => listo(c ?? 1));
  });
  await apagar();
  console.log(`\nSalida de wrangler en ${servidor.registro}`);
  return codigo;
}

/** Cuenta las fallas de una parte. */
function contador() {
  const c = { fallas: 0 };
  return Object.assign(c, {
    check: (nombre, ok, detalle = "") => {
      if (!ok) c.fallas++;
      console.log(`${ok ? "OK   " : "FALLA"} ${nombre}${!ok && detalle ? ` (${detalle})` : ""}`);
    },
  });
}

/** Una campaña de personas, con la vida de la sala acortada para ver su alarma. Devuelve cuántas fallaron. */
async function probarLasPersonas() {
  const cuenta = contador();
  console.log("\n== Una campaña de personas");
  servidor = await levantar({
    main: join(AQUI, "entrada.mjs"),
    persistir: join(carpeta, "almacen-personas"),
    carpeta,
    etiqueta: "personas",
    extra: { VIDA_PRUEBA_MS: String(VIDA_MS), LLAVE_CAMPANAS_PRUEBA: publica, GOOGLE_CLIENT_ID: CLIENTE, POLLAR_SECRETO: `prueba-local-${hexa(crypto.getRandomValues(new Uint8Array(12)))}` },
  });
  await probarPersonas(servidor.base, { organiza: Keypair.random().publicKey(), secreta }, cuenta.check);
  await apagar();
  return cuenta.fallas;
}

/** El lugar del día y la activación: primero apagado, como se publica, y después prendido sobre el mismo almacén. Devuelve cuántas fallaron. */
async function probarElLugar() {
  // Los lugares se cuentan por día UTC: cerca de la medianoche se espera al día nuevo.
  const queda = 86_400_000 - (Date.now() % 86_400_000);
  if (queda < 180_000) await new Promise((r) => setTimeout(r, queda + 1_000));
  const cuenta = contador();
  const x = losDeLaPrueba([Keypair.random().publicKey(), Keypair.random().publicKey()]);
  const secretos = {
    POLLAR_SECRETO: `prueba-local-${hexa(crypto.getRandomValues(new Uint8Array(12)))}`,
    SALA_SECRETO: `prueba-local-${hexa(crypto.getRandomValues(new Uint8Array(24)))}`,
    CAMPANAS_LLAVE_AUTO: hexa(secreta),
  };
  const partes = [
    ["apagado", probarApagado, { PRECIO_EMPRESA: "0" }],
    ["prendido", probarPrendido, { PRECIO_EMPRESA: "1", CAMPANAS_POR_DIA: POR_DIA }],
  ];
  for (const [etiqueta, probar, variables] of partes) {
    console.log(`\n== El lugar del día, ${etiqueta}`);
    servidor = await levantar({ main: join(AQUI, "entrada.mjs"), persistir: join(carpeta, "almacen-lugar"), carpeta, etiqueta, extra: { ...secretos, ...variables } });
    await probar(servidor.base, x, cuenta.check);
    // El segundo arranque abre el mismo almacén: se espera a que el primero lo suelte.
    await apagar();
  }
  return cuenta.fallas;
}

try {
  const codigo = soloLugar || soloPersonas ? 0 : await probarLaSala();
  const fallas = (soloLugar ? 0 : await probarLasPersonas()) + (soloPersonas ? 0 : await probarElLugar());
  console.log(fallas ? `\n${fallas} FALLAS en la campaña de personas o el lugar del día` : "\nLa campaña de personas y el lugar del día, todo en verde");
  process.exit(codigo || (fallas ? 1 : 0));
} catch (e) {
  await apagar();
  console.error(String(e?.message ?? e));
  process.exit(2);
}
