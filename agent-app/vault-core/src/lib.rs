//! AlertLark agent core: AES-256-GCM vault (E8) and Ed25519 signed recipes (E9).
//!
//! This crate is shared by the Tauri 2 desktop app. It never stores the recovery
//! code or plaintext secrets in D1 or in the repository.

pub mod recipes;
pub mod vault;

pub use recipes::{
    sign_recipe, verify_signed_recipe, Recipe, RecipeError, RecipeStep, SignedRecipe,
    TrustedRecipeKey, SUPPORTED_RECIPE_VERSION,
};
pub use vault::{
    create_vault, generate_recovery_code, Argon2Params, CreatedVault, Keychain, MemoryKeychain,
    UnavailableKeychain, Vault, VaultError, VaultRecords,
};
