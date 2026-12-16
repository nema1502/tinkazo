// Prepara, SOLO EN TESTNET, la cuenta patrocinadora del portero con su llave acotada:
//
//   - la cuenta patrocinadora P, fondeada por el grifo de testnet;
//   - la llave fría F con peso 2 (la que mueve el dinero) y la llave del Worker W con peso 1;
//   - umbrales bajo 1, medio 2, alto 2, y la llave propia de P con peso 0.
//
// Un fee-bump pide el umbral bajo (alcanza con W). Un pago pide el medio y cambiar las llaves,
// el alto: W sola no puede sacar el dinero, solo quemarlo en comisiones hasta lo cargado.
//
// También crea S, una cuenta que hace de "billetera de fondos de Pollar" de prueba: las cuentas
// de prueba con 0 XLM las abre S, así el portero las reconoce como abiertas por nuestra app.
//
// Con --llave, además, lo que necesita la llave de quien organiza en la corrida local (ver
// prueba-local/testnet-llave.mjs): el desplegador con su firmante frío y dos selladoras, con solo
// su reserva, la sorteadora, la cuenta propia de la renta (solo su reserva), la cuenta de referencia del primer día y otra que se deja archivar a
// propósito (dos cuentas de sellar de verdad, con una passkey del autenticador de programa). Con --fresca, además, una cuenta de
// sellar nueva para la tanda en vivo de la renta (`fresca`, que reemplaza a la anterior): nace con la vida mínima de la red de
// prueba, por debajo del umbral de la renta, así la tanda siempre tiene algo que extender. Va al
// bloque "llave" de .prueba.json. Es idempotente: crea solo lo que falta (también el firmante frío
// de un desplegador que nació sin él), y si ya está todo lo revisa. Si .prueba.json todavía no
// existe, primero hace lo de siempre.
//
// Ninguna semilla se pierde: se anotan en .prueba.json antes de pedirle fondos al grifo o de mandar
// nada, y cada escritura es atómica. Antes de reescribir .prueba.json por algo que se rehace
// (--rehacer, --rehacer-llave o algo a medio crear), lo que había se agrega a
// .prueba.anteriores.json, que tampoco se versiona y se comprueba legible antes de crear nada.
// .dev.vars se escribe al final, derivado de .prueba.json: si falta o no coincide, se vuelve a
// armar desde ahí, sin crear cuentas nuevas. Antes de reescribirlo (también al rehacer la base),
// su texto se agrega a .prueba.anteriores.json.
//
// Con un .prueba.json que no se puede leer, o con un .dev.vars sin su .prueba.json, no crea nada
// sin --rehacer, con --llave o sin ella: avisa y sale con 1.
//
// Todo lo que sale de este proceso, también lo del SDK de Stellar, va solo a la red de prueba, sin
// seguir redirecciones y con tope (prueba-local/red-de-prueba.mjs). Los errores se imprimen tapados
// (prueba-local/redactar.mjs).
//
// Escribe, fuera de lo versionado:
//   .dev.vars                (las variables y el secreto del Worker para `wrangler dev`)
//   .prueba.json             (las llaves que necesita probar.mjs, y con --llave las de la llave)
//   .prueba.anteriores.json  (lo que hubo antes en .prueba.json, cada vez que se rehízo algo)
//   <privado>                (un resumen para guardar fuera del repositorio, solo si se pasa --privado: dentro del
//                            repositorio solo en una ruta que git ignora, y se comprueba antes de crear nada)
//
// Uso:  node preparar-testnet.mjs [--rehacer] [--privado <ruta fuera del repositorio.md>]
//       node preparar-testnet.mjs --llave [--rehacer-llave] [--fresca]
// Las llaves de acá son de prueba: nunca se usan en otra red ni se reusan.

import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { archivar, archivarDevVars, devVarsDeLaBase, escribirAtomico, escribirBaseNueva, escribirPrueba, leerAnteriores, leerPrueba, planDeLaPreparacion, terminarBase } from "./prueba-local/archivo-de-prueba.mjs";
import { conGrifo, fetchDePrueba, instalarFetchDePrueba } from "./prueba-local/red-de-prueba.mjs";
import { crearRedactor, secretosParaRedactar } from "./prueba-local/redactar.mjs";
import { escribirResumenPrivado, revisarRutaPrivada } from "./prueba-local/ruta-de-estado.mjs";
import { FRASE, HORIZON, enviarYEsperar, servidor } from "./testnet.mjs";

