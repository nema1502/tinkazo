import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { VOTO_EN_VUELO_MS } from "./activacion-intento";

/**
 * La activación de la cuenta en modo Oficial (`activarCuenta` en `wallet-pollar.ts`) se apoya en cómo hace las cosas el
 * kit de Pollar 0.12.0: `refresh` reconstruye el pedido, `verify` arma la propuesta que se estampa, `relay` firma con la
 * llave de este navegador exactamente ese cuerpo, `recognizedSetupRequest` lee la transacción por su lado, y
 * `revokeDevice` y `recovery.status` dicen y cambian qué navegadores tiene la cuenta. Si el kit cambia de versión, la
 * regla puede seguir pasando y aprobar otra cosa: esta prueba obliga a releerlo antes.
 */

const QUE_RELEER =
  "Cambió la versión de @pollar/core. Antes de subirla, releer en node_modules/@pollar/core/dist/index.mjs: " +
  "verify, relay, refresh, settle, get, approve, recognizedSetupRequest, revokeDevice y recovery.status, y comparar con " +
  "la sección 5 del diseño de «Dejá tu cuenta lista» (la regla de la firma) y con motivoContraLaActivacion y propuestaEsLaNuestra. " +
  "Para el voto por contenido (issue 180), además: cosignManual, _settleCosign, _outcomeOfCosign, _awaitTxConfirmation, " +
  "getTxStatus, submitTx, reject y transactionBodyOf, y comparar con #votarLoArmado, #estampar y desenlaceDelVoto.";

describe("el kit de Pollar que la activación de la cuenta da por sabido", () => {
  it("es la versión 0.12.0", () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), "node_modules/@pollar/core/package.json"), "utf8")) as { version: string };
    expect(pkg.version, QUE_RELEER).toBe("0.12.0");
  });

  it("exporta su propio lector de pedidos de preparación y los métodos de la co-firma que se usan", async () => {
    const kit = await import("@pollar/core");
    expect(typeof kit.recognizedSetupRequest, QUE_RELEER).toBe("function");
    const proto = kit.CosignManager.prototype as unknown as Record<string, unknown>;
    for (const m of ["pending", "get", "refresh", "verify", "relay", "settle", "devices", "revokeDevice", "publicKeyHex"]) {
      expect(typeof proto[m], `${m}: ${QUE_RELEER}`).toBe("function");
    }
  });
});

const QUE_RELEER_EL_PAGO =
  "Cambió el kit de Pollar. Antes de subirlo, releer en node_modules/@pollar/core/dist/index.mjs: buildTx, signTx, _signTx, " +
  "_settleCosign, _outcomeOfCosign y submitTx, y comparar con pagarOrden (wallet-pollar.ts) y motivoContraElPago (pago-con-saldo.ts).";

describe("el kit de Pollar que el pago con el saldo da por sabido", () => {
  it("el cliente arma, firma y manda por separado: así lo armado se revisa antes de firmar y lo firmado antes de mandar", async () => {
    const kit = await import("@pollar/core");
    const proto = kit.PollarClient.prototype as unknown as Record<string, unknown>;
    for (const m of ["buildTx", "signTx", "submitTx", "onConfirmationRequest"]) expect(typeof proto[m], `${m}: ${QUE_RELEER_EL_PAGO}`).toBe("function");
  });
});

