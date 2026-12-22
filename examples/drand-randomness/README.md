# Randomness anyone can check, with drand

[Spanish version](README.es.md)

A small Soroban contract that picks one entry of a list so that nobody, not even whoever runs it, can choose the result. Copy it, read it in ten minutes, and keep the parts you need. It never touches money.

The whole contract is [`src/lib.rs`](src/lib.rs), under 200 lines. Every security choice has a comment that starts with `DECISION`.

> This is a teaching example. It has not been audited.

## How it works

1. **`commit`**. The organizer sends the SHA-256 hash of a list and how many entries it has. The contract ties it to a round of [drand](https://drand.love) that will come out at least 30 seconds later, and returns its number.
2. **Wait.** drand quicknet publishes a signed round every 3 seconds. Nobody has that signature before its time.
3. **`reveal`**. Anyone sends the signature of that round. The contract verifies it with the network's BLS12-381 functions, turns it into a number, and stores the picked position, counting from 0.

`get` reads a commitment at any time.

## Run it

```sh
cargo test
```

The tests use real drand rounds and need no connection. Many of them are attempts to cheat that have to fail: a signature of another round, one made with another key, one that was altered, a reveal that is too early, a second try with the same list.

To try it on testnet you need [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30 or later and Node.js 20 or later:

```sh
stellar contract build
stellar keys generate alice --network testnet --fund
stellar contract deploy --alias picker --source alice --network testnet \
  --wasm target/wasm32v1-none/release/drand_randomness.wasm

# The first line says what the draw is for. Then one entry per line.
printf 'Spring meetup: who opens\nAna\nBeto\nNora' > list.txt
HASH=$(sha256sum list.txt | cut -d' ' -f1)

# Prints the round. Wait until it is out: 30 seconds or a little more.
ROUND=$(stellar contract invoke --id picker --source alice --network testnet -- \
  commit --organizer alice --list_hash "$HASH" --count 3 | tr -d '"')

# Prints the picked position: 0 is Ana, 1 is Beto, 2 is Nora.
stellar contract invoke --id picker --source alice --network testnet -- \
  reveal --organizer alice --list_hash "$HASH" --signature "$(node signature.mjs "$ROUND")"
```

[`signature.mjs`](signature.mjs) downloads the signature and uncompresses it, because drand publishes 48 bytes and the network's functions take 96. You do not have to trust it: if it lied, the contract would refuse the signature.

## The decisions

**Why commit first?** If the list can change once the number is known, whoever edits it last picks the result. The order is the whole trick: first the list, then the number.

**Why 30 seconds?** The round has to be unknown to everyone when the list is fixed. The contract sees the timestamp of the ledger, not the real time, and that clock can run a few seconds behind. Without a margin, the "next" round might already be public. 30 seconds is ten rounds and several ledgers. A bigger margin only costs waiting.

**Why verify the signature on chain?** So that nobody has to be trusted to bring it. There is a single signature that passes for each round, so the sender is only a messenger. If the contract just accepted "the number of the round is X", the sender would choose X. Verifying is not expensive: a whole `reveal` takes about 27 million instructions, out of the 400 million a transaction may use on mainnet.

**Why not `env.prng()`?** The [Stellar documentation](https://developers.stellar.org/docs/learn/fundamentals/contract-development/environment-concepts#pseudo-random-numbers) gives its limits. Validators control the data it is seeded with. And it answers inside a transaction that the caller can still make fail, to repeat it until the result suits. It is fine where nobody would gain from cheating.

**What if nobody reveals?** Nothing is lost and nothing changes. The result is decided the moment the round comes out, and drand keeps old rounds available. Anyone can call `reveal`, not only the organizer, so staying quiet does not hide a result. There is no deadline and no way to cancel: starting over would be a second try.

**Is every position equally likely?** Yes, for any practical purpose. The position is the remainder of a 256-bit number, and the list has at most about 4 billion entries, so the bias is below 1 in 2^224.

## What it does not solve

- **Many lists, one shown.** The same organizer cannot commit to the same list twice, but can add a space and get a new hash, or use another account. Announce which account and which list count before the round comes out. Every commitment leaves an event, so extra ones can be found.
- **The list itself.** The contract only sees a hash and a count. Publish the list when you commit, so anyone can check the hash, count the entries and see that nobody is missing.
- **drand.** You trust that the organizations behind it do not agree to sign ahead of time, and that they keep running. If drand stopped before your round, the commitment would stay pending.
- **Secrets.** The number is public. Never use it to make a key.

## Check a result by hand

1. Hash the list and compare it with the one in the `Committed` event.
2. Download the round, for example [round 1000003](https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/1000003), and compare its `randomness` with the one in the `Revealed` event.
3. Work out `sha256(randomness || list_hash)`, read it as one big-endian number, and take the remainder of dividing it by the count.

## Where it comes from

It is a short version of what [Tinkazo](../../README.md) does for draws with several winners, where the [protocol](../../docs/protocol.en.md) is written down step by step. For BLS signatures as a way to authorize an account, see [`bls_signature`](https://github.com/stellar/soroban-examples/tree/main/bls_signature) in the official Soroban examples.
