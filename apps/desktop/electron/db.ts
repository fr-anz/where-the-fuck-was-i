import { DatabaseSync } from "node:sqlite";
import { type Slot, slot } from "@where-the-fuck-was-i/shared";

export class Store {
	private db: DatabaseSync;
	constructor(path: string) {
		const db = new DatabaseSync(path);
		this.db = db;
		try {
			db.exec("BEGIN IMMEDIATE");
			switch (db.prepare("PRAGMA user_version").get()?.user_version) {
				case 0:
					db.exec(
						"CREATE TABLE slots(id TEXT PRIMARY KEY NOT NULL, timestamp INTEGER NOT NULL, data TEXT NOT NULL CHECK(json_valid(data))) STRICT",
					);
					break;
				case 1:
					db.exec("ALTER TABLE slots RENAME COLUMN saved TO timestamp");
					break;
				case 2:
					break;
				default:
					throw new Error("Newer database version");
			}
			db.exec("PRAGMA user_version=2; COMMIT");
		} catch (error) {
			db.close();
			throw error;
		}
	}
	close() {
		this.db.close();
	}
	list(): Slot[] {
		return this.db
			.prepare("SELECT data FROM slots ORDER BY timestamp DESC,rowid DESC")
			.all()
			.map((row) => slot.parse(JSON.parse(String(row.data))));
	}
	insert(s: Slot) {
		this.db
			.prepare("INSERT INTO slots(id,timestamp,data) VALUES(?,?,?)")
			.run(s.id, s.timestamp, JSON.stringify(s));
	}
	update(s: Slot) {
		if (
			this.db
				.prepare("UPDATE slots SET timestamp=?,data=? WHERE id=?")
				.run(s.timestamp, JSON.stringify(s), s.id).changes !== 1
		)
			throw new Error("Unknown slot");
	}
	delete(id: string) {
		this.db.prepare("DELETE FROM slots WHERE id=?").run(id);
	}
}
