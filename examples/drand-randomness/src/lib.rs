//! Randomness anyone can check, for a Soroban contract.
//!
//! 1. `commit`: an organizer fixes a list by its SHA-256 hash, and the contract ties it to a round
//!    of drand quicknet that does not exist yet.
//! 2. `reveal`: once that round is out, anyone sends its signature. The contract verifies it and
//!    turns it into one position of the list, every position being equally likely.
//!
//! drand (<https://drand.love>) is a group of independent organizations that sign a round number
//! together every 3 seconds. No single one can sign early, and each round has only one valid
//! signature. WARNING: this is a teaching example and it has not been audited.
#![no_std]
use soroban_sdk::{
    bytesn, contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::bls12_381::{Bls12381G1Affine as G1Affine, Bls12381G2Affine as G2Affine},
    vec, Address, Bytes, BytesN, Env, U256,
};

/// When round 1 of quicknet came out (Unix seconds), and the seconds between rounds.
const GENESIS: u64 = 1_692_803_367;
const PERIOD: u64 = 3;
/// The domain separation tag of quicknet's scheme, `bls-unchained-g1-rfc9380`.
const DST: &[u8] = b"BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_";

/// DECISION: how far away the round is, in seconds.
/// A contract sees the timestamp of the ledger, not the real time, and that clock can run a few
/// seconds behind: with no margin, the "next" round could already be public. 30 seconds is ten
/// rounds and several ledgers. More only costs waiting: raise it if a lot depends on the result.
const MARGIN: u64 = 30;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    ListTooShort = 1,
    AlreadyCommitted = 2,
    NotCommitted = 3,
    TooEarly = 4,
    AlreadyRevealed = 5,
    BadSignature = 6,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Commitment {
    /// How many entries the list has.
    pub count: u32,
    /// The drand round that decides.
    pub round: u64,
    /// The picked position, counting from 0, once revealed.
    pub picked: Option<u32>,
}

/// DECISION: one commitment per organizer and list, and no way to delete it.
/// If the same list could be committed again, an organizer who disliked the result would just try
/// again. That is also why storage is persistent: a temporary entry is deleted when it expires, a
/// persistent one is only archived, and it still counts as taken.
#[contracttype]
pub enum DataKey {
    Commitment(Address, BytesN<32>),
}

/// Events let anyone list every commitment of an organizer, also the ones left unmentioned.
#[contractevent]
pub struct Committed {
    #[topic]
    pub organizer: Address,
    #[topic]
    pub list_hash: BytesN<32>,
    pub count: u32,
    pub round: u64,
}

#[contractevent]
pub struct Revealed {
    #[topic]
    pub organizer: Address,
    #[topic]
    pub list_hash: BytesN<32>,
    pub randomness: BytesN<32>,
    pub picked: u32,
}

/// DECISION: no admin, no upgrade and no way to change the drand key. Whoever could do any of
/// those could choose the result.
#[contract]
pub struct DrandRandomness;

#[contractimpl]
impl DrandRandomness {
    /// Fixes a list and returns the drand round that will decide.
    ///
    /// DECISION: commit first. If the list could still change once the number is known, whoever
    /// edits it last would pick the result. The contract chooses the round: an organizer could name
    /// one that is already out.
    pub fn commit(
        env: Env,
        organizer: Address,
        list_hash: BytesN<32>,
        count: u32,
    ) -> Result<u64, Error> {
        organizer.require_auth();
        if count < 2 {
            return Err(Error::ListTooShort);
        }
        let store = env.storage().persistent();
        let key = DataKey::Commitment(organizer.clone(), list_hash.clone());
        if store.has(&key) {
            return Err(Error::AlreadyCommitted);
        }
        // The first round that comes out MARGIN seconds from now, or later.
        let round = (env.ledger().timestamp() + MARGIN - GENESIS).div_ceil(PERIOD) + 1;
        store.set(&key, &Commitment { count, round, picked: None });
        Committed { organizer, list_hash, count, round }.publish(&env);
        Ok(round)
    }

