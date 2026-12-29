// E8 — OS keychain adapter for the Tauri desktop shell.
// The KEK is stored in the OS credential store through the `keyring` crate as
// lowercase hex. If the OS keychain is unavailable (for example a Linux box
// without Secret Service/D-Bus), vault-core falls back to recovery-only mode.

use alertlark_vault::vault::{Keychain, KEY_LEN};
use keyring::Entry;

const SERVICE: &str = "com.alertlark.agent";

pub struct SystemKeychain {
    service: String,
}

impl Default for SystemKeychain {
    fn default() -> Self {
        Self::new()
    }
}

impl SystemKeychain {
    pub fn new() -> Self {
        Self {
            service: SERVICE.to_string(),
        }
    }

    fn entry(&self, account: &str) -> Result<Entry, ()> {
        Entry::new(&self.service, account).map_err(|_| ())
    }
}

impl Keychain for SystemKeychain {
    fn get(&self, account: &str) -> Option<[u8; KEY_LEN]> {
        let entry = self.entry(account).ok()?;
        let secret = entry.get_password().ok()?;
        let bytes = hex::decode(secret.trim()).ok()?;
        if bytes.len() != KEY_LEN {
            return None;
        }
        let mut out = [0u8; KEY_LEN];
        out.copy_from_slice(&bytes);
        Some(out)
    }

    fn set(&mut self, account: &str, key: &[u8; KEY_LEN]) -> Result<(), ()> {
        let entry = self.entry(account)?;
        entry.set_password(&hex::encode(key)).map_err(|_| ())
    }

    fn delete(&mut self, account: &str) -> bool {
        let Ok(entry) = self.entry(account) else {
            return false;
        };
        entry.delete_credential().is_ok()
    }
}
