#!/usr/bin/env node
/**
 * La página de salida de punta a punta: un Chrome con la huella imitada por el propio navegador, contra la red de prueba de Stellar.
 *
 * En cada caso nace una cuenta con una huella nueva, le llegan dólares de prueba, y la página la encuentra sola y saca todo. En todos están
 * bloqueadas las direcciones de Tinkazo, y al final se comprueba con quién habló la página y dónde quedó la plata, preguntándole a la red.
 *
 *   cuenta      a otra cuenta de Stellar, desde un enlace con trampa
 *   casa        a una dirección de Base, por el puente: primero un dólar y después el resto
 *   caido       con uno de los dos servidores de la red sin contestar
 *   miente      con uno que dice que no hay nada
 *   dormida     con los dos sin mostrar la cuenta, como cuando duerme
 *   de-nadie    una huella que no es de ninguna cuenta
 *   sumado      desde un segundo aparato, que trae la dirección guardada en su llave
 *   otra        sin el servicio gratis: paga otra billetera del navegador
 *   pedido      sin el servicio gratis: lo manda otra persona, con lo que le pasaron
 *   anulado     pasa un pedido, vuelve atrás y lo anula: quien lo tiene ya no lo puede mandar
 *
 *   node workers/salida/prueba-local/recorrido.mjs [caso …] [--salida carpeta]
 *
 * Solo habla con la red de prueba. Las llaves nacen y mueren en cada corrida, y no se escriben en ningún lado. Sale con 1 si algo no dio. No corre en
 * la CI: esa red se corta y se reinicia, y eso no dice nada del código.
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Address, Asset, Keypair, nativeToScVal, Operation, rpc, scValToNative, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { runnerImport } from "vite";
import { enLaPagina as correrEnLaPagina, launch, sleep } from "../../../scripts/lib/browser.mjs";
import { armar } from "../armar.mjs";
import { servir } from "../servir.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const cargar = async (ruta) => (await runnerImport(join(RAIZ, ruta), { root: RAIZ, configFile: false, logLevel: "error" })).module;
const { lugarDePrueba } = await cargar("workers/salida/pagina/lugares.ts");
const { conMayusculas } = await cargar("src/dolares/destino.ts");
const { direccionDeLaLlave } = await cargar("src/llave/nacimiento.ts");
const { leerPedido } = await cargar("workers/salida/pagina/pedido.ts");
const { funcionDe } = await cargar("src/dolares/armar.ts");
const { usuarioConCuenta } = await cargar("src/llave/numero-de-usuario.ts");
const { bytesDelFirmante, credencialesDe, derA64, entradaFirmada, firmaDeLaEntrada, firmanteExterno, resumenDeEntrada } = await cargar("src/llave/firma.ts");
const { funcionDeCreacion } = await cargar("workers/patrocinio/src/llave/lista-blanca-crear.ts");

const args = process.argv.slice(2);
const donde = args.includes("--salida") ? args.splice(args.indexOf("--salida"), 2)[1] : join(RAIZ, ".evidence", "salida");
const TODOS = ["cuenta", "casa", "caido", "miente", "dormida", "de-nadie", "sumado", "otra", "pedido", "anulado"];
const casos = args.length ? args : TODOS;
if (casos.some((c) => !TODOS.includes(c))) {
  console.error(`Los casos son: ${TODOS.join(", ")}`);
  process.exit(64);
}
mkdirSync(donde, { recursive: true });

const anotado = [];
const check = (caso, que, bien, detalle = "") => {
  anotado.push({ caso, que, bien: !!bien, detalle: String(detalle) });
  console.log(`${bien ? "ok " : "MAL"} ${caso}: ${que}${detalle !== "" ? ` (${detalle})` : ""}`);
};

// ---------- la red de prueba, desde acá ----------

const { dolares: red, circle, cuenta: codigos, gratis } = lugarDePrueba("", "");
if (red.passphrase !== "Test SDF Network ; September 2015") throw new Error("esto no es la red de prueba");
const servidor = new rpc.Server(red.servidores[0]);
const USDC = new Asset("USDC", red.emisor), DOLAR = 10_000_000n;
const quienes = Object.fromEntries(["desplegador", "empresa", "destino", "varial", "ladron"].map((n) => [n, Keypair.random()]));
const dir = (a) => Address.fromString(a).toScVal(), i128 = (n) => nativeToScVal(n, { type: "i128" });
const invocar = (contrato, funcion, argumentos) => xdr.HostFunction.hostFunctionTypeInvokeContract(new xdr.InvokeContractArgs({ contractAddress: Address.fromString(contrato).toScAddress(), functionName: funcion, args: argumentos }));

/** Insiste con lo que la red de prueba corta a cada rato. */
async function insistir(que, hacer, veces = 6) {
  for (let vez = 1; ; vez++) {
    try {
      return await hacer();
    } catch (e) {
      if (vez >= veces) throw new Error(`${que}: ${e.message}`);
      await sleep(1_500 * vez);
    }
  }
}
async function enviar(t) {
  const s = await insistir("mandar", async () => {
    const r = await servidor.sendTransaction(t);
    if (r.status === "TRY_AGAIN_LATER") throw new Error("la red está llena");
    return r;
  });
  if (s.status === "ERROR") throw new Error(`la red no la aceptó: ${JSON.stringify(s.errorResult?.result ?? {})}`);
  const r = await servidor.pollTransaction(s.hash, { attempts: 40 });
  if (r.status !== "SUCCESS") throw new Error(`entró y falló: ${s.hash} ${r.status}`);
  return s.hash;
}
async function mandar(quien, ops, { prueba = false } = {}) {
  const b = new TransactionBuilder(await insistir("leer la cuenta", () => servidor.getAccount(quien.publicKey())), { fee: "200000", networkPassphrase: red.passphrase }).setTimeout(120);
  for (const op of ops) b.addOperation(op);
  const t = prueba ? await insistir("probar", () => servidor.prepareTransaction(b.build())) : b.build();
  t.sign(quien);
  return enviar(t);
}
const llamar = (quien, func, auth) => mandar(quien, [Operation.invokeHostFunction({ func, auth: auth ?? [] })], { prueba: true });
const grifo = (g) => insistir("el grifo", async () => { const r = await fetch(`https://friendbot.stellar.org?addr=${g}`); if (!r.ok && r.status !== 400) throw new Error(String(r.status)); });
async function dolaresDe(c) {
  const t = new TransactionBuilder(await servidor.getAccount(quienes.desplegador.publicKey()), { fee: "100", networkPassphrase: red.passphrase }).addOperation(Operation.invokeHostFunction({ func: invocar(red.dolar, "balance", [dir(c)]), auth: [] })).setTimeout(60).build();
  const s = await insistir("leer un saldo", () => servidor.simulateTransaction(t));
  return BigInt(scValToNative(s.result.retval));
}

