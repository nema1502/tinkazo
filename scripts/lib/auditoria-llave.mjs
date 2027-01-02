/**
 * El auditor de las pantallas de la llave de quien organiza (paquete F): `node scripts/audit-flujo.mjs --llave`.
 *
 * Recorre cada pantalla y cada fallo (F1 a F8) de verdad, en el armado local de la llave (`VITE_LLAVE=prueba`), contra un
 * portero y una red de mentira que contesta este mismo guion: nada sale a la red. El navegador tiene un autenticador virtual
 * (CDP WebAuthn), Google es un guion de mentira que entrega un token con el desafío del portero, y la sesión es la cuenta de
 * prueba con las marcas del auditor que piden el camino de Google y dicen su correo (`tinkazo.llave.prueba.ingreso` y
 * `tinkazo.llave.prueba.correo`, que solo lee el armado `prueba` en localhost). La creación devuelve una cuenta nacida de verdad (`cuentaNacida` de las pruebas del módulo), y la
 * red de mentira contesta el control en vivo de esa cuenta: lo que el sitio comprueba se comprueba igual.
 *
 * En cada pantalla, en las cinco pantallas y a 200 % y en los dos temas: una sola acción principal a la vista y tocable,
 * que la pantalla dice si la lista se selló (`data-sello` y su línea), sin jerga, contraste, blancos de toque en el celular y
 * sin scroll de costado. Deja una captura por pantalla. Además, el contador de gesto (cero pedidos de red entre el clic y el
 * pedido de la passkey, y el gesto todavía activo, con y sin la pantalla completa) y las variantes del autenticador: lento,
 * cancelado, ausente y firma mala.
 *
 * El sitio se arma y se sirve aparte (`--base`), así:
 *   VITE_LLAVE=prueba VITE_LLAVE_RP_ID=localhost VITE_LLAVE_DESPLEGADOR=<DESPLEGADOR> VITE_GOOGLE_CLIENT_ID=prueba.tinkazo.invalid \
 *   VITE_GRATIS_MES=1 VITE_GRATIS_MES_SORTEOS=5 VITE_PATROCINIO_URL_TESTNET=http://127.0.0.1:8799 VITE_INGRESO_PROPIO=1 \
 *   pnpm exec vite build --outDir <dir>
 *   pnpm exec vite preview --outDir <dir> --port 4183 --strictPort
 * (el desplegador de mentira lo imprime `node scripts/audit-flujo.mjs --llave --desplegador`).
 *
 * Con `--toques` (en vez de las pantallas de la llave) recorre el ingreso propio con Google en la pantalla del mundo y cuenta
 * los toques de verdad: clics de confianza de la persona y pedidos de la passkey, desde la portada la primera vez y con la
 * cuenta lista y la lista vacía, en compu, tableta y celular. Los compara con `src/ingreso/toques.ts` y deja `toques.json`.
 * Armado con `VITE_PERMISO=1`, mide los del permiso por horas: la primera vez con sus dos huellas al entrar, y el sorteo que sigue sin
 * ninguna. Lo sabe por `banderas.json`, que deja el armado.
 */
import "./importar-ts.mjs";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enLaPagina, launch, sleep } from "./browser.mjs";
import { esDelOrigen, esDeLaDireccion, esDeLocalhost, rutaAdentro } from "./sitio-local.mjs";
import { teclaDeSellar } from "./textos-de-la-tecla.mjs";

const raiz = new URL("../../", import.meta.url);
const ayuda = await import(new URL("src/llave/ayuda-de-pruebas.ts", raiz).href);
const { FILA_DE_PRUEBA } = await import(new URL("src/llave/fila-de-prueba.ts", raiz).href);
const { aBase64url } = await import(new URL("src/llave/contrato-portero.ts", raiz).href);
const { marcaPara } = await import(new URL("src/llave/dueno.ts", raiz).href);
const listas = await import(new URL("src/ingreso/toques.ts", raiz).href);
const { contar, enAngosto } = listas;
const { leerLlamadaDePermiso, leerReglaDePermiso } = await import(new URL("src/llave/permiso.ts", raiz).href);
const { esAngosto, queRecorrer, recorridosDelArmado, resumenDelRecorrido, textoDeToques } = await import(new URL("scripts/lib/toques-contados.mjs", raiz).href);
const { Address, Keypair, xdr } = await import("@stellar/stellar-sdk/base");

/** La base del portero en el armado del auditor: nunca contesta nadie más que este guion. */
export const PORTERO = "http://127.0.0.1:8799";
/** Los servidores de la red de prueba que contesta la red de mentira, y el guion del botón de Google. */
const RPCS = ["https://soroban-testnet.stellar.org", "https://rpc.ankr.com"];
const HORIZON = "https://horizon-testnet.stellar.org";
const GOOGLE = "https://accounts.google.com/gsi/client";
/** El contrato de los sorteos de la red de prueba (el que lee el sitio para saber si un sello entró). */
const CONTRATO_DEL_SORTEO = JSON.parse(readFileSync(new URL("src/stellar/deployments.json", raiz), "utf8")).testnet.contractId;
export const DESPLEGADOR = ayuda.DESPLEGADOR_DE_PRUEBA.publicKey();
const T_SESION = () => Date.now() + 12 * 3600_000;
const SESION = `tk1.${aBase64url(new TextEncoder().encode('{"v":1,"p":"v1:auditor"}'))}.${"m".repeat(43)}`;
const HASH = "ab".repeat(32);

/** [etiqueta, ancho, alto, dpr, celular]: las de audit-flujo.mjs. */
export const VISTAS = [
  ["laptop-100", 1362, 632, 1, false],
  ["escritorio", 1280, 720, 1, false],
  ["tablet-h", 1024, 560, 1, false],
  ["celular-h", 844, 390, 2, true],
  ["celular", 390, 844, 2, true],
  ["zoom-200", 681, 316, 2, false],
];

/** El correo de la cuenta de Google de mentira (`guionDeGoogle`): el de la sesión tiene que ser el mismo para confirmar. */
const CORREO = "ana@example.org";

/** El navegador de un celular común, para las pantallas de celular. */
const UA_DE_CELULAR = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

/** Las palabras que la persona no tiene que ver en estas pantallas (docs/marca.md y las reglas de la llave). */
const JERGA = /\b(passkeys?|firmas?|firmar|red|redes|llave de acceso|hash|hashes|blockchain|cadena de bloques|tokens?|nonce|desaf[ií]os?|webauthn|stellar|soroban|contratos?|contracts?|signatures?|network|xlm|ledger)\b/iu;

// ---------------------------------------------------------------- el mundo de mentira

/**
 * La red, el portero y lo que el guion de cada caso le pide. `googleEnDosToques`: el botón de Google abre la lista de cuentas y elegir es
 * otro toque. `permiso`: el portero atiende el permiso por horas.
 */
