use std::collections::{BTreeMap, HashMap};
use std::fmt;

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::{Algorithm, Argon2, AssociatedData, Params, ParamsBuilder, Version};
use rand::rngs::OsRng;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use zeroize::Zeroize;

pub const VAULT_VERSION: u32 = 1;
pub const RECOVERY_CODE_BYTES: usize = 20; // 160 bits
pub const RECOVERY_CODE_HEX_LEN: usize = RECOVERY_CODE_BYTES * 2;
pub const SALT_LEN: usize = 16;
pub const NONCE_LEN: usize = 12;
pub const KEY_LEN: usize = 32;
pub const MIN_PASSPHRASE_LEN: usize = 12;

/// Baseline Argon2id parameters. Calibrated target is 0.5–1.0 s on a low-end
/// laptop; run `cargo test --release calibration_probe -- --ignored --nocapture`
/// on the target hardware and record the measurement in agent-app/README.md.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Argon2Params {
    pub memory_kib: u32,
    pub iterations: u32,
    pub parallelism: u32,
}

impl Default for Argon2Params {
    fn default() -> Self {
        Self {
            memory_kib: 64 * 1024,
            iterations: 3,
            parallelism: 1,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum VaultError {
    InvalidParams,
    WeakPassphrase,
    InvalidRecoveryCode,
    KeychainUnavailable,
    DecryptionFailed,
    SerializationFailed,
}

impl fmt::Display for VaultError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let code = match self {
            VaultError::InvalidParams => "invalid_params",
            VaultError::WeakPassphrase => "weak_passphrase",
            VaultError::InvalidRecoveryCode => "invalid_recovery_code",
            VaultError::KeychainUnavailable => "keychain_unavailable",
            VaultError::DecryptionFailed => "decryption_failed",
            VaultError::SerializationFailed => "serialization_failed",
        };
        write!(f, "{code}")
    }
}

impl std::error::Error for VaultError {}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct WrappedKey {
    pub nonce_hex: String,
    pub ciphertext_hex: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct VaultEnvelope {
    pub version: u32,
    pub salt_hex: String,
    pub kdf_params: Argon2Params,
    pub keychain_wrapped_dek: Option<WrappedKey>,
    pub recovery_wrapped_dek: WrappedKey,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Vault {
    pub envelope: VaultEnvelope,
    pub payload_nonce_hex: String,
    pub payload_ciphertext_hex: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct VaultRecords {
    pub entries: BTreeMap<String, String>,
}

pub struct CreatedVault {
    pub vault: Vault,
    /// Shown once to the user; never stored by the vault.
    pub recovery_code: String,
}

pub trait Keychain {
    fn get(&self, account: &str) -> Option<[u8; KEY_LEN]>;
    fn set(&mut self, account: &str, key: &[u8; KEY_LEN]) -> Result<(), ()>;
    fn delete(&mut self, account: &str) -> bool;
}

/// In-memory keychain for tests and for the fallback path.
#[derive(Default)]
pub struct MemoryKeychain {
    keys: HashMap<String, [u8; KEY_LEN]>,
}

impl MemoryKeychain {
    pub fn new() -> Self {
        Self::default()
    }
}

impl Keychain for MemoryKeychain {
    fn get(&self, account: &str) -> Option<[u8; KEY_LEN]> {
        self.keys.get(account).copied()
    }

    fn set(&mut self, account: &str, key: &[u8; KEY_LEN]) -> Result<(), ()> {
        self.keys.insert(account.to_string(), *key);
        Ok(())
    }

    fn delete(&mut self, account: &str) -> bool {
        self.keys.remove(account).is_some()
    }
}

/// Represents a system without Secret Service/D-Bus (keychain failure).
pub struct UnavailableKeychain;

impl Keychain for UnavailableKeychain {
    fn get(&self, _account: &str) -> Option<[u8; KEY_LEN]> {
        None
    }

    fn set(&mut self, _account: &str, _key: &[u8; KEY_LEN]) -> Result<(), ()> {
        Err(())
    }

    fn delete(&mut self, _account: &str) -> bool {
        false
    }
}

fn random_bytes<const N: usize>() -> [u8; N] {
    let mut out = [0u8; N];
    OsRng.fill_bytes(&mut out);
    out
}

pub fn generate_recovery_code() -> String {
    let bytes: [u8; RECOVERY_CODE_BYTES] = random_bytes();
    hex::encode(bytes)
}

pub fn aes256_gcm_encrypt(
    key: &[u8; KEY_LEN],
    nonce: &[u8; NONCE_LEN],
    plaintext: &[u8],
) -> Result<Vec<u8>, VaultError> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| VaultError::InvalidParams)?;
    cipher
        .encrypt(Nonce::from_slice(nonce), plaintext)
        .map_err(|_| VaultError::DecryptionFailed)
}

pub fn aes256_gcm_decrypt(
    key: &[u8; KEY_LEN],
    nonce: &[u8; NONCE_LEN],
    ciphertext: &[u8],
) -> Result<Vec<u8>, VaultError> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| VaultError::InvalidParams)?;
    cipher
        .decrypt(Nonce::from_slice(nonce), ciphertext)
        .map_err(|_| VaultError::DecryptionFailed)
}

