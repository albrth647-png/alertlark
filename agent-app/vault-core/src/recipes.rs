use std::fmt;

use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};

/// Only version 1 recipes are accepted by this build.
pub const SUPPORTED_RECIPE_VERSION: u32 = 1;
pub const READ_ONLY_ACTION: &str = "read_only";
pub const ALLOWED_STEP_OPS: &[&str] = &[
    "read_text",
    "read_attribute",
    "read_html",
    "query_selector",
    "wait_for_selector",
];

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecipeStep {
    pub op: String,
    pub selector: String,
    pub field: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Recipe {
    pub id: String,
    pub version: u32,
    pub action: String,
    pub steps: Vec<RecipeStep>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct SignedRecipe {
    pub recipe_json: String,
    pub key_id: String,
    pub public_key_hex: String,
    pub signature_hex: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TrustedRecipeKey {
    pub key_id: String,
    pub public_key_hex: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RecipeError {
    UnknownKey,
    InvalidKey,
    InvalidSignature,
    InvalidPayload,
    IncompatibleVersion,
    ActionNotAllowed,
}

impl fmt::Display for RecipeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let code = match self {
            RecipeError::UnknownKey => "unknown_key",
            RecipeError::InvalidKey => "invalid_key",
            RecipeError::InvalidSignature => "invalid_signature",
            RecipeError::InvalidPayload => "invalid_payload",
            RecipeError::IncompatibleVersion => "incompatible_version",
            RecipeError::ActionNotAllowed => "action_not_allowed",
        };
        write!(f, "{code}")
    }
}

impl std::error::Error for RecipeError {}

fn decode_32_hex(value: &str) -> Option<[u8; 32]> {
    let bytes = hex::decode(value).ok()?;
    if bytes.len() != 32 {
        return None;
    }
    let mut out = [0u8; 32];
    out.copy_from_slice(&bytes);
    Some(out)
}

pub fn sign_recipe(recipe: &Recipe, signing_key: &SigningKey, key_id: &str) -> SignedRecipe {
    let recipe_json = serde_json::to_string(recipe).expect("recipe serializes");
    let signature = signing_key.sign(recipe_json.as_bytes());
    SignedRecipe {
        recipe_json,
        key_id: key_id.to_string(),
        public_key_hex: hex::encode(signing_key.verifying_key().to_bytes()),
        signature_hex: hex::encode(signature.to_bytes()),
    }
}

/// Verifies the Ed25519 signature against a trusted operator key, checks the
/// version and rejects any action or step that is not explicitly read-only.
pub fn verify_signed_recipe(
    signed: &SignedRecipe,
    trusted_keys: &[TrustedRecipeKey],
) -> Result<Recipe, RecipeError> {
    let trusted = trusted_keys
        .iter()
        .find(|key| key.key_id == signed.key_id)
        .ok_or(RecipeError::UnknownKey)?;
    if trusted.public_key_hex != signed.public_key_hex {
        return Err(RecipeError::InvalidKey);
    }
    let public_bytes = decode_32_hex(&signed.public_key_hex).ok_or(RecipeError::InvalidKey)?;
    let verifying_key =
        VerifyingKey::from_bytes(&public_bytes).map_err(|_| RecipeError::InvalidKey)?;
    let signature_bytes = hex::decode(&signed.signature_hex).map_err(|_| RecipeError::InvalidSignature)?;
    if signature_bytes.len() != 64 {
        return Err(RecipeError::InvalidSignature);
    }
    let mut signature_array = [0u8; 64];
    signature_array.copy_from_slice(&signature_bytes);
    let signature = Signature::from_bytes(&signature_array);
    verifying_key
        .verify(signed.recipe_json.as_bytes(), &signature)
        .map_err(|_| RecipeError::InvalidSignature)?;

    let recipe: Recipe =
        serde_json::from_str(&signed.recipe_json).map_err(|_| RecipeError::InvalidPayload)?;
    if recipe.version != SUPPORTED_RECIPE_VERSION {
        return Err(RecipeError::IncompatibleVersion);
    }
    if recipe.action != READ_ONLY_ACTION {
        return Err(RecipeError::ActionNotAllowed);
    }
    if recipe.steps.is_empty() {
        return Err(RecipeError::InvalidPayload);
    }
    for step in &recipe.steps {
        if !ALLOWED_STEP_OPS.contains(&step.op.as_str()) {
            return Err(RecipeError::ActionNotAllowed);
        }
    }
    Ok(recipe)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand::rngs::OsRng;

    fn sample_recipe() -> Recipe {
        Recipe {
            id: "recipe-pricing".into(),
            version: 1,
            action: READ_ONLY_ACTION.into(),
            steps: vec![RecipeStep {
                op: "read_text".into(),
                selector: ".price".into(),
                field: None,
            }],
        }
    }

    fn keypair() -> (SigningKey, TrustedRecipeKey) {
        let mut rng = OsRng;
        let signing = SigningKey::generate(&mut rng);
        let trusted = TrustedRecipeKey {
            key_id: "operator-2026".into(),
            public_key_hex: hex::encode(signing.verifying_key().to_bytes()),
        };
        (signing, trusted)
    }

    #[test]
    fn e9_01_accepts_valid_signature_and_rejects_tampering() {
        let (signing, trusted) = keypair();
        let signed = sign_recipe(&sample_recipe(), &signing, &trusted.key_id);
        let recipe = verify_signed_recipe(&signed, std::slice::from_ref(&trusted)).expect("valid");
        assert_eq!(recipe.id, "recipe-pricing");

        let mut tampered = signed.clone();
        tampered.recipe_json = tampered.recipe_json.replace(".price", ".admin");
        assert_eq!(
            verify_signed_recipe(&tampered, std::slice::from_ref(&trusted)),
            Err(RecipeError::InvalidSignature)
        );

        let unsigned = SignedRecipe {
            signature_hex: "00".repeat(64),
            ..signed
        };
        assert_eq!(
            verify_signed_recipe(&unsigned, std::slice::from_ref(&trusted)),
            Err(RecipeError::InvalidSignature)
        );
    }

    #[test]
    fn e9_02_rejects_incompatible_version_and_non_read_only_actions() {
        let (signing, trusted) = keypair();

        let mut future = sample_recipe();
        future.version = SUPPORTED_RECIPE_VERSION + 1;
        let signed_future = sign_recipe(&future, &signing, &trusted.key_id);
        assert_eq!(
            verify_signed_recipe(&signed_future, std::slice::from_ref(&trusted)),
            Err(RecipeError::IncompatibleVersion)
        );

        let mut mutating = sample_recipe();
        mutating.action = "submit_form".into();
        let signed_mutating = sign_recipe(&mutating, &signing, &trusted.key_id);
        assert_eq!(
            verify_signed_recipe(&signed_mutating, std::slice::from_ref(&trusted)),
            Err(RecipeError::ActionNotAllowed)
        );

        let mut undeclared_step = sample_recipe();
        undeclared_step.steps.push(RecipeStep {
            op: "http_post".into(),
            selector: "form".into(),
            field: Some("secret".into()),
        });
        let signed_step = sign_recipe(&undeclared_step, &signing, &trusted.key_id);
        assert_eq!(
            verify_signed_recipe(&signed_step, std::slice::from_ref(&trusted)),
            Err(RecipeError::ActionNotAllowed)
        );

        let mut wrong_key = sample_recipe();
        wrong_key.id = "recipe-other".into();
        let signed_wrong_key = sign_recipe(&wrong_key, &signing, &trusted.key_id);
        assert_eq!(
            verify_signed_recipe(
                &signed_wrong_key,
                &[TrustedRecipeKey {
                    key_id: trusted.key_id.clone(),
                    public_key_hex: hex::encode([9u8; 32]),
                }]
            ),
            Err(RecipeError::InvalidKey)
        );
    }
}
