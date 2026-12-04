-- Game ledger movements sit beside the verified A-Pay merchant transaction ledger.
CREATE TABLE lucky_draws (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  entry_fee INTEGER NOT NULL CHECK(entry_fee > 0),
  prize_amount INTEGER NOT NULL CHECK(prize_amount >= 0),
  max_tickets INTEGER NOT NULL CHECK(max_tickets > 0),
  starts_at INTEGER NOT NULL,
  closes_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK(status IN ('upcoming','active','closed','completed','paused')),
  winner_user_id TEXT,
  winner_ticket_id TEXT,
  finalized_at INTEGER,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK(closes_at > starts_at)
);
CREATE INDEX idx_lucky_draws_status ON lucky_draws(status, closes_at);
CREATE TABLE lucky_draw_tickets (
  id TEXT PRIMARY KEY,
  draw_id TEXT NOT NULL REFERENCES lucky_draws(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  ticket_number TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_draw_tickets_user ON lucky_draw_tickets(user_id, created_at DESC);
CREATE INDEX idx_draw_tickets_draw ON lucky_draw_tickets(draw_id);
CREATE TABLE bingo_rooms (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  entry_fee INTEGER NOT NULL CHECK(entry_fee > 0),
  prize_amount INTEGER NOT NULL DEFAULT 0 CHECK(prize_amount >= 0),
  pattern TEXT NOT NULL CHECK(pattern IN ('horizontal','vertical','diagonal','full_house')),
  status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','active','completed','paused')),
  starts_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  winner_user_id TEXT,
  finalized_at INTEGER
);
CREATE INDEX idx_bingo_rooms_status ON bingo_rooms(status, starts_at);
CREATE TABLE bingo_players (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES bingo_rooms(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  card_json TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  UNIQUE(room_id, user_id)
);
CREATE INDEX idx_bingo_players_room ON bingo_players(room_id);
CREATE TABLE bingo_called_numbers (
  room_id TEXT NOT NULL REFERENCES bingo_rooms(id),
  sequence INTEGER NOT NULL,
  number INTEGER NOT NULL CHECK(number BETWEEN 1 AND 75),
  called_at INTEGER NOT NULL,
  PRIMARY KEY(room_id, sequence),
  UNIQUE(room_id, number)
);
CREATE TABLE game_wallet_entries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK(amount <> 0),
  reference TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK(kind IN ('draw_entry','bingo_entry','prize')),
  description TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_game_wallet_user ON game_wallet_entries(user_id, created_at DESC);
CREATE TABLE game_audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_game_audit_entity ON game_audit_logs(entity_type, entity_id, created_at DESC);
