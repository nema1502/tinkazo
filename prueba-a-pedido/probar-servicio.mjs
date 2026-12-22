// El guion que se corre contra el servicio publicado, contra el código de esta copia.
import { spawn } from "node:child_process";
import { servicioDeVerdad } from "../scripts/lib/servicio-enlaces-de-verdad.mjs";
const s = await servicioDeVerdad(8796);
const p = spawn(process.execPath, ["workers/enlaces/probar.mjs", s.url], { stdio: "inherit" });
const tope = setTimeout(() => p.kill(), 60_000);
const codigo = await new Promise((ok) => p.on("exit", ok));
clearTimeout(tope);
console.log("codigo", codigo, "nombres que quedaron:", (JSON.parse(s.volcado()).filter(([, t]) => t === "nombres" || t === "enlaces").map(([, t, f]) => `${t} ${f.length}`)).join(", "));
await s.cerrar();
process.exit(codigo ?? 1);
