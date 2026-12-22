#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{Address as _, AuthorizedFunction, EnvTestConfig, Events as _, Ledger as _},
    Event as _,
};

// Three real rounds in a row, as https://api.drand.sh published them, with the signature
// uncompressed by signature.mjs. Between them they cover the two values of the y bit.
const ROUND: u64 = 1_000_003;
const ROUND_TIME: u64 = 1_695_803_373;
const SIGNATURE: &str = "076ae112d465a00683071570a37cc7d86bebbf9887cf133d4d6a64ae24e51a7059e85e2533b52f95f5368c166255c53d080028b5e4da234c6191feba482e8152d2e89a08fdd7f9a43d9007b7b5bb8b04159067251040aacd8a4dd657d9551b58";
const RANDOMNESS: &str = "4988431355480858aede82fe7af925d486ecf10253e175d4fa28c2e6512d14ea";
const NEXT_SIGNATURE: &str = "16d856ebd9437e6d247414557b6365fd63f91a4df75db48c8d81b01d1e9b58839d9f40a54e463516c4a18f4c8a90862a0b9a0b6dc172ab3ba97193ef692de31892b09bf4285de40ce7dabdf664c7b64b04f91788d4f98f7ece439f393b51e97b";
const LARGER_Y_SIGNATURE: &str = "03bb06db4f0e40a97260b779aba385ece6a8e80a45b7ae4a2909fb9cbfd828cde31583d61fb6f7dd332fd229aa4f6334108ce38025c73ea6f0cfdd0d403f30f13081700130aa3bde50b550d56d8955712cc28fa76148c08e672901d3b39a5af2";
const LARGER_Y_RANDOMNESS: &str =
    "0025a7d70bef4b4632ae61ec464c0db1de487295a87a602eca711643986a31b6";

/// The first line says what the draw is for, then one entry per line. Position 0 is Ana.
const LIST: &[u8] = b"Spring meetup: who opens\nAna\nBeto\nNora";
const COUNT: u32 = 3;

fn bytes<const N: usize>(env: &Env, hex: &str) -> BytesN<N> {
    let byte = |i| u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).unwrap();
    assert_eq!(hex.len(), 2 * N);
    BytesN::from_array(env, &core::array::from_fn(byte))
}

struct Setup {
    env: Env,
    client: DrandRandomnessClient<'static>,
    organizer: Address,
    list_hash: BytesN<32>,
}

/// A contract at the moment that makes ROUND the committed round.
fn setup() -> Setup {
    let env = Env::new_with_config(EnvTestConfig { capture_snapshot_at_drop: false });
    env.mock_all_auths();
    env.ledger().set_timestamp(ROUND_TIME - MARGIN);
    let client = DrandRandomnessClient::new(&env, &env.register(DrandRandomness, ()));
    let organizer = Address::generate(&env);
    let list_hash = env.crypto().sha256(&Bytes::from_slice(&env, LIST)).to_bytes();
    Setup { env, client, organizer, list_hash }
}

/// Already committed, and with ROUND out.
fn committed() -> Setup {
    let s = setup();
    assert_eq!(s.client.commit(&s.organizer, &s.list_hash, &COUNT), ROUND);
    s.env.ledger().set_timestamp(ROUND_TIME);
    s
}

impl Setup {
    /// The error of a reveal: `Ok` for one of the contract's own, `Err` when the host stopped it.
    fn reveal_error(&self, signature: &BytesN<96>) -> Result<Error, ()> {
        let result = self.client.try_reveal(&self.organizer, &self.list_hash, signature);
        let error = result.expect_err("the reveal had to fail").map_err(|_| ());
        // Whatever failed, nothing was written: the good signature still works.
        assert_eq!(self.client.get(&self.organizer, &self.list_hash).unwrap().picked, None);
        error
    }
}