async function preparar() {
  await Promise.all(Object.entries(quienes).filter(([n]) => n !== "ladron").map(([, k]) => grifo(k.publicKey())));
  const camino = await insistir("cuánto sale", async () => (await (await fetch(`${red.horizon}/paths/strict-receive?source_assets=native&destination_asset_type=credit_alphanum4&destination_asset_code=USDC&destination_asset_issuer=${red.emisor}&destination_amount=40`)).json())._embedded.records[0]);
  await Promise.all([
    mandar(quienes.empresa, [
      Operation.changeTrust({ asset: USDC }),
      Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: (Number(camino.source_amount) * 1.3).toFixed(7), destination: quienes.empresa.publicKey(), destAsset: USDC, destAmount: "40", path: camino.path.map((p) => (p.asset_type === "native" ? Asset.native() : new Asset(p.asset_code, p.asset_issuer))) }),
    ]),
    mandar(quienes.destino, [Operation.changeTrust({ asset: USDC })]),
  ]);
  console.log("La empresa de prueba compró 40 dólares de prueba.");
}

// ---------- el navegador ----------

const TECLADO_DE_HUELLA = { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true };
/** Donde nacen las huellas: una página vacía del mismo nombre. La de salida no puede crear ninguna, a propósito. */
const cuna = createServer((_, da) => da.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>cuna</title>"));
await new Promise((r) => cuna.listen(0, "localhost", r));
const CUNA = `http://localhost:${cuna.address().port}/`;

const armada = await armar({ red: "prueba", desplegador: quienes.desplegador.publicKey() });
const sitio = await servir(armada);
const navegador = await launch({ port: Number(process.env.CDP_PORT ?? 9731), width: 390, height: 844, exige3D: false });

const turnos = new WeakMap();
/** Corre algo adentro de la página, de a uno por pestaña: cada uno suelta al terminar lo que tomó, y dos a la vez se sacarían la ventana. */
function enLaPagina(cdp, fn, ...con) {
  const va = (turnos.get(cdp) ?? Promise.resolve()).then(() => correrEnLaPagina(cdp, fn, ...con));
  turnos.set(cdp, va.catch(() => undefined));
  return va;
}
/** Mira la página cada rato hasta que `fn` dé algo, o hasta el tope. Lo que le hace falta va como argumento, nunca pegado al código. */
async function hastaQue(cdp, topeMs, fn, ...con) {
  for (const fin = Date.now() + topeMs; Date.now() < fin; await sleep(150)) {
    // Mientras cambia de dirección la página no contesta.
    if (await enLaPagina(cdp, fn, ...con).catch(() => false)) return true;
  }
  return false;
}

class Pestana {
  hosts = new Set();
  frenados = new Set();
  camino = [];
  #fotos = 0;
  constructor(caso, nombre) {
    this.caso = caso;
    this.nombre = nombre;
  }
  static async abrir(caso, { nombre = caso, sinTinkazo = true, bloquear = [], ancho = 390, alto = 844, huella = true } = {}) {
    const p = new Pestana(caso, nombre);
    p.cdp = await navegador.open("about:blank");
    const { cdp } = p;
    cdp.ws.addEventListener("message", (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === "Network.requestWillBeSent" && /^http/.test(m.params.request.url)) p.hosts.add(new URL(m.params.request.url).host);
      if (m.method === "Network.loadingFailed" && m.params.blockedReason) p.frenados.add(m.params.blockedReason);
    });
    await cdp.send("Network.enable");
    await cdp.send("Network.setBlockedURLs", { urls: [...(sinTinkazo ? ["*tinkazo*"] : []), ...bloquear] });
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: 2, mobile: true });
    // Una pestaña de Chrome sin ventana puede creerse sin foco, y ahí la huella falla.
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await cdp.send("Page.bringToFront");
    if (huella) {
      await cdp.send("WebAuthn.enable", { enableUI: false });
      p.autenticador = (await cdp.send("WebAuthn.addVirtualAuthenticator", { options: TECLADO_DE_HUELLA })).authenticatorId;
    }
    return p;
  }
  /** Nace una huella en este aparato. `usuario`: lo que lleva guardado. */
  async nacerHuella(usuario = [...randomBytes(16)]) {
    await this.#ir(CUNA);
    const c = await enLaPagina(
      this.cdp,
      async (id, desafio) => {
        const llave = await navigator.credentials.create({
          publicKey: {
            challenge: Uint8Array.from(desafio),
            rp: { id: "localhost", name: "Tinkazo" },
            user: { id: Uint8Array.from(id), name: "Ana", displayName: "Ana" },
            pubKeyCredParams: [{ type: "public-key", alg: -7 }],
            authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", requireResidentKey: true, userVerification: "required" },
          },
        });
        return { credencial: [...new Uint8Array(llave.rawId)], llave: [...new Uint8Array(llave.response.getPublicKey()).slice(-65)] };
      },
      usuario,
      [...randomBytes(32)],
    );
    return { credencial: Uint8Array.from(c.credencial), llave: Uint8Array.from(c.llave) };
  }
  /** La huella firma algo, fuera de la página de salida: para sumar otro aparato a la cuenta. */
  async firmar(h, desafio) {
    await this.#ir(CUNA);
    const f = await enLaPagina(
      this.cdp,
      async (id, d) => {
        const r = (await navigator.credentials.get({ publicKey: { challenge: Uint8Array.from(d), rpId: "localhost", allowCredentials: [{ type: "public-key", id: Uint8Array.from(id) }], userVerification: "required" } })).response;
        return [r.authenticatorData, r.clientDataJSON, r.signature].map((b) => [...new Uint8Array(b)]);
      },
      [...h.credencial],
      [...desafio],
    );
    const [authenticatorData, clientDataJSON, der] = f.map((b) => Uint8Array.from(b));
    return { authenticatorData, clientDataJSON, firma: derA64(der) };
  }
  async #ir(url) {
    await this.cdp.send("Page.navigate", { url });
    if (!(await hastaQue(this.cdp, 15_000, (o) => document.readyState === "complete" && location.origin === o, new URL(url).origin))) throw new Error(`no abrió ${url}`);
  }
  async salida(cola = "") {
    this.hosts.clear();
    await this.#ir(`${sitio.direccion}/${cola}`);
    await this.en("inicio");
  }
  async #ve() {
    return enLaPagina(this.cdp, () => {
      const main = document.querySelector("main");
      return main && { en: main.dataset.en, titulo: main.querySelector("h1")?.textContent ?? "", texto: main.textContent ?? "", desborda: document.documentElement.scrollWidth > window.innerWidth };
    });
  }
  /** Espera una pantalla. Saca una foto al llegar. */
  async en(...pantallas) {
    const tope = Date.now() + 150_000;
    for (let visto = ""; ; ) {
      const v = await this.#ve().catch(() => null);
      if (v && v.en !== visto) {
        visto = v.en;
        if (this.camino.at(-1) !== v.en) this.camino.push(v.en);
      }
      if (v && pantallas.includes(v.en)) {
        await this.foto(v.en);
        if (v.desborda) check(this.caso, `${v.en} entra en la pantalla`, false);
        return v;
      }
      if (Date.now() > tope) {
        await this.foto("se-quedo");
        throw new Error(`esperaba ${pantallas.join(" o ")} y quedó en ${v?.en}: ${v?.texto?.slice(0, 200)}`);
      }
      await sleep(120);
    }
  }
  foto(que) {
    return this.cdp.screenshot(join(donde, `${this.nombre}-${String(++this.#fotos).padStart(2, "0")}-${que}.png`));
  }
  /** Toca un botón con el dedo, en su lugar de la pantalla. */
  async tocar(texto) {
    const c = await enLaPagina(
      this.cdp,
      (t) => {
        const b = [...document.querySelectorAll("button:not([hidden])")].find((x) => x.textContent?.includes(t));
        if (!b) return null;
        b.scrollIntoView({ block: "center" });
        const r = b.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      },
      texto,
    );
    if (!c) throw new Error(`no está el botón ${texto}: ${JSON.stringify(await this.#ve())}`);
    const raton = { ...c, button: "left", clickCount: 1 };
    await this.cdp.send("Input.dispatchMouseEvent", { ...raton, type: "mousePressed" });
    await this.cdp.send("Input.dispatchMouseEvent", { ...raton, type: "mouseReleased" });
  }
  async escribir(texto) {
    await enLaPagina(this.cdp, () => document.querySelector("textarea")?.focus());
    await this.cdp.send("Input.insertText", { text: texto });
  }
  campo() {
    return enLaPagina(this.cdp, () => document.querySelector("textarea")?.value ?? null);
  }
  /** Cambia lo que contestan unos servidores, en el camino. `cambiar(metodo, respuesta)` devuelve la nueva, o null para dejarla. */
  async intervenir(servidores, cambiar) {
    this.cdp.ws.addEventListener("message", async (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method !== "Fetch.requestPaused") return;
      const { requestId, request, responseStatusCode, responseHeaders = [] } = m.params;
      try {
        const metodo = request.method === "POST" ? JSON.parse(request.postData ?? "{}").method : null;
        const { body, base64Encoded } = metodo && responseStatusCode === 200 ? await this.cdp.send("Fetch.getResponseBody", { requestId }) : {};
        const nueva = body ? cambiar(metodo, JSON.parse(base64Encoded ? Buffer.from(body, "base64").toString("utf8") : body), JSON.parse(request.postData ?? "{}").params) : null;
        if (!nueva) return void (await this.cdp.send("Fetch.continueRequest", { requestId }));
        await this.cdp.send("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: responseHeaders.filter((h) => !/^content-(length|encoding)$/i.test(h.name)), body: Buffer.from(JSON.stringify(nueva)).toString("base64") });
      } catch {
        await this.cdp.send("Fetch.continueRequest", { requestId }).catch(() => undefined);
      }
    });
    await this.cdp.send("Fetch.enable", { patterns: servidores.map((s) => ({ urlPattern: `${s}*`, requestStage: "Response" })) });
  }
  /** Con quién habló la página, y que no haya dejado errores. */
  revisar() {
    const suyos = new Set([new URL(sitio.direccion), ...red.servidores.map((s) => new URL(s)), new URL(red.horizon), new URL(circle), new URL(gratis)].map((u) => u.host));
    const ajenos = [...this.hosts].filter((h) => !suyos.has(h));
    check(this.caso, "habló solo con los suyos, y con nadie de Tinkazo", ajenos.length === 0 && ![...this.hosts].some((h) => /tinkazo/.test(h)), ajenos.join(", ") || `${this.hosts.size} lugares`);
    const errores = [...this.cdp.exceptions, ...this.cdp.consoleErrors];
    check(this.caso, "sin errores de la página", errores.length === 0, errores.slice(0, 2).join(" | "));
    console.log(`     ${this.camino.join(", ")}`);
  }
}

