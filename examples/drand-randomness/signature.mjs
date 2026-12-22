// Prints the signature of a drand quicknet round the way the contract takes it:
// 96 bytes, uncompressed, in hexadecimal. No dependencies.
//
//   node signature.mjs 1000003
//
// drand publishes the point compressed: x plus three flag bits, 48 bytes. The network's BLS12-381
// functions only take the uncompressed form, x followed by y, so this solves the curve equation
// y^2 = x^3 + 4 for y. Nothing here has to be trusted: the contract checks the signature itself.
const CHAIN = "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971";
const P = 0x1a0111ea397fe69a4b1ba7b6434bacd764774b84f38512bf6730d2a0f6b0f6241eabfffeb153ffffb9feffffffffaaabn;

function power(base, exponent) {
  let result = 1n;
  for (let b = base, e = exponent; e > 0n; e >>= 1n, b = (b * b) % P) if (e & 1n) result = (result * b) % P;
  return result;
}

const round = Number(process.argv[2]);
if (!Number.isSafeInteger(round) || round < 1) {
  console.error("Usage: node signature.mjs <round>");
  process.exit(2);
}
const answer = await fetch(`https://api.drand.sh/v2/chains/${CHAIN}/rounds/${round}`);
if (!answer.ok) {
  console.error(`Round ${round} is not out yet, or the relay did not answer (HTTP ${answer.status}).`);
  process.exit(1);
}
const bits = BigInt("0x" + (await answer.json()).signature);
const x = bits & ((1n << 381n) - 1n);
const wantsLargerY = ((bits >> 381n) & 1n) === 1n;
const y = power((x ** 3n + 4n) % P, (P + 1n) / 4n);
const yIsLarger = y > P - y;
const point = [x, yIsLarger === wantsLargerY ? y : P - y];
console.log(point.map((n) => n.toString(16).padStart(96, "0")).join(""));