#[test]
fn picks_the_position_anyone_can_compute() {
    let s = committed();
    let picked = s.client.reveal(&s.organizer, &s.list_hash, &bytes(&s.env, SIGNATURE));

    let expected = Revealed {
        organizer: s.organizer.clone(),
        list_hash: s.list_hash.clone(),
        randomness: bytes(&s.env, RANDOMNESS),
        picked: 1,
    };
    assert_eq!(
        s.env.events().all().filter_by_contract(&s.client.address),
        [expected.to_xdr(&s.env, &s.client.address)]
    );
    // sha256(RANDOMNESS || list_hash) mod 3, worked out apart from this code: Beto.
    assert_eq!(picked, 1);
    assert_eq!(
        s.client.get(&s.organizer, &s.list_hash),
        Some(Commitment { count: COUNT, round: ROUND, picked: Some(1) })
    );
}

#[test]
fn randomness_is_the_one_drand_publishes() {
    let Setup { env, list_hash, .. } = setup();
    for (signature, published, picks) in [
        (SIGNATURE, RANDOMNESS, [1, 333, 3_733_216_783]),
        (LARGER_Y_SIGNATURE, LARGER_Y_RANDOMNESS, [2, 920, 3_017_980_940]),
    ] {
        let value = randomness(&env, &G1Affine::from_bytes(bytes(&env, signature)));
        assert_eq!(value, bytes(&env, published));
        // Also worked out apart from this code.
        assert_eq!([3, 1000, u32::MAX].map(|n| pick(&env, &value, &list_hash, n)), picks);
    }
}

#[test]
fn every_position_comes_out_about_as_often() {
    let Setup { env, .. } = setup();
    env.cost_estimate().budget().reset_unlimited();
    let mut times = [0u32; 5];
    for i in 0..5000u32 {
        let seed = env.crypto().sha256(&Bytes::from_array(&env, &i.to_be_bytes())).to_bytes();
        times[pick(&env, &seed, &seed, 5) as usize] += 1;
    }
    // 1000 each on average. The inputs are fixed, so this gives the same counts on every run.
    assert!(times.iter().all(|n| (900..1100).contains(n)), "{times:?}");
}

#[test]
fn the_round_never_comes_out_before_the_margin() {
    for (now, round) in [
        (ROUND_TIME - MARGIN - 2, ROUND),
        (ROUND_TIME - MARGIN - 1, ROUND),
        (ROUND_TIME - MARGIN, ROUND),
        (ROUND_TIME - MARGIN + 1, ROUND + 1),
    ] {
        let s = setup();
        s.env.ledger().set_timestamp(now);
        assert_eq!(s.client.commit(&s.organizer, &s.list_hash, &COUNT), round);
    }
}

#[test]
fn commit_needs_the_organizer() {
    let s = setup();
    s.client.commit(&s.organizer, &s.list_hash, &COUNT);
    let auths = s.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, s.organizer);
    assert!(matches!(auths[0].1.function, AuthorizedFunction::Contract(_)));

    let s = setup();
    s.env.set_auths(&[]);
    assert!(s.client.try_commit(&s.organizer, &s.list_hash, &COUNT).is_err());
    assert_eq!(s.client.get(&s.organizer, &s.list_hash), None);
}

#[test]
fn anyone_can_reveal() {
    let s = committed();
    s.env.set_auths(&[]);
    s.client.reveal(&s.organizer, &s.list_hash, &bytes(&s.env, SIGNATURE));
    assert!(s.env.auths().is_empty());
}

#[test]
fn a_late_reveal_gives_the_same_result() {
    let s = committed();
    // Ten years later, with the entry long archived.
    s.env.ledger().with_mut(|l| {
        l.timestamp += 10 * 365 * 86_400;
        l.sequence_number += 50_000_000;
    });
    assert_eq!(s.client.reveal(&s.organizer, &s.list_hash, &bytes(&s.env, SIGNATURE)), 1);
}

