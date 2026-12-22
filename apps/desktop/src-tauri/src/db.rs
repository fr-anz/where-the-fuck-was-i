use crate::Slot;
use anyhow::{ensure, Result};
use rusqlite::Connection;
use std::path::Path;

pub struct Store(Connection);
impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        let mut db = Connection::open(path)?;
        let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        match tx.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))? {
            0 => tx.execute_batch(include_str!("../001_slots.sql"))?,
            1 => (),
            _ => anyhow::bail!("Newer database version"),
        }
        tx.commit()?;
        Ok(Self(db))
    }
    pub fn insert(&self, s: &Slot) -> Result<()> {
        self.0.execute(
            "INSERT INTO slots(id,saved,data) VALUES(?,?,?)",
            rusqlite::params![s.id, s.timestamp, serde_json::to_string(s)?],
        )?;
        Ok(())
    }
    pub fn list(&self) -> Result<Vec<Slot>> {
        let mut q = self
            .0
            .prepare("SELECT data FROM slots ORDER BY saved DESC,rowid DESC")?;
        let rows = q.query_map([], |r| r.get::<_, String>(0))?;
        rows.map(|row| Ok(serde_json::from_str(&row?)?)).collect()
    }
    pub fn update(&self, s: &Slot) -> Result<()> {
        ensure!(
            self.0.execute(
                "UPDATE slots SET data=?,saved=? WHERE id=?",
                rusqlite::params![serde_json::to_string(s)?, s.timestamp, s.id]
            )? == 1,
            "Unknown slot"
        );
        Ok(())
    }
    pub fn delete(&self, id: &str) -> Result<()> {
        self.0.execute("DELETE FROM slots WHERE id=?", [id])?;
        Ok(())
    }
}
