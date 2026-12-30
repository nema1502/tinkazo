// El navegador con el portero de verdad (en memoria) y un Didit de mentira detrás. Cada persona es un navegador con su conexión y, si se la da, su sesión.
import { arrancar as abrirNavegador, dormir, s } from "./base.mjs";
export { dormir, s };
const PAGINA = (id) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Didit</title><body style="font:20px sans-serif;padding:40px;background:#eef"><h1>La página de Didit</h1><p>De mentira, para el ensayo. Revisión ${id}</p>`;
export async function arrancar(opciones = {}) {
  const { montar, firmarVale, SECRETO_VALE } = await import(new URL("armado/" + "servicio" + ".mjs", import.meta.url).href);
  const m = montar(), estado = { duena: null, pedidos: [], cortado: false, basura: null };
  const servicio = async ({ x, u, request }) => {
    if (u.host === "verify.didit.me") {
      const id = u.pathname.split("/").at(-1), rev = [...m.didit.revisiones.values()].find((r) => r.id.endsWith(id));
      if (rev) { rev.conexiones = [...new Set([...(rev.conexiones ?? []), x.ip])]; if (rev.estado === "Not Started") rev.estado = "In Progress"; rev.pasosHechos ??= false; }
      return { estado: 200, texto: PAGINA(id), cabeceras: { "Content-Type": "text/html; charset=utf-8" } };
    }
    if (u.pathname === "/api/conexion") return { estado: 200, texto: JSON.stringify({ vale: await firmarVale(x.ip, SECRETO_VALE, Date.now()) }) };
    if (!u.pathname.startsWith("/__servicio/")) return null;
    const ruta = `${u.pathname.replace(/^\/__servicio\/[^/]+/, "")}${u.search}`;
    estado.pedidos.push(`${request.method} ${ruta}`);
    if (ruta.startsWith("/v1/identidad/de")) {
      if (estado.basura !== null) return { estado: 200, texto: estado.basura };
      const cuenta = u.searchParams.get("cuenta");
      if (estado.duena && !estado.tocadas?.has(cuenta)) { (estado.tocadas ??= new Set()).add(cuenta); m.deEsaPersona(cuenta, estado.duena); m.olvidarNombres(); }
    }
    if (estado.cortado === "red") throw new Error("sin red");
    if (estado.cortado) return { estado: 503, texto: "{}" };
    const cabeceras = { Origin: m.sitio, "Content-Type": "application/json" };
    for (const [k, v] of Object.entries(request.headers)) if (/^authorization$/i.test(k)) cabeceras.Authorization = v;
    const r = await m.mandar(ruta, { method: request.method, headers: cabeceras, ip: x.ip, ...(request.postData ? { body: request.postData } : {}) });
    return { estado: r.estado, texto: r.texto };
  };
  const nav = await abrirNavegador({ ...opciones, servicio });
  let n = 0;
  return {
    ...nav, m, estado, roto: nav.roto, cerrar: nav.cerrar,
    /** `sesion`: de quién es la sesión que ya está abierta en ese aparato. Sin ella, no hay nadie adentro. */
    async persona(nombre, { sesion = null, llamada = "Yola Mamani", ip = `190.1.${++n}.7`, antes = "", ...o } = {}) {
      const x = await nav.persona(nombre, o);
      x.ip = ip;
      if (sesion) {
        const p = await m.persona(sesion);
        x.yo = p;
        const guardada = JSON.stringify({ sesion: p.sesion, vence: p.vence, sujeto: p.sujeto, google: Date.now(), acepto: Date.now(), nombre: llamada, foto: "", correo: "yola@example.org" });
        await x.p.send("Page.addScriptToEvaluateOnNewDocument", { source: `if (location.host === "tinkazo.app" && !localStorage.getItem("ya")) { localStorage.setItem("ya", "1"); localStorage.setItem("tinkazo.ingreso.sesion.mainnet", ${JSON.stringify(guardada)}); }` });
      }
      if (antes) await x.p.send("Page.addScriptToEvaluateOnNewDocument", { source: antes });
      return x;
    },
    /** Didit termina la última revisión, y la persona vuelve como la devuelve él. */
    async vuelve(x, como, ...riesgos) {
      const rev = m.didit.ultima();
      if (como) { rev.pasosHechos = true; m.didit.terminar(rev, como, ...riesgos); }
      await x.ir(`/?verificationSessionId=${rev.id}&status=${encodeURIComponent(como ?? "In Progress")}`, 2500);
      return rev.id;
    },
    ultima: () => m.didit.ultima(),
  };
}
export const conTope = async (que, f, ms = 170_000) => { let r; try { return await Promise.race([f(), new Promise((_, no) => (r = setTimeout(() => no(new Error(`tope de ${ms / 1000} s en ${que}`)), ms)))]); } finally { clearTimeout(r); } };
