CREATE TABLE slots (
  id TEXT PRIMARY KEY NOT NULL,
  saved INTEGER NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data))
) STRICT;
PRAGMA user_version = 1;