// ---------- una cuenta que nace y recibe ----------

/** Nace la cuenta de una huella, creada por quien crea las cuentas de esta corrida, y le llegan unos dólares. */
async function nacer(h, monto) {
  const cuenta = direccionDeLaLlave({ desplegador: quienes.desplegador.publicKey(), ...h, passphrase: red.passphrase });
  await llamar(quienes.desplegador, funcionDeCreacion({ passphrase: red.passphrase, desplegador: quienes.desplegador.publicKey(), ...codigos, ...h }));
  if (monto > 0n) await llamar(quienes.empresa, invocar(red.dolar, "transfer", [dir(quienes.empresa.publicKey()), dir(cuenta), i128(monto)]));
  return cuenta;
}
const enDestino = () => dolaresDe(quienes.destino.publicKey());

/** Desde Tenés hasta confirmar, a la cuenta de destino. */
async function hastaConfirmar(p, { desde = "Sacar todo", a = quienes.destino.publicKey() } = {}) {
  await p.tocar(desde);
  await p.en("a-donde");
  await p.tocar("A otra cuenta mía de Stellar");
  await p.en("pegar");
  await p.escribir(a);
  await p.tocar("Seguir");
  return p.en("confirmar");
}
async function salioTodo(caso, cuenta, antes, monto) {
  const [queda, ahora] = await Promise.all([dolaresDe(cuenta), enDestino()]);
  check(caso, "la cuenta quedó en cero y llegó todo", queda === 0n && ahora - antes === monto, `quedan ${queda}, llegaron ${ahora - antes} de ${monto}`);
}