fn build_argon2<'a>(
    params: &Argon2Params,
    secret: Option<&'a [u8]>,
    associated_data: Option<&[u8]>,
) -> Result<Argon2<'a>, VaultError> {
    let mut builder = ParamsBuilder::new();
    builder
        .m_cost(params.memory_kib)
        .t_cost(params.iterations)
        .p_cost(params.parallelism)
        .output_len(KEY_LEN);
    if let Some(ad) = associated_data {
        let data = AssociatedData::new(ad).map_err(|_| VaultError::InvalidParams)?;
        builder.data(data);
    }
    let parsed: Params = builder.build().map_err(|_| VaultError::InvalidParams)?;
    let argon = match secret {
        Some(secret_bytes) => {
            Argon2::new_with_secret(secret_bytes, Algorithm::Argon2id, Version::V0x13, parsed)
                .map_err(|_| VaultError::InvalidParams)?
        }
        None => Argon2::new(Algorithm::Argon2id, Version::V0x13, parsed),
    };
    Ok(argon)
}

/// Raw Argon2id derivation. Used with the RFC 9106 test vector (secret included)
/// and for the recovery KEK.
pub fn argon2id_raw(
    password: &[u8],
    salt: &[u8],
    secret: Option<&[u8]>,
    associated_data: Option<&[u8]>,
    params: &Argon2Params,
) -> Result<[u8; KEY_LEN], VaultError> {
    let argon = build_argon2(params, secret, associated_data)?;
    let mut out = [0u8; KEY_LEN];
    argon
        .hash_password_into(password, salt, &mut out)
        .map_err(|_| VaultError::InvalidParams)?;
    Ok(out)
}

fn decode_recovery_code(recovery_code: &str) -> Result<[u8; RECOVERY_CODE_BYTES], VaultError> {
    let trimmed = recovery_code.trim();
    if trimmed.len() != RECOVERY_CODE_HEX_LEN
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
    {
        return Err(VaultError::InvalidRecoveryCode);
    }
    let bytes = hex::decode(trimmed).map_err(|_| VaultError::InvalidRecoveryCode)?;
    let mut out = [0u8; RECOVERY_CODE_BYTES];
    out.copy_from_slice(&bytes);
    Ok(out)
}

fn derive_recovery_kek(
    recovery_code: &str,
    passphrase: &str,
    salt: &[u8; SALT_LEN],
    params: &Argon2Params,
) -> Result<[u8; KEY_LEN], VaultError> {
    if passphrase.chars().count() < MIN_PASSPHRASE_LEN {
        return Err(VaultError::WeakPassphrase);
    }
    let mut recovery_bytes = decode_recovery_code(recovery_code)?;
    let mut password = Vec::with_capacity(RECOVERY_CODE_BYTES + passphrase.len());
    password.extend_from_slice(&recovery_bytes);
    password.extend_from_slice(passphrase.as_bytes());
    let kek = argon2id_raw(&password, salt, None, None, params)?;
    recovery_bytes.zeroize();
    password.zeroize();
    Ok(kek)
}

fn wrap_key(
    kek: &[u8; KEY_LEN],
    dek: &[u8; KEY_LEN],
) -> Result<WrappedKey, VaultError> {
    let nonce: [u8; NONCE_LEN] = random_bytes();
    let ciphertext = aes256_gcm_encrypt(kek, &nonce, dek)?;
    Ok(WrappedKey {
        nonce_hex: hex::encode(nonce),
        ciphertext_hex: hex::encode(ciphertext),
    })
}

