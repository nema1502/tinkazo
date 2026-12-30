/**
 * Los permisos del sitio, usados de verdad en Chrome con la cabecera `Permissions-Policy` puesta.
 *
 * Leer la cabecera dice qué se escribió, no si anda. Acá cada función del navegador se usa como la usa el sitio: la cámara para leer un
 * QR, copiar y pegar, compartir, la pantalla completa, la pantalla que no se apaga y la llave de acceso. Y lo que tiene que quedar
 * apagado se pide también: el micrófono, la ubicación, los pagos del navegador y el USB.
 *
 * Para saber que la medida mide, `scripts/audit-politica.mjs` corre lo mismo sin la cabecera (anda todo) y con todo apagado (no anda
 * nada). Lo que no anda ni sin la cabecera es que ese Chrome no lo tiene, como compartir en Linux: se dice y no se da por mirado.
 * Cada función de acá corre adentro de la página y se basta sola.
 */
import { sleep } from "./browser.mjs";

/** Cada permiso de la cabecera, si el sitio lo usa y cómo se lo pide. Si no lanza, anda. */
export const PERMISOS = [
  { nombre: "camera", usa: true, pedir: async () => (await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false })).getTracks().forEach((t) => t.stop()) },
  { nombre: "clipboard-write", usa: true, pedir: () => navigator.clipboard.writeText("Ana") },
  { nombre: "clipboard-read", usa: true, pedir: () => navigator.clipboard.readText() },
  {
    nombre: "web-share",
    usa: true,
    pedir: () => {
      if (!navigator.canShare({ title: "Tinkazo", url: location.href })) throw new Error("no deja compartir");
    },
  },
  { nombre: "fullscreen", usa: true, pedir: () => document.documentElement.requestFullscreen({ navigationUI: "hide" }).then(() => document.exitFullscreen()) },
  { nombre: "screen-wake-lock", usa: true, pedir: async () => (await navigator.wakeLock.request("screen")).release() },
  {
    nombre: "publickey-credentials-create",
    usa: true,
    pedir: async () => {
      const azar = (n) => crypto.getRandomValues(new Uint8Array(n));
      await navigator.credentials.create({
        publicKey: { challenge: azar(32), rp: { id: location.hostname, name: "Tinkazo" }, user: { id: azar(16), name: "ana", displayName: "Ana" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }], authenticatorSelection: { residentKey: "required", userVerification: "required" } },
      });
    },
  },
  {
    nombre: "publickey-credentials-get",
    usa: true,
    pedir: () => navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname, userVerification: "required" } }),
  },
  { nombre: "microphone", usa: false, pedir: async () => (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()) },
  { nombre: "geolocation", usa: false, pedir: () => new Promise((ok, mal) => navigator.geolocation.getCurrentPosition(ok, mal)) },
  { nombre: "payment", usa: false, pedir: () => void new PaymentRequest([{ supportedMethods: "basic-card" }], { total: { label: "Total", amount: { currency: "USD", value: "1.00" } } }) },
  { nombre: "usb", usa: false, pedir: () => navigator.usb.getDevices() },
];

/**
 * Corre `pedir` en la página como si la persona acabara de tocar. Devuelve `""` si anduvo, o por qué no. Con un tope: un permiso que
 * nadie contesta no puede dejar colgado el recorrido.
 */
async function pedirEnLaPagina(page, pedir) {
  const { result: ventana } = await page.send("Runtime.evaluate", { expression: "window" });
  const corrida = page.send("Runtime.callFunctionOn", { functionDeclaration: pedir.toString(), objectId: ventana.objectId, awaitPromise: true, userGesture: true }, 20_000).then(
    (r) => (r.exceptionDetails ? String(r.exceptionDetails.exception?.description ?? r.exceptionDetails.exception?.className ?? r.exceptionDetails.text).split("\n")[0].slice(0, 160) : ""),
    (e) => String(e?.message ?? e).slice(0, 160),
  );
  return Promise.race([corrida, sleep(20_000).then(() => "nadie contestó en 20 s")]);
}

/** Abre `url` y pide cada permiso. Devuelve `[{ nombre, usa, porque }]`, con `porque` vacío en lo que anduvo. */
export async function probarPermisos(browser, url) {
  const page = await browser.open("about:blank");
  try {
    // Lo que contesta la persona, dado de antemano: así lo único que puede frenar es la cabecera.
    await page.send("Browser.grantPermissions", { origin: new URL(url).origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite", "geolocation", "videoCapture", "audioCapture", "wakeLockScreen"] });
    await page.send("Emulation.setGeolocationOverride", { latitude: -17.78, longitude: -63.18, accuracy: 100 });
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.send("WebAuthn.enable");
    await page.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    await page.send("Page.navigate", { url });
    await page.waitFor("document.readyState === 'complete' && location.protocol !== 'about:'", 30_000);
    await page.send("Page.bringToFront");
    const salida = [];
    for (const { nombre, usa, pedir } of PERMISOS) salida.push({ nombre, usa, porque: await pedirEnLaPagina(page, pedir) });
    return salida;
  } finally {
    await page.send("Page.close", {}, 5000).catch(() => {});
  }
}
