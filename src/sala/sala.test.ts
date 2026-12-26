import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CIFRA_JS, TEXTOS, paginaCelular } from "../../workers/sala/src/pagina";
import {
  SALAS_POR_DIA,
  SALAS_POR_IP_POR_HORA,
  VentanaPorMinuto,
  grupoDeIp,
  horaUtc,
  intentarAlta,
  nombreCifradoValido,
  origenPermitido,
} from "../../workers/sala/src/logica";
import { canonicalList } from "../protocol/canonical";
import { cifrarNombre, descifrarNombre, generarClave, huellaNombre, normalizarNombreParaHuella } from "./cifra";
import { MAX_NOMBRE, hayPalabraFea, llevaEnlace, comprobarNombre } from "./filtro";
import { HOLGURA_DE_LA_PANTALLA } from "./nombre-de-sala";
import { crearSala, enlaceDeSala, escucharSala, type Sala } from "./cliente";

/** El cifrado de la página del celular, tal cual va dentro del HTML. */
const celular = new Function(`${CIFRA_JS}; return { cifrar, b64, deB64, huellaNombre, normalizarNombreParaHuella };`)() as {
  cifrar: (clave: string, texto: string) => Promise<string>;
  huellaNombre: (clave: string, texto: string) => Promise<string>;
  normalizarNombreParaHuella: (nombre: string) => string;
};