fn unwrap_key(kek: &[u8; KEY_LEN], wrapped: &WrappedKey) -> Result<[u8; KEY_LEN], VaultError> {
    let nonce_vec = hex::decode(&wrapped.nonce_hex).map_err(|_| VaultError::DecryptionFailed)?;
    let ciphertext =
        hex::decode(&wrapped.ciphertext_hex).map_err(|_| VaultError::DecryptionFailed)?;
    if nonce_vec.len() != NONCE_LEN {
        return Err(VaultError::DecryptionFailed);
    }
    let mut nonce = [0u8; NONCE_LEN];
    nonce.copy_from_slice(&nonce_vec);
    let plaintext = aes256_gcm_decrypt(kek, &nonce, &ciphertext)?;
    if plaintext.len() != KEY_LEN {
        return Err(VaultError::DecryptionFailed);
    }
    let mut dek = [0u8; KEY_LEN];
    dek.copy_from_slice(&plaintext);
    Ok(dek)
}

fn encrypt_payload(
    dek: &[u8; KEY_LEN],
    records: &VaultRecords,
) -> Result<(String, String), VaultError> {
    let serialized =
        serde_json::to_vec(records).map_err(|_| VaultError::SerializationFailed)?;
    let nonce: [u8; NONCE_LEN] = random_bytes();
    let ciphertext = aes256_gcm_encrypt(dek, &nonce, &serialized)?;
    Ok((hex::encode(nonce), hex::encode(ciphertext)))
}

fn decrypt_payload(
    dek: &[u8; KEY_LEN],
    payload_nonce_hex: &str,
    payload_ciphertext_hex: &str,
) -> Result<VaultRecords, VaultError> {
    let nonce_vec = hex::decode(payload_nonce_hex).map_err(|_| VaultError::DecryptionFailed)?;
    let ciphertext = hex::decode(payload_ciphertext_hex).map_err(|_| VaultError::DecryptionFailed)?;
    if nonce_vec.len() != NONCE_LEN {
        return Err(VaultError::DecryptionFailed);
    }
    let mut nonce = [0u8; NONCE_LEN];
    nonce.copy_from_slice(&nonce_vec);
    let plaintext = aes256_gcm_decrypt(dek, &nonce, &ciphertext)?;
    serde_json::from_slice(&plaintext).map_err(|_| VaultError::DecryptionFailed)
}

/// Creates a vault with a random 256-bit DEK, a random 256-bit KEK stored in
/// the OS keychain (when available) and a recovery KEK derived with Argon2id.
/// If the keychain is unavailable the vault is created recovery-only.
pub fn create_vault(
    keychain: &mut dyn Keychain,
    account: &str,
    passphrase: &str,
    params: &Argon2Params,
) -> Result<CreatedVault, VaultError> {
    if passphrase.chars().count() < MIN_PASSPHRASE_LEN {
        return Err(VaultError::WeakPassphrase);
    }
    let mut dek: [u8; KEY_LEN] = random_bytes();
    let recovery_code = generate_recovery_code();
    let salt: [u8; SALT_LEN] = random_bytes();

    let recovery_kek = derive_recovery_kek(&recovery_code, passphrase, &salt, params)?;
    let recovery_wrapped_dek = wrap_key(&recovery_kek, &dek)?;

    let keychain_wrapped_dek = {
        let kek_keychain: [u8; KEY_LEN] = random_bytes();
        match keychain.set(account, &kek_keychain) {
            Ok(()) => Some(wrap_key(&kek_keychain, &dek)?),
            Err(()) => None,
        }
    };

    let records = VaultRecords::default();
    let (payload_nonce_hex, payload_ciphertext_hex) = encrypt_payload(&dek, &records)?;
    dek.zeroize();

    Ok(CreatedVault {
        vault: Vault {
            envelope: VaultEnvelope {
                version: VAULT_VERSION,
                salt_hex: hex::encode(salt),
                kdf_params: params.clone(),
                keychain_wrapped_dek,
                recovery_wrapped_dek,
            },
            payload_nonce_hex,
            payload_ciphertext_hex,
        },
        recovery_code,
    })
}

impl Vault {
    fn salt(&self) -> Result<[u8; SALT_LEN], VaultError> {
        let bytes = hex::decode(&self.envelope.salt_hex).map_err(|_| VaultError::InvalidParams)?;
        if bytes.len() != SALT_LEN {
            return Err(VaultError::InvalidParams);
        }
        let mut salt = [0u8; SALT_LEN];
        salt.copy_from_slice(&bytes);
        Ok(salt)
    }

