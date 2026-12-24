import { afterEach, describe, expect, it, vi } from "vitest";
import { LUGAR } from "./lugar";
import { AJENO, navegadorFalso, secretoDe, type Vez } from "./navegador-falso";
import { FalloDeLaPrueba, nuevaPrueba, type Paso } from "./prueba";

const A: Vez = { secreto: secretoDe(1) };
const B: Vez = { secreto: secretoDe(2) };
const NADA: Vez = { secreto: null };

async function correr(veces: Vez[]): Promise<{ pasos: Paso[]; n: ReturnType<typeof navegadorFalso> }> {
  const n = navegadorFalso(veces);
  const p = nuevaPrueba(n, () => "Prueba de Tinkazo, se puede borrar");
  const pasos = [await p.empezar()];
  while (pasos.at(-1)?.paso === "falta") pasos.push(await p.seguir());
  return { pasos, n };
}
const ceros = (b: Uint8Array): boolean => b.every((x) => x === 0);
/** Lo que se resumió, menos la dirección (que no es secreta): son las copias con el secreto adentro. */
const conElSecreto = (n: ReturnType<typeof navegadorFalso>): Uint8Array[] => n.resumidos.filter((b) => Buffer.from(b).toString() !== LUGAR);

afterEach(() => vi.useRealTimers());

describe("las respuestas, con un autenticador de mentira", () => {
  it("anda: dio el mismo secreto al crearla y al usarla, en dos toques", async () => {
    const { pasos } = await correr([A, A]);
    expect(pasos).toEqual([{ paso: "falta", ultimo: false, donde: "google" }, { paso: "final", final: { respuesta: "anda", donde: "google", letras: expect.stringMatching(/^[BCDFGHJKMNPRSTWX]{6}$/) } }]);
  });

  it("dio dos distintas: sin letras, porque no hay una llave", async () => {
    const { pasos } = await correr([A, B]);
    expect(pasos.at(-1)).toEqual({ paso: "final", final: { respuesta: "distintas", donde: "google", letras: null } });
  });

  it("no da la llave: ni al crearla ni al usarla", async () => {
    const { pasos } = await correr([NADA, NADA]);
    expect(pasos.at(-1)).toEqual({ paso: "final", final: { respuesta: "no-da", donde: "google", letras: null } });
  });

  it("no da la llave: la dio al crearla y no al usarla", async () => {
    expect((await correr([A, NADA])).pasos.at(-1)).toMatchObject({ final: { respuesta: "no-da" } });
  });

  it("si recién la da al usarla, no dice que anda con una sola: pide otro toque y compara", async () => {
    const { pasos } = await correr([NADA, A, A]);
    expect(pasos).toMatchObject([{ paso: "falta", ultimo: false }, { paso: "falta", ultimo: true }, { final: { respuesta: "anda" } }]);
    expect((await correr([NADA, A, B])).pasos.at(-1)).toMatchObject({ final: { respuesta: "distintas" } });
    expect((await correr([NADA, A, NADA])).pasos.at(-1)).toMatchObject({ final: { respuesta: "no-da" } });
  });

  it("un secreto en ceros o de otro largo no es una llave", async () => {
    const malos = [new Uint8Array(32), secretoDe(1).slice(0, 16)];
    for (const secreto of malos) expect((await correr([{ secreto }, { secreto }])).pasos.at(-1)).toMatchObject({ final: { respuesta: "no-da" } });
  });

  it("dónde quedó sale de las marcas de la última vez que se usó", async () => {
    expect((await correr([{ ...A, marcas: 0x0d }, { ...A, marcas: 0x1d }])).pasos.at(-1)).toMatchObject({ final: { donde: "google" } });
    expect((await correr([A, { ...A, marcas: 0x05 }])).pasos.at(-1)).toMatchObject({ final: { donde: "solo-aca" } });
    expect((await correr([A, { ...A, lugar: AJENO }])).pasos.at(-1)).toMatchObject({ final: { donde: "no-se-sabe" } });
  });
});

describe("lo que se le pide a la huella", () => {
  it("queda atada a la dirección entera, descubrible, con la persona verificada y siempre con el mismo pedido", async () => {
    const { n } = await correr([A, A]);
    const [crear, usar] = n.pedidos as unknown as [PublicKeyCredentialCreationOptions, PublicKeyCredentialRequestOptions];
    expect(LUGAR).toBe("dinero.tinkazo.app");
    expect(crear.rp).toEqual({ id: "dinero.tinkazo.app", name: "Tinkazo" });
    expect(usar.rpId).toBe("dinero.tinkazo.app");
    expect(crear.authenticatorSelection).toMatchObject({ residentKey: "required", userVerification: "required", authenticatorAttachment: "platform" });
    expect(usar.userVerification).toBe("required");
    expect(crear.user.name).toBe("Prueba de Tinkazo, se puede borrar");
    expect(crear.extensions).toEqual(usar.extensions);
    expect(usar.allowCredentials).toMatchObject([{ id: Uint8Array.from([7, 7]), transports: ["internal"] }]);
    expect(crear.challenge).not.toEqual(usar.challenge);
  });
});