describe("el kit de Pollar que el voto por contenido da por sabido", () => {
  const fuente = readFileSync(resolve(process.cwd(), "node_modules/@pollar/core/dist/index.mjs"), "utf8");

  it("el cliente toma cosignManual de su configuración, y así lo lee la billetera", () => {
    expect(fuente, QUE_RELEER).toContain("this._cosignManual = config.cosignManual === true");
  });

  it("con el voto a mano, el pedido vuelve sin votar", () => {
    expect(fuente, QUE_RELEER).toContain('if (this._cosignManual) return { status: "cosign_pending"');
  });

  it("la espera de la confirmación es de dieciséis consultas cada dos segundos y medio, la que copia el desenlace", () => {
    expect(fuente, QUE_RELEER).toContain("const POLL_INTERVAL_MS = 2500");
    expect(fuente, QUE_RELEER).toContain("const MAX_POLLS = 16");
  });

  it("un sobre envuelto nunca se puede votar con el kit", () => {
    expect(fuente, QUE_RELEER).toContain("only ENVELOPE_TYPE_TX can be co-signed");
  });

  it("la co-firma sabe rechazar y el cliente sabe preguntar por un hash y mandar una firmada", async () => {
    const kit = await import("@pollar/core");
    const cofirma = kit.CosignManager.prototype as unknown as Record<string, unknown>;
    const cliente = kit.PollarClient.prototype as unknown as Record<string, unknown>;
    expect(typeof cofirma.reject, `reject: ${QUE_RELEER}`).toBe("function");
    for (const m of ["getTxStatus", "submitTx"]) expect(typeof cliente[m], `${m}: ${QUE_RELEER}`).toBe("function");
  });
});

const QUE_RELEER_LOS_TOPES =
  "Cambió el kit de Pollar. Antes de subirlo, releer en node_modules/@pollar/core/dist/index.mjs: fetchWithTimeout, " +
  "makeRetryingFetch, coreFetch, relay, settle, pending y el middleware de _wireMiddlewares, y comparar con los topes de " +
  "activacion-intento.ts y con errorDeActivar (wallet-pollar.ts): la activación se corta sola porque el kit no la corta.";

/**
 * La activación con vigencia (issue 295) pone sus propios topes porque los del kit no alcanzan: el reloj de cada pedido se
 * suelta cuando llegan las cabeceras y el cuerpo se lee sin reloj, el voto tiene un minuto entero, `settle` son diez
 * lecturas enteras, `pending` comparte la lectura en vuelo (si se cuelga, se cuelgan todas) y cada pedido espera sin
 * reloj a que el cliente arranque y a que termine la renovación de la sesión. Si algo de esto cambia, los topes de
 * `activacion-intento.ts` se tienen que volver a pensar.
 */
