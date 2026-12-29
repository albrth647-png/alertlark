mod keychain;

use alertlark_vault::vault::{self, Argon2Params, Vault, VaultRecords};
use keychain::SystemKeychain;
use serde::Serialize;
use std::sync::Mutex;

/// Shared OS-keychain adapter for the vault commands.
struct VaultState(Mutex<SystemKeychain>);

#[derive(Serialize)]
struct CreateVaultResponse {
    vault_json: String,
    recovery_code: String,
}

#[tauri::command]
fn create_local_vault(
    account: String,
    passphrase: String,
    state: tauri::State<'_, VaultState>,
) -> Result<CreateVaultResponse, String> {
    let mut keychain = state.0.lock().map_err(|_| "lock_failed".to_string())?;
    let created = vault::create_vault(
        &mut *keychain,
        &account,
        &passphrase,
        &Argon2Params::default(),
    )
    .map_err(|error| error.to_string())?;
    let vault_json = serde_json::to_string(&created.vault).map_err(|error| error.to_string())?;
    Ok(CreateVaultResponse {
        vault_json,
        recovery_code: created.recovery_code,
    })
}

#[tauri::command]
fn unlock_local_vault_with_keychain(
    account: String,
    vault_json: String,
    state: tauri::State<'_, VaultState>,
) -> Result<String, String> {
    let keychain = state.0.lock().map_err(|_| "lock_failed".to_string())?;
    let vault: Vault = serde_json::from_str(&vault_json).map_err(|error| error.to_string())?;
    let records = vault
        .unlock_with_keychain(&*keychain, &account)
        .map_err(|error| error.to_string())?;
    serde_json::to_string(&records).map_err(|error| error.to_string())
}

#[tauri::command]
fn seal_local_vault_keychain(
    account: String,
    vault_json: String,
    records_json: String,
    state: tauri::State<'_, VaultState>,
) -> Result<String, String> {
    let keychain = state.0.lock().map_err(|_| "lock_failed".to_string())?;
    let mut vault: Vault = serde_json::from_str(&vault_json).map_err(|error| error.to_string())?;
    let records: VaultRecords =
        serde_json::from_str(&records_json).map_err(|error| error.to_string())?;
    vault
        .seal_with_keychain(&records, &*keychain, &account)
        .map_err(|error| error.to_string())?;
    serde_json::to_string(&vault).map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(VaultState(Mutex::new(SystemKeychain::new())))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            create_local_vault,
            unlock_local_vault_with_keychain,
            seal_local_vault_keychain
        ])
        .run(tauri::generate_context!())
        .expect("error while running AlertLark Agent");
}