describe("el cifrado de los nombres", () => {
  it("la clave son 16 bytes en 22 caracteres base64url", () => {
    expect(generarClave()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(generarClave()).not.toBe(generarClave());
  });

  it("ida y vuelta, con tildes, ñ y emojis", async () => {
    const k = generarClave();
    for (const n of ["Ana", "José Ñandú", "Zoë 🦙", "Quispe Mamani"]) expect(await descifrarNombre(k, await cifrarNombre(k, n))).toBe(n);
  });

  it("lo que cifra la página del celular lo descifra la pantalla", async () => {
    const k = generarClave();
    for (const n of ["María", "Ñuflo de Chaves", "Pepe 🎉"]) expect(await descifrarNombre(k, await celular.cifrar(k, n))).toBe(n);
  });

  it("con otra clave o con bytes rotos no descifra", async () => {
    const d = await cifrarNombre(generarClave(), "Ana");
    expect(await descifrarNombre(generarClave(), d)).toBeNull();
    expect(await descifrarNombre(generarClave(), "AAAA")).toBeNull();
    expect(await descifrarNombre(generarClave(), "no es base64!!")).toBeNull();
  });

  it("lo cifrado es base64url y el servicio lo acepta por su forma, aun con 40 caracteres de 4 bytes", async () => {
    const k = generarClave();
    const d = await cifrarNombre(k, "🦙".repeat(40));
    expect(nombreCifradoValido(d)).toBe(true);
    expect(d.length).toBeLessThanOrEqual(342);
    expect(d).not.toContain("🦙");
  });
});

describe("la huella de los nombres", () => {
  it("las dos escrituras normalizan igual y dan la misma huella", async () => {
    const k = generarClave();
    for (const n of ["Ana Pérez", " ana  pérez ", "José Ñandú", "Zoë 🦙", "A​na\nQuispe"]) {
      expect(celular.normalizarNombreParaHuella(n)).toBe(normalizarNombreParaHuella(n));
      expect(await celular.huellaNombre(k, n)).toBe(await huellaNombre(k, n));
    }
    expect(await huellaNombre(k, "Ana Pérez")).toBe(await huellaNombre(k, " ana  pérez "));
    expect(await huellaNombre(k, "Ana Pérez")).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("no depende del idioma del celular, ni siquiera con I, İ e ı en turco", async () => {
    const k = generarClave();
    const nombres = ["Ivan", "İpek", "ırmak"];
    const antes = await Promise.all(nombres.map(async (n) => [n, normalizarNombreParaHuella(n), await huellaNombre(k, n)] as const));
    const original = String.prototype.toLocaleLowerCase;
    expect(original.call("Iİı", "tr")).toBe("ıiı");
    const turco = vi.spyOn(String.prototype, "toLocaleLowerCase").mockImplementation(function (this: string) {
      return original.call(this, "tr");
    });
    try {
      for (const [n, normal, huella] of antes) {
        expect(normalizarNombreParaHuella(n)).toBe(normal);
        expect(celular.normalizarNombreParaHuella(n)).toBe(normal);
        expect(await huellaNombre(k, n)).toBe(huella);
        expect(await celular.huellaNombre(k, n)).toBe(huella);
      }
      expect(turco).not.toHaveBeenCalled();
    } finally {
      turco.mockRestore();
    }
  });

  it("cambia con otra clave y con otro nombre", async () => {
    const k = generarClave();
    expect(await huellaNombre(k, "Ana")).not.toBe(await huellaNombre(generarClave(), "Ana"));
    expect(await huellaNombre(k, "Ana")).not.toBe(await huellaNombre(k, "Beto"));
  });
});

describe("las formas que acepta el servicio", () => {
  it("rechaza lo que no es un nombre cifrado", () => {
    for (const x of ["", "hola mundo!", "A".repeat(400), "AAAA", "ñ".repeat(60)]) expect(nombreCifradoValido(x)).toBe(false);
  });
  it("solo crea salas el sitio, las vistas de Vercel y localhost", () => {
    expect(origenPermitido("https://tinkazo.app")).toBe(true);
    expect(origenPermitido("https://tinkazo-git-rama-nema.vercel.app")).toBe(true);
    expect(origenPermitido("http://localhost:5173")).toBe(true);
    expect(origenPermitido("https://tinkazo.app.malo.com")).toBe(false);
    expect(origenPermitido("https://ejemplo.com")).toBe(false);
    expect(origenPermitido(null)).toBe(false);
  });
  it("en IPv6 cuenta el bloque /64", () => {
    expect(grupoDeIp("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe(grupoDeIp("2001:db8:1:2::1"));
    expect(grupoDeIp("1.2.3.4")).toBe("1.2.3.4");
  });
  it("el tope de 120 por minuto se reinicia al minuto siguiente", () => {
    const v = new VentanaPorMinuto(120);
    for (let i = 0; i < 120; i++) expect(v.intentar(1_000)).toBe(true);
    expect(v.intentar(1_000)).toBe(false);
    expect(v.intentar(61_000)).toBe(true);
  });
  it("el tope de salas aguanta un evento", () => {
    expect(SALAS_POR_IP_POR_HORA).toBe(30);
    expect(SALAS_POR_DIA).toBe(400);
  });
  it("el tope de salas por dirección y por hora, en un almacén que sobrevive a dormirse", () => {
    // El almacén es el SQLite del objeto: se comparte entre «despertares», no vive en la instancia.
    const filas = new Map<string, number>();
    const almacen = () => ({
      leer: (g: string, h: number) => filas.get(`${g}|${h}`) ?? 0,
      sumar: (g: string, h: number) => void filas.set(`${g}|${h}`, (filas.get(`${g}|${h}`) ?? 0) + 1),
      olvidarAntes: (h: number) => {
        for (const k of [...filas.keys()]) if (Number(k.split("|")[1]) < h) filas.delete(k);
      },
    });
    for (let i = 0; i < SALAS_POR_IP_POR_HORA; i++) {
      expect(intentarAlta(almacen(), "a", 0, SALAS_POR_IP_POR_HORA)).toBe(true);
    }
    // El objeto se duerme y despierta (otro `almacen()` sobre las mismas filas): la siguiente sigue frenada.
    expect(intentarAlta(almacen(), "a", 1_000, SALAS_POR_IP_POR_HORA)).toBe(false);
    expect(intentarAlta(almacen(), "b", 1_000, SALAS_POR_IP_POR_HORA)).toBe(true);
    // Pasada la hora se puede de nuevo, y las filas viejas se borran.
    expect(horaUtc(3_600_000)).toBe(1);
    expect(intentarAlta(almacen(), "a", 3_600_000, SALAS_POR_IP_POR_HORA)).toBe(true);
    expect([...filas.keys()].every((k) => k.endsWith("|1"))).toBe(true);
  });
});

describe("la página del celular", () => {
  const html = paginaCelular();
  it("pesa menos de 15 KB comprimida", () => {
    expect(gzipSync(html).length).toBeLessThan(15 * 1024);
  });
  it("usa la paleta de la casa en oscuro", () => {
    expect(html).toContain("--base:#171126");
    expect(html).toContain("--campo:#221a33");
    expect(html).not.toContain("#1d1a16");
    expect(html).not.toContain("#2a2620");
  });
  it("la marca lleva la llama", () => {
    const marca = /<p class="marca">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "";
    expect(marca).toContain("<svg");
    expect(marca).toContain('aria-hidden="true"');
  });
  it("ningún texto tiene signos de exclamación", () => {
    for (const idioma of [TEXTOS.es, TEXTOS.en]) {
      for (const texto of Object.values(idioma)) {
        expect(texto).not.toContain("¡");
        expect(texto).not.toContain("!");
      }
    }
  });
  it("está en español y en inglés, con el aviso de privacidad del celular", () => {
    expect(TEXTOS.es.aviso).toBe("Tu nombre se ve en la pantalla grande de este stand y, si salís, en el celular de los demás. Es una ronda de ejemplo, y se borra cuando cierran el QR o a las 10 horas. No hace falta cuenta ni aplicación.");
    expect(`${TEXTOS.es.aviso} ${TEXTOS.en.aviso}`).not.toMatch(/equipo|cupón|team|coupon/i);
    expect(TEXTOS.en.aviso).toBe("Your name shows on the big screen of this booth and, if you are picked, on everyone else's phone. This is a sample round, and it is deleted when the QR is closed or after 10 hours. You need no account and no app.");
    expect(Object.keys(TEXTOS.es).sort()).toEqual(Object.keys(TEXTOS.en).sort());
  });
  it("no carga nada de afuera ni nombra al sistema", () => {
    expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+href=|<img/);
    const visibles = JSON.stringify(TEXTOS);
    expect(visibles).not.toMatch(/drand|hash|bytes|firma|AES|cifr|servidor|raffle|rifa|apuest|\u00b7|\u00ab|\u00bb/i);
  });
  it("ya no ofrece sumar a otra persona y explica la corrección en los dos idiomas", () => {
    expect(html).not.toContain("Sumar a otra persona");
    expect(html).not.toContain("Add someone else");
    expect(TEXTOS.es.ya).toBe("Desde este celular te anotaste como {nombre}.");
    expect(TEXTOS.en.ya).toBe("From this phone, you joined as {nombre}.");
    expect(TEXTOS.es.listoB).toBe("Dejá esta página abierta: acá dice quién salió. Si no te ves en la pantalla grande, tocá Corregir mi nombre o avisale a quien atiende.");
    expect(TEXTOS.en.listoB).toBe(
      "Keep this page open: it says who was picked. If you don't see yourself on the big screen, tap Correct my name or tell whoever is running the booth.",
    );
    expect(TEXTOS.es.corregir).toBe("Corregir mi nombre");
    expect(TEXTOS.en.corregir).toBe("Correct my name");
    expect(TEXTOS.es.repetido).toBe("Si ese nombre es el tuyo, ya estás en la ronda. Si es de otra persona, sumá tu apellido o un apodo.");
    expect(TEXTOS.en.repetido).toBe("If that name is yours, you are already in the round. If it belongs to someone else, add your last name or a nickname.");
    expect(TEXTOS.es.recuerda).toContain("hasta 12 horas");
    expect(TEXTOS.en.recuerda).toContain("up to 12 hours");
    expect(TEXTOS.es.sinRecuerdo).toContain("no vas a poder corregirlo después");
    expect(TEXTOS.en.sinRecuerdo).toContain("not be able to correct it");
    expect(TEXTOS.es.correcciones).toContain("Pedile ayuda");
    expect(TEXTOS.en.correcciones).toContain("for help");
    expect(html).toContain('"tk-sala:"+id');
    for (const idioma of [TEXTOS.es, TEXTOS.en]) {
      expect(idioma.corregir.length).toBeGreaterThan(0);
      expect(idioma.repetido.length).toBeGreaterThan(0);
      expect(idioma.correcciones.length).toBeGreaterThan(0);
      expect(idioma.recuerda.length).toBeGreaterThan(0);
      expect(idioma.sinRecuerdo.length).toBeGreaterThan(0);
    }
  });
  it("el JS de adentro es sintaxis válida", () => {
    const js = html.slice(html.indexOf("<script>") + "<script>".length, html.lastIndexOf("</script>"));
    expect(js).toContain("tk-sala:");
    expect(() => new Function(js)).not.toThrow();
  });
});

describe("el filtro de nombres", () => {
  it("deja pasar nombres de verdad, también los que se parecen a una palabra fea", () => {
    for (const n of ["Ana Quispe", "Pedro", "Vergara", "María José", "Computadora", "Cumbia", "Dick", "Gil", "Escobar", "Assunta", "Cocoa", "Ñuflo"]) {
      expect(comprobarNombre(n)).toEqual({ estado: "ok", nombre: n });
    }
  });
  it("manda a revisar lo que coincide, aunque lo disfracen", () => {
    for (const n of ["puta", "PuTa", "p.u.t.a", "p u t a", "puuuuta", "mi3rda", "hijo de puta", "H1j0 d3 pvt4".replace("pvt4", "put4"), "FUCK you", "f u c k", "Sh!t", "n1gg3r", "pendeJo", "cu1o".replace("cu1o", "cul0")]) {
      expect(hayPalabraFea(n), n).toBe(true);
      expect(comprobarNombre(n).estado, n).toBe("revisar");
    }
  });
  it("descarta enlaces, correos y cuentas", () => {
    for (const n of ["https://malo.com", "www.malo.com", "mira malo.xyz", "yo@correo.com", "t.me/grupo", "wa.me/591"]) {
      expect(llevaEnlace(n), n).toBe(true);
      expect(comprobarNombre(n)).toEqual({ estado: "descartar", motivo: "enlace" });
    }
  });
  it("descarta lo vacío y lo de más de 60 letras", () => {
    expect(MAX_NOMBRE).toBe(60);
    expect(comprobarNombre("   ")).toEqual({ estado: "descartar", motivo: "vacio" });
    expect(comprobarNombre("​​")).toEqual({ estado: "descartar", motivo: "vacio" });
    expect(comprobarNombre("a".repeat(MAX_NOMBRE + 1))).toEqual({ estado: "descartar", motivo: "largo" });
    expect(comprobarNombre("a".repeat(MAX_NOMBRE)).estado).toBe("ok");
    expect(comprobarNombre("🦙".repeat(50)).estado).toBe("ok");
  });
  it("deja entrar nombres de 40, 41, 54 y 60 letras, con tildes y con emojis, y descarta uno de 61", () => {
    const angeles = "María de los Ángeles Fernández de Córdova y Villarroel";
    expect(Array.from(angeles)).toHaveLength(54);
    for (const nombre of ["a".repeat(40), "a".repeat(41), angeles, "Á".repeat(60)]) expect(comprobarNombre(nombre), nombre).toEqual({ estado: "ok", nombre });
    // La familia de emojis cuenta como una letra, pero 60 de ellas no caben en lo cifrado que guarda la sala.
    expect(comprobarNombre("👨‍👩‍👧‍👦".repeat(60))).toEqual({ estado: "descartar", motivo: "largo" });
    expect(comprobarNombre("👨‍👩‍👧‍👦".repeat(8))).toEqual({ estado: "ok", nombre: "👨‍👩‍👧‍👦".repeat(8) });
    expect(comprobarNombre("Á".repeat(61))).toEqual({ estado: "descartar", motivo: "largo" });
    // La letra con tilde en dos caracteres (A y el acento suelto) cuenta como una.
    expect(comprobarNombre("A\u0301".repeat(60)).estado).toBe("ok");
    expect(comprobarNombre("A\u0301".repeat(61))).toEqual({ estado: "descartar", motivo: "largo" });
  });
  it("la pantalla del anfitrión acepta con margen lo que el celular pudo contar distinto, y descarta más allá", () => {
    expect(HOLGURA_DE_LA_PANTALLA).toBe(4);
    // El celular y la pantalla cuentan las letras con el Intl.Segmenter de cada navegador: un nombre de 60 para uno puede ser de 61 o 62 para el otro.
    for (const n of [61, 62, 60 + HOLGURA_DE_LA_PANTALLA]) expect(comprobarNombre("a".repeat(n), HOLGURA_DE_LA_PANTALLA).estado, String(n)).toBe("ok");
    expect(comprobarNombre("a".repeat(61 + HOLGURA_DE_LA_PANTALLA), HOLGURA_DE_LA_PANTALLA)).toEqual({ estado: "descartar", motivo: "largo" });
    // El peso en bytes y las marcas apiladas no tienen margen: son el tope real de la sala.
    expect(comprobarNombre("👨‍👩‍👧‍👦".repeat(60), HOLGURA_DE_LA_PANTALLA)).toEqual({ estado: "descartar", motivo: "largo" });
    // Sin el margen (la página del celular y la vista de los juegos) el tope sigue en 60.
    expect(comprobarNombre("a".repeat(61))).toEqual({ estado: "descartar", motivo: "largo" });
  });
  it("la coma, el punto y coma y el tabulador pasan a ser un espacio: el nombre es el mismo en todas las pantallas", () => {
    expect(comprobarNombre("Quispe Mamani, Juan")).toEqual({ estado: "ok", nombre: "Quispe Mamani Juan" });
    expect(comprobarNombre("Pérez,Ana")).toEqual({ estado: "ok", nombre: "Pérez Ana" });
    expect(comprobarNombre("Pérez; Ana")).toEqual({ estado: "ok", nombre: "Pérez Ana" });
    expect(comprobarNombre("Pérez\tAna")).toEqual({ estado: "ok", nombre: "Pérez Ana" });
    // Dos personas con los mismos apellidos ya no se funden en una: la lista sellada no corta en la coma.
    const lista = canonicalList([comprobarNombre("Mamani Quispe, Juan"), comprobarNombre("Mamani Quispe, Rosa")].map((v) => ("nombre" in v ? v.nombre : "")).join("\n"));
    expect(lista).toEqual(["Mamani Quispe Juan", "Mamani Quispe Rosa"]);
  });
  it("saca los invisibles y los saltos de línea: entra una sola línea", () => {
    expect(comprobarNombre("A​na\n\nQuispe‮")).toEqual({ estado: "ok", nombre: "Ana Quispe" });
  });
});

/* ------------------------------------------------------- el cliente, con falsos */

class SocketFalso {
  static ultimo: SocketFalso | null = null;
  enviados: string[] = [];
  oyentes: Record<string, ((e: unknown) => void)[]> = {};
  constructor(public url: string) {
    SocketFalso.ultimo = this;
  }
  addEventListener(t: string, f: (e: unknown) => void): void {
    (this.oyentes[t] ??= []).push(f);
  }
  send(d: string): void {
    this.enviados.push(d);
  }
  close(): void {}
  emitir(t: string, e: unknown = {}): void {
    for (const f of this.oyentes[t] ?? []) f(e);
  }
}

const sala: Sala = { id: "AbCd1234", token: "t".repeat(22), clave: "c".repeat(22), vence: 0, servicio: "http://sala.test" };
const respuesta = (cuerpo: unknown, status = 200): Response => new Response(JSON.stringify(cuerpo), { status });

describe("el cliente de la sala", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    SocketFalso.ultimo = null;
  });
  afterEach(() => vi.useRealTimers());

  it("el QR lleva la página del celular, la marca de los nombres de 60 letras y la clave después del #", () => {
    expect(enlaceDeSala(sala)).toBe(`http://sala.test/AbCd1234?t=60#${"c".repeat(22)}`);
  });

  it("crear la sala devuelve id y token del servicio, y una clave que se genera acá", async () => {
    const f = vi.fn().mockResolvedValue(respuesta({ id: "ZZzz1111", token: "x".repeat(22), vence: 5 }, 201));
    const s = await crearSala({ fetch: f }, "http://sala.test");
    expect(f).toHaveBeenCalledWith("http://sala.test/v1/sala", { method: "POST" });
    expect(s.id).toBe("ZZzz1111");
    expect(s.clave).toMatch(/^[A-Za-z0-9_-]{22}$/);
    // La clave nunca viaja al servicio.
    expect(JSON.stringify(f.mock.calls)).not.toContain(s.clave);
  });

  it("crear dice el motivo si el servicio dice que no, y «red» si no hay red", async () => {
    await expect(crearSala({ fetch: vi.fn().mockResolvedValue(respuesta({ error: "cupo-ip" }, 429)) }, "http://x")).rejects.toThrow("cupo-ip");
    await expect(crearSala({ fetch: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) }, "http://x")).rejects.toThrow("red");
  });

  it("se presenta con el token en el primer mensaje, nunca en la dirección", async () => {
    const f = vi.fn().mockResolvedValue(respuesta([]));
    const alNombre = vi.fn();
    escucharSala(sala, { alNombre }, { fetch: f, socket: (u) => new SocketFalso(u) as unknown as WebSocket });
    const s = SocketFalso.ultimo as SocketFalso;
    expect(s.url).toBe("ws://sala.test/v1/sala/AbCd1234/pantalla");
    expect(s.url).not.toContain(sala.token);
    s.emitir("open");
    expect(JSON.parse(s.enviados[0] as string)).toEqual({ t: "hola", token: sala.token });
  });

  it("un nombre por el socket llega una sola vez, aunque también lo traiga la consulta", async () => {
    const f = vi.fn().mockResolvedValue(respuesta([{ n: 1, d: "uno" }]));
    const alNombre = vi.fn();
    const alEstado = vi.fn();
    escucharSala(sala, { alNombre, alEstado }, { fetch: f, socket: (u) => new SocketFalso(u) as unknown as WebSocket });
    const s = SocketFalso.ultimo as SocketFalso;
    s.emitir("open");
    s.emitir("message", { data: JSON.stringify({ t: "listo", hay: 0 }) });
    s.emitir("message", { data: JSON.stringify({ t: "nombre", n: 1, d: "uno" }) });
    s.emitir("message", { data: JSON.stringify({ t: "nombre", n: 2, d: "dos" }) });
    await vi.advanceTimersByTimeAsync(10);
    expect(alNombre.mock.calls).toEqual([[1, "uno"], [2, "dos"]]);
    expect(alEstado).toHaveBeenLastCalledWith("en-vivo");
  });

  it("una corrección por el socket quita todos sus números anteriores antes de entregar el nombre", async () => {
    const f = vi.fn().mockResolvedValue(respuesta([]));
    const eventos: string[] = [];
    escucharSala(
      sala,
      { alNombre: (n) => eventos.push(`n:${n}`), alQuitado: (n) => eventos.push(`q:${n}`) },
      { fetch: f, socket: (u) => new SocketFalso(u) as unknown as WebSocket },
    );
    const s = SocketFalso.ultimo as SocketFalso;
    s.emitir("message", { data: JSON.stringify({ t: "nombre", n: 8, d: "nuevo", r: [3, 6] }) });
    expect(eventos).toEqual(["q:3", "q:6", "n:8"]);
  });

  it("una corrección por la consulta también quita los números anteriores antes del nombre", async () => {
    const f = vi.fn().mockResolvedValue(respuesta([{ n: 8, d: "nuevo", r: [3, 6] }]));
    const eventos: string[] = [];
    escucharSala(sala, { alNombre: (n) => eventos.push(`n:${n}`), alQuitado: (n) => eventos.push(`q:${n}`) }, { fetch: f, socket: (u) => new SocketFalso(u) as unknown as WebSocket });
    await vi.advanceTimersByTimeAsync(10);
    expect(eventos).toEqual(["q:3", "q:6", "n:8"]);
  });

  it("si el socket se corta consulta cada 3 s y no pierde ningún nombre al volver", async () => {
    let n = 0;
    const f = vi.fn().mockImplementation(async () => respuesta(n > 0 ? [{ n, d: `d${n}` }] : []));
    const alNombre = vi.fn();
    const alEstado = vi.fn();
    escucharSala(sala, { alNombre, alEstado }, { fetch: f, socket: (u) => new SocketFalso(u) as unknown as WebSocket });
    const s = SocketFalso.ultimo as SocketFalso;
    s.emitir("open");
    s.emitir("message", { data: JSON.stringify({ t: "listo" }) });
    s.emitir("close", { code: 1006 });
    expect(alEstado).toHaveBeenLastCalledWith("sondeo");
    n = 1;
    await vi.advanceTimersByTimeAsync(3_100);
    expect(alNombre).toHaveBeenCalledWith(1, "d1");
    n = 2;
    await vi.advanceTimersByTimeAsync(3_100);
    expect(alNombre).toHaveBeenCalledWith(2, "d2");
    // A los 8 s intenta reabrir el socket.
    const antes = SocketFalso.ultimo;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(SocketFalso.ultimo).not.toBe(antes);
  });

  it("con el socket en vivo y callado, consulta de respaldo cada 20 s y no antes", async () => {
    let n = 0;
    const f = vi.fn().mockImplementation(async () => respuesta(n > 0 ? [{ n, d: `d${n}` }] : []));
    const alNombre = vi.fn();
    escucharSala(sala, { alNombre }, { fetch: f, socket: (u) => new SocketFalso(u) as unknown as WebSocket });
    const s = SocketFalso.ultimo as SocketFalso;
    s.emitir("open");
    s.emitir("message", { data: JSON.stringify({ t: "listo" }) });
    await vi.advanceTimersByTimeAsync(10);
    const alAbrir = f.mock.calls.length;
    // Alguien se anotó y el socket, medio muerto, no avisó.
    n = 1;
    await vi.advanceTimersByTimeAsync(19_000);
    expect(f.mock.calls.length).toBe(alAbrir);
    expect(alNombre).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(f.mock.calls.length).toBe(alAbrir + 1);
    expect(alNombre).toHaveBeenCalledWith(1, "d1");
    // Y sigue, una por cada 20 s: nunca más seguido.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.mock.calls.length).toBe(alAbrir + 4);
  });

  it("con la pestaña oculta no hace la consulta de respaldo", async () => {
    vi.stubGlobal("document", { visibilityState: "hidden" });
    try {
      const f = vi.fn().mockResolvedValue(respuesta([]));
      escucharSala(sala, { alNombre: vi.fn() }, { fetch: f, socket: (u) => new SocketFalso(u) as unknown as WebSocket });
      const s = SocketFalso.ultimo as SocketFalso;
      s.emitir("open");
      s.emitir("message", { data: JSON.stringify({ t: "listo" }) });
      await vi.advanceTimersByTimeAsync(10);
      const alAbrir = f.mock.calls.length;
      await vi.advanceTimersByTimeAsync(100_000);
      expect(f.mock.calls.length).toBe(alAbrir);
      // Al volver a la pestaña, la próxima vuelta del respaldo consulta.
      vi.stubGlobal("document", { visibilityState: "visible" });
      await vi.advanceTimersByTimeAsync(20_500);
      expect(f.mock.calls.length).toBe(alAbrir + 1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("con otra pantalla en la sala (cierre 4000) no reabre el socket, pero la lista sigue al día cada 10 s", async () => {
    let n = 0;
    const f = vi.fn().mockImplementation(async () => respuesta(n > 0 ? [{ n, d: `d${n}` }] : []));
    const alNombre = vi.fn();
    const alEstado = vi.fn();
    escucharSala(sala, { alNombre, alEstado }, { fetch: f, socket: (u) => new SocketFalso(u) as unknown as WebSocket });
    const s = SocketFalso.ultimo as SocketFalso;
    s.emitir("open");
    s.emitir("message", { data: JSON.stringify({ t: "listo" }) });
    s.emitir("close", { code: 4000 });
    expect(alEstado).toHaveBeenLastCalledWith("sondeo");
    // Al cortarse consulta enseguida, y después cada 10 s.
    await vi.advanceTimersByTimeAsync(10);
    n = 1;
    await vi.advanceTimersByTimeAsync(9_000);
    expect(alNombre).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(alNombre).toHaveBeenCalledWith(1, "d1");
    n = 2;
    await vi.advanceTimersByTimeAsync(9_000);
    expect(alNombre).not.toHaveBeenCalledWith(2, "d2");
    await vi.advanceTimersByTimeAsync(1_500);
    expect(alNombre).toHaveBeenCalledWith(2, "d2");
    // Pasado el tiempo en que se reintentaría el socket, sigue siendo el mismo: no se pelea por la sala.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(SocketFalso.ultimo).toBe(s);
  });

  it("parar corta también la consulta de respaldo", async () => {
    const f = vi.fn().mockResolvedValue(respuesta([]));
    const { parar } = escucharSala(sala, { alNombre: vi.fn() }, { fetch: f, socket: (u) => new SocketFalso(u) as unknown as WebSocket });
    const s = SocketFalso.ultimo as SocketFalso;
    s.emitir("open");
    s.emitir("message", { data: JSON.stringify({ t: "listo" }) });
    await vi.advanceTimersByTimeAsync(10);
    parar();
    const alParar = f.mock.calls.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(f.mock.calls.length).toBe(alParar);
  });

  it("al recargar la pantalla pide todo desde cero y sigue con lo que ya tenía", async () => {
    const f = vi.fn().mockResolvedValue(respuesta([{ n: 5, d: "cinco" }, { n: 6, d: "seis" }]));
    const alNombre = vi.fn();
    escucharSala(sala, { alNombre }, { fetch: f, socket: (u) => new SocketFalso(u) as unknown as WebSocket }, [5]);
    await vi.advanceTimersByTimeAsync(10);
    expect(f.mock.calls[0]?.[0]).toContain("desde=5");
    expect(alNombre.mock.calls).toEqual([[6, "seis"]]);
  });

  it("si la sala ya no existe (404) avisa y para", async () => {
    const f = vi.fn().mockResolvedValue(respuesta({ error: "no-existe" }, 404));
    const alCerrada = vi.fn();
    escucharSala(sala, { alNombre: vi.fn(), alCerrada }, { fetch: f, socket: (u) => new SocketFalso(u) as unknown as WebSocket });
    await vi.advanceTimersByTimeAsync(10);
    expect(alCerrada).toHaveBeenCalledTimes(1);
  });
});
