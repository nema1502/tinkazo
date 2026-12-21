//! drand quicknet: parámetros de la cadena y verificación de la firma dentro del contrato
//! (`docs/protocolo-v3.md` §10, que corrige §6 de `docs/protocolo.md`).
//!
//! Es el mismo código que el contrato v2 (`contracts/raffle/src/drand.rs`), con dos cambios:
//! la hora de una ronda se calcula con comprobación (una ronda escrita cuya hora no entra en
//! 64 bits da `None`, nunca un pánico) y, antes de usar la firma, se revisa su forma.
//!
//! Esquema `bls-unchained-g1-rfc9380`: la firma vive en G1 (48 bytes comprimida, 96 sin
//! comprimir) y la clave pública en G2. Mensaje firmado: `sha256(be64(ronda))`.

use soroban_sdk::{
    bytesn,
    crypto::bls12_381::{Bls12381G1Affine as G1Affine, Bls12381G2Affine as G2Affine},
    vec, Bytes, BytesN, Env,
};

/// `genesis_time` de quicknet (Unix, segundos).
pub const GENESIS_TIME: u64 = 1_692_803_367;
/// Período entre rondas, en segundos.
pub const PERIOD: u64 = 3;
/// Etiqueta de dominio de RFC 9380 para firmas cortas en G1.
pub const DST: &[u8] = b"BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_";

/// `p`, el orden del cuerpo base de BLS12-381, big-endian.
pub const P: [u8; 48] = [
    0x1a, 0x01, 0x11, 0xea, 0x39, 0x7f, 0xe6, 0x9a, 0x4b, 0x1b, 0xa7, 0xb6, 0x43, 0x4b, 0xac, 0xd7,
    0x64, 0x77, 0x4b, 0x84, 0xf3, 0x85, 0x12, 0xbf, 0x67, 0x30, 0xd2, 0xa0, 0xf6, 0xb0, 0xf6, 0x24,
    0x1e, 0xab, 0xff, 0xfe, 0xb1, 0x53, 0xff, 0xff, 0xb9, 0xfe, 0xff, 0xff, 0xff, 0xff, 0xaa, 0xab,
];

/// `(p - 1) / 2`, big-endian. Umbral de la bandera de signo al comprimir (`y > (p-1)/2`).
pub const P_MINUS_1_HALF: [u8; 48] = [
    0x0d, 0x00, 0x88, 0xf5, 0x1c, 0xbf, 0xf3, 0x4d, 0x25, 0x8d, 0xd3, 0xdb, 0x21, 0xa5, 0xd6, 0x6b,
    0xb2, 0x3b, 0xa5, 0xc2, 0x79, 0xc2, 0x89, 0x5f, 0xb3, 0x98, 0x69, 0x50, 0x7b, 0x58, 0x7b, 0x12,
    0x0f, 0x55, 0xff, 0xff, 0x58, 0xa9, 0xff, 0xff, 0xdc, 0xff, 0x7f, 0xff, 0xff, 0xff, 0xd5, 0x55,
];

/// Instante en que se publica la ronda `round`: `genesis_time + (round − 1) × 3`. La ronda 0
/// no existe y una hora que no entra en 64 bits tampoco: en los dos casos, `None`.
pub fn round_time(round: u64) -> Option<u64> {
    let steps = round.checked_sub(1)?;
    GENESIS_TIME.checked_add(steps.checked_mul(PERIOD)?)
}

/// La hora de la ronda `round` contada sin tope, en 128 bits (§2): la de una ronda a pedido
/// puede pasar de u64 aunque la ronda entre. La ronda 0 no existe: da 0, que es antes que
/// cualquier hora, y quien llama nunca la tiene guardada.
pub fn born_at(round: u64) -> u128 {
    match round.checked_sub(1) {
        Some(steps) => GENESIS_TIME as u128 + steps as u128 * PERIOD as u128,
        None => 0,
    }
}

/// Ronda a pedido (§4.1): la primera que nace `margin` segundos o más después de `now`,
/// `⌈(now + margin − genesis_time) / 3⌉ + 1`. Quien llama ya comprobó que `now` no es anterior
/// al génesis y que el margen va de 30 a 600. La suma va en 128 bits: con `now` junto al mayor
/// u64 no desborda, y la ronda siempre entra en u64 (§2).
pub fn on_demand_round(now: u64, margin: u64) -> u64 {
    let span = now as u128 + margin as u128 - GENESIS_TIME as u128;
    (span.div_ceil(PERIOD as u128) + 1) as u64
}

/// La lectura `round_time` del contrato, igual que en la v2: la ronda 0 da el génesis y una
/// hora que no entra en u64 da el mayor u64.
pub fn round_time_saturating(round: u64) -> u64 {
    GENESIS_TIME.saturating_add(round.saturating_sub(1).saturating_mul(PERIOD))
}