    fn decrypt_with_dek(&self, dek: &[u8; KEY_LEN]) -> Result<VaultRecords, VaultError> {
        decrypt_payload(dek, &self.payload_nonce_hex, &self.payload_ciphertext_hex)
    }

    pub fn unlock_with_keychain(
        &self,
        keychain: &dyn Keychain,
        account: &str,
    ) -> Result<VaultRecords, VaultError> {
        let wrapped = self
            .envelope
            .keychain_wrapped_dek
            .as_ref()
            .ok_or(VaultError::KeychainUnavailable)?;
        let kek = keychain
            .get(account)
            .ok_or(VaultError::KeychainUnavailable)?;
        let mut dek = unwrap_key(&kek, wrapped)?;
        let result = self.decrypt_with_dek(&dek);
        dek.zeroize();
        result
    }

    pub fn unlock_with_recovery(
        &self,
        recovery_code: &str,
        passphrase: &str,
    ) -> Result<VaultRecords, VaultError> {
        let salt = self.salt()?;
        let kek = derive_recovery_kek(
            recovery_code,
            passphrase,
            &salt,
            &self.envelope.kdf_params,
        )?;
        let mut dek = unwrap_key(&kek, &self.envelope.recovery_wrapped_dek)?;
        let result = self.decrypt_with_dek(&dek);
        dek.zeroize();
        result
    }

    /// Re-encrypts the records with the existing DEK obtained from an unlock path.
    pub fn seal_with_keychain(
        &mut self,
        records: &VaultRecords,
        keychain: &dyn Keychain,
        account: &str,
    ) -> Result<(), VaultError> {
        let wrapped = self
            .envelope
            .keychain_wrapped_dek
            .as_ref()
            .ok_or(VaultError::KeychainUnavailable)?;
        let kek = keychain
            .get(account)
            .ok_or(VaultError::KeychainUnavailable)?;
        let mut dek = unwrap_key(&kek, wrapped)?;
        let result = self.replace_payload(records, &dek);
        dek.zeroize();
        result
    }

    pub fn seal_with_recovery(
        &mut self,
        records: &VaultRecords,
        recovery_code: &str,
        passphrase: &str,
    ) -> Result<(), VaultError> {
        let salt = self.salt()?;
        let kek = derive_recovery_kek(
            recovery_code,
            passphrase,
            &salt,
            &self.envelope.kdf_params,
        )?;
        let mut dek = unwrap_key(&kek, &self.envelope.recovery_wrapped_dek)?;
        let result = self.replace_payload(records, &dek);
        dek.zeroize();
        result
    }

