use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use rand::RngCore;
use thiserror::Error;

pub const NONCE_LEN: usize = 12;

#[derive(Debug, Error)]
pub enum VaultError {
    #[error("invalid vault key: expected 64 hex chars (32 bytes)")]
    InvalidKey,
    #[error("invalid nonce length")]
    InvalidNonce,
    #[error("encryption failed")]
    EncryptFailed,
    #[error("decryption failed")]
    DecryptFailed,
    #[error("decrypted secret is not valid UTF-8")]
    InvalidUtf8,
}

/// Parses a 32-byte AES-256-GCM key from a 64-character hex string.
pub fn parse_vault_key(hex_key: &str) -> Result<[u8; 32], VaultError> {
    let bytes = hex::decode(hex_key.trim()).map_err(|_| VaultError::InvalidKey)?;
    bytes.try_into().map_err(|_| VaultError::InvalidKey)
}

/// Encrypts a UTF-8 secret with AES-256-GCM using a fresh random 12-byte nonce.
/// Returns `(ciphertext_with_tag, nonce)`.
pub fn encrypt_secret(key: &[u8; 32], plaintext: &str) -> Result<(Vec<u8>, Vec<u8>), VaultError> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| VaultError::InvalidKey)?;
    let mut nonce_bytes = [0u8; NONCE_LEN];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);

    let ciphertext = cipher
        .encrypt(Nonce::from_slice(&nonce_bytes), plaintext.as_bytes())
        .map_err(|_| VaultError::EncryptFailed)?;

    Ok((ciphertext, nonce_bytes.to_vec()))
}

/// Decrypts an AES-256-GCM ciphertext + tag using the stored 12-byte nonce.
pub fn decrypt_secret(
    key: &[u8; 32],
    ciphertext: &[u8],
    nonce: &[u8],
) -> Result<String, VaultError> {
    if nonce.len() != NONCE_LEN {
        return Err(VaultError::InvalidNonce);
    }
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| VaultError::InvalidKey)?;
    let plaintext = cipher
        .decrypt(Nonce::from_slice(nonce), ciphertext)
        .map_err(|_| VaultError::DecryptFailed)?;

    String::from_utf8(plaintext).map_err(|_| VaultError::InvalidUtf8)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_and_tamper_detection() {
        let key =
            parse_vault_key("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
                .unwrap();
        let secret = "postgres://user:super_secret_pw@db.example.com:5432/prod";

        let (mut ct, nonce) = encrypt_secret(&key, secret).unwrap();
        assert_eq!(nonce.len(), NONCE_LEN);

        let decrypted = decrypt_secret(&key, &ct, &nonce).unwrap();
        assert_eq!(decrypted, secret);

        // Tampering with ciphertext must fail authentication tag verification
        ct[0] ^= 0xff;
        assert!(decrypt_secret(&key, &ct, &nonce).is_err());

        // Wrong key must fail
        let wrong_key = [7u8; 32];
        assert!(decrypt_secret(&wrong_key, &ct, &nonce).is_err());
    }
}