describe("en el otro celular", () => {
  const enElOtro = (v: Vez): Promise<Paso> => nuevaPrueba(navegadorFalso([v]), () => "x").enOtroCelular();

  it("con la misma huella salen las mismas seis letras, y con otra, otras", async () => {
    const letras = (p: Paso | undefined): string | null => (p?.paso === "final" ? p.final.letras : null);
    const primera = letras((await correr([A, A])).pasos.at(-1));
    expect(await enElOtro(A)).toEqual({ paso: "final", final: { respuesta: "prestada", donde: "sin-nombre", letras: primera } });
    expect(letras(await enElOtro(B))).not.toBe(primera);
  });

  it("no elige una huella: el celular ofrece las que tiene", async () => {
    const n = navegadorFalso([A]);
    await nuevaPrueba(n, () => "x").enOtroCelular();
    expect(n.pedidos[0]).not.toHaveProperty("allowCredentials");
  });

  it("una huella que no se puede copiar no llegó de otro celular: no muestra letras", async () => {
    expect(await enElOtro({ ...A, marcas: 0x05 })).toEqual({ paso: "final", final: { respuesta: "no-es-copia", donde: "solo-aca", letras: null } });
  });

  it.each([
    ["no se puede copiar y el navegador no dice de qué aparato salió", { ...A, marcas: 0x05, de: null }, "no-se-sabe"],
    ["se puede copiar pero nunca se copió", { ...A, marcas: 0x0d }, "todavia-no"],
    ["nunca se copió y el navegador no dice de qué aparato salió", { ...A, marcas: 0x0d, de: null }, "no-se-sabe"],
  ] as [string, Vez, string][])("mandan las marcas: sin letras si %s", async (_que, vez, donde) => {
    expect(await enElOtro(vez)).toEqual({ paso: "final", final: { respuesta: "no-es-copia", donde, letras: null } });
  });

  it("la huella del otro celular usada por el aire no cuenta como copia, y su secreto se pisa", async () => {
    const n = navegadorFalso([{ ...A, de: "cross-platform" }]);
    await expect(nuevaPrueba(n, () => "x").enOtroCelular()).rejects.toMatchObject({ codigo: "otro-aparato" });
    expect(n.entregados.every(ceros)).toBe(true);
  });

  it("si el navegador no dice de qué aparato salió, no se afirma dónde está guardada", async () => {
    expect(await enElOtro({ ...A, de: null })).toMatchObject({ final: { donde: "no-se-sabe" } });
  });

  it("si no da la llave, lo dice", async () => {
    expect(await enElOtro(NADA)).toMatchObject({ final: { respuesta: "no-da", letras: null } });
  });
});

describe("el secreto", () => {
  it.each([
    ["anda", [A, A]],
    ["dos distintas", [A, B]],
    ["no la dio la segunda vez", [A, NADA]],
    ["en tres toques", [NADA, A, A]],
  ])("se pisa con ceros al terminar: %s", async (_que, veces) => {
    const { n } = await correr(veces);
    expect(n.entregados.length).toBeGreaterThan(0);
    expect(n.entregados.every(ceros)).toBe(true);
    expect(conElSecreto(n).every(ceros)).toBe(true);
  });

  it("se pisa con ceros en el otro celular", async () => {
    const n = navegadorFalso([A]);
    await nuevaPrueba(n, () => "x").enOtroCelular();
    expect(n.entregados.every(ceros)).toBe(true);
    expect(conElSecreto(n)).toHaveLength(1);
    expect(conElSecreto(n).every(ceros)).toBe(true);
  });

  it("se pisa al irse a mitad de camino, y después no compara contra ceros", async () => {
    const n = navegadorFalso([A, A]);
    const p = nuevaPrueba(n, () => "x");
    await p.empezar();
    expect(n.entregados.some(ceros)).toBe(false);
    const pedido = p.seguir();
    p.borrar();
    await expect(pedido).rejects.toMatchObject({ codigo: "sin-terminar" });
    expect(n.entregados.every(ceros)).toBe(true);
    await expect(p.seguir()).rejects.toMatchObject({ codigo: "sin-terminar" });
  });
});

describe("cuando no se termina", () => {
  it("cancelar no es una respuesta: se puede tocar otra vez y sigue donde estaba", async () => {
    const n = navegadorFalso([A, { ...A, error: "NotAllowedError" }, A]);
    const p = nuevaPrueba(n, () => "x");
    await p.empezar();
    await expect(p.seguir()).rejects.toMatchObject({ codigo: "sin-terminar" });
    expect(await p.seguir()).toMatchObject({ final: { respuesta: "anda" } });
  });

  it("un navegador sin huellas, o que no las deja, lo dice", async () => {
    await expect(nuevaPrueba({ ...navegadorFalso([]), credenciales: null }, () => "x").empezar()).rejects.toMatchObject({ codigo: "no-deja" });
    for (const error of ["NotSupportedError", "SecurityError"]) {
      const fallo = await nuevaPrueba(navegadorFalso([{ ...A, error }]), () => "x").empezar().catch((e: unknown) => e);
      expect(fallo).toBeInstanceOf(FalloDeLaPrueba);
      expect(fallo).toMatchObject({ codigo: "no-deja" });
    }
  });

  it("si el navegador no contesta nunca, no queda esperando para siempre", async () => {
    vi.useFakeTimers();
    const pedido = nuevaPrueba(navegadorFalso([{ ...A, muda: true }]), () => "x").empezar();
    const visto = expect(pedido).rejects.toMatchObject({ codigo: "sin-terminar" });
    await vi.advanceTimersByTimeAsync(130_000);
    await visto;
  });
});