/// La lectura `round_at` del contrato, igual que en la v2: la ronda vigente en `timestamp`, la
/// última que ya nació. Antes del génesis, 1.
pub fn round_at(timestamp: u64) -> u64 {
    if timestamp < GENESIS_TIME {
        1
    } else {
        (timestamp - GENESIS_TIME) / PERIOD + 1
    }
}

/// Clave pública de quicknet en G2, sin comprimir (192 bytes).
fn public_key(env: &Env) -> G2Affine {
    G2Affine::from_bytes(bytesn!(
        env,
        0x03cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a01a714f2edb74119a2f2b0d5a7c75ba902d163700a61bc224ededd8e63aef7be1aaf8e93d7a9718b047ccddb3eb5d68b0e5db2b6bfbb01c867749cadffca88b36c24f3012ba09fc4d3022c5c37dce0f977d3adb5d183c7477c442b1f04515273
    ))
}

/// Generador de G2 negado, sin comprimir (192 bytes).
fn neg_g2_generator(env: &Env) -> G2Affine {
    G2Affine::from_bytes(bytesn!(
        env,
        0x13e02b6052719f607dacd3a088274f65596bd0d09920b61ab5da61bbdc7f5049334cf11213945d57e5ac7d055d042b7e024aa2b2f08f0a91260805272dc51051c6e47ad4fa403b02b4510b647ae3d1770bac0326a805bbefd48056c8c121bdb813fa4d4a0ad8b1ce186ed5061789213d993923066dddaf1040bc3ff59f825c78df74f2d75467e25e0f55f8a00fa030ed0d1b3cc2c7027888be51d9ef691d77bcb679afda66c73f17f9ee3837a55024f78c71363275a75d75d86bab79f74782aa
    ))
}

/// Mensaje firmado por quicknet para una ronda: `sha256(be64(round))`.
pub fn message(env: &Env, round: u64) -> Bytes {
    env.crypto()
        .sha256(&Bytes::from_array(env, &round.to_be_bytes()))
        .into()
}

/// `a < b`, los dos de 48 bytes big-endian.
fn less_than(a: &[u8], b: &[u8; 48]) -> bool {
    for i in 0..48 {
        if a[i] != b[i] {
            return a[i] < b[i];
        }
    }
    false
}

/// La forma de §10, que se revisa antes de usar la firma y no depende de la red: las tres
/// banderas del primer byte apagadas (compresión, infinito y signo), `x < p` e `y < p`.
pub fn well_formed(signature: &[u8; 96]) -> bool {
    signature[0] & 0xe0 == 0 && less_than(&signature[..48], &P) && less_than(&signature[48..], &P)
}

/// ¿`signature` (G1 sin comprimir) es la firma de `round`? Primero la forma (§10), y si no la
/// tiene, `false` sin tocar la curva. Después `e(firma, −G2) × e(H(mensaje), clave) == 1`.
///
/// Un punto que no está en la curva o en el subgrupo hace fallar la llamada en el host: la
/// especificación lo deja así (§10, «se rechaza»), y en ese caso no se graba nada.
pub fn verify(env: &Env, round: u64, signature: &BytesN<96>) -> bool {
    if !well_formed(&signature.to_array()) {
        return false;
    }
    let bls = env.crypto().bls12_381();
    let msg = message(env, round);
    let dst = Bytes::from_slice(env, DST);
    let h = bls.hash_to_g1(&msg, &dst);
    let sig = G1Affine::from_bytes(signature.clone());
    bls.pairing_check(
        vec![env, sig, h],
        vec![env, neg_g2_generator(env), public_key(env)],
    )
}

/// Comprime un punto G1 (`x || y`, 96 bytes) a los 48 bytes que publica drand: `x` con la
/// bandera de compresión (bit 7) y la de signo (bit 5, si `y > (p-1)/2`).
pub fn compress_g1(env: &Env, point: &BytesN<96>) -> BytesN<48> {
    let raw: [u8; 96] = point.to_array();
    let mut out = [0u8; 48];
    out.copy_from_slice(&raw[..48]);
    out[0] &= 0x1f;
    out[0] |= 0x80;
    if y_is_larger_root(&raw[48..]) {
        out[0] |= 0x20;
    }
    BytesN::from_array(env, &out)
}

fn y_is_larger_root(y: &[u8]) -> bool {
    for i in 0..48 {
        if y[i] != P_MINUS_1_HALF[i] {
            return y[i] > P_MINUS_1_HALF[i];
        }
    }
    false
}

/// La semilla: `sha256(firma comprimida)`. Coincide con el campo `randomness` de drand.
pub fn randomness(env: &Env, signature48: &BytesN<48>) -> BytesN<32> {
    env.crypto()
        .sha256(&Bytes::from_array(env, &signature48.to_array()))
        .into()
}