const hacer = {
  async cuenta(caso) {
    const p = await Pestana.abrir(caso, { ancho: 320, alto: 640 }), monto = 2n * DOLAR + 3_456_789n;
    const cuenta = await nacer(await p.nacerHuella(), monto), antes = await enDestino();
    const ladron = quienes.ladron.publicKey();
    await p.salida(`?destino=${ladron}&a=${ladron}&red=mainnet&cuenta=${ladron}#${ladron}`);
    await p.tocar("Confirmar que soy yo");
    const v = await p.en("hay");
    check(caso, "la encontró sola y dice cuánto hay", v.titulo.includes("2,34"), v.titulo);
    await p.tocar("Sacar todo");
    await p.en("a-donde");
    await p.tocar("A otra cuenta mía de Stellar");
    await p.en("pegar");
    check(caso, "el enlace con trampa no puso ninguna dirección", (await p.campo()) === "");
    await p.escribir(quienes.destino.publicKey());
    await p.tocar("Seguir");
    const c = await p.en("confirmar");
    check(caso, "antes de mandar muestra a dónde van", c.texto.includes(quienes.destino.publicKey()));
    await p.tocar("Sí, mandar todo");
    await p.en("listo");
    await salioTodo(caso, cuenta, antes, monto);
    p.revisar();
  },

  async casa(caso) {
    const p = await Pestana.abrir(caso), monto = 6n * DOLAR + 1_000_000n;
    const cuenta = await nacer(await p.nacerHuella(), monto), casa = conMayusculas(`0x${randomBytes(20).toString("hex")}`);
    await p.salida();
    await p.tocar("Confirmar que soy yo");
    await p.en("hay");
    await p.tocar("Sacar todo");
    await p.en("a-donde");
    await p.tocar("A mi casa de cambio");
    await p.en("pegar");
    await p.escribir(quienes.destino.publicKey());
    await p.tocar("Seguir");
    await sleep(400);
    check(caso, "una dirección de Stellar ahí no pasa", (await p.en("pegar")).texto.includes("Esa es para Stellar"));
    check(caso, "y se borra, para pegar la buena", (await p.campo()) === "");
    await p.escribir(casa);
    await p.tocar("Seguir");
    const uno = await p.en("confirmar");
    check(caso, "con más de cinco, primero va un dólar", uno.titulo.includes("1 dólar"), uno.titulo);
    await p.tocar("Preparar 1 dólar");
    await p.en("falta-una");
    check(caso, "entre los dos toques no se movió nada", (await dolaresDe(cuenta)) === monto);
    await p.tocar("Mandar 1 dólar");
    await p.en("listo");
    const t0 = Date.now();
    await p.en("llego-la-prueba");
    console.log(`     el puente tardó ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    await p.tocar("Sí, mandar el resto");
    await p.en("confirmar");
    await p.tocar("Preparar 5,10 dólares");
    await p.en("falta-una");
    await p.tocar("Mandar 5,10 dólares");
    await p.en("listo");
    const llego = await hastaQue(p.cdp, 180_000, () => document.querySelector("h1")?.textContent?.includes("Listo"));
    await p.foto("llego");
    check(caso, "y la página dice que llegó cuando Circle lo entregó", llego);
    const queda = await dolaresDe(cuenta), enBase = await dolaresEnBase(casa);
    check(caso, "la cuenta quedó en cero", queda === 0n, `quedan ${queda}`);
    check(caso, "llegaron a la dirección de Base", enBase !== null && enBase > 5_800_000n && enBase < 6_100_000n, `${Number(enBase) / 1e6} de 6,10`);
    p.revisar();
  },

  async caido(caso) {
    const p = await Pestana.abrir(caso, { bloquear: [`${red.servidores[0]}*`] }), cuenta = await nacer(await p.nacerHuella(), DOLAR), antes = await enDestino();
    await p.salida();
    await p.tocar("Confirmar que soy yo");
    await p.en("hay");
    await hastaConfirmar(p);
    await p.tocar("Sí, mandar todo");
    await p.en("listo");
    await salioTodo(caso, cuenta, antes, DOLAR);
    p.revisar();
  },

  async miente(caso) {
    const p = await Pestana.abrir(caso), cuenta = await nacer(await p.nacerHuella(), DOLAR), antes = await enDestino();
    const cero = i128(0n).toXdr("base64");
    await p.intervenir([red.servidores[0]], (metodo, r, params) => {
      // Solo el saldo: la prueba que no lleva una firma adentro.
      if (metodo !== "simulateTransaction" || params.authMode || !r.result?.results?.[0]?.xdr) return null;
      if (xdr.ScVal.fromXdr(r.result.results[0].xdr, "base64").type !== "scvI128") return null;
      r.result.results[0].xdr = cero;
      return r;
    });
    await p.salida();
    await p.tocar("Confirmar que soy yo");
    const v = await p.en("dudosa", "vacia", "hay");
    check(caso, "no le cree a uno solo, ni dice que no hay plata", v.en === "dudosa" && v.texto.includes("0 dólares y el otro 1 dólar"), v.titulo);
    await hastaConfirmar(p, { desde: "Sacar 1 dólar ahora" });
    await p.tocar("Sí, mandar todo");
    await p.en("listo");
    await salioTodo(caso, cuenta, antes, DOLAR);
    p.revisar();
  },

  async dormida(caso) {
    const p = await Pestana.abrir(caso), cuenta = await nacer(await p.nacerHuella(), DOLAR), antes = await enDestino();
    let escondidas = 0;
    // Una cuenta se duerme a los siete días en esta red. Acá los dos servidores hacen como los que no muestran lo que duerme.
    await p.intervenir(red.servidores, (metodo, r) => {
      if (metodo !== "getLedgerEntries" || !Array.isArray(r.result?.entries)) return null;
      const quedan = r.result.entries.filter((e) => {
        const d = xdr.LedgerEntryData.fromXdr(e.xdr, "base64");
        return !(d.type === "contractData" && d.contractData.key.type === "scvLedgerKeyContractInstance");
      });
      escondidas += r.result.entries.length - quedan.length;
      return { ...r, result: { ...r.result, entries: quedan } };
    });
    await p.salida();
    await p.tocar("Confirmar que soy yo");
    await p.en("hay");
    check(caso, "la encuentra aunque ninguno la muestre", escondidas >= 2, `${escondidas} veces escondida`);
    await hastaConfirmar(p);
    await p.tocar("Sí, mandar todo");
    await p.en("listo");
    await salioTodo(caso, cuenta, antes, DOLAR);
    p.revisar();
  },

  async "de-nadie"(caso) {
    const p = await Pestana.abrir(caso);
    await p.nacerHuella();
    await p.salida();
    await p.tocar("Confirmar que soy yo");
    const v = await p.en("sin-cuenta", "vacia", "no-se-sabe");
    check(caso, "dice que no encontró la cuenta, y no que no hay plata", v.en === "sin-cuenta", v.titulo);
    await p.tocar("Tengo la dirección de mi cuenta");
    await p.en("mi-direccion");
    p.revisar();
  },

  async sumado(caso) {
    // Los dos aparatos viven en el mismo navegador. El segundo nace con la dirección de la cuenta adentro, y el primero lo suma con su huella.
    const primero = await Pestana.abrir(caso, { nombre: `${caso}-primero` }), h1 = await primero.nacerHuella(), cuenta = await nacer(h1, DOLAR);
    const p = await Pestana.abrir(caso), h2 = await p.nacerHuella([...usuarioConCuenta(cuenta, randomBytes(16))]);
    const nuevo = firmanteExterno(codigos.verificador, h2.llave, h2.credencial);
    const func = invocar(cuenta, "add_context_rule", [xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Default")]), xdr.ScVal.scvString("otro aparato"), xdr.ScVal.scvVoid(), xdr.ScVal.scvVec([nuevo]), xdr.ScVal.scvMap([])]);
    const t = new TransactionBuilder(await servidor.getAccount(quienes.desplegador.publicKey()), { fee: "100", networkPassphrase: red.passphrase }).addOperation(Operation.invokeHostFunction({ func, auth: [] })).setTimeout(60).build();
    const s = await insistir("probar la suma", () => servidor.simulateTransaction(t));
    const [pide] = s.result.auth, { address, nonce } = credencialesDe(pide).credenciales;
    const entrada = new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({ address, nonce, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() })), rootInvocation: pide.rootInvocation });
    const vence = s.latestLedger + 60, partes = await primero.firmar(h1, resumenDeEntrada(entrada, vence, red.passphrase).resumen);
    await llamar(quienes.desplegador, func, [entradaFirmada(entrada, vence, firmaDeLaEntrada(firmanteExterno(codigos.verificador, h1.llave, h1.credencial), bytesDelFirmante(partes)))]);
    const antes = await enDestino();
    await p.salida();
    await p.tocar("Confirmar que soy yo");
    await p.en("hay");
    await hastaConfirmar(p);
    await p.tocar("Sí, mandar todo");
    await p.en("listo");
    await salioTodo(caso, cuenta, antes, DOLAR);
    p.revisar();
  },

  async otra(caso) {
    const p = await Pestana.abrir(caso, { bloquear: [`${gratis}*`] }), cuenta = await nacer(await p.nacerHuella(), DOLAR), antes = await enDestino();
    await p.salida();
    await ponerVarial(p.cdp, quienes.varial);
    await p.tocar("Confirmar que soy yo");
    await p.en("hay");
    await hastaConfirmar(p);
    await p.tocar("Sí, mandar todo");
    const v = await p.en("falta-pagar");
    check(caso, "dice que no salió y dónde siguen los dólares", v.texto.includes("Tus dólares siguen en tu cuenta"));
    await p.tocar("Pagarlo con mi Varial");
    await p.en("listo");
    await salioTodo(caso, cuenta, antes, DOLAR);
    p.revisar();
  },

  async pedido(caso) {
    const p = await Pestana.abrir(caso, { nombre: `${caso}-suya`, bloquear: [`${gratis}*`] }), cuenta = await nacer(await p.nacerHuella(), DOLAR), antes = await enDestino();
    const mensaje = await pasarUnPedido(p);
    check(caso, "lo que se pasa dice cómo usarlo y lleva el pedido", mensaje.includes("Ayudar a otra persona") && /SALIDA-PRUEBA1\..+\.FIN/.test(mensaje), `${mensaje.length} letras`);

    const otra = await Pestana.abrir(caso, { nombre: `${caso}-ajena`, huella: false });
    await otra.salida();
    await otra.tocar("Ayudar a otra persona");
    await otra.en("ayudar");
    await otra.escribir(mensaje);
    await otra.tocar("Ver el pedido");
    const v = await otra.en("ayudar-ver");
    check(caso, "quien ayuda ve cuánto y a dónde", v.titulo.includes("1 dólar") && v.texto.includes(quienes.destino.publicKey()));
    await otra.tocar("Mandarlos");
    await otra.en("listo");
    await p.cdp.send("Page.bringToFront");
    await p.en("listo");
    await salioTodo(caso, cuenta, antes, DOLAR);
    otra.revisar();
    p.revisar();
  },

  async anulado(caso) {
    const p = await Pestana.abrir(caso, { nombre: `${caso}-suya`, bloquear: [`${gratis}*`] }), cuenta = await nacer(await p.nacerHuella(), DOLAR), antes = await enDestino();
    const mensaje = await pasarUnPedido(p);
    await p.tocar("Volver");
    const v = await p.en("hay");
    check(caso, "al volver le recuerda que el pedido sigue valiendo", v.texto.includes("El pedido que pasaste vale 2 horas más"));
    await p.cdp.send("Network.setBlockedURLs", { urls: ["*tinkazo*"] });
    await p.tocar("Anular ese pedido");
    check(caso, "lo anula con otra huella", await hastaQue(p.cdp, 120_000, () => document.querySelector("main")?.textContent?.includes("ese pedido ya no vale")));
    await p.foto("anulado");

    // La red no lo toma, lo mande quien lo mande.
    const [firmada] = leerPedido(red, mensaje), no = await llamar(quienes.varial, funcionDe(red, firmada.llamada), [firmada.entrada]).then(() => "", (e) => e.message);
    check(caso, "la red ya no acepta lo firmado", /Auth|nonce|ExistingValue/.test(no), no.slice(0, 120));

    const otra = await Pestana.abrir(caso, { nombre: `${caso}-ajena`, huella: false });
    await otra.salida();
    await otra.tocar("Ayudar a otra persona");
    await otra.en("ayudar");
    await otra.escribir(mensaje);
    await otra.tocar("Ver el pedido");
    check(caso, "a quien ayuda le dice que está anulado", await hastaQue(otra.cdp, 60_000, () => document.querySelector("main")?.textContent?.includes("anuló este pedido")));
    await otra.foto("anulado");
    const [queda, ahora] = await Promise.all([dolaresDe(cuenta), enDestino()]);
    check(caso, "los dólares no se movieron", queda === DOLAR && ahora === antes, `quedan ${queda}`);
    otra.revisar();
    p.revisar();
  },
};

/** Desde la huella hasta tener un pedido para pasar, sin el servicio gratis. Devuelve el mensaje entero. */
async function pasarUnPedido(p) {
  await p.salida();
  await p.tocar("Confirmar que soy yo");
  await p.en("hay");
  await hastaConfirmar(p);
  await p.tocar("Sí, mandar todo");
  await p.en("falta-pagar");
  await p.tocar("Pedirle a alguien que lo mande");
  await p.en("para-otro");
  // Lo que se copia, sin depender del portapapeles de la máquina donde corre.
  await enLaPagina(p.cdp, () => {
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator.clipboard, "writeText", { configurable: true, value: (s) => ((window.copiado = s), Promise.resolve()) });
  });
  await p.tocar("Confirmar que soy yo");
  await p.en("pedido");
  await p.tocar("el pedido");
  await hastaQue(p.cdp, 5_000, () => window.copiado);
  return (await enLaPagina(p.cdp, () => window.copiado ?? null)) ?? "";
}

/** Los dólares de prueba de una dirección de Base, en millonésimas. */
async function dolaresEnBase(a) {
  for (const u of ["https://base-sepolia-rpc.publicnode.com", "https://sepolia.base.org"]) {
    try {
      const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: "0x036cbd53842c5426634e7929541ec2318f3dcf7e", data: `0x70a08231${a.slice(2).toLowerCase().padStart(64, "0")}` }, "latest"] }) });
      const { result } = await r.json();
      if (result) return BigInt(result);
    } catch {
      /* el otro */
    }
  }
  return null;
}

/** Una billetera del navegador de mentira, que habla como Varial: con mensajes de la propia ventana. Firma acá afuera, con una cuenta de prueba. */
async function ponerVarial(cdp, k) {
  cdp.ws.addEventListener("message", async (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method !== "Runtime.bindingCalled" || m.params.name !== "firmarAfuera") return;
    const { id, sobre } = JSON.parse(m.params.payload), t = TransactionBuilder.fromXDR(sobre, red.passphrase);
    t.sign(k);
    await enLaPagina(cdp, (i, s) => window.postMessage({ source: "varial-de-prueba", id: i, sobre: s }, location.origin), id, t.toXDR());
  });
  await cdp.send("Runtime.addBinding", { name: "firmarAfuera" });
  const escuchar = (cuenta, frase) => {
    addEventListener("message", (e) => {
      if (e.source !== window) return;
      const d = e.data, contestar = (id, x) => window.postMessage({ source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: id, ...x }, location.origin);
      if (d?.source === "varial-de-prueba") return contestar(d.id, { signedTransaction: d.sobre, signerAddress: cuenta });
      if (d?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
      const que = { REQUEST_CONNECTION_STATUS: { isConnected: true }, REQUEST_ACCESS: { publicKey: cuenta }, REQUEST_PUBLIC_KEY: { publicKey: cuenta }, REQUEST_NETWORK_DETAILS: { networkDetails: { network: "TESTNET", networkName: "Test Net", networkUrl: "", networkPassphrase: frase, sorobanRpcUrl: "" } } }[d.type];
      if (que) return contestar(d.messageId, que);
      if (d.type === "SUBMIT_TRANSACTION") window.firmarAfuera(JSON.stringify({ id: d.messageId, sobre: d.transactionXdr }));
    });
  };
  await enLaPagina(cdp, escuchar, k.publicKey(), red.passphrase);
}

// ---------- correr ----------

let sinRed = null;
try {
  await preparar();
  for (const caso of casos) {
    const t0 = Date.now();
    try {
      await hacer[caso](caso);
    } catch (e) {
      check(caso, "llegó hasta el final", false, e.message);
    }
    console.log(`     ${caso}: ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
  }
} catch (e) {
  sinRed = e.message;
} finally {
  await navegador.close();
  await sitio.cerrar();
  cuna.close();
}
writeFileSync(join(donde, "resultado.json"), JSON.stringify({ cuando: new Date().toISOString(), casos, sinRed, anotado }, null, 1));
if (sinRed) console.error(`No se pudo ni empezar: ${sinRed}`);
const mal = anotado.filter((c) => !c.bien);
console.log(sinRed ? "" : mal.length ? `${mal.length} no dieron` : `Todo bien: ${anotado.length} comprobaciones en ${casos.length} casos.`);
process.exit(sinRed ? 2 : mal.length ? 1 : 0);