function crearMundo({ googleEnDosToques = false, permiso = false } = {}) {
  const red = ayuda.redDeMentira([], { ultimoLedger: 900_000 });
  const llaves = new Map();
  const guion = {};
  const pedidos = [];
  let desafios = 0;
  const estadoDe = (o) => ({ quedan: o.quedan ?? 3, regalo: { estado: o.regalo ?? "dado", ...(o.renovacion && o.regalo === "disponible" ? { renovacion: true } : {}) } });
  const opciones = { quedan: 3, regalo: "dado" };

  /** El nonce de una entrada firmada, para contestar como el portero. */
  const nonceDe = (auth) => {
    const e = xdr.SorobanAuthorizationEntry.fromXdr(auth, "base64");
    const c = e.credentials.type === "sorobanCredentialsAddress" ? e.credentials.address : e.credentials.addressV2;
    void Address;
    return String(c.nonce);
  };

  /** El permiso por horas que pide la persona, puesto en su cuenta de la red de mentira: uno nuevo o el de antes con otro vencimiento. */
  function darElPermiso({ cuenta, func }) {
    const f = xdr.HostFunction.fromXdr(func, "base64"), nacida = red.cuentas.get(cuenta);
    const pide = f.type === "hostFunctionTypeInvokeContract" ? leerLlamadaDePermiso(FILA_DE_PRUEBA, cuenta, f.invokeContract) : null;
    if (!pide || !nacida) return false;
    nacida.permisos ??= [];
    const regla = pide.que === "abrir" ? nacida.permisos.length + 1 : pide.regla;
    const llave = pide.que === "abrir" ? pide.llave : leerReglaDePermiso(nacida.permisos[regla - 1] ?? "", regla, FILA_DE_PRUEBA).permiso?.llave;
    if (!llave) return false;
    nacida.permisos[regla - 1] = ayuda.reglaDePermiso(FILA_DE_PRUEBA, { regla, llave, vence: pide.hasta });
    return true;
  }

  async function portero(url, cuerpo) {
    const ruta = new URL(url).pathname.slice("/v1/llave/".length);
    pedidos.push(ruta);
    const caso = guion[ruta]?.shift();
    const json = (c, estado = 200) => ({ estado, cuerpo: JSON.stringify(c), tipo: "application/json" });
    if (caso === "corte") return null;
    switch (ruta) {
      case "desafio":
        desafios += 1;
        return json({ desafio: aBase64url(createHash("sha256").update(`desafio-${desafios}-${Date.now()}`).digest()), vence: Date.now() + 300_000 });
      case "entrar":
        return json({ sesion: SESION, vence: T_SESION() });
      case "estado": {
        const lista = [...llaves.values()];
        const e = estadoDe(opciones);
        return json({
          llaves: lista,
          sorteos: { quedan: e.quedan, venceProximo: null },
          cupoMes: { sellos: 0, max: 20, liberaEn: Date.now() + 86_400_000 },
          regalo: e.regalo,
          topes: { activas: lista.length, maxActivas: 4, puedeCrear: true, proximaEn: null },
        });
      }
      case "regalo":
        Object.assign(opciones, { quedan: opciones.quedan + 5, regalo: "dado" });
        return json({ dado: true, sorteos: 5, vence: Date.now() + 20 * 86_400_000 });
      case "crear": {
        if (caso === "tope-activas") return json({ motivo: "tope-persona", que: "activas", liberaEn: Date.now() + 1 }, 429);
        if (caso === "tope-dia") return json({ motivo: "tope-persona", que: "dia", liberaEn: Date.now() + 86_400_000 }, 429);
        if (caso === "token-viejo") return json({ motivo: "token", razon: "viejo" }, 401);
        if (caso === "tope-30d") return json({ motivo: "tope-persona", que: "30d", liberaEn: Date.now() + 11 * 86_400_000 }, 429);
        if (caso === "tope-hora") return json({ motivo: "tope-crear", que: "hora" }, 429);
        if (caso === "tope-ip") return json({ motivo: "tope-crear", que: "ip" }, 429);
        // Un token que el portero rechaza por la audiencia (un cliente de Google distinto en el sitio y en el portero): apagada.
        if (caso === "token-audiencia") return json({ motivo: "token", razon: "audiencia" }, 401);
        if (caso === "red") return json({ motivo: "red", detalle: "rpc-corte" }, 502);
        const p = JSON.parse(cuerpo);
        if (caso === "nacimiento-falso") {
          const otra = ayuda.autenticadorDePrograma({ semilla: "otra", rpId: "localhost", origen: "http://localhost:1" });
          const n = ayuda.cuentaNacida(FILA_DE_PRUEBA, otra.llave, otra.credencial);
          return json({ estado: "activa", credentialId: p.credentialId, cuenta: n.cuenta, publicKey: p.publicKey, nacimiento: { hash: n.hash, hashInterno: n.hashInterno, ledger: n.ledger, sobre: n.sobre }, sesion: SESION, vence: T_SESION() });
        }
        const llave = Uint8Array.from(Buffer.from(p.publicKey, "base64url"));
        const credencial = Uint8Array.from(Buffer.from(p.credentialId, "base64url"));
        const n = ayuda.cuentaNacida(FILA_DE_PRUEBA, llave, credencial);
        red.cuentas.set(n.cuenta, n);
        const nacimiento = { hash: n.hash, hashInterno: n.hashInterno, ledger: n.ledger, sobre: n.sobre };
        llaves.set(p.credentialId, { credentialId: p.credentialId, cuenta: n.cuenta, publicKey: p.publicKey, rpId: "localhost", estado: "activa", etiqueta: p.etiqueta, creada: Date.now(), nacimiento });
        return json({ estado: "activa", credentialId: p.credentialId, cuenta: n.cuenta, publicKey: p.publicKey, nacimiento, sesion: SESION, vence: T_SESION() });
      }
      case "sellar": {
        const nonce = nonceDe(JSON.parse(cuerpo).auth);
        if (caso === "ronda-cerca") return json({ motivo: "ronda-cerca" }, 409);
        if (caso === "sin-sorteos") return json({ motivo: "sin-sorteos", vencieron: 0 }, 402);
        if (caso === "sin-sorteos-con-regalo") return json({ motivo: "sin-sorteos", vencieron: 0, regalo: true }, 402);
        if (caso === "bolsa") return json({ motivo: "bolsa" }, 503);
        if (caso === "sin-saber") return json({ motivo: "red", detalle: "sin-saber", nonce }, 502);
        // La cuenta de este aparato se marcó perdida desde otro aparato.
        if (caso === "llave-perdida") return json({ motivo: "llave-perdida" }, 403);
        // Sin caso, sellado: el portero leyó el número del sorteo.
        return json({ estado: "ok", hash: HASH, nonce, sorteo: "42" });
      }
      case "sello":
        if (caso === "no-recibido") return json({ estado: "no-recibido" });
        // Como el portero de D: ajeno y devuelto sin hash, y con fila, su vencimiento.
        if (caso === "ajeno") return json({ estado: "ajeno", venceLedger: 1_000_000 });
        if (caso === "fallo") return json({ estado: "fallo", hash: HASH, venceLedger: 1_000_000 });
        // El portero no contesta bien: no se sabe en qué quedó.
        if (caso === "interno") return json({ motivo: "interno" }, 500);
        return json({ estado: "ok", hash: HASH, sorteo: "42", venceLedger: 1_000_000 });
      case "comprado":
        if (permiso) return json({ cupon: false, venta: false, permiso: true });
        break;
      case "permiso":
        if (permiso) return darElPermiso(JSON.parse(cuerpo)) ? json({ estado: "abierto", hash: HASH }) : json({ motivo: "no-permitida", razon: "funcion" }, 400);
        break;
    }
    return json({ motivo: "no-existe" }, 404);
  }

  /**
   * La red, con `opciones.red`: `sin-el-sello` es la red que ya pasó la hora límite de cualquier ronda (el último ledger cierra una
   * hora después de ahora) y cuyo contrato de sorteos no tiene ninguno (el próximo número es el 1). El sitio pregunta ahí cuando
   * el portero no dice en qué quedó un sello, y la respuesta es que no entró ni puede entrar. Sin eso, la red de mentira de
   * siempre (que no dice la hora: el sitio no puede saber nada por la red).
   */
  async function rpc(cuerpo) {
    const pedido = JSON.parse(cuerpo);
    const resultado = (r) => ({ estado: 200, cuerpo: JSON.stringify({ jsonrpc: "2.0", id: pedido.id ?? 1, result: r }), tipo: "application/json" });
    // Lo que mira la revisión de la red antes del toque: sin esto la red figura caída, y la caja toma la tecla (issue 593).
    if (pedido.method === "getNetwork") return resultado({ passphrase: "Test SDF Network ; September 2015", protocolVersion: 30 });
    if (pedido.method === "getFeeStats") return resultado({ sorobanInclusionFee: { p90: "100" } });
    if (opciones.red === "sin-el-sello") {
      if (pedido.method === "getLatestLedger") return resultado({ sequence: red.ultimoLedger, protocolVersion: 30, closeTime: String(Math.floor(Date.now() / 1000) + 3600) });
      const claves = pedido.method === "getLedgerEntries" ? pedido.params?.keys ?? [] : [];
      if (claves.length === 1 && esLaInstanciaDelSorteo(claves[0])) return resultado({ entries: [{ key: claves[0], xdr: instanciaSinSorteos(), lastModifiedLedgerSeq: red.ultimoLedger - 10, liveUntilLedgerSeq: red.ultimoLedger + 100_000 }], latestLedger: red.ultimoLedger });
    }
    const r = await red.fetch(ayuda.RPC_DE_MENTIRA, { method: "POST", body: cuerpo });
    return { estado: r.status, cuerpo: await r.text(), tipo: "application/json" };
  }

  async function horizon(url) {
    const camino = new URL(url).pathname;
    if (!camino.startsWith("/transactions/")) return { estado: 404, cuerpo: JSON.stringify({ status: 404 }), tipo: "application/json" };
    const r = await red.fetch(`${ayuda.HORIZON_DE_MENTIRA}${camino}`);
    return { estado: r.status, cuerpo: await r.text(), tipo: "application/json" };
  }

  /** Una cuenta de sellar ya sembrada en el aparato: la llave en el autenticador virtual y la cuenta en la red de mentira. */
  function sembrar({ alterada = false } = {}) {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const spki = publicKey.export({ format: "der", type: "spki" });
    const llave = new Uint8Array(spki.subarray(spki.length - 65));
    const credencial = new Uint8Array(randomBytes(16));
    const n = ayuda.cuentaNacida(FILA_DE_PRUEBA, llave, credencial, alterada ? { reglas: 2 } : {});
    red.cuentas.set(n.cuenta, n);
    const credentialId = aBase64url(credencial);
    const publicKeyB64 = aBase64url(llave);
    llaves.set(credentialId, { credentialId, cuenta: n.cuenta, publicKey: publicKeyB64, rpId: "localhost", estado: "activa", etiqueta: "celular", creada: Date.now(), nacimiento: { hash: n.hash, hashInterno: n.hashInterno, ledger: n.ledger, sobre: n.sobre } });
    return {
      credencialVirtual: { credentialId: Buffer.from(credencial).toString("base64"), isResidentCredential: true, rpId: "localhost", privateKey: privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"), signCount: 0, userHandle: randomBytes(16).toString("base64") },
      guardada: { credentialId, publicKey: publicKeyB64, cuenta: n.cuenta, rpId: "localhost", etiqueta: "celular", nacimiento: { hash: n.hash, ledger: n.ledger, confianza: "plena" }, sembrada: Date.now() },
    };
  }

  return { red, llaves, guion, pedidos, opciones, portero, rpc, horizon, sembrar, guionDeGoogle: guionDeGoogle(googleEnDosToques) };
}

/** Si una clave de `getLedgerEntries` es la de la instancia del contrato de sorteos. */
function esLaInstanciaDelSorteo(clave) {
  try {
    const k = xdr.LedgerKey.fromXdr(clave, "base64");
    return k.type === "contractData" && Address.fromScAddress(k.contractData.contract).toString() === CONTRATO_DEL_SORTEO && k.contractData.key.type === "scvLedgerKeyContractInstance";
  } catch {
    return false;
  }
}

/** La instancia del contrato de sorteos sin ningún sorteo todavía: el próximo número es el 1. */
function instanciaSinSorteos() {
  const valor = xdr.ScVal.scvContractInstance(
    new xdr.ScContractInstance({
      executable: xdr.ContractExecutable.contractExecutableWasm(new Uint8Array(32)),
      storage: [new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("NextId")]), val: xdr.ScVal.scvU64(1n) })],
    }),
  );
  return xdr.LedgerEntryData.contractData(
    new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract: Address.fromString(CONTRATO_DEL_SORTEO).toScAddress(), key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent, val: valor }),
  ).toXdr("base64");
}

/**
 * Google de mentira: el botón entrega un token con el desafío que la página le pasó como `nonce`. Con `conCuenta`, primero
 * abre la lista de cuentas y elegir la de Ana es otro toque de la persona, como en el Google de verdad.
 */
const guionDeGoogle = (conCuenta) => `(() => {
  const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  let conf = null;
  const entregar = () => {
    const ahora = Math.floor(Date.now() / 1000);
    const carga = { iss: 'https://accounts.google.com', aud: conf.client_id, sub: '108843210987654321098', name: 'Ana Pérez', given_name: 'Ana', email: 'ana@example.org', email_verified: true, nonce: conf.nonce, iat: ahora, exp: ahora + 3600 };
    const jwt = b64('{"alg":"RS256","typ":"JWT"}') + '.' + b64(JSON.stringify(carga)) + '.' + b64('firma-de-mentira');
    setTimeout(() => conf.callback({ credential: jwt }), 50);
  };
  window.google = { accounts: { id: {
    initialize(c) { conf = c; },
    renderButton(el, o) {
      const b = document.createElement('div');
      b.setAttribute('role', 'button');
      b.tabIndex = 0;
      b.className = 'gis-falso';
      b.textContent = 'Continuar con Google';
      b.style.cssText = 'min-height:44px;display:flex;align-items:center;justify-content:center;border:1px solid #747775;border-radius:22px;padding:0 16px;background:#fff;color:#1f1f1f;font:500 15px Roboto,Arial,sans-serif;cursor:pointer;max-width:320px;margin:0 auto';
      b.addEventListener('click', () => {
        if (o && o.click_listener) o.click_listener();
        if (${conCuenta ? 'true' : 'false'}) {
          document.querySelector('.gis-cuenta-velo')?.remove();
          const velo = document.createElement('div');
          velo.className = 'gis-cuenta-velo';
          velo.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center';
          const c = document.createElement('button');
          c.className = 'gis-cuenta';
          c.textContent = 'Ana Pérez';
          c.style.cssText = 'min-height:44px;min-width:220px;background:#fff;color:#1f1f1f;border:1px solid #dadce0;border-radius:8px;padding:12px 18px;font:500 15px Roboto,Arial,sans-serif;cursor:pointer';
          c.addEventListener('click', () => { velo.remove(); entregar(); });
          velo.append(c);
          document.body.append(velo);
          return;
        }
        entregar();
      });
      el.append(b);
    },
    prompt() {}, cancel() {}, disableAutoSelect() {},
  } } };
})();`;