describe("el kit de Pollar que la activación con vigencia da por sabido", () => {
  const fuente = readFileSync(resolve(process.cwd(), "node_modules/@pollar/core/dist/index.mjs"), "utf8");
  /** El trozo del kit desde `desde` hasta `hasta` (lo que sigue), para mirar una función sola. */
  const trozo = (desde: string, hasta: string): string => {
    const i = fuente.indexOf(desde);
    const j = fuente.indexOf(hasta, i + desde.length);
    expect(i, `${desde}: ${QUE_RELEER_LOS_TOPES}`).toBeGreaterThanOrEqual(0);
    expect(j, `${hasta}: ${QUE_RELEER_LOS_TOPES}`).toBeGreaterThan(i);
    return fuente.slice(i, j);
  };

  it("cada pedido tiene diez segundos, y el reloj se suelta con las cabeceras, antes de leer el cuerpo", () => {
    expect(fuente, QUE_RELEER_LOS_TOPES).toContain("var DEFAULT_TIMEOUT_MS = 1e4;");
    const conTope = trozo("async function fetchWithTimeout(", "function makeRetryingFetch(");
    // El reloj se suelta en el `finally`, apenas `fetch` resuelve con las cabeceras.
    expect(conTope, QUE_RELEER_LOS_TOPES).toMatch(/\} finally \{\s+timeout\.clear\(\);/);
    // Y adentro no se lee el cuerpo: eso pasa después, en coreFetch, ya sin reloj.
    expect(conTope, QUE_RELEER_LOS_TOPES).not.toMatch(/\.(?:text|json|arrayBuffer|blob)\(\)/);
    expect(fuente, QUE_RELEER_LOS_TOPES).toContain("const raw = await response.text();");
  });

  it("el voto tiene un minuto y no se reintenta: solo las lecturas se reintentan, dos veces", () => {
    expect(fuente, QUE_RELEER_LOS_TOPES).toContain("var REQUEST_VOTE_TIMEOUT_MS = 6e4;");
    expect(fuente, QUE_RELEER_LOS_TOPES).toContain("var DEFAULT_ATTEMPTS = 2;");
    expect(fuente, QUE_RELEER_LOS_TOPES).toContain('const isIdempotent = method === "GET" || method === "HEAD";');
    const voto = trozo("  async relay(path, body, options) {", "  async relayStamped(");
    expect(voto, QUE_RELEER_LOS_TOPES).toContain('await this.deps.api.POST("/cosign/relay"');
    expect(voto, QUE_RELEER_LOS_TOPES).toContain('"x-pollar-timeout-ms": String(REQUEST_VOTE_TIMEOUT_MS)');
  });

  it("la ventana del voto sin respuesta (65 s) es más larga que el minuto del voto del kit", () => {
    const minuto = /var REQUEST_VOTE_TIMEOUT_MS = ([0-9.e]+);/.exec(fuente);
    expect(minuto, QUE_RELEER_LOS_TOPES).not.toBeNull();
    expect(Number(minuto?.[1])).toBe(60_000);
    expect(VOTO_EN_VUELO_MS).toBeGreaterThan(Number(minuto?.[1]));
  });

  it("el voto firma el cuerpo tal como lo serializa, igual que la firma previa de la activación", () => {
    const voto = trozo("  async relay(path, body, options) {", "  async relayStamped(");
    expect(voto, QUE_RELEER_LOS_TOPES).toContain("const json = JSON.stringify(body);");
    expect(voto, QUE_RELEER_LOS_TOPES).toContain("const stamp = await this.stamp(json);");
    expect(fuente, QUE_RELEER_LOS_TOPES).toContain("  async stamp(body) {");
  });

  it("settle son diez vueltas de medio segundo, y cada vuelta es una lectura entera del pedido", () => {
    const asentar = trozo("  async settle(request) {", "  async reject(");
    expect(asentar, QUE_RELEER_LOS_TOPES).toContain('for (let i = 0; i < 10 && current.status === "PENDING"; i++) {');
    expect(asentar, QUE_RELEER_LOS_TOPES).toContain("await new Promise((r) => setTimeout(r, 500));");
    expect(asentar, QUE_RELEER_LOS_TOPES).toContain("current = await this.get(current.id, { sync: true });");
  });

  it("pending comparte la lectura en vuelo: mientras una no termina, las demás reciben la misma", () => {
    const pendientes = trozo("  async pending() {", "  async readPending() {");
    expect(pendientes, QUE_RELEER_LOS_TOPES).toContain("if (!this._pendingRead) {");
    expect(pendientes, QUE_RELEER_LOS_TOPES).toContain("this._pendingRead = this.readPending().finally(");
    expect(pendientes, QUE_RELEER_LOS_TOPES).toContain("return this._pendingRead;");
  });

  it("cada pedido espera sin reloj a que el cliente arranque y a que termine la renovación de la sesión", () => {
    expect(fuente, QUE_RELEER_LOS_TOPES).toContain('if (!request.url.includes("/auth/refresh")) await self._initialized;');
    expect(fuente, QUE_RELEER_LOS_TOPES).toContain("if (!isRefresh && self._refreshPromise) await self._refreshPromise.catch(");
  });

  it("el tope de un pedido llega como el error de red del kit, con Request timed out after en el mensaje", async () => {
    expect(fuente, QUE_RELEER_LOS_TOPES).toContain("new PollarNetworkError(`Request timed out after ${timeoutMs}ms`)");
    const kit = await import("@pollar/core");
    const e = new kit.PollarNetworkError("Request timed out after 10000ms");
    expect(e.name, QUE_RELEER_LOS_TOPES).toBe("PollarNetworkError");
    expect((e as unknown as { code?: unknown }).code, QUE_RELEER_LOS_TOPES).toBe("SDK_NETWORK_TIMEOUT");
  });
});