    fn replace_payload(
        &mut self,
        records: &VaultRecords,
        dek: &[u8; KEY_LEN],
    ) -> Result<(), VaultError> {
        let (nonce, ciphertext) = encrypt_payload(dek, records)?;
        self.payload_nonce_hex = nonce;
        self.payload_ciphertext_hex = ciphertext;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_params() -> Argon2Params {
        // Small parameters keep tests fast; production defaults are calibrated.
        Argon2Params {
            memory_kib: 64,
            iterations: 1,
            parallelism: 1,
        }
    }

    #[test]
    fn e8_01_argon2id_matches_rfc_9106_vector() {
        // RFC 9106 §5.3 Argon2id test vector (version 0x13, t=3, m=32 KiB, p=4,
        // password 0x01*32, salt 0x02*16, secret 0x03*8, tag length 32).
        let password = [0x01u8; 32];
        let salt = [0x02u8; 16];
        let secret = [0x03u8; 8];
        let associated = [0x04u8; 12];
        let params = Argon2Params {
            memory_kib: 32,
            iterations: 3,
            parallelism: 4,
        };
        let tag = argon2id_raw(
            &password,
            &salt,
            Some(&secret),
            Some(&associated),
            &params,
        )
        .expect("argon2");
        assert_eq!(
            hex::encode(tag),
            "0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659"
        );
    }

    #[test]
    fn e8_02_aes256_gcm_matches_nist_vector_and_round_trips() {
        // AES-256-GCM, key = 0^256, IV = 0^96, empty plaintext: tag = 530f8a...
        let key = [0u8; KEY_LEN];
        let nonce = [0u8; NONCE_LEN];
        let ciphertext = aes256_gcm_encrypt(&key, &nonce, b"").expect("encrypt");
        assert_eq!(
            hex::encode(&ciphertext),
            "530f8afbc74536b9a963b4f1c4cb738b"
        );

        let key = random_bytes::<KEY_LEN>();
        let nonce = random_bytes::<NONCE_LEN>();
        let plaintext = b"secret site credential";
        let encrypted = aes256_gcm_encrypt(&key, &nonce, plaintext).expect("encrypt");
        assert_ne!(encrypted, plaintext);
        let decrypted = aes256_gcm_decrypt(&key, &nonce, &encrypted).expect("decrypt");
        assert_eq!(decrypted, plaintext);
    }

    #[test]
    fn e8_03_vault_round_trip_with_keychain_and_with_recovery() {
        let mut keychain = MemoryKeychain::new();
        let created = create_vault(
            &mut keychain,
            "user-1",
            "correct horse battery staple",
            &test_params(),
        )
        .expect("create vault");
        assert_eq!(created.recovery_code.len(), RECOVERY_CODE_HEX_LEN);
        assert!(created.vault.envelope.keychain_wrapped_dek.is_some());
        assert!(!created.recovery_code.is_empty());
        assert!(!serde_json::to_string(&created.vault)
            .unwrap()
            .contains(&created.recovery_code));

        let mut records = VaultRecords::default();
        records.entries.insert("login".into(), "alice@example.com".into());
        records.entries.insert("password".into(), "s3cret".into());

        let mut sealed = created.vault.clone();
        sealed
            .seal_with_keychain(&records, &keychain, "user-1")
            .expect("seal keychain");

        let via_keychain = sealed
            .unlock_with_keychain(&keychain, "user-1")
            .expect("unlock keychain");
        assert_eq!(via_keychain, records);

        let mut sealed_recovery = created.vault.clone();
        sealed_recovery
            .seal_with_recovery(
                &records,
                &created.recovery_code,
                "correct horse battery staple",
            )
            .expect("seal recovery");
        let via_recovery = sealed_recovery
            .unlock_with_recovery(&created.recovery_code, "correct horse battery staple")
            .expect("unlock recovery");
        assert_eq!(via_recovery, records);
    }

    #[test]
    fn e8_04_vault_falls_back_without_keychain_and_requires_both_recovery_parts() {
        let mut unavailable = UnavailableKeychain;
        let created = create_vault(
            &mut unavailable,
            "user-2",
            "correct horse battery staple",
            &test_params(),
        )
        .expect("create vault without keychain");
        assert!(created.vault.envelope.keychain_wrapped_dek.is_none());

        // Keychain unlock is impossible, recovery still works.
        assert_eq!(
            created.vault.unlock_with_keychain(&unavailable, "user-2"),
            Err(VaultError::KeychainUnavailable)
        );
        let records = created
            .vault
            .unlock_with_recovery(&created.recovery_code, "correct horse battery staple")
            .expect("recovery fallback");
        assert!(records.entries.is_empty());

        // Wrong passphrase and wrong recovery code fail.
        assert_eq!(
            created
                .vault
                .unlock_with_recovery(&created.recovery_code, "wrong passphrase!!"),
            Err(VaultError::DecryptionFailed)
        );
        let other_code = generate_recovery_code();
        assert_eq!(
            created
                .vault
                .unlock_with_recovery(&other_code, "correct horse battery staple"),
            Err(VaultError::DecryptionFailed)
        );
        assert_eq!(
            created
                .vault
                .unlock_with_recovery("not-a-code", "correct horse battery staple"),
            Err(VaultError::InvalidRecoveryCode)
        );
        assert_eq!(
            created.vault.unlock_with_recovery(&created.recovery_code, "short"),
            Err(VaultError::WeakPassphrase)
        );
        // No recovery without recovery code + passphrase: empty code is invalid.
        assert_eq!(
            created.vault.unlock_with_recovery("", "correct horse battery staple"),
            Err(VaultError::InvalidRecoveryCode)
        );
    }

    #[test]
    #[ignore]
    fn calibration_probe() {
        // Run with: cargo test --release calibration_probe -- --ignored --nocapture
        let params = Argon2Params::default();
        let salt = random_bytes::<SALT_LEN>();
        let started = std::time::Instant::now();
        let _ = argon2id_raw(b"calibration-password", &salt, None, None, &params).expect("argon2");
        println!(
            "argon2id {:?} took {:?}",
            params,
            started.elapsed()
        );
    }
}