/**
 * Lo que mira la página: cuándo fue el último clic de la persona, cada pedido de red que sale de un guion, y en cada pedido
 * de la passkey (`get` o `create`) si el gesto sigue activo y cuántos pedidos y recursos salieron desde el clic.
 */
const INSTRUMENTO = `(() => {
  const g = window;
  g.__gesto = { clic: -1, clics: 0, pedidos: [], llamadas: [] };
  document.addEventListener('click', (e) => { if (e.isTrusted) { g.__gesto.clics++; g.__gesto.clic = performance.now(); } }, true);
  const anotar = (tipo, url) => g.__gesto.pedidos.push({ t: performance.now(), tipo, url: String(url).slice(0, 90) });
  const f = g.fetch;
  g.fetch = function (i, o) { anotar('fetch', i && i.url ? i.url : i); return f.apply(this, arguments); };
  const xo = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { anotar('xhr', u); return xo.apply(this, arguments); };
  if (navigator.sendBeacon) { const sb = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = (u, d) => { anotar('beacon', u); return sb(u, d); }; }
  // Cuándo se pide la pantalla completa, con el gesto como estaba: tiene que ir después del pedido del desbloqueo.
  const rf = Element.prototype.requestFullscreen;
  if (rf) Element.prototype.requestFullscreen = function () {
    g.__gesto.llamadas.push({ que: 'completa', activa: !!(navigator.userActivation && navigator.userActivation.isActive), ms: Math.round(performance.now() - g.__gesto.clic) });
    return rf.apply(this, arguments);
  };
  const cred = navigator.credentials;
  if (!cred) return;
  for (const que of ['get', 'create']) {
    const original = cred[que].bind(cred);
    cred[que] = (op) => {
      const t = performance.now();
      const desde = g.__gesto.clic;
      const pedidos = g.__gesto.pedidos.filter((p) => p.t >= desde && p.t <= t);
      const recursos = performance.getEntriesByType('resource').filter((r) => r.startTime >= desde && r.startTime <= t);
      g.__gesto.llamadas.push({ que, activa: !!(navigator.userActivation && navigator.userActivation.isActive), ms: Math.round(t - desde), pedidos: pedidos.length, recursos: recursos.length, completa: !!document.fullscreenElement, detalle: [...pedidos.map((p) => p.url), ...recursos.map((r) => r.name.slice(0, 90))].slice(0, 4) });
      const variante = sessionStorage.getItem('auditor.passkey');
      if (que === 'get' && variante === 'lento') return new Promise((r) => setTimeout(r, 21000)).then(() => original(op));
      if (que === 'get' && variante === 'firma-mala') return original(op).then((c) => {
        const s = new Uint8Array(c.response.signature);
        s[s.length - 1] ^= 1;
        Object.defineProperty(c.response, 'signature', { value: s.buffer });
        return c;
      });
      if (que === 'create' && variante === 'no-puede') return Promise.reject(Object.assign(new Error('no'), { name: 'NotSupportedError' }));
      // Un aparato que hace la llave y lo que da no sirve para sellar (un error del registro que no es cancelar ni no poder).
      if (que === 'create' && variante === 'registro') return Promise.reject(Object.assign(new Error('no'), { name: 'UnknownError' }));
      return original(op);
    };
  }
})();`;

/** Una parte de la página como se ve ahora: la principal, lo que se lee, contraste, toques y jerga, en un solo viaje. Corre adentro de la página (`enLaPagina`). */
const medir = (selector) => {
  const a = document.querySelector(selector);
  if (!a) return { abierta: false };
  const caja = (el) => { if (!el) return null; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[hidden]')) return null; const r = el.getBoundingClientRect(); return r.width && r.height ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height, w: r.width } : null; };
  const tocable = (el, r) => { const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2; const e = document.elementFromPoint(x, y); return !!e && (e === el || el.contains(e)); };
  const principales = [...a.querySelectorAll('.cl-principal')].filter((b) => caja(b)).concat(a.dataset.principal === 'google' ? [...a.querySelectorAll('.gis-falso')].filter((b) => caja(b)) : []);
  const p = principales[0];
  const pc = p ? caja(p) : null;
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const nums = (s) => s.split(/[^0-9.]+/).filter(Boolean).map(Number).slice(0, 3);
  const opaco = (b) => b && b.indexOf('rgba(0, 0, 0, 0)') < 0 && b.indexOf('transparent') < 0;
  const fondo = (el) => { let e = el; while (e) { const b = getComputedStyle(e).backgroundColor; if (opaco(b)) return nums(b); e = e.parentElement; } return [255, 255, 255]; };
  const razon = (x, y) => { const l1 = lum(x), l2 = lum(y); return +(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2)); };
  const toques = [], texto = [];
  for (const el of a.querySelectorAll('*')) {
    const r = caja(el);
    if (!r || el.classList.contains('sr-only')) continue;
    if (r.bottom < 0 || r.top > innerHeight) continue;
    if (/^(BUTTON|A)$/.test(el.tagName) && r.h < 43.5 && !el.classList.contains('cl-idioma')) toques.push({ t: (el.textContent || '').trim().slice(0, 24), h: Math.round(r.h) });
    const propio = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    if (propio.length > 1 && !el.closest('button:disabled') && !el.closest('.gis-falso')) {
      const cs = getComputedStyle(el); const tam = parseFloat(cs.fontSize), peso = parseInt(cs.fontWeight) || 400;
      const pide = tam >= 24 || (tam >= 18.66 && peso >= 700) ? 3 : 4.5;
      const r2 = razon(nums(cs.color), fondo(el));
      if (r2 < pide) texto.push({ t: propio.slice(0, 28), r: r2, pide });
    }
  }
  if (a.id === 'seal-status') {
    const motivo = a.querySelector('#seal-status-motivo');
    const botones = [...a.querySelectorAll('button')].map((b) => {
      const r = caja(b);
      return { t: b.textContent.trim(), activo: !!r && !b.disabled && tocable(b, r), ancho: r?.w ?? 0 };
    });
    return { motivo: caja(motivo) ? motivo.textContent : '', pantalla: !!document.querySelector('.ll-aparato'), botones, texto, toques };
  }
  const visible = [...a.querySelectorAll('h2, p, button, [role=button]')].filter((el) => caja(el) && !el.classList.contains('sr-only')).map((el) => (el.textContent || '').trim()).filter(Boolean);
  return {
    abierta: true,
    pantalla: a.dataset.pantalla || '',
    sello: a.dataset.sello || '',
    titulo: (a.querySelector('.cl-cabeza:not([hidden]) .cl-titulo') || {}).textContent || '',
    bajada: (a.querySelector('.cl-bajada:not([hidden])') || {}).textContent || '',
    principales: principales.length,
    principal: p ? { texto: (p.textContent || '').trim(), dentro: !!pc && pc.top >= -1 && pc.bottom <= innerHeight + 1 && pc.left >= -1 && pc.right <= innerWidth + 1, tocable: !!pc && tocable(p, pc), apagada: !!p.disabled } : null,
    scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    toques, texto, visible,
  };
};

// ---------------------------------------------------------------- el sitio servido

const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".map": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".xml": "application/xml", ".mp3": "audio/mpeg", ".wasm": "application/wasm" };

