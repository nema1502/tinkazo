# Azar que cualquiera puede comprobar, con drand

[In English](README.md)

Un contrato Soroban chico que elige un renglón de una lista sin que nadie, ni quien lo organiza, pueda decidir el resultado. Copialo, leelo en diez minutos y quedate con las partes que te sirvan. Nunca toca plata.

El contrato entero está en [`src/lib.rs`](src/lib.rs), en menos de 200 líneas. Los comentarios del código están en inglés, y cada decisión de seguridad tiene el suyo, que empieza con `DECISION`. Acá abajo están explicadas todas.

> Es un ejemplo para aprender. No pasó por una auditoría.

## Cómo funciona

1. **`commit`**. Quien organiza manda la huella SHA-256 de una lista y cuántos renglones tiene. El contrato la ata a una ronda de [drand](https://drand.love) que va a salir al menos 30 segundos después, y devuelve su número.
2. **Esperar.** drand quicknet publica una ronda firmada cada 3 segundos. Nadie tiene esa firma antes de su hora.
3. **`reveal`**. Cualquiera manda la firma de esa ronda. El contrato la comprueba con las funciones BLS12-381 de la red, la convierte en un número y guarda la posición elegida, contando desde 0.

`get` lee un compromiso en cualquier momento.

## Probarlo

```sh
cargo test
```

Las pruebas usan rondas reales de drand y no necesitan conexión. Muchas son intentos de hacer trampa que tienen que fallar: la firma de otra ronda, una hecha con otra llave, una alterada, una que llega antes de hora, un segundo intento con la misma lista.

Para probarlo en testnet hacen falta [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30 o más nuevo y Node.js 20 o más nuevo:

```sh
stellar contract build
stellar keys generate alice --network testnet --fund
stellar contract deploy --alias picker --source alice --network testnet \
  --wasm target/wasm32v1-none/release/drand_randomness.wasm

# El primer renglón dice para qué es el sorteo. Después va un nombre por renglón.
printf 'Encuentro de primavera: quién abre\nAna\nBeto\nNora' > lista.txt
HASH=$(sha256sum lista.txt | cut -d' ' -f1)

# Muestra la ronda. Hay que esperar a que salga: 30 segundos o un poco más.
ROUND=$(stellar contract invoke --id picker --source alice --network testnet -- \
  commit --organizer alice --list_hash "$HASH" --count 3 | tr -d '"')

# Muestra la posición elegida: 0 es Ana, 1 es Beto, 2 es Nora.
stellar contract invoke --id picker --source alice --network testnet -- \
  reveal --organizer alice --list_hash "$HASH" --signature "$(node signature.mjs "$ROUND")"
```

[`signature.mjs`](signature.mjs) baja la firma y la descomprime, porque drand publica 48 bytes y las funciones de la red piden 96. No hace falta confiar en ese guion: si mintiera, el contrato rechazaría la firma.

## Las decisiones

**¿Por qué comprometer antes?** Si la lista puede cambiar cuando el número ya se sabe, el último que la edita elige el resultado. Todo está en el orden: primero la lista, después el número.

**¿Por qué 30 segundos?** Nadie puede conocer la ronda cuando la lista queda fija. El contrato ve la hora del ledger, no la hora real, y ese reloj puede ir unos segundos atrasado. Sin margen, la ronda "siguiente" podría ser pública ya. 30 segundos son diez rondas y varios ledgers. Un margen más grande solo cuesta espera.

**¿Por qué la firma se comprueba adentro de la red?** Para no tener que confiar en quien la trae. Hay una sola firma que pasa por cada ronda, así que quien la manda es apenas un mensajero. Si el contrato aceptara "el número de la ronda es X", quien lo manda elegiría X. Comprobarla no sale caro: un `reveal` entero usa unos 27 millones de instrucciones, de los 400 millones que puede usar una transacción en la red principal.

**¿Por qué no `env.prng()`?** La [documentación de Stellar](https://developers.stellar.org/docs/learn/fundamentals/contract-development/environment-concepts#pseudo-random-numbers) cuenta sus límites. Los validadores controlan los datos de los que sale. Y contesta adentro de una transacción que quien llama todavía puede hacer fallar, para repetirla hasta que le convenga. Está bien donde nadie gana nada con hacer trampa.

**¿Y si nadie revela?** No se pierde nada y nada cambia. El resultado queda decidido en el momento en que sale la ronda, y drand guarda las rondas viejas. Cualquiera puede llamar a `reveal`, no solo quien organiza, así que callarse no esconde un resultado. No hay plazo ni forma de cancelar: empezar de nuevo sería un segundo intento.

**¿Todas las posiciones tienen la misma chance?** Sí, a todo efecto práctico. La posición es el resto de un número de 256 bits y la lista tiene como mucho unos 4 mil millones de renglones, así que el sesgo queda por debajo de 1 en 2^224.

## Lo que no resuelve

- **Muchas listas y mostrar una.** La misma cuenta no puede comprometer dos veces la misma lista, pero puede agregar un espacio y tener otra huella, o usar otra cuenta. Anunciá qué cuenta y qué lista valen antes de que salga la ronda. Cada compromiso deja un evento, así que los que sobran se pueden encontrar.
- **La lista en sí.** El contrato ve solo una huella y una cantidad. Publicá la lista cuando la comprometés, así cualquiera comprueba la huella, cuenta los renglones y ve que no falta nadie.
- **drand.** Se confía en que las organizaciones que lo sostienen no se pongan de acuerdo para firmar antes de hora, y en que siga funcionando. Si drand se detuviera antes de tu ronda, el compromiso quedaría pendiente.
- **Los secretos.** El número es público. Nunca lo uses para armar una llave.

## Comprobar un resultado a mano

1. Sacá la huella de la lista y comparala con la del evento `Committed`.
2. Bajá la ronda, por ejemplo [la 1000003](https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/1000003), y compará su `randomness` con el del evento `Revealed`.
3. Calculá `sha256(randomness || list_hash)`, leelo como un solo número big-endian y tomá el resto de dividirlo por la cantidad.

## De dónde sale

Es una versión corta de lo que hace [Tinkazo](../../README.es.md) para sorteos con varios ganadores, donde el [protocolo](../../docs/protocolo.md) está escrito paso por paso. Para usar firmas BLS como forma de autorizar una cuenta, mirá [`bls_signature`](https://github.com/stellar/soroban-examples/tree/main/bls_signature) en los ejemplos oficiales de Soroban.