// Antes de cualquier pedido: la política de salidas para todo el proceso, también para el SDK.
instalarFetchDePrueba();

const aqui = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const rehacer = args.includes("--rehacer");
const conLlave = args.includes("--llave");
const rehacerLlave = args.includes("--rehacer-llave");
const conFresca = args.includes("--fresca");
const dev = path.join(aqui, ".dev.vars");
const prueba = path.join(aqui, ".prueba.json");
const anteriores = path.join(aqui, ".prueba.anteriores.json");
/** Lo que se imprime de un error, tapado con los secretos de esta máquina. */
const redactor = crearRedactor(secretosParaRedactar(aqui));
/** Lo que se tapa, al día: lo de los archivos de prueba tal como están ahora (con lo que esta corrida ya anotó). */
const tapar = (x) => {
  redactor.sumar(secretosParaRedactar(aqui));
  return redactor.texto(x);
};
// El resumen privado lleva todas las semillas de la base: fuera del repositorio o en una ruta que git ignora, comprobado antes
// de crear nada.
let privado = args.includes("--privado") ? args[args.indexOf("--privado") + 1] : null;
if (privado !== null) {
  try {
    privado = revisarRutaPrivada(privado ?? "");
  } catch (e) {
    console.error(redactor.texto(String(e?.message ?? e)));
    process.exit(1);
  }
}

/**
 * .dev.vars desde la base que está en .prueba.json, que es la que manda: no crea nada. Si ya está igual no lo toca; si
 * falta o no coincide (por ejemplo, quedó de una base anterior o se retocó a mano), lo vuelve a escribir, y antes guarda el
 * de antes en .prueba.anteriores.json.
 */
function asegurarDevVars(datos) {
  const texto = devVarsDeLaBase(datos, Keypair.fromSecret(datos.pollarDePrueba).publicKey());
  const hay = fs.existsSync(dev) ? fs.readFileSync(dev, "utf8").replace(/\r\n/g, "\n") : null;
  if (hay === texto) return false;
  if (hay !== null) archivarDevVars(dev, anteriores, ".dev.vars no coincidía con .prueba.json");
  escribirAtomico(dev, texto);
  console.log(hay === null ? ".dev.vars armado desde .prueba.json (las cuentas de testnet siguen valiendo)." : ".dev.vars no coincidía con .prueba.json: el de antes quedó en .prueba.anteriores.json y se armó de nuevo desde .prueba.json.");
  return true;
}

