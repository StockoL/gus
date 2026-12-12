//! This installation's identity (F1_PLAN §5.4, F1-8). It's kept in its own
//! file, outside every database, so it survives restarts and updates, and a
//! restored or copied notebook never brings another installation's identity
//! with it. The notebook's device record names the installation it belongs
//! to (TypeScript: records.ts → ensureNotebook); when they differ, this
//! installation starts a device identity of its own in that notebook.

use crate::{Result, StoreError};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::Path;

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Installation {
    pub installation_id: String,
    pub created_at: String,
}

/// A random version-4 UUID, from the operating system's generator.
pub(crate) fn uuid() -> Result<String> {
    let mut b = [0u8; 16];
    getrandom::fill(&mut b).map_err(|e| StoreError::new("random", e.to_string()))?;
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    let h = crate::hex(&b);
    Ok(format!("{}-{}-{}-{}-{}", &h[0..8], &h[8..12], &h[12..16], &h[16..20], &h[20..32]))
}

/// Reads the identity at `path`, creating it on first use (written to a
/// temporary name, flushed, then renamed, so it's never half-written).
pub fn installation(path: &Path) -> Result<Installation> {
    match fs::read_to_string(path) {
        Ok(text) => return serde_json::from_str(&text).map_err(|e| StoreError::new("damaged", format!("installation identity: {e}"))),
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.into()),
        Err(_) => {}
    }
    let me = Installation { installation_id: uuid()?, created_at: crate::now_iso() };
    let tmp = path.with_extension("json.tmp");
    let mut f = fs::File::create(&tmp)?;
    f.write_all(serde_json::to_string_pretty(&me).map_err(|e| StoreError::new("bad-data", e.to_string()))?.as_bytes())?;
    f.sync_all()?;
    drop(f);
    fs::rename(&tmp, path)?;
    Ok(me)
}