    /// Takes the signature of the committed round (96 bytes, uncompressed) and returns the picked
    /// position, counting from 0.
    ///
    /// DECISION: anyone can call this, and there is no deadline. The result is decided the moment
    /// the round comes out, and anyone can work it out from public data. If the organizer dislikes
    /// it and stays quiet, someone else reveals it. If nobody does, it stays pending and gives the
    /// same result years later. Letting the organizer start over would be a second try.
    pub fn reveal(
        env: Env,
        organizer: Address,
        list_hash: BytesN<32>,
        signature: BytesN<96>,
    ) -> Result<u32, Error> {
        let store = env.storage().persistent();
        let key = DataKey::Commitment(organizer.clone(), list_hash.clone());
        let mut commitment: Commitment = store.get(&key).ok_or(Error::NotCommitted)?;
        if commitment.picked.is_some() {
            return Err(Error::AlreadyRevealed);
        }
        // Only for a clear error: before this time the signature does not exist.
        if env.ledger().timestamp() < GENESIS + (commitment.round - 1) * PERIOD {
            return Err(Error::TooEarly);
        }
        let signature = G1Affine::from_bytes(signature);
        if !is_signature_of(&env, commitment.round, &signature) {
            return Err(Error::BadSignature);
        }
        let randomness = randomness(&env, &signature);
        let picked = pick(&env, &randomness, &list_hash, commitment.count);
        commitment.picked = Some(picked);
        store.set(&key, &commitment);
        Revealed { organizer, list_hash, randomness, picked }.publish(&env);
        Ok(picked)
    }

    /// Reads a commitment, revealed or not.
    pub fn get(env: Env, organizer: Address, list_hash: BytesN<32>) -> Option<Commitment> {
        env.storage().persistent().get(&DataKey::Commitment(organizer, list_hash))
    }
}

/// DECISION: the signature is verified here, on chain.
/// A contract that trusts "the number of round N is X" lets the sender choose X. Verified here, the
/// sender is only a messenger: a single signature passes, no matter who brings it. A point off the
/// curve makes the host function fail, and the whole call is undone.
///
/// Checks `e(signature, G2) == e(H(message), public_key)`, written as a product that equals 1.
fn is_signature_of(env: &Env, round: u64, signature: &G1Affine) -> bool {
    let negated_g2 = G2Affine::from_bytes(bytesn!(env, 0x13e02b6052719f607dacd3a088274f65596bd0d09920b61ab5da61bbdc7f5049334cf11213945d57e5ac7d055d042b7e024aa2b2f08f0a91260805272dc51051c6e47ad4fa403b02b4510b647ae3d1770bac0326a805bbefd48056c8c121bdb813fa4d4a0ad8b1ce186ed5061789213d993923066dddaf1040bc3ff59f825c78df74f2d75467e25e0f55f8a00fa030ed0d1b3cc2c7027888be51d9ef691d77bcb679afda66c73f17f9ee3837a55024f78c71363275a75d75d86bab79f74782aa));
    let public_key = G2Affine::from_bytes(bytesn!(env, 0x03cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a01a714f2edb74119a2f2b0d5a7c75ba902d163700a61bc224ededd8e63aef7be1aaf8e93d7a9718b047ccddb3eb5d68b0e5db2b6bfbb01c867749cadffca88b36c24f3012ba09fc4d3022c5c37dce0f977d3adb5d183c7477c442b1f04515273));
    let bls = env.crypto().bls12_381();
    let message = env.crypto().sha256(&Bytes::from_array(env, &round.to_be_bytes()));
    let hashed = bls.hash_to_g1(&message.into(), &Bytes::from_slice(env, DST));
    bls.pairing_check(vec![env, signature.clone(), hashed], vec![env, negated_g2, public_key])
}

/// SHA-256 of the signature the way drand publishes it, compressed: the `randomness` field of its
/// API, so the two can be compared by eye. Compressed is x, plus a bit that says so and another one
/// that is set when y is the larger of its two possible values.
fn randomness(env: &Env, signature: &G1Affine) -> BytesN<32> {
    let point = signature.to_array();
    let mut compressed = [0u8; 48];
    compressed.copy_from_slice(&point[..48]);
    compressed[0] |= if point > (-signature).to_array() { 0xa0 } else { 0x80 };
    env.crypto().sha256(&Bytes::from_array(env, &compressed)).to_bytes()
}

/// DECISION: drand and not `env.prng()`.
/// The network's generator is seeded with data that validators control, and it answers inside a
/// transaction that the caller can still make fail, to repeat it until the result suits. Here
/// validators do not touch the number, and a call that fails gives the same result next time.
///
/// The list goes into the hash too: two lists that share a round do not share their result. The
/// remainder is taken from all 256 bits: with a 32-bit count, that leaves a bias below 1 in 2^224.
fn pick(env: &Env, randomness: &BytesN<32>, list_hash: &BytesN<32>, count: u32) -> u32 {
    let mut input = Bytes::from_array(env, &randomness.to_array());
    input.extend_from_array(&list_hash.to_array());
    let number = U256::from_be_bytes(env, &env.crypto().sha256(&input).into());
    number.rem_euclid(&U256::from_u32(env, count)).to_u128().unwrap() as u32
}

mod test;
