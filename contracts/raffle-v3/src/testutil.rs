//! Lo que comparten las pruebas: el entorno, los casos de `docs/vectors-v3.json` y los
//! argumentos de siempre.
extern crate std;

use crate::*;
use soroban_sdk::{
    testutils::{Address as _, EnvTestConfig, Ledger as _},
    Address, BytesN, Env, String, Vec,
};

pub const VECTORS_V3: &str = include_str!("../../../docs/vectors-v3.json");
pub const VECTORS_V2: &str = include_str!("../../../docs/vectors.json");

pub fn vectors() -> serde_json::Value {
    serde_json::from_str(VECTORS_V3).unwrap()
}

pub fn vectors_v2() -> serde_json::Value {
    serde_json::from_str(VECTORS_V2).unwrap()
}

/// La hora de cierre de los casos: con margen 30 da la ronda `R0`, la de `docs/vectors.json`.
pub const T0: u64 = 1_789_568_265;
pub const R0: u64 = 32_254_977;
pub const R0_TIME: u64 = 1_789_568_295;
/// La segunda ronda de los casos, 2.550 segundos después.
pub const R1: u64 = 32_255_827;
pub const R1_TIME: u64 = 1_789_570_845;
/// El número de sala de la primera apertura en las pruebas.
pub const FIRST_ROOM: u64 = 171;
/// La huella de la lista de 18 de `docs/vectors.json`.
pub const V2_HASH: &str = "32e2099c7a8dde7b6892523dc7d3e34ac06a972fd67f142186c58dced51a21ef";
/// Generador de G1 sin comprimir: un punto válido que no es la firma de ninguna ronda.
pub const G1_GENERATOR: &str = "17f1d3a73197d7942695638c4fa9ac0fc3688c4f9774b905a14e3a3f171bac586c55e83ff97a1aeffb3af00adb22c6bb08b3f481e3aaa0f1a09e30ed741d8ae4fcf5e095d5d00af600db18cb2c04b3edd03cc744a2888ae40caa232946c5e7e1";

pub fn hex(s: &str) -> std::vec::Vec<u8> {
    assert!(s.len().is_multiple_of(2), "hexadecimal de largo impar");
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap())
        .collect()
}

pub fn to_hex(bytes: &[u8]) -> std::string::String {
    bytes.iter().map(|b| std::format!("{b:02x}")).collect()
}

pub fn b32(env: &Env, s: &str) -> BytesN<32> {
    BytesN::from_array(env, &hex(s).try_into().unwrap())
}

pub fn b96(env: &Env, s: &str) -> BytesN<96> {
    BytesN::from_array(env, &hex(s).try_into().unwrap())
}

pub fn zero32(env: &Env) -> BytesN<32> {
    BytesN::from_array(env, &[0; 32])
}

/// Un programa escrito cualquiera: lo único que mira el contrato es que no vaya en ceros.
pub fn program(env: &Env) -> BytesN<32> {
    BytesN::from_array(env, &[7; 32])
}

pub fn u32s(env: &Env, items: &[u32]) -> Vec<u32> {
    let mut v = Vec::new(env);
    for &x in items {
        v.push_back(x);
    }
    v
}

pub fn to_std(v: &Vec<u32>) -> std::vec::Vec<u32> {
    v.iter().collect()
}

/// La firma sin comprimir de una ronda de los casos.
pub fn beacon_signature(env: &Env, round: u64) -> BytesN<96> {
    let v = vectors();
    let b = v["beacons"]
        .as_array()
        .unwrap()
        .iter()
        .find(|b| b["round"].as_u64() == Some(round))
        .expect("una ronda de los casos");
    b96(env, b["signature_uncompressed"].as_str().unwrap())
}

/// Un entorno de prueba sin archivo de captura, con todas las autorizaciones simuladas.
pub fn new_env(now: u64) -> Env {
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    env.mock_all_auths();
    env.ledger().set_timestamp(now);
    env.ledger().set_sequence_number(1_000);
    env
}

/// El contrato con su organizadora, dos aparatos y una cuenta ajena.
pub struct Fx {
    pub env: Env,
    pub contract: Address,
    pub org: Address,
    pub phone: Address,
    pub laptop: Address,
    pub stranger: Address,
    pub key: BytesN<32>,
}

impl Fx {
    pub fn new() -> Fx {
        let env = new_env(T0);
        let contract = env.register(TinkazoRaffleV3, (FIRST_ROOM,));
        let org = Address::generate(&env);
        let phone = Address::generate(&env);
        let laptop = Address::generate(&env);
        let stranger = Address::generate(&env);
        let key = BytesN::from_array(&env, &[0x11; 32]);
        Fx {
            env,
            contract,
            org,
            phone,
            laptop,
            stranger,
            key,
        }
    }

    pub fn c(&self) -> TinkazoRaffleV3Client<'_> {
        TinkazoRaffleV3Client::new(&self.env, &self.contract)
    }

    /// Pasa a la hora `now`, en un bloque nuevo.
    pub fn at(&self, now: u64) {
        self.env.ledger().set_timestamp(now);
        let seq = self.env.ledger().sequence();
        self.env.ledger().set_sequence_number(seq + 1);
    }

    pub fn now(&self) -> u64 {
        self.env.ledger().timestamp()
    }

    pub fn id(&self) -> BytesN<32> {
        self.c().event_id(&self.org, &self.key)
    }

    /// Un evento de 12 horas desde ahora, sin aparatos ni banderas.
    pub fn setup(&self) -> Setup {
        Setup {
            devices: Vec::new(&self.env),
            flags: 0,
            max_batches: 0,
            not_before: 0,
            ends_at: self.now() + 12 * 3_600,
            tail_days: 7,
            list_lock: ListLock::Unannounced,
            terms: zero32(&self.env),
            meta: String::from_str(&self.env, ""),
        }
    }

    /// Una tanda con la lista de 18 de la v2, un premio y la ronda a pedido con margen 30.
    pub fn args(&self) -> SealArgs {
        SealArgs {
            valid_until: self.now() + 240,
            add_count: 18,
            add_hash: b32(&self.env, V2_HASH),
            retire: Vec::new(&self.env),
            absent: Vec::new(&self.env),
            prizes: 1,
            alternates: 0,
            pool: Pool::Remaining,
            when: When::Now(30),
            program: program(&self.env),
            meta: String::from_str(&self.env, ""),
            prev_signature: None,
        }
    }

    /// Los mismos argumentos para una tanda que no suma a nadie.
    pub fn args_next(&self) -> SealArgs {
        let mut a = self.args();
        a.add_count = 0;
        a.add_hash = zero32(&self.env);
        a
    }

    pub fn open(&self, setup: &Setup) -> BytesN<32> {
        self.c()
            .open(&self.org, &self.key, setup, &None, &(self.now() + 240))
            .id
    }

    /// Abre a `T0` y sella la tanda 1 con `args`: su ronda es `R0`.
    pub fn open_and_seal(&self, setup: &Setup, args: &SealArgs) -> BytesN<32> {
        let id = self.open(setup);
        assert_eq!(self.c().seal(&self.org, &id, &1, args), R0);
        id
    }

    /// Graba la tanda 1 (ronda `R0`) a la hora en que nace.
    pub fn draw_r0(&self, id: &BytesN<32>) -> Vec<u32> {
        self.at(R0_TIME);
        self.c().draw(id, &1, &beacon_signature(&self.env, R0))
    }
}
