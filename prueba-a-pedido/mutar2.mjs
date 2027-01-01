// Saca cada arreglo, uno por uno, y corre las pruebas: cada una tiene que fallar.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const D = "workers/puente/src/";
const V = "workers/vigilante/src/";
const MIN = (t) => [t.replace("return delMedio(", "return menor(").replace(", 1);", ");")];
const M = [
  ["pedido sin anotar", D + "maquina.ts", "if (ya && modo.empieza && !modo.ensayo) libro.anotarPedido(this.m.ahora());", ""],
  ["pedido anotado en pausa", D + "maquina.ts", "if (ya && modo.empieza && !modo.ensayo) libro.anotarPedido", "if (ya) libro.anotarPedido"],
  ["pedido que vence igual con un robo", D + "maquina.ts", "(pide || pedido > salida.desde - HORA_MS)", "(pide || ahora - pedido < HORA_MS)"],
  ["pedido viejo que vacía", D + "maquina.ts", "(pide || pedido > salida.desde - HORA_MS)", "(pide || pedido > 0)"],
  ["pedido que no se cumple nunca", D + "maquina.ts", 'if ("espera" in d && d.espera !== "tope-del-dia" && !vaciar) libro.anotarPedido(null);', ""],
  ["abrir olvida el pedido", D + "libro.ts", 'if (this.salida() === null) this.anotar("pedido", null);', 'this.anotar("pedido", null);'],
  ["nada de la cuenta vieja", D + "maquina.ts", 'if (o.mov.estado === "a-mano") continue;', "continue;"],
  ["la vieja con la cuenta nueva", D + "maquina.ts", "cuenta: this.m.cuenta ?? o.cuenta, destino", "cuenta: o.cuenta, destino"],
  ["la vieja manda", D + "maquina.ts", "if (this.m.cuenta) return this.sigue(mov, MINUTO);", ""],
  ["cerrar lo ya quemado", D + "maquina.ts", "(o.robada && !YA_SALIO.has(o.mov.estado))", "o.robada"],
  ["reintentar lo de la vieja", D + "maquina.ts", "if (otra) seguir(libro.de(otra.cuenta), otra.mov);", ""],
  ["cuenta anterior sin número", D + "maquina.ts", ", numero: otra.quema ?? otra.envios.at(-1)?.numero });", " });"],
  ["cuenta anterior avisa enseguida", D + "maquina.ts", "!YA_SALIO.has(o.mov.estado) || ahora - o.mov.creado >= AVISO_MS", "true"],
  ["sin anteriores en el estado", D + "servicio.ts", "this.libro.anteriores(DE_ANTES).map(aLaVista)", "[]"],
  ["salidas cuenta solo las no vistas", D + "libro.ts", 'SELECT numero FROM ajenas WHERE vista < 2 ORDER', 'SELECT numero FROM ajenas WHERE vista = 0 ORDER'],
  ["freno olvidado en pausa", D + "maquina.ts", 'if (!modo.empieza) return { estado: "quieto", enMs:', 'if (!modo.empieza) libro.frenar(null, ahora);\n    if (!modo.empieza) return { estado: "quieto", enMs:'],
  ["plata quieta solo andando", D + "maquina.ts", "if (visto !== \"esperar\") libro.ver(firme > red.resto, ahora);\n    if (!modo.empieza)", "if (visto !== \"esperar\" && modo.empieza) libro.ver(firme > red.resto, ahora);\n    if (!modo.empieza)"],
  ["plata quieta nunca", D + "maquina.ts", "return ahora - desde >= plazo ? desde : null;", "return null;"],
  ["plata quieta por debajo del mínimo", D + "maquina.ts", "saldo - puente.origen.red.resto < puente.reglas.minimo", "false"],
  ["tope sin avisar", D + "maquina.ts", "return salioAlgo || ahora - f.desde >= TOPE_AVISO_MS;", "return false;"],
  ["tope sin mirar el robo", D + "maquina.ts", "return salioAlgo || ahora - f.desde >= TOPE_AVISO_MS;", "return ahora - f.desde >= TOPE_AVISO_MS;"],
  ["vencido sin ver la entrega", D + "maquina.ts", "if (e && e.monto === enStellar(mov.monto)) return this.cerrarLlegada(libro", "if (true) return this.cerrarLlegada(libro"],
  ["vencido con la llegada de otro", D + "maquina.ts", 'if (mal === "vence" && c.llegada && !libro.llegadaDeOtro(mov, c.llegada) &&', 'if (mal === "vence" && c.llegada &&'],
  ["llegado sin verlo", D + "maquina.ts", 'return this.dudar(mov, "llegada-sin-leer");\n  }\n\n  /**\n   * Lo que entregó', 'return this.sigue(libro.cambiar(mov, { estado: "llegado", sobre: null, deOtro: true }, this.m.ahora()));\n  }\n\n  /**\n   * Lo que entregó'],
  ["base por la mayor", D + "origen.ts", 'delMedio(numeros(bloques, campo("baseFeePerGas")), -1)', 'mayor(numeros(bloques, campo("baseFeePerGas")))'],
  ["sospecha olvidada", D + "maquina.ts", "libro.anotarMirado(v.hasta, ahora, sospechas);", "libro.anotarMirado(v.hasta, ahora);"],
  ["sin tope de dudosas", D + "maquina.ts", ".slice(0, DUDOSAS)", ""],
  ["primero las de uno solo", D + "maquina.ts", "[...deVarios, ...antes.keys(), ...deUno]", "[...deUno, ...antes.keys(), ...deVarios]"],
  ["descartada para siempre", D + "libro.ts", "AND clave = ? AND vista < 2", "AND clave = ?"],
  ["el que repite cuenta varias", D + "origen.ts", "for (const [clave, s] of new Map(suyas.map((x) => [`${x.numero} ${x.a}`, x])))", "for (const [clave, s] of suyas.map((x) => [`${x.numero} ${x.a}`, x] as const))"],
  ["llegada según el primero", D + "maquina.ts", "const vistas = await stellar.ver(ultima.numero);", "const vistas = (await stellar.ver(ultima.numero)).slice(0, 1);"],
  ["uno raro alcanza", D + "maquina.ts", "entros.length === vistas.length ?", "entros.length ?"],
  ["Stellar: uno solo", D + "stellar.ts", '(await preguntarATodos(this.pedir, await this.servidores(), "getTransaction", { hash: numero }))', '(await preguntarATodos(this.pedir, (await this.servidores()).slice(0, 1), "getTransaction", { hash: numero }))'],
  ["frase de a mano", D + "maquina.ts", 'if (estado === "a-mano") return "espera-a-una-persona";', ""],
  ["frase de cortado", D + "maquina.ts", 'if (!modo.sigue || modo.ensayo) return "no-se-mueve";', ""],
  ["usado sin confirmar", D + "maquina.ts", 's.como === "usado" && (await stellar.usado(nonceDelMensaje(mensaje)))', 's.como === "usado"'],
  ["destino con seis decimales", D + "maquina.ts", "const destino = await this.m.stellar.destino(enStellar(monto));", "const destino = await this.m.stellar.destino(monto);"],
  ["corte antes de mandar el pase", D + "maquina.ts", "if (!this.m.modo().sigue) return this.sigue(m, MIRAR_CADA_MS);\n    const mal", "const mal"],
  ["corte antes de mandar la llegada", D + "maquina.ts", "if (!this.m.modo().sigue) return this.sigue(mov, MIRAR_CADA_MS);\n      await stellar.mandar", "await stellar.mandar"],
  ["sin mirar las llegadas propias", D + "maquina.ts", "for (const l of [...mov.llegadas].reverse()) {", "for (const l of [] as Movimiento[\"llegadas\"]) {"],
  ["sin comprobar el monto", D + "maquina.ts", "if (monto !== enStellar(mov.monto)) return", "if (false) return"],
  ["sin contar lo prometido", D + "stellar.ts", "BigInt(l.ext.value.liabilities.buying)", "0n"],
  ["rescate: quién lo atiende", D + "ajeno.ts", "if (!esContrato(t(76, 32), red.acunador))", "if (false)"],
  ["vigilante: detenido da por arreglado", V + "vuelta-puente.ts", "detenido ? faltan", "false ? faltan"],
  ["vigilante: detenido no suelta nada", V + "vuelta-puente.ts", "faltan.filter((c: string) => DETENIDO_NO_SE_SABE.has(problemaDe(c)))", "faltan"],
  ["vigilante: salida callada", V + "vuelta-puente.ts", "salidas > antes.salidas &&", "false &&"],
  ["vigilante: salida callada con el correo caído", V + "vuelta-puente.ts", "return await guardar(recordado, antes.salidas);\n    }", "return await guardar(recordado, salidas);\n    }"],
  ["vigilante: visto tapado por otra cosa", V + "vuelta-puente.ts", "mensajes.length ? arreglados.filter(esSalida) : arreglados", "mensajes.length ? [] : arreglados"],
  ["vigilante: hora de lo guardado", V + "vuelta-puente.ts", "d.siguiente.avisadoEn ?? (dudosos.length ? recordado.avisadoEn : null)", "d.siguiente.avisadoEn"],
];
let mal = 0;
for (const [nombre, f, a, b] of M) {
  const s = readFileSync(f, "utf8").replaceAll("\r\n", "\n");
  if (s.split(a).length !== 2) {
    console.log("NO ENCONTRADO |", nombre, "|", s.split(a).length - 1);
    mal++;
    continue;
  }
  writeFileSync(f, s.replace(a, () => b));
  const r = spawnSync("pnpm", ["exec", "vitest", "run", "workers/puente/src", "workers/vigilante/src/vuelta-puente.test.ts", "--bail=1"], { encoding: "utf8", timeout: 150_000 });
  writeFileSync(f, s);
  const primera = (r.stdout + r.stderr).split("\n").find((l) => l.includes("FAIL")) ?? "";
  if (r.status === 0) mal++;
  console.log(r.status === 0 ? "SIGUE VERDE |" : "atrapada |", nombre, "|", primera.replace(/\x1b\[[0-9;]*m/g, "").slice(0, 190));
}
console.log("sin atrapar:", mal, "de", M.length);
