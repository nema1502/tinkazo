import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { CDP, findChrome, sleep } from "../../scripts/lib/browser.mjs";

// Dos orígenes efímeros. La copia anterior queda en la caché del mismo navegador.
export async function testPage(files, project) {
  const sdk = files.get("tinkazo.browser.js");
  const button = files.get("tinkazo-check.js");
  const more = files.get("tinkazo-check-more.js");
  const fingerprint = (code) => createHash("sha256").update(code).digest("hex").slice(0, 10);
  const hash = fingerprint(more.code);
  // Versión anterior simulada: el módulo diferido deja una marca observable al ejecutarse.
  const previousMore = `${more.code}\nglobalThis.previousVerifier = true;`;
  const previousHash = fingerprint(previousMore);
  assert.notEqual(previousHash, hash);
  const previous = new Map([...files].map(([name, file]) => {
    const code = file === more ? previousMore : file === button ? file.code.toString().replace(hash, previousHash) : `${file.code}\n// previous`;
    const integrity = `sha384-${createHash("sha384").update(code).digest("base64")}`;
    assert.notEqual(integrity, file.integrity);
    return [name, { ...file, code, integrity }];
  }));
  const servers = [];
  const requests = [];
  let origin, prefix;
  function serve(req, res) {
    const version = prefix ? previous : files;
    if (req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store", "Content-Security-Policy": `default-src 'none'; script-src 'self' ${origin}` });
      const script = ({ path, integrity }) => `<script type="module" crossorigin="anonymous" integrity="${integrity}" src="${origin}${prefix}${path}"></script>`;
      res.end(`<!doctype html>${script(version.get("tinkazo.browser.js"))}${script(version.get("tinkazo-check.js"))}<tinkazo-check></tinkazo-check>`);
      return;
    }
    const file = [...version.values()].find((f) => req.url.split("?")[0] === prefix + f.path);
    if (!file) return res.writeHead(404).end();
    requests.push(`http://${req.headers.host}${req.url}`);
    res.writeHead(200, { "Content-Type": "text/javascript", "Access-Control-Allow-Origin": "*", "Cache-Control": "public,max-age=31536000,immutable" });
    res.end(file.code);
  }
  async function listen() {
    const server = createServer(serve).listen(0, "127.0.0.1");
    servers.push(server);
    await once(server, "listening");
    return `http://127.0.0.1:${server.address().port}`;
  }

  const profile = join(project, "profile");
  const chrome = spawn(findChrome(), [
    "--headless", "--disable-background-networking", "--no-first-run",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    ...(process.env.CHROME_NO_SANDBOX === "1" ? ["--no-sandbox"] : []),
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: ["ignore", "ignore", "inherit"] });
  let socket;
  try {
    const page = await listen();
    const external = await listen();
    const portFile = join(profile, "DevToolsActivePort");
    // Una máquina de GitHub cargada tarda más de diez segundos en arrancar Chrome: se lo espera un minuto.
    for (let i = 0; i < 600 && !existsSync(portFile) && chrome.exitCode === null && chrome.signalCode === null; i++) await sleep(100);
    assert.ok(existsSync(portFile), `Chrome no abrió DevTools: ${chrome.signalCode ?? chrome.exitCode ?? "tiempo agotado"}`);
    const port = readFileSync(portFile, "utf8").split("\n")[0];
    const [target] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await once(socket, "open");
    const tab = new CDP(socket);
    await tab.send("Runtime.enable");
    for (origin of [page, external]) {
      for (prefix of ["/previous", ""]) {
        requests.length = 0;
        await tab.send("Page.navigate", { url: `${page}/` });
        const base = origin + prefix;
        assert.ok((await tab.waitFor(`document.scripts[0]?.src === '${base}${sdk.path}' && document.readyState === 'complete' && customElements.get('tinkazo-check')`, 5000)).ok);
        assert.deepEqual(requests.sort(), [base + sdk.path, base + button.path].sort());
        assert.equal(await tab.eval(`import('${base}${sdk.path}').then(m => typeof m.Tinkazo.verify)`), "function");
        // El contenedor ocupa toda la fila; el botón empieza a la izquierda.
        const { x, y, height } = await tab.eval(`document.querySelector('tinkazo-check').getBoundingClientRect().toJSON()`);
        for (const type of ["mousePressed", "mouseReleased"]) {
          await tab.send("Input.dispatchMouseEvent", { type, x: x + 30, y: y + height / 2, button: "left", clickCount: 1 });
        }
        const deferred = `${base}${more.path}?${prefix ? previousHash : hash}`;
        assert.ok((await tab.waitFor(`performance.getEntriesByName('${deferred}').length`, 5000)).ok, deferred);
        assert.equal(requests[2], deferred);
        assert.equal(await tab.eval(`import('${deferred}').then(() => globalThis.previousVerifier === true)`), prefix === "/previous");
        if (!prefix) {
          // La versión anterior sigue en caché, sin otro pedido al servidor.
          const cached = `${origin}/previous${more.path}?${previousHash}`;
          assert.equal(await tab.eval(`import('${cached}').then(() => globalThis.previousVerifier)`), true);
          assert.equal(requests.length, 3);
        }
        assert.deepEqual(tab.exceptions, []);
      }
    }
  } finally {
    socket?.close();
    for (const server of servers) server.close();
    if (chrome.exitCode === null && chrome.signalCode === null) {
      const stopped = once(chrome, "exit");
      chrome.kill();
      await stopped;
    }
  }
}