#[test]
fn a_list_gets_one_try() {
    let s = committed();
    let again = || s.client.try_commit(&s.organizer, &s.list_hash, &COUNT);
    assert_eq!(again(), Err(Ok(Error::AlreadyCommitted)));
    // Not with the result known, and not after the entry is archived either.
    s.client.reveal(&s.organizer, &s.list_hash, &bytes(&s.env, SIGNATURE));
    assert_eq!(again(), Err(Ok(Error::AlreadyCommitted)));
    s.env.ledger().with_mut(|l| l.sequence_number += 50_000_000);
    assert_eq!(again(), Err(Ok(Error::AlreadyCommitted)));
}

#[test]
fn a_list_of_one_is_refused() {
    let s = setup();
    for count in [0, 1] {
        let result = s.client.try_commit(&s.organizer, &s.list_hash, &count);
        assert_eq!(result, Err(Ok(Error::ListTooShort)));
    }
}

#[test]
fn reveal_needs_a_commitment_and_works_once() {
    let s = committed();
    let signature = bytes(&s.env, SIGNATURE);
    let stranger = Address::generate(&s.env);
    let result = s.client.try_reveal(&stranger, &s.list_hash, &signature);
    assert_eq!(result, Err(Ok(Error::NotCommitted)));

    s.client.reveal(&s.organizer, &s.list_hash, &signature);
    let result = s.client.try_reveal(&s.organizer, &s.list_hash, &signature);
    assert_eq!(result, Err(Ok(Error::AlreadyRevealed)));
}

#[test]
fn reveal_waits_for_the_round() {
    let s = committed();
    s.env.ledger().set_timestamp(ROUND_TIME - 1);
    assert_eq!(s.reveal_error(&bytes(&s.env, SIGNATURE)), Ok(Error::TooEarly));
}

#[test]
fn a_real_signature_of_another_round_is_refused() {
    let s = committed();
    assert_eq!(s.reveal_error(&bytes(&s.env, NEXT_SIGNATURE)), Ok(Error::BadSignature));
}

#[test]
fn a_signature_by_another_key_is_refused() {
    let s = committed();
    // Hash the right message to the curve and stop there: that is a signature by the key 1.
    let message = s.env.crypto().sha256(&Bytes::from_array(&s.env, &ROUND.to_be_bytes()));
    let dst = Bytes::from_slice(&s.env, DST);
    let forged = s.env.crypto().bls12_381().hash_to_g1(&message.into(), &dst);
    assert_eq!(s.reveal_error(&forged.to_bytes()), Ok(Error::BadSignature));
}

#[test]
fn an_altered_signature_is_refused() {
    let s = committed();
    let good = G1Affine::from_bytes(bytes(&s.env, SIGNATURE));
    // Same x and the other y: still a point of the group, no longer the signature.
    assert_eq!(s.reveal_error(&(-&good).to_bytes()), Ok(Error::BadSignature));
    // The point at infinity, which satisfies careless pairing checks.
    let mut infinity = [0u8; 96];
    infinity[0] = 0x40;
    assert_eq!(s.reveal_error(&BytesN::from_array(&s.env, &infinity)), Ok(Error::BadSignature));
}

#[test]
fn bytes_that_are_not_a_valid_point_are_refused() {
    let s = committed();
    let good: BytesN<96> = bytes(&s.env, SIGNATURE);
    // One bit off: no longer on the curve.
    let mut off_curve = good.to_array();
    off_curve[95] ^= 1;
    // On the curve and outside the group: x = 0, y = 2.
    let mut off_group = [0u8; 96];
    off_group[95] = 2;
    // The good point written another way, with p added to y. If it passed, the same signature
    // would have two spellings.
    let other_spelling = bytes(&s.env, "076ae112d465a00683071570a37cc7d86bebbf9887cf133d4d6a64ae24e51a7059e85e2533b52f95f5368c166255c53d22013aa01e5a09e6acada6708b7a2e2a375fe58df15d0c63a4c0da58ac6c8128343c6723c194aacd444cd657d954c603");
    for signature in [off_curve, off_group, other_spelling.to_array()] {
        assert_eq!(s.reveal_error(&BytesN::from_array(&s.env, &signature)), Err(()));
    }
    assert_eq!(s.client.reveal(&s.organizer, &s.list_hash, &good), 1);
}