async function prepararBase() {
  const P = Keypair.random(); // la cuenta patrocinadora; su llave propia se anula al terminar
  const F = Keypair.random(); // llave fría, peso 2
  const W = Keypair.random(); // llave del Worker, peso 1
  const S = Keypair.random(); // billetera de fondos de Pollar, de mentira
  const adminToken = randomBytes(24).toString("hex");
  const base = { patrocinadora: P.publicKey(), fria: F.secret(), worker: W.secret(), pollarDePrueba: S.secret(), adminToken };
  // Lo nuevo, al redactor apenas nace: un error de acá en adelante no lo puede mostrar.
  redactor.sumar([P.secret(), F.secret(), W.secret(), S.secret(), adminToken]);
  // El .dev.vars de antes, si hay, a .prueba.anteriores.json: al final se reescribe con la base nueva.
  archivarDevVars(dev, anteriores, "se rehízo la base");
  // Las semillas primero: a .prueba.json (lo de antes, con todo lo de la llave, a .prueba.anteriores.json) antes de
  // pedirle nada al grifo. Queda marcada a medio crear hasta que la red confirma la cuenta.
  escribirBaseNueva(prueba, anteriores, base);

  console.log("pidiendo fondos al grifo de testnet…");
  await conGrifo(P);
  await conGrifo(S);
  await conGrifo(F);

  const cuenta = await servidor.getAccount(P.publicKey());
  const tx = new TransactionBuilder(cuenta, { fee: "1000", networkPassphrase: FRASE })
    .addOperation(Operation.setOptions({ signer: { ed25519PublicKey: F.publicKey(), weight: 2 } }))
    .addOperation(Operation.setOptions({ signer: { ed25519PublicKey: W.publicKey(), weight: 1 } }))
    .addOperation(Operation.setOptions({ masterWeight: 0, lowThreshold: 1, medThreshold: 2, highThreshold: 2 }))
    .setTimeout(120)
    .build();
  tx.sign(P);
  await enviarYEsperar(tx);

  // Se comprueba lo que quedó escrito en la cadena, no lo que se mandó.
  const leida = await (await fetchDePrueba(`${HORIZON}/accounts/${P.publicKey()}`)).json();
  const pesos = Object.fromEntries(leida.signers.map((f) => [f.key, f.weight]));
  const t = leida.thresholds;
  console.log("pesos en la cadena:", JSON.stringify(pesos), "umbrales:", JSON.stringify(t));
  if (pesos[P.publicKey()] !== 0 || pesos[F.publicKey()] !== 2 || pesos[W.publicKey()] !== 1 || t.low_threshold !== 1 || t.med_threshold !== 2 || t.high_threshold !== 2) {
    throw new Error("la cuenta patrocinadora no quedó como se esperaba");
  }

  terminarBase(prueba);
  // Lo que se deriva de las semillas, al final.
  asegurarDevVars(leerPrueba(prueba));

  const md = `# El portero en testnet: cuentas y llaves de prueba

**SOLO TESTNET, nunca reusar.** Creadas por \`workers/patrocinio/preparar-testnet.mjs\`. Estas llaves no valen nada y no se usan en ninguna otra red.

| | Cuenta | Llave secreta | Qué es |
|---|---|---|---|
| P | \`${P.publicKey()}\` | \`${P.secret()}\` | La cuenta patrocinadora. Su llave propia quedó con peso 0: no firma nada. |
| F | \`${F.publicKey()}\` | \`${F.secret()}\` | Llave fría, peso 2 sobre P. Mueve el dinero. |
| W | \`${W.publicKey()}\` | \`${W.secret()}\` | Llave del Worker, peso 1 sobre P. Solo puede firmar fee-bump. Va como secreto de \`wrangler dev\` (\`.dev.vars\`). |
| S | \`${S.publicKey()}\` | \`${S.secret()}\` | "Billetera de fondos de Pollar" de prueba: abre cuentas con 0 XLM y las patrocina. |

Umbrales de P: bajo 1, medio 2, alto 2.
\`ADMIN_TOKEN\` del Worker de prueba: \`${adminToken}\`

Creada el ${new Date().toISOString().slice(0, 10)}.
`;
  if (privado) {
    try {
      escribirResumenPrivado(privado, md);
      console.log("resumen guardado en", privado);
    } catch (e) {
      console.log("no se pudo guardar el resumen privado:", tapar(String(e?.message ?? e)));
    }
  }
  console.log("listo. P =", P.publicKey(), " W =", W.publicKey(), " F =", F.publicKey(), " S =", S.publicKey());
}