/** Sirve una carpeta armada en `url` (solo localhost), como `vite preview`. Devuelve cómo cerrarlo. */
async function servirCarpeta(dir, url) {
  const { createServer } = await import("node:http");
  const { readFile, stat } = await import("node:fs/promises");
  const { extname } = await import("node:path");
  const servidor = createServer(async (req, res) => {
    try {
      let camino = decodeURIComponent(new URL(req.url ?? "/", url).pathname);
      if (camino.endsWith("/")) camino += "index.html";
      const ruta = rutaAdentro(dir, camino);
      if (!ruta) throw new Error("afuera");
      const final = (await stat(ruta).catch(() => null))?.isFile() ? ruta : (await stat(`${ruta}.html`).catch(() => null))?.isFile() ? `${ruta}.html` : null;
      if (!final) {
        res.writeHead(404, { "content-type": "text/plain" });
        res.end("no está");
        return;
      }
      res.writeHead(200, { "content-type": TIPOS[extname(final).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" });
      res.end(await readFile(final));
    } catch {
      res.writeHead(500);
      res.end();
    }
  });
  await new Promise((listo, fallo) => {
    servidor.once("error", fallo);
    servidor.listen(Number(url.port), "localhost", listo);
  });
  return { cerrar: () => new Promise((listo) => servidor.close(() => listo())) };
}

// ---------------------------------------------------------------- el recorrido

/**
 * Corre el auditor. `o`: base, vistas (etiquetas), temas, out, casos (nombres; vacío: todos), variantes (bool), cdpPort.
 * Devuelve el código de salida (1 si algo falla).
 */
export async function auditarLaLlave(o) {
  // Este Chrome se abre sin la seguridad entre sitios: solo mira el sitio armado en esta máquina.
  if (!esDeLocalhost(o.base)) {
    console.error(`El auditor de la llave solo mira un sitio en localhost, y --base dice ${o.base}`);
    return 2;
  }
  const recorrido = o.toques ? queRecorrer(o.vistas, o.temas) : null;
  if (recorrido?.error) {
    console.error(recorrido.error);
    return 2;
  }
  const vistas = o.vistas.length ? VISTAS.filter((v) => o.vistas.includes(v[0])) : VISTAS;
  const temas = o.temas.length ? o.temas : ["dark", "light"];
  await mkdir(o.out, { recursive: true });
  let fallas = 0;
  let total = 0;
  const registro = [];
  const check = (nombre, ok, detalle = "") => {
    total++;
    if (!ok) fallas++;
    registro.push({ nombre, ok: !!ok, detalle });
    console.log(`  ${ok ? "✓" : "✗"} ${nombre}${detalle ? ` · ${detalle}` : ""}`);
    return ok;
  };

  // Con `servir`, el sitio armado lo sirve este mismo proceso en el puerto de `base` (se cierra al terminar).
  const servidor = o.servir ? await servirCarpeta(o.servir, new URL(o.base)) : null;
  const browser = await launch({ port: o.cdpPort, width: 1280, height: 800, extra: ["--disable-web-security"] });
  /**
   * Abre una página con su mundo de mentira, su autenticador y la semilla pedida, sin navegar. Devuelve la página y el id del
   * autenticador. Lo que no es el sitio lo contesta `mundo`, o falla: nada sale a la red.
   */
  async function abrirLaPagina({ vista, tema, caso, mundo, semilla = {}, credencialVirtual = null }) {
    const [, ancho, alto, dpr, celular] = vista;
    const page = await browser.open("about:blank");
    await page.send("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: dpr, mobile: celular, screenWidth: ancho, screenHeight: alto });
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    // En las pantallas de celular, el navegador de un celular: así los textos dicen celular y no compu.
    const ua = caso.ua ?? (celular ? UA_DE_CELULAR : null);
    if (ua) await page.send("Emulation.setUserAgentOverride", { userAgent: ua });
    let autenticador = null;
    if (!caso.sinAutenticador) {
      await page.send("WebAuthn.enable", { enableUI: false });
      ({ authenticatorId: autenticador } = await page.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } }));
    }
    if (credencialVirtual && autenticador) await page.send("WebAuthn.addCredential", { authenticatorId: autenticador, credential: credencialVirtual });
    await page.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `if (location.origin === ${JSON.stringify(new URL(o.base).origin)} && !sessionStorage.getItem('auditor.sembrado')) { sessionStorage.setItem('auditor.sembrado', '1'); localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(semilla)})) localStorage.setItem(k, v); sessionStorage.setItem('tinkazo.llave.prueba.ingreso', 'google'); sessionStorage.setItem('tinkazo.llave.prueba.correo', ${JSON.stringify(caso.correo ?? CORREO)}); sessionStorage.setItem('tinkazo.red', 'prueba'); ${caso.passkey ? `sessionStorage.setItem('auditor.passkey', ${JSON.stringify(caso.passkey)});` : ""} ${caso.portapapeles ? `try { const cp = { readText: () => Promise.resolve(${JSON.stringify(caso.portapapeles)}), writeText: () => Promise.resolve() }; Object.defineProperty(navigator, 'clipboard', { value: cp, configurable: true }); } catch (e) { /* sin portapapeles */ }` : ""} }`,
    });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: INSTRUMENTO });
    // Todo lo que no es el sitio lo contesta este guion, o falla: nada sale a la red.
    const origen = new URL(o.base).origin;
    page.ws.addEventListener("message", (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method !== "Fetch.requestPaused") return;
      const { requestId, request } = m.params;
      const url = request.url;
      void (async () => {
        let r = null;
        // El módulo de la llave tarda en bajar (una conexión lenta): el resto del sitio, como siempre.
        if (caso.demoraDelModulo && /\/assets\/modulo-de-prueba[^/]*\.js/.test(url)) await sleep(caso.demoraDelModulo);
        if (esDelOrigen(url, origen)) return page.send("Fetch.continueRequest", { requestId }).catch(() => {});
        if (esDelOrigen(url, PORTERO)) r = request.method === "OPTIONS" ? { estado: 204, cuerpo: "", tipo: "text/plain" } : await mundo.portero(url, request.postData ?? "");
        else if (RPCS.some((rpc) => esDelOrigen(url, rpc))) r = request.method === "POST" ? await mundo.rpc(request.postData ?? "{}") : null;
        else if (esDelOrigen(url, HORIZON)) r = await mundo.horizon(url);
        else if (esDeLaDireccion(url, GOOGLE)) r = { estado: 200, cuerpo: mundo.guionDeGoogle, tipo: "application/javascript" };
        if (!r) return page.send("Fetch.failRequest", { requestId, errorReason: "ConnectionFailed" }).catch(() => {});
        return page
          .send("Fetch.fulfillRequest", {
            requestId,
            responseCode: r.estado,
            responseHeaders: [
              { name: "content-type", value: r.tipo },
              { name: "access-control-allow-origin", value: "*" },
              { name: "access-control-allow-headers", value: "*" },
            ],
            body: Buffer.from(r.cuerpo).toString("base64"),
          })
          .catch(() => {});
      })();
    });
    await page.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    return { page, autenticador };
  }

  try {
    /** Abre una página con su mundo, su autenticador y lo que haga falta, y espera a que la llave esté lista para el toque. */
    async function abrir(vista, tema, caso) {
      const mundo = crearMundo();
      const sembrada = caso.sembrada ? mundo.sembrar({ alterada: caso.sembrada === "alterada" }) : null;
      Object.assign(mundo.opciones, caso.estado ?? {});
      for (const [ruta, casos] of Object.entries(caso.guion ?? {})) mundo.guion[ruta] = [...casos];
      // La cuenta de sellar es de quien está adentro, salvo en el caso de la compu compartida, que es de otra persona.
      const quien = Keypair.random();
      const dueno = marcaPara(caso.deOtra ? Keypair.random().publicKey() : quien.publicKey());
      const semilla = {
        "tinkazo.guest.secret.testnet": quien.secret(),
        "tinkazo.session.kind.testnet": "guest",
        ...(sembrada ? { "tinkazo.llave.testnet.cuentas": JSON.stringify([{ ...sembrada.guardada, dueno }]) } : {}),
      };
      const { page, autenticador } = await abrirLaPagina({ vista, tema, caso, mundo, semilla, credencialVirtual: sembrada?.credencialVirtual });
      await page.send("Page.navigate", { url: `${o.base}/?theme=${tema}&lang=es&red=prueba${caso.grande === false ? "&grande=0" : "&grande=1"}#sortear` });
      await page.waitFor("document.readyState === 'complete'", 30000);
      const entro = await page.waitFor("document.querySelector('#wallet-box .cuenta-chip')?.dataset.estado === 'dentro'", 20000);
      if (!entro.ok) throw new Error("la cuenta de prueba no volvió");
      await page.eval("document.getElementById('btn-sample').click(); true");
      await sleep(500);
      if (caso.sinEsperar) return { page, mundo, autenticador, camino: "", llego: true };
      // El módulo de la llave baja con la página quieta: cuando llegó, el botón dice el camino que tomaría el toque. Se espera el
      // del caso (lo que el sitio no sabe todavía cuenta del lado prudente: al principio puede decir el camino de hoy).
      const esperado = caso.camino ?? (caso.ua ? "salir-de-la-app" : caso.sembrada ? "llave" : "pedir-aparato");
      const llego = await page.waitFor(`document.getElementById('btn-freeze')?.dataset.llaveCamino === ${JSON.stringify(esperado)} && !document.getElementById('btn-freeze').disabled`, caso.camino === "" ? 8000 : 30000);
      const camino = await page.eval("document.getElementById('btn-freeze')?.dataset.llaveCamino ?? ''");
      if (!llego.ok && process.env.TINKAZO_DEPURAR_LLAVE === "1") {
        const estado = await page.eval(`JSON.stringify({ boton: document.getElementById('btn-freeze')?.textContent, apagado: document.getElementById('btn-freeze')?.disabled, datos: { ...document.getElementById('btn-freeze')?.dataset }, chip: document.querySelector('#wallet-box .cuenta-chip')?.dataset.estado, nombres: (document.getElementById('ta')?.value || '').length, cuentas: localStorage.getItem('tinkazo.llave.testnet.cuentas')?.slice(0, 40), uv: typeof PublicKeyCredential, recursos: performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /llave|modulo|carga/.test(n)).slice(0, 8) })`);
        console.log(`    [depurar] esperaba ${esperado}: ${estado}`);
        console.log(`    [depurar] errores: ${[...page.exceptions, ...page.consoleErrors].slice(0, 6).join(" | ")}`);
        console.log(`    [depurar] portero: ${mundo.pedidos.join(",")}`);
      }
      return { page, mundo, autenticador, camino, llego: llego.ok };
    }

    /** Un toque de verdad (un gesto de la persona) en el centro de lo que diga el selector. */
    async function tocar(page, selector) {
      await page.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el && el.scrollIntoView({ block: 'center' }); return true; })()`);
      await sleep(150);
      const r = JSON.parse(await page.eval(`JSON.stringify((() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const b = el.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2; const arriba = document.elementFromPoint(x, y); const cs = getComputedStyle(el); return { x, y, caja: [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)], vista: cs.display + '/' + cs.visibility, alto: innerHeight, tapa: arriba && arriba !== el && !el.contains(arriba) ? (arriba.id ? '#' + arriba.id : arriba.tagName.toLowerCase() + '.' + String(arriba.className).split(' ')[0]) : null }; })())`));
      if (!r) throw new Error(`no está ${selector}`);
      if (r.tapa && process.env.TINKAZO_DEPURAR_LLAVE === "1") {
        const pila = await page.eval(`JSON.stringify(document.elementsFromPoint(${r.x}, ${r.y}).slice(0, 5).map((e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (String(e.className).trim() ? '.' + String(e.className).trim().replace(/\s+/g, '.') : '') + ' z=' + getComputedStyle(e).zIndex + ' pe=' + getComputedStyle(e).pointerEvents))`);
        console.log(`    [depurar] ${selector} lo tapa ${r.tapa}: ${JSON.stringify(r)} pila ${pila}`);
      }
      for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "left", clickCount: 1 });
    }

    const esperarPantalla = async (page, cual, ms = 20000) => {
      const r = await page.waitFor(`document.querySelector('.ll-aparato')?.dataset.pantalla === ${JSON.stringify(cual)}`, ms);
      if (!r.ok && process.env.TINKAZO_DEPURAR_LLAVE === "1") {
        const estado = await page.eval(`JSON.stringify({ pantalla: document.querySelector('.ll-aparato')?.dataset.pantalla ?? null, boton: document.getElementById('btn-freeze')?.textContent, apagado: document.getElementById('btn-freeze')?.disabled, aria: document.getElementById('btn-freeze')?.getAttribute('aria-disabled'), datos: { ...document.getElementById('btn-freeze')?.dataset }, estadoSello: document.getElementById('seal-status')?.textContent?.slice(0, 120), modales: [...document.querySelectorAll('.modal-back, .cuenta-lista, [role=dialog]')].map((e) => e.className).slice(0, 4), gesto: window.__gesto?.llamadas ?? [], clic: window.__gesto?.clic })`);
        console.log(`    [depurar] esperaba ${cual}: ${estado}`);
        console.log(`    [depurar] errores: ${[...page.exceptions, ...page.consoleErrors].slice(-6).join(" | ").slice(0, 600)}`);
      }
      return r;
    };

    /** Lo que se comprueba en cada pantalla de la parte del aparato. */
    async function mirar(page, quien, ctx, esperada, captura = esperada) {
      await sleep(400);
      const m = await enLaPagina(page, medir, ".ll-aparato");
      check(`${quien}: se ve ${esperada}`, m.abierta && m.pantalla === esperada, m.abierta ? `${m.pantalla}` : "cerrada");
      if (!m.abierta) return m;
      check(`${quien}: una sola acción principal`, m.principales === 1, `${m.principales}`);
      check(`${quien}: la principal se ve entera sin bajar y se puede tocar`, !!m.principal?.dentro && !!m.principal?.tocable, JSON.stringify(m.principal));
      if (/^F|^ajeno|^no-se-pudo|^apagada|^ayuda/.test(esperada)) {
        check(`${quien}: dice si la lista se selló`, /^(no-sellada|no-se-sabe|pudo-quedar)$/.test(m.sello) && /no se selló|no sabemos|pudo quedar/i.test(`${m.bajada} ${m.titulo}`), `${m.sello} · ${m.bajada}`);
      }
      const conJerga = m.visible.filter((t) => JERGA.test(t));
      check(`${quien}: sin palabras técnicas a la vista`, conJerga.length === 0, conJerga.slice(0, 2).join(" | "));
      check(`${quien}: sin scroll de costado`, m.scrollX <= 1, `${m.scrollX}px`);
      if (ctx.celular) check(`${quien}: blancos de toque de 44 px`, m.toques.length === 0, m.toques.slice(0, 3).map((x) => `"${x.t}" ${x.h}px`).join(" | "));
      check(`${quien}: contraste del texto`, m.texto.length === 0, m.texto.slice(0, 3).map((x) => `"${x.t}" ${x.r}<${x.pide}`).join(" | "));
      await page.screenshot(join(o.out, `llave-${ctx.etiqueta}-${ctx.tema}-${captura}.png`));
      return m;
    }

    /** Lo que pasó con el gesto en el último pedido de la passkey. */
    const gesto = async (page) => JSON.parse(await page.eval("JSON.stringify(window.__gesto?.llamadas ?? [])"));

    const CASOS = {
      // La oferta entera: P0a, P0, P2 y P3, el toque de sellar y la lista sellada.
      oferta: async (ctx) => {
        const { page, camino } = await abrir(ctx.vista, ctx.tema, {});
        check(`${ctx.quien}: el camino es preparar el aparato`, camino === "pedir-aparato", camino);
        await tocar(page, "#btn-freeze");
        await esperarPantalla(page, "P0a");
        await page.waitFor("!!document.querySelector('.gis-falso')", 15000);
        await mirar(page, `${ctx.quien} P0a`, ctx, "P0a");
        await tocar(page, ".gis-falso");
        await esperarPantalla(page, "P0");
        await mirar(page, `${ctx.quien} P0`, ctx, "P0");
        await tocar(page, ".ll-aparato .cl-principal");
        const crear = (await gesto(page)).find((g) => g.que === "create");
        check(`${ctx.quien}: el registro es lo primero del toque de Preparar (sin red antes y con el gesto activo)`, !!crear && crear.pedidos === 0 && crear.recursos === 0 && crear.activa, JSON.stringify(crear));
        await esperarPantalla(page, "P3", 30000);
        await page.waitFor("document.querySelector('.ll-aparato .cl-principal')?.textContent === 'Sellar la lista'", 20000);
        await mirar(page, `${ctx.quien} P3`, ctx, "P3");
        await tocar(page, ".ll-aparato .cl-principal");
        const get = (await gesto(page)).find((g) => g.que === "get");
        check(`${ctx.quien}: el desbloqueo es lo primero del toque de Sellar (sin red antes y con el gesto activo)`, !!get && get.pedidos === 0 && get.recursos === 0 && get.activa, JSON.stringify(get));
        const sellada = await page.waitFor("document.getElementById('sec-frozen')?.style.display === 'block'", 30000);
        check(`${ctx.quien}: la lista quedó sellada con el número del sorteo`, sellada.ok && /42/.test(await page.eval("document.getElementById('k-status')?.textContent ?? ''")));
        await page.screenshot(join(o.out, `llave-${ctx.etiqueta}-${ctx.tema}-sellada.png`));
        return page;
      },
      F1: async (ctx) => selloQueFalla(ctx, "F1", { sembrada: true, cancelar: true }),
      F2a: async (ctx) => {
        const { page, camino } = await abrir(ctx.vista, ctx.tema, { sembrada: true, ua: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 350.0.0.0" });
        check(`${ctx.quien}: dentro de una app el camino es salir de la app`, camino === "salir-de-la-app", camino);
        await tocar(page, "#btn-freeze");
        await esperarPantalla(page, "F2a");
        await mirar(page, `${ctx.quien} F2a`, ctx, "F2a");
        return page;
      },
      F2b: async (ctx) => creacionQueFalla(ctx, "F2b", { passkey: "no-puede" }),
      F2c: async (ctx) => creacionQueFalla(ctx, "F2c", { passkey: "registro" }),
      F3: async (ctx) => creacionQueFalla(ctx, "F3", { guion: { crear: ["red"] } }),
      F4a: async (ctx) => creacionQueFalla(ctx, "F4a", { guion: { crear: ["tope-dia"] } }),
      // Los otros topes de preparar: cada uno con su causa y con cuánto falta, si se sabe.
      "F4a-30d": async (ctx) => creacionQueFalla(ctx, "F4a", { guion: { crear: ["tope-30d"] }, dice: /otro en 11 días/ }, "F4a-30d"),
      "F4a-hora": async (ctx) => creacionQueFalla(ctx, "F4a", { guion: { crear: ["tope-hora"] }, dice: /en una hora/ }, "F4a-hora"),
      "F4a-conexion": async (ctx) => creacionQueFalla(ctx, "F4a", { guion: { crear: ["tope-ip"] }, dice: /otra conexión/ }, "F4a-conexion"),
      // Una compu compartida: la cuenta de sellar que hay es de otra persona. Se ofrece preparar la propia, sin nombrar la otra.
      compartida: async (ctx) => {
        const { page, camino } = await abrir(ctx.vista, ctx.tema, { sembrada: true, deOtra: true, camino: "pedir-aparato" });
        check(`${ctx.quien}: la cuenta de otra persona no se usa, se ofrece preparar la propia`, camino === "pedir-aparato", camino);
        await tocar(page, "#btn-freeze");
        await esperarPantalla(page, "P0a");
        check(`${ctx.quien}: no se pidió la huella de nadie`, (await gesto(page)).filter((g) => g.que !== "completa").length === 0);
        return page;
      },
      // En la confirmación elige la cuenta de Google de otra persona: lo dice, y el botón de Google sigue ahí.
      "otra-persona": async (ctx) => {
        const { page, mundo } = await abrir(ctx.vista, ctx.tema, { correo: "beto@example.org" });
        await tocar(page, "#btn-freeze");
        await esperarPantalla(page, "P0a");
        await page.waitFor("!!document.querySelector('.gis-falso')", 15000);
        await tocar(page, ".gis-falso");
        await page.waitFor("/Esa no es la cuenta con la que entraste/.test(document.querySelector('.ll-aparato .cl-error-texto')?.textContent ?? '')", 10000);
        await page.waitFor("!!document.querySelector('.gis-falso')", 15000);
        const m = await mirar(page, `${ctx.quien}`, ctx, "P0a", "otra-persona");
        check(`${ctx.quien}: lo dice en una línea y no manda nada`, m.visible.some((t) => /Elegí la misma/.test(t)) && !mundo.pedidos.includes("crear") && !mundo.pedidos.includes("entrar"), mundo.pedidos.join(","));
        return page;
      },
      // Un toque antes de que baje lo de la llave: la línea dice qué pasa, y cuando llega la lista se sella con ese mismo toque.
      "primer-toque": async (ctx) => {
        const { page } = await abrir(ctx.vista, ctx.tema, { sembrada: true, sinEsperar: true, demoraDelModulo: 1500 });
        await tocar(page, "#btn-freeze");
        const linea = await page.waitFor("/Enseguida confirmás que sos vos/.test(document.getElementById('llave-espera')?.textContent ?? '')", 5000);
        const seVe = await page.eval("(() => { const l = document.getElementById('llave-espera')?.getBoundingClientRect(); return !!l && l.height > 0 && l.top >= 0 && l.bottom <= innerHeight; })()");
        check(`${ctx.quien}: el toque dice qué está pasando, a la vista sin bajar`, linea.ok && seVe, await page.eval("document.getElementById('llave-espera')?.textContent ?? ''"));
        await page.screenshot(join(o.out, `llave-${ctx.etiqueta}-${ctx.tema}-primer-toque.png`));
        // Sigue solo mientras el gesto vale (unos 5 segundos en Chrome). Si la máquina anduvo lenta, pide otro toque: las dos valen.
        const fin = await page.waitFor("document.getElementById('sec-frozen')?.style.display === 'block' || /Tocá Sellar otra vez/.test(document.getElementById('llave-espera')?.textContent ?? '')", 30000);
        const otraVez = await page.eval("/otra vez/.test(document.getElementById('llave-espera')?.textContent ?? '')");
        check(`${ctx.quien}: cuando llega, sigue solo o pide otro toque`, fin.ok, otraVez ? "pide otro toque" : "siguió solo");
        if (otraVez) {
          await page.screenshot(join(o.out, `llave-${ctx.etiqueta}-${ctx.tema}-primer-toque-otra-vez.png`));
          await tocar(page, "#btn-freeze");
          check(`${ctx.quien}: con el otro toque queda sellada`, (await page.waitFor("document.getElementById('sec-frozen')?.style.display === 'block'", 30000)).ok);
        }
        return page;
      },
      // Mis sorteos ofrece buscar los de otro aparato: la línea, la confirmación y lo que encontró.
      buscar: async (ctx) => {
        const { page } = await abrir(ctx.vista, ctx.tema, { estado: { red: "sin-el-sello" } });
        await page.eval("location.hash = '#mis-sorteos'; true");
        const linea = await page.waitFor("!!document.querySelector('#hist-otros-aparatos button')", 15000);
        check(`${ctx.quien}: Mis sorteos lo ofrece en una línea`, linea.ok);
        await page.eval("document.getElementById('hist-otros-aparatos')?.scrollIntoView({ block: 'center' }); true");
        await sleep(300);
        await page.screenshot(join(o.out, `llave-${ctx.etiqueta}-${ctx.tema}-mis-sorteos.png`));
        await tocar(page, "#hist-otros-aparatos button");
        await esperarPantalla(page, "buscar");
        await page.waitFor("!!document.querySelector('.gis-falso')", 15000);
        await mirar(page, `${ctx.quien}`, ctx, "buscar");
        await tocar(page, ".gis-falso");
        await page.waitFor("!document.querySelector('.ll-aparato')", 15000);
        const fin = await page.waitFor("/No encontramos otros sorteos/.test(document.getElementById('hist-otros-aparatos')?.textContent ?? '')", 15000);
        check(`${ctx.quien}: dice lo que encontró`, fin.ok, await page.eval("document.getElementById('hist-otros-aparatos')?.textContent ?? ''"));
        await page.screenshot(join(o.out, `llave-${ctx.etiqueta}-${ctx.tema}-mis-sorteos-despues.png`));
        return page;
      },
      F4b: async (ctx) => selloQueFalla(ctx, "F4b", { sembrada: true, guion: { sellar: ["bolsa"] } }),
      F4c: async (ctx) => creacionQueFalla(ctx, "F4c", { guion: { crear: ["tope-activas"] } }),
      F5: async (ctx) => creacionQueFalla(ctx, "F5", { guion: { crear: ["nacimiento-falso"] } }),
      F5b: async (ctx) => selloQueFalla(ctx, "F5b", { sembrada: "alterada" }),
      // La cuenta marcada perdida entre la lectura y el toque (#608): ninguna pantalla encima. El motivo va en la línea de arriba de la
      // tecla, con Preparar este celular (o esta compu).
      "F5b-perdida": async (ctx) => {
        const { page, camino } = await abrir(ctx.vista, ctx.tema, { sembrada: true, guion: { sellar: ["llave-perdida"] } });
        check(`${ctx.quien}: con la cuenta sembrada el camino es la llave`, camino === "llave", camino);
        await tocar(page, "#btn-freeze");
        const linea = await page.waitFor("!!document.querySelector('#seal-status button')", 30000);
        await sleep(400); // Dejar que la línea llegue a la vista, como las pantallas de la llave.
        const m = await enLaPagina(page, medir, "#seal-status");
        const preparar = ctx.celular ? /^(Preparar este celular|Set up this phone)$/ : /^(Preparar esta compu|Set up this computer)$/;
        check(`${ctx.quien}: sin pantalla encima, la línea dice por qué`, linea.ok && !m.pantalla && /ya no puede sellar|can no longer seal/.test(m.motivo), m.motivo);
        check(`${ctx.quien}: ofrece preparar este aparato con un botón tocable`, m.botones?.some((b) => b.activo && preparar.test(b.t)), JSON.stringify(m.botones));
        check(`${ctx.quien}: contraste del motivo y de los botones`, m.texto?.length === 0, JSON.stringify(m.texto));
        if (ctx.celular) check(`${ctx.quien}: blancos de toque de 44 px`, m.toques?.length === 0 && m.botones.every((b) => b.activo && b.ancho >= 43.5), JSON.stringify(m.toques));
        await page.screenshot(join(o.out, `llave-${ctx.etiqueta}-${ctx.tema}-F5b-perdida.png`));
        return page;
      },
      F6: async (ctx) => selloQueFalla(ctx, "F6", { sembrada: true, guion: { sellar: ["ronda-cerca"] } }),
      F7: async (ctx) => creacionQueFalla(ctx, "F7", { guion: { crear: ["token-viejo"] } }),
      F8: async (ctx) => selloQueFalla(ctx, "F8", { sembrada: true, guion: { sellar: ["sin-sorteos"] } }),
      // Sin sorteos y con los gratis del mes para pedir, otro día (sin la sesión en la pestaña): un botón, Google, y sellar.
      "F8-gratis": async (ctx) => {
        const page = await selloQueFalla(ctx, "F8", { sembrada: true, estado: { quedan: 0, regalo: "disponible", renovacion: true }, guion: { sellar: ["sin-sorteos-con-regalo"] } }, "F8-gratis");
        const boton = await page.eval("document.querySelector('.ll-aparato .cl-principal')?.textContent ?? ''");
        check(`${ctx.quien}: la principal pide los sorteos gratis`, boton === "Recibir mis sorteos gratis", boton);
        await tocar(page, ".ll-aparato .cl-principal");
        await esperarPantalla(page, "P0a");
        await page.waitFor("!!document.querySelector('.gis-falso')", 15000);
        await tocar(page, ".gis-falso");
        await esperarPantalla(page, "recibido");
        const m = await mirar(page, `${ctx.quien} recibido`, ctx, "recibido");
        check(`${ctx.quien}: dice cuántos tiene y ofrece sellar`, /5 sorteos oficiales/.test(m.bajada ?? "") && m.principal?.texto === "Sellar la lista", `${m.bajada} ${m.principal?.texto}`);
        await tocar(page, ".ll-aparato .cl-principal");
        const sellada = await page.waitFor("document.getElementById('sec-frozen')?.style.display === 'block'", 30000);
        check(`${ctx.quien}: ese toque sella la lista`, sellada.ok);
        return page;
      },
      // El panel de la cuenta, otro día: ver los sorteos con Google, y pedir los del mes con un toque.
      "panel-gratis": async (ctx) => {
        const { page } = await abrir(ctx.vista, ctx.tema, { sembrada: true, estado: { quedan: 1, regalo: "disponible", renovacion: true } });
        const foto = async (nombre) => {
          await page.eval("document.querySelector('.ll-panel')?.scrollIntoView({ block: 'center' }); true");
          await sleep(300);
          await page.screenshot(join(o.out, `llave-${ctx.etiqueta}-${ctx.tema}-${nombre}.png`));
        };
        const seVe = (sel) => `(() => { const b = document.querySelector(${JSON.stringify(sel)}); return !!b && !b.hidden && b.getBoundingClientRect().height > 0; })()`;
        await tocar(page, "#wallet-box .cuenta-chip");
        check(`${ctx.quien}: sin la sesión ofrece ver los sorteos`, (await page.waitFor(seVe(".ll-panel .ll-ver-sorteos"), 15000)).ok);
        await foto("panel-ver");
        await tocar(page, ".ll-panel .ll-ver-sorteos");
        await esperarPantalla(page, "buscar");
        await page.waitFor("!!document.querySelector('.gis-falso')", 15000);
        await tocar(page, ".gis-falso");
        check(`${ctx.quien}: con Google, ofrece los del mes`, (await page.waitFor(seVe(".ll-panel .ll-recibir"), 15000)).ok);
        const alto = await page.eval("Math.round(document.querySelector('.ll-panel .ll-recibir')?.getBoundingClientRect().height ?? 0)");
        if (ctx.celular) check(`${ctx.quien}: el botón se toca bien (44 px)`, alto >= 44, `${alto}px`);
        await foto("panel-recibir");
        await tocar(page, ".ll-panel .ll-recibir");
        const fin = await page.waitFor(`/6 sorteos oficiales/.test(document.querySelector('.ll-panel-sorteos')?.textContent ?? '') && !${seVe(".ll-panel .ll-recibir")}`, 15000);
        check(`${ctx.quien}: un toque los suma y el botón se va`, fin.ok, await page.eval("document.querySelector('.ll-panel-sorteos')?.textContent ?? ''"));
        await foto("panel-recibidos");
        return page;
      },
      // Los que dicen algo distinto de la lista: no se sabe, pudo quedar sellada, no se pudo, y la llave apagada.
      // El portero no dice en qué quedó y la red tampoco puede decirlo (la de mentira no dice la hora): no se sabe. El sitio
      // pregunta a la red hasta 20 s antes de decirlo.
      "F3-incierto": async (ctx) => selloQueFalla(ctx, "F3-incierto", { sembrada: true, guion: { sellar: ["sin-saber"], sello: ["interno"] } }),
      // El portero no dice en qué quedó y la red sí: no entró ni puede entrar. La lista no se selló y se ofrece otra forma.
      "F3-no-entro": async (ctx) => selloQueFalla(ctx, "F3-no-entro", { sembrada: true, estado: { red: "sin-el-sello" }, guion: { sellar: ["sin-saber"], sello: ["interno"] } }),
      ajeno: async (ctx) => selloQueFalla(ctx, "ajeno", { sembrada: true, guion: { sellar: ["sin-saber"], sello: ["ajeno"] } }),
      "no-se-pudo": async (ctx) => selloQueFalla(ctx, "no-se-pudo", { sembrada: true, guion: { sellar: ["sin-saber"], sello: ["fallo"] } }),
      apagada: async (ctx) => creacionQueFalla(ctx, "apagada", { guion: { crear: ["token-audiencia"] } }),
    };

    /** Del toque de sellar con la cuenta ya sembrada hasta la pantalla del fallo. */
    async function selloQueFalla(ctx, fallo, caso, captura = fallo) {
      const { page, mundo, autenticador, camino } = await abrir(ctx.vista, ctx.tema, caso);
      check(`${ctx.quien}: con la cuenta sembrada el camino es la llave`, camino === "llave", camino);
      if (caso.cancelar && autenticador) await page.send("WebAuthn.setUserVerified", { authenticatorId: autenticador, isUserVerified: false });
      await tocar(page, "#btn-freeze");
      if (fallo === "F1") {
        // La primera cancelada (#850): ninguna pantalla encima. Una línea junto a la tecla, y la lista queda abierta como estaba.
        const linea = await page.waitFor("(document.getElementById('seal-status-motivo')?.textContent ?? '').length > 0", 30000);
        const b = JSON.parse(await page.eval("JSON.stringify({ pantalla: !!document.querySelector('.ll-aparato'), linea: document.getElementById('seal-status-motivo')?.textContent ?? '', sellada: document.getElementById('sec-frozen')?.style.display === 'block', apagado: document.getElementById('btn-freeze').disabled, lista: document.getElementById('ta')?.disabled })"));
        check(`${ctx.quien} F1: la primera vez lo dice una línea, sin pantalla encima y con la lista abierta`, linea.ok && !b.pantalla && /La lista no se selló|The list wasn't sealed/.test(b.linea) && !b.sellada && !b.apagado && b.lista === false, JSON.stringify(b));
        await page.screenshot(join(o.out, `llave-${ctx.etiqueta}-${ctx.tema}-F1-linea.png`));
        await tocar(page, "#btn-freeze");
      }
      // F3-incierto y ajeno preguntan a la red hasta 20 s antes de decirlo.
      await esperarPantalla(page, fallo, fallo === "F3-incierto" || fallo === "ajeno" ? 60000 : 30000);
      const m = await mirar(page, `${ctx.quien} ${fallo}`, ctx, fallo, captura);
      if (fallo === "F3-no-entro") {
        // Recién ahora otra forma: la principal es Sellar de otra forma, con Probar de nuevo de texto, y el sello viejo ya no está.
        const secundario = await page.eval("document.querySelector('.ll-aparato .ll-secundario')?.textContent ?? ''");
        const guardado = await page.eval("localStorage.getItem('tinkazo.llave.testnet.pendiente') ?? ''");
        check(`${ctx.quien} F3-no-entro: la principal es Sellar de otra forma, con Probar de nuevo de texto, y el sello viejo se olvidó`, m.principal?.texto === "Sellar de otra forma" && secundario === "Probar de nuevo" && !/"nonce"/.test(guardado), `${m.principal?.texto} · ${secundario} · ${guardado.slice(0, 60)}`);
        // Al volver, la lista está abierta y el botón sella como siempre.
        await tocar(page, ".ll-aparato .cl-volver");
        await page.waitFor("!document.querySelector('.ll-aparato')", 10000);
        const b = JSON.parse(await page.eval("JSON.stringify({ apagado: document.getElementById('btn-freeze').disabled, texto: document.getElementById('btn-freeze').textContent, lista: document.getElementById('ta')?.disabled })"));
        // La tecla dice cuántos sella («Sellar los 6 nombres»), o la frase sola con menos de dos renglones: se lee de las traducciones.
        check(`${ctx.quien} F3-no-entro: al volver, la lista está abierta y la tecla vuelve a sellar`, !b.apagado && teclaDeSellar().test(b.texto) && b.lista === false, JSON.stringify(b));
        await page.screenshot(join(o.out, `llave-${ctx.etiqueta}-${ctx.tema}-${fallo}-pagina.png`));
      }
      if (fallo === "F3-incierto" || fallo === "ajeno") {
        // Al cerrar la pantalla la página tiene una acción: la lista sigue cerrada y el botón de sellar pregunta por la ruta 9.
        await tocar(page, fallo === "ajeno" ? ".ll-aparato .cl-principal" : ".ll-aparato .cl-volver");
        await page.waitFor("!document.querySelector('.ll-aparato')", 10000);
        const b = JSON.parse(await page.eval("JSON.stringify({ apagado: document.getElementById('btn-freeze').disabled, texto: document.getElementById('btn-freeze').textContent, linea: document.getElementById('seal-status')?.textContent ?? '', lista: document.getElementById('ta')?.disabled })"));
        check(`${ctx.quien} ${fallo}: al volver, la lista sigue cerrada y el botón de sellar pregunta (encendido)`, !b.apagado && b.texto === "Probar de nuevo" && b.lista === true && b.linea.length > 0, JSON.stringify(b));
        await page.screenshot(join(o.out, `llave-${ctx.etiqueta}-${ctx.tema}-${fallo}-pagina.png`));
        if (fallo === "F3-incierto") {
          // Y su toque pregunta por la ruta 9: esta vez el portero dice que entró, y la lista queda sellada (sin otro desbloqueo).
          const antes = (await gesto(page)).filter((g) => g.que === "get").length;
          await tocar(page, "#btn-freeze");
          const sellada = await page.waitFor("document.getElementById('sec-frozen')?.style.display === 'block'", 30000);
          const despues = (await gesto(page)).filter((g) => g.que === "get").length;
          check(`${ctx.quien} F3-incierto: el toque pregunta y queda sellada, sin pedir otro desbloqueo`, sellada.ok && despues === antes, `${antes} y ${despues}`);
          // Como al sellar: con la grande pedida, la espera en grande se abre sola.
          const grande = await page.waitFor("!!document.querySelector('.espera')", 10000);
          check(`${ctx.quien} F3-incierto: al quedar sellada por la pregunta, se abre la espera en grande`, grande.ok);
        }
      }
      if (fallo === "F1") {
        // La segunda seguida es la pantalla: Probar de nuevo sigue siendo la principal, y Sellar de otra forma va de texto (#792).
        const otra = await page.eval("document.querySelector('.ll-aparato .ll-secundario')?.textContent ?? ''");
        check(`${ctx.quien} F1: al segundo seguido la principal es Probar de nuevo, con Sellar de otra forma de texto`, m.principal?.texto === "Probar de nuevo" && otra === "Sellar de otra forma", `${m.principal?.texto}, ${otra}`);
      }
      void mundo;
      void m;
      return page;
    }

    /** De la oferta (P0a y P0) hasta la pantalla del fallo de preparar. */
    async function creacionQueFalla(ctx, fallo, caso, captura = fallo) {
      const { page } = await abrir(ctx.vista, ctx.tema, caso);
      await tocar(page, "#btn-freeze");
      await esperarPantalla(page, "P0a");
      await page.waitFor("!!document.querySelector('.gis-falso')", 15000);
      await tocar(page, ".gis-falso");
      await esperarPantalla(page, "P0");
      await tocar(page, ".ll-aparato .cl-principal");
      await esperarPantalla(page, fallo, 40000);
      if (fallo === "F7") await page.waitFor("!!document.querySelector('.gis-falso')", 15000);
      const m = await mirar(page, `${ctx.quien} ${fallo}`, ctx, fallo, captura);
      if (caso.dice) check(`${ctx.quien}: dice la causa y cuánto falta`, caso.dice.test(m.bajada ?? ""), m.bajada);
      return page;
    }

    /**
     * Los toques de verdad del ingreso propio con Google en la pantalla del mundo (#639): los clics de confianza y los pedidos
     * de la passkey, contra la lista de diseño de `src/ingreso/toques.ts`. Primera vez desde la portada y con la cuenta lista y
     * la lista vacía, en compu y en celular/tableta.
     */
    async function medirLosToques() {
      const medidos = [];
      const banderas = await fetch(new URL("/banderas.json", o.base)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const cuales = recorridosDelArmado(banderas);
      const esperados = (lista, ancho) => contar(esAngosto(ancho) ? enAngosto(listas[lista]) : listas[lista]);
      if (cuales.permiso) console.log("El armado trae el permiso por horas: se miden sus dos recorridos.");
      const cuantos = async (page) => JSON.parse(await page.eval("JSON.stringify({ clics: window.__gesto?.clics ?? 0, desbloqueos: (window.__gesto?.llamadas ?? []).filter((l) => l.que === 'get' || l.que === 'create').length, llamadas: (window.__gesto?.llamadas ?? []).map((l) => l.que) })"));
      const esperar = async (page, expr, ms, que) => {
        const r = await page.waitFor(expr, ms);
        if (!r.ok) {
          const estado = await page.eval("JSON.stringify({ velos: [...document.querySelectorAll('.ent-velo')].map((e) => e.className), aparato: document.querySelector('.ll-aparato')?.dataset.pantalla ?? null, chip: document.querySelector('#wallet-box .cuenta-chip')?.dataset.estado ?? null, boton: document.getElementById('btn-freeze')?.textContent ?? null, apagado: document.getElementById('btn-freeze')?.disabled ?? null })");
          throw new Error(`${que} (${estado})`);
        }
      };
      const revisarClic = async (page, que, fn) => {
        const antes = (await cuantos(page)).clics;
        await fn();
        const r = await page.waitFor(`(window.__gesto?.clics ?? 0) === ${antes + 1}`, 5000);
        if (!r.ok) {
          const ahora = (await cuantos(page)).clics;
          throw new Error(`el toque "${que}" no se contó como uno: antes ${antes}, ahora ${ahora}`);
        }
      };
      const tapar = async (page, selector, que) => {
        const libre = JSON.parse(await page.eval(`JSON.stringify((() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return { ok: false, que: "no está" }; el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); if (!(b.width > 0 && b.height > 0)) return { ok: false, que: "mide 0" }; const x = b.left + b.width / 2, y = b.top + b.height / 2, arriba = document.elementFromPoint(x, y); if (arriba && (arriba === el || el.contains(arriba) || arriba.contains(el) && arriba.tagName !== 'BODY')) return { ok: true }; return { ok: false, que: arriba ? arriba.tagName.toLowerCase() + (arriba.className ? '.' + String(arriba.className).trim().split(/\s+/)[0] : '') : 'nada' }; })())`));
        if (!libre.ok) {
          const velo = await page.eval("(document.querySelector('.ent-velo.in-ventana')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 300)");
          throw new Error(`no se puede tocar ${selector}: ${libre.que}${velo ? ` · ventana: ${velo}` : ''}`);
        }
        await revisarClic(page, que, () => tocar(page, selector));
      };
      const nombres = "Ana Pérez\nBeto Rojas\nCarla Quispe";
      const portada = async (page, tema) => {
        await page.send("Page.navigate", { url: `${o.base}/?theme=${tema}&lang=es&red=prueba&grande=1&mundo=1` });
        await esperar(page, "document.readyState === 'complete'", 30000, "la portada no terminó de cargar");
        await esperar(page, "(() => { const el = document.querySelector('[data-cta-entrar]:not([data-cta-corto])'); return !!el && !el.disabled; })()", 20000, "no apareció Entrar y sortear gratis");
        await sleep(500);
      };
      const cargarLaLista = async (page, ancho) => {
        await esperar(page, "document.body.hasAttribute('data-mundo-vivo') && (!!document.getElementById('btn-freeze') || !!document.getElementById('mundo-traer'))", 20000, "no apareció la pantalla del mundo");
        await sleep(700);
        if (esAngosto(ancho)) {
          await esperar(page, "(() => { const b = document.getElementById('mundo-traer'); if (!b) return false; const c = b.getBoundingClientRect(); return c.width > 0 && c.height > 0; })()", 10000, "no apareció Traé a tu gente");
          await tapar(page, "#mundo-traer", "Traé a tu gente");
        }
        await esperar(page, "(() => { const b = document.getElementById('mundo-pegar'); if (!b || b.hidden) return false; const c = b.getBoundingClientRect(); return c.width > 0 && c.height > 0; })()", 8000, "no apareció Pegar");
        await sleep(300);
        await tapar(page, "#mundo-pegar", "Pegar la lista");
        await esperar(page, "!document.querySelector('dialog.mu-ventana[open]')", 10000, "Tu gente no se cerró después de pegar la lista");
        await esperar(page, "(() => { const b = document.getElementById('btn-freeze'); return !!b && !b.disabled && /Sortear/.test(b.textContent || ''); })()", 10000, "la tecla no quedó en Sortear");
        await sleep(500);
      };
      const esperarSellada = async (page) => {
        await esperar(page, "document.body.hasAttribute('data-mundo-despues') || getComputedStyle(document.getElementById('sec-frozen')).display !== 'none'", 40000, "la lista no quedó sellada");
      };
      for (const vista of recorrido.vistas) {
        const [, ancho] = vista;
        for (const tema of recorrido.temas) {
          // Primera vez: sin sesión y sin llave, desde la portada.
          let page = null;
          let sesionGuardada = null;
          try {
            const mundo = crearMundo({ googleEnDosToques: true, permiso: cuales.permiso });
            const caso = { correo: CORREO, portapapeles: nombres };
            const { page: p } = await abrirLaPagina({ vista, tema, caso, mundo, semilla: {} });
            page = p;
            await portada(page, tema);
            await tapar(page, "[data-cta-entrar]:not([data-cta-corto])", "Entrar y sortear gratis");
            await esperar(page, "!!document.querySelector('.ent-velo.in-ventana .gis-falso')", 20000, "no apareció el botón de Google");
            await sleep(400);
            await tapar(page, ".ent-velo.in-ventana .gis-falso", "El botón de Google");
            await esperar(page, "!!document.querySelector('.gis-cuenta')", 5000, "no apareció la cuenta de Google");
            await tapar(page, ".gis-cuenta", "Elegir la cuenta de Google");
            await esperar(page, "!document.querySelector('.ent-velo.in-ventana') && !!document.querySelector('.ll-aparato[data-pantalla=P0]')", 20000, "no apareció Preparar este celular");
            // El recibimiento dura menos de dos segundos y se va solo: no es un toque de la persona.
            await esperar(page, "!document.querySelector('.ent-velo')", 6000, "el recibimiento no se fue solo");
            await sleep(400);
            await tapar(page, ".ll-aparato[data-pantalla=P0] .cl-principal", "Preparar este celular");
            if (cuales.permiso) {
              const confirmar = ".ll-aparato[data-pantalla=permiso] .cl-principal";
              await esperar(page, "document.querySelector('.ll-aparato[data-pantalla=permiso] .cl-principal')?.disabled === false", 30000, "no apareció Confirmá una vez");
              await sleep(900);
              await page.screenshot(join(o.out, `confirma-${vista[0]}-${tema}.png`));
              const seVe = await enLaPagina(page, () => {
                const r = document.querySelector(".ll-aparato"), persona = r.querySelector(".vn-escena .vn-persona"), cuerpo = r.querySelector(".cl-cuerpo");
                return { persona: Math.round(persona?.getBoundingClientRect().height ?? 0), sobra: cuerpo.scrollHeight - cuerpo.clientHeight };
              });
              // En una pantalla muy baja el personaje se va entero, como en Preparar: nunca cortado, y los botones primero.
              check(`${vista[0]} ${tema} Confirmá una vez: el personaje se ve y todo entra sin bajar`, (vista[2] < 600 || seVe.persona >= 60) && seVe.sobra <= 1, JSON.stringify(seVe));
              await tapar(page, confirmar, "Confirmar que soy yo");
            }
            await esperar(page, "!document.querySelector('.ll-aparato')", 30000, "la pantalla de preparar no se cerró");
            await cargarLaLista(page, ancho);
            await tapar(page, "#btn-freeze", "Sellar la lista");
            await esperarSellada(page);
            const c = await cuantos(page);
            const r = resumenDelRecorrido({ ancho, clics: c.clics, desbloqueos: c.desbloqueos, esperados: esperados(cuales.primera, ancho) });
            const etiqueta = `${vista[0]} ${tema} primera vez`;
            medidos.push({ recorrido: "primera-vez", vista: vista[0], tema, ...r, llamadas: c.llamadas });
            check(`${etiqueta}: ${textoDeToques(r)}`, r.coincide, `esperaba ${r.toquesEsperados} y ${r.desbloqueosEsperados}; llamadas ${c.llamadas.join(",") || "ninguna"}`);
            sesionGuardada = await page.eval("localStorage.getItem('tinkazo.ingreso.sesion.testnet')");
            if (cuales.permiso) {
              // El sorteo que sigue en el evento, en este mismo navegador: la llave del permiso vive acá y no se puede sembrar.
              // Queda la sesión y lo de la llave, y se olvida el sorteo de recién, que la página retomaría.
              await page.eval(`(() => {
                const k = 'tinkazo.ingreso.sesion.testnet', s = JSON.parse(localStorage.getItem(k));
                s.vence = Date.now() + 29 * 86400000;
                localStorage.setItem(k, JSON.stringify(s));
                for (const c of Object.keys(localStorage)) if (!/^tinkazo\\.(ingreso|llave)\\./.test(c)) localStorage.removeItem(c);
                for (const c of Object.keys(sessionStorage)) if (!/^auditor\\.|^tinkazo\\.(red$|llave\\.)/.test(c)) sessionStorage.removeItem(c);
              })()`);
              await page.send("Page.navigate", { url: `${o.base}/?theme=${tema}&lang=es&red=prueba&grande=1&mundo=1&otro=1#sortear` });
              await esperar(page, "location.search.includes('otro=1') && document.readyState === 'complete'", 30000, "la página no volvió a cargar");
              await esperar(page, "document.querySelector('#wallet-box .cuenta-chip')?.dataset.estado === 'dentro'", 20000, "la cuenta no volvió");
              // El portapapeles de mentira se pone una sola vez por pestaña: en esta otra carga va de nuevo.
              await enLaPagina(page, (texto) => Object.defineProperty(navigator, "clipboard", { value: { readText: () => Promise.resolve(texto), writeText: () => Promise.resolve() }, configurable: true }) && true, nombres);
              await cargarLaLista(page, ancho);
              await tapar(page, "#btn-freeze", "Sortear");
              await esperarSellada(page);
              const c2 = await cuantos(page);
              const r2 = resumenDelRecorrido({ ancho, clics: c2.clics, desbloqueos: c2.desbloqueos, esperados: esperados(cuales.segunda, ancho) });
              medidos.push({ recorrido: "con-el-permiso", vista: vista[0], tema, ...r2, llamadas: c2.llamadas });
              check(`${vista[0]} ${tema} con el permiso: ${textoDeToques(r2)}`, r2.coincide, `esperaba ${r2.toquesEsperados} y ${r2.desbloqueosEsperados}; llamadas ${c2.llamadas.join(",") || "ninguna"}`);
            }
          } catch (e) {
            check(`${vista[0]} ${tema} primera vez: el recorrido terminó`, false, String(e?.message ?? e).slice(0, 300));
          } finally {
            if (page) await page.send("Page.close").catch(() => undefined);
          }
          // Con la cuenta lista y la lista vacía: la sesión y la llave ya están en el aparato. Con el permiso ya se midió, arriba.
          if (cuales.permiso) continue;
          page = null;
          try {
            if (!sesionGuardada) throw new Error("no quedó la sesión de la primera vez para sembrar la cuenta lista");
            const s = JSON.parse(sesionGuardada);
            // El portero de mentira da 12 horas y la app renueva antes de vencer: para la cuenta lista se siembra una sesión recién dada.
            s.vence = Date.now() + 29 * 86_400_000;
            const sesionLista = JSON.stringify(s);
            const mundo = crearMundo();
            const sembrada = mundo.sembrar();
            const dueno = marcaPara(`tk:${s.sujeto}`);
            const semilla = {
              "tinkazo.ingreso.sesion.testnet": sesionLista,
              "tinkazo.llave.testnet.cuentas": JSON.stringify([{ ...sembrada.guardada, dueno }]),
            };
            const caso = { correo: CORREO, portapapeles: nombres };
            const { page: p } = await abrirLaPagina({ vista, tema, caso, mundo, semilla, credencialVirtual: sembrada.credencialVirtual });
            page = p;
            await page.send("Page.navigate", { url: `${o.base}/?theme=${tema}&lang=es&red=prueba&grande=1&mundo=1#sortear` });
            await esperar(page, "document.readyState === 'complete'", 30000, "la página no terminó de cargar");
            await esperar(page, "document.querySelector('#wallet-box .cuenta-chip')?.dataset.estado === 'dentro'", 20000, "la cuenta lista no volvió");
            await cargarLaLista(page, ancho);
            await tapar(page, "#btn-freeze", "Sortear");
            await esperarSellada(page);
            const c = await cuantos(page);
            const r = resumenDelRecorrido({ ancho, clics: c.clics, desbloqueos: c.desbloqueos, esperados: esperados(cuales.segunda, ancho) });
            const etiqueta = `${vista[0]} ${tema} cuenta lista`;
            medidos.push({ recorrido: "cuenta-lista", vista: vista[0], tema, ...r, llamadas: c.llamadas });
            check(`${etiqueta}: ${textoDeToques(r)}`, r.coincide, `esperaba ${r.toquesEsperados} y ${r.desbloqueosEsperados}; llamadas ${c.llamadas.join(",") || "ninguna"}`);
          } catch (e) {
            check(`${vista[0]} ${tema} cuenta lista: el recorrido terminó`, false, String(e?.message ?? e).slice(0, 300));
          } finally {
            if (page) await page.send("Page.close").catch(() => undefined);
          }
        }
      }
      await writeFile(join(o.out, "toques.json"), JSON.stringify({ medidos }, null, 2));
      for (const m of medidos) console.log(`  ${m.vista} ${m.recorrido}: ${textoDeToques(m)} (${m.ancho} px, ${m.angosto ? "angosto" : "con Pegar a la vista"})`);
      if (!medidos.length) console.error("No se contó ningún toque.");
      return fallas || !medidos.length ? 1 : 0;
    }

    if (o.toques) return await medirLosToques();
    const nombres = o.casos.length ? o.casos : Object.keys(CASOS);
    for (const tema of temas) {
      for (const vista of vistas) {
        const ctx = { vista, tema, etiqueta: vista[0], celular: vista[4], quien: `${vista[0]} ${tema}` };
        console.log(`\n${ctx.quien}`);
        for (const nombre of nombres) {
          let page = null;
          try {
            page = await CASOS[nombre]({ ...ctx, quien: `${ctx.quien} ${nombre}` });
          } catch (e) {
            check(`${ctx.quien} ${nombre}: el recorrido terminó`, false, String(e?.message ?? e).slice(0, 160));
          } finally {
            if (page) {
              try {
                await page.send("Page.close");
              } catch {
                /* ya cerrada */
              }
            }
          }
        }
      }
    }

    // Las variantes, en la primera pantalla y el primer tema: el contador de gesto con y sin pantalla completa, y el autenticador.
    if (o.variantes) {
      const vista = vistas[0];
      const tema = temas[0];
      const ctx = { vista, tema, etiqueta: vista[0], celular: vista[4] };
      console.log(`\nvariantes en ${vista[0]} ${tema}`);
      for (const grande of [true, false]) {
        const { page } = await abrir(vista, tema, { sembrada: true, grande });
        await tocar(page, "#btn-freeze");
        await page.waitFor("(window.__gesto?.llamadas ?? []).some((g) => g.que === 'get')", 20000);
        const get = (await gesto(page)).find((g) => g.que === "get");
        check(`gesto ${grande ? "con" : "sin"} pantalla completa: activo y cero pedidos entre el clic y el desbloqueo`, !!get && get.activa && get.pedidos === 0 && get.recursos === 0 && !get.completa, JSON.stringify(get));
        // La pantalla completa: en el mismo toque, después del pedido del desbloqueo y con el gesto vivo; sin la grande, nunca.
        const llamadas = await gesto(page);
        const iGet = llamadas.findIndex((g) => g.que === "get");
        const iCompleta = llamadas.findIndex((g) => g.que === "completa");
        if (grande) check("gesto con pantalla completa: se pide después del pedido del desbloqueo, con el gesto vivo", iGet >= 0 && iCompleta > iGet && llamadas[iCompleta].activa === true, JSON.stringify(llamadas));
        else check("gesto sin pantalla completa: no se pide", iCompleta === -1, JSON.stringify(llamadas));
        const sellada = await page.waitFor("document.getElementById('sec-frozen')?.style.display === 'block'", 30000);
        check(`gesto ${grande ? "con" : "sin"} pantalla completa: la lista quedó sellada`, sellada.ok);
        await page.send("Page.close").catch(() => {});
      }
      {
        const { page } = await abrir(vista, tema, { sembrada: true, passkey: "firma-mala" });
        await tocar(page, "#btn-freeze");
        const f5 = await esperarPantalla(page, "F5", 30000);
        check("autenticador con la firma mala: F5 y nada se manda", f5.ok && !(await page.eval("JSON.stringify(window.__gesto?.pedidos ?? [])")).includes("/v1/llave/sellar"));
        await page.screenshot(join(o.out, `llave-variante-firma-mala.png`));
        await page.send("Page.close").catch(() => {});
      }
      {
        // Sin autenticador el aparato no puede: el módulo ni se baja, y el toque de sellar sigue por el camino de hoy.
        const { page, camino } = await abrir(vista, tema, { sinAutenticador: true, camino: "" });
        check("sin autenticador en el aparato: no se ofrece la llave", camino === "" || camino === "proveedor", camino || "(sin módulo)");
        await tocar(page, "#btn-freeze");
        await sleep(2500);
        check("sin autenticador en el aparato: el toque no abre la parte del aparato", !(await page.eval("!!document.querySelector('.ll-aparato')")));
        await page.send("Page.close").catch(() => {});
      }
      {
        const { page } = await abrir(vista, tema, { sembrada: true, guion: { sellar: [] } , passkey: "lento" });
        await tocar(page, "#btn-freeze");
        await page.waitFor("document.getElementById('btn-freeze')?.textContent === 'Confirmá que sos vos'", 10000);
        const espera = await page.eval("document.getElementById('seal-status')?.textContent ?? ''");
        check("autenticador lento: el botón dice Confirmá que sos vos y la línea, a quién se espera", /Esperando tu huella/.test(espera), espera);
        const sellada = await page.waitFor("document.getElementById('sec-frozen')?.style.display === 'block'", 60000);
        const lento = Number(await page.eval("localStorage.getItem('tinkazo.llave.testnet.desbloqueo') ?? '0'"));
        check("autenticador lento: sella igual y el aparato queda anotado como lento (más margen la próxima)", sellada.ok && lento > 20000, `${lento} ms`);
        await page.send("Page.close").catch(() => {});
      }
      void ctx;
    }
  } finally {
    await browser.close();
    await servidor?.cerrar();
  }
  await writeFile(join(o.out, "llave.json"), JSON.stringify({ total, fallas, registro }, null, 2));
  console.log(`\n${total - fallas} de ${total} comprobaciones bien${fallas ? `, ${fallas} mal` : ""}.`);
  return fallas ? 1 : 0;
}