/** Lo de la llave, paso a paso: cada parte se anota en .prueba.json antes de mandar nada, así nada fondeado queda sin su llave. */
async function prepararLlave() {
  const { crearCuentaDeLaRenta, crearCuentaDeSellar, crearCuentasDeLaLlave, sumarFrioAlDesplegador } = await import("./prueba-local/testnet-llave.mjs");
  const { correrPrevio } = await import("./prueba-local/previo.mjs");
  let datos = leerPrueba(prueba);
  const escribir = () => escribirPrueba(prueba, datos);
  const rehacerSinPerder = (motivo, quitar) => {
    archivar(prueba, anteriores, motivo);
    quitar();
    escribir();
  };
  if (datos.llave && rehacerLlave) rehacerSinPerder("se rehízo la llave (--rehacer-llave)", () => delete datos.llave);
  if (datos.llave && datos.llave.estado !== "lista") {
    console.log("la llave quedó a medio crear antes: se crea de nuevo (lo de antes queda en .prueba.anteriores.json)");
    rehacerSinPerder("la llave quedó a medio crear", () => delete datos.llave);
  }
  if (!datos.llave) {
    console.log("creando el desplegador con su firmante frío, las dos selladoras y la sorteadora en la red de prueba…");
    await crearCuentasDeLaLlave({
      patrocinadora: datos.patrocinadora,
      guardar: (llave) => {
        datos.llave = llave;
        escribir();
      },
    });
    console.log(`  desplegador ${datos.llave.desplegador.cuenta}`);
    datos.llave.selladoras.cuentas.forEach((c, i) => console.log(`  selladora ${i + 1}  ${c}`));
    console.log(`  sorteadora  ${datos.llave.sorteadora.cuenta}`);
  }
  if (!datos.llave.desplegador.fria) {
    console.log("el desplegador nació sin su firmante frío: se le suma con set_options, sin cambiar la cuenta…");
    const r = await sumarFrioAlDesplegador({
      desplegador: datos.llave.desplegador,
      patrocinadora: datos.patrocinadora,
      friaDeLaPatrocinadora: datos.fria,
      guardar: (cambios) => {
        Object.assign(datos.llave.desplegador, cambios);
        escribir();
      },
    });
    console.log(`  firmante frío ${r.frio} con peso 2; la maestra (la llave del Worker) con 1; umbrales 1, 1 y 2; saldo ${Number(r.saldo) / 1e7} XLM`);
  }
  // La cuenta propia de la renta: si quedó a medio crear, otra (lo de antes queda en .prueba.anteriores.json); si falta, se crea.
  if (datos.llave.renta && datos.llave.renta.estado !== "lista") {
    console.log("la cuenta de la renta quedó a medio crear antes: se crea de nuevo (lo de antes queda en .prueba.anteriores.json)");
    rehacerSinPerder("la cuenta de la renta quedó a medio crear", () => delete datos.llave.renta);
  }
  if (!datos.llave.renta) {
    console.log("creando la cuenta propia de la renta (solo su reserva) en la red de prueba…");
    await crearCuentaDeLaRenta({
      patrocinadora: datos.patrocinadora,
      guardar: (renta) => {
        datos.llave.renta = renta;
        escribir();
      },
    });
    console.log(`  renta ${datos.llave.renta.cuenta}`);
  }
  for (const etiqueta of ["referencia", "archivar"]) {
    const r = datos.llave[etiqueta];
    if (r?.estado === "creada") continue;
    if (r) rehacerSinPerder(`la cuenta de sellar "${etiqueta}" quedó a medio crear`, () => delete datos.llave[etiqueta]);
    console.log(`creando la cuenta de sellar "${etiqueta}" (desplegador propio, pagada por la patrocinadora)…`);
    const hecha = await crearCuentaDeSellar({
      etiqueta,
      desplegador: datos.llave.desplegador.clave,
      patrocinadora: datos.patrocinadora,
      firmaPatrocinadora: datos.worker,
      guardar: (registro) => {
        datos.llave[etiqueta] = registro;
        escribir();
      },
    });
    console.log(`  ${etiqueta}  ${hecha.cuenta}  ledger ${hecha.nacimiento.ledger}  sobre ${hecha.nacimiento.hash.slice(0, 12)}…  (el RPC la encuentra por el hash de la interna: ${hecha.rpcPorHashInterno})`);
  }
  // Con --fresca, una cuenta de sellar nueva para la tanda de la renta: nace con la vida mínima, así hay algo que extender. La de
  // antes (que ya extendió una tanda) queda en .prueba.anteriores.json.
  if (conFresca) {
    if (datos.llave.fresca) rehacerSinPerder("una cuenta fresca nueva para la tanda de la renta", () => delete datos.llave.fresca);
    console.log("creando una cuenta de sellar fresca para la tanda de la renta (desplegador propio, pagada por la patrocinadora)…");
    const hecha = await crearCuentaDeSellar({
      etiqueta: "fresca",
      desplegador: datos.llave.desplegador.clave,
      patrocinadora: datos.patrocinadora,
      firmaPatrocinadora: datos.worker,
      guardar: (registro) => {
        datos.llave.fresca = registro;
        escribir();
      },
    });
    console.log(`  fresca  ${hecha.cuenta}  ledger ${hecha.nacimiento.ledger}`);
  }
  process.exitCode = await correrPrevio(leerPrueba(prueba), { conLlave: true });
}

// Antes de crear nada: el archivo de anteriores tiene que poder leerse, o no habría dónde guardar lo que se reemplace.
try {
  leerAnteriores(anteriores);
  const actual = leerPrueba(prueba);
  const plan = planDeLaPreparacion({ actual, hayDevVars: fs.existsSync(dev), rehacer, conLlave });
  if (plan.detener) {
    console.log(plan.detener);
    process.exitCode = 1;
  } else {
    // Una base que falta o quedó a medio crear se vuelve a hacer: la de antes queda en .prueba.anteriores.json.
    if (plan.base) await prepararBase();
    else if (!asegurarDevVars(actual) && !conLlave) console.log(".dev.vars ya existe: no se rehace sin --rehacer (las llaves de testnet siguen valiendo).");
    if (plan.llave) await prepararLlave();
  }
} catch (e) {
  console.error(tapar(e));
  process.exitCode = 1;
}
