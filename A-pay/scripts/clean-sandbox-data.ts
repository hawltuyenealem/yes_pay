import 'dotenv/config';
import { runMigrations } from '../src/db/migrator.js';
import { getDatabase } from '../src/db/connection.js';
import { settingsRepository } from '../src/db/repositories/settings.repository.js';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to clear data in production.');
}

runMigrations();
if (!settingsRepository.getSettings().use_mock_sandbox) {
  throw new Error('Refusing to clear records unless A-Pay mock sandbox is enabled.');
}

const db = getDatabase();
const counts = () => ({
  users: (db.prepare('SELECT COUNT(*) count FROM users').get() as { count: number }).count,
  transactions: (db.prepare('SELECT COUNT(*) count FROM transactions').get() as { count: number }).count,
  webhook_logs: (db.prepare('SELECT COUNT(*) count FROM webhook_logs').get() as { count: number }).count,
  lucky_draws: (db.prepare('SELECT COUNT(*) count FROM lucky_draws').get() as { count: number }).count,
  bingo_rooms: (db.prepare('SELECT COUNT(*) count FROM bingo_rooms').get() as { count: number }).count,
});

const before = counts();
db.transaction(() => {
  // Sandbox transactions and callbacks are synthetic; user accounts/settings stay intact.
  db.prepare('DELETE FROM transactions').run();
  db.prepare('DELETE FROM webhook_logs').run();

  // Remove game participation data while keeping every user record.
  db.prepare('DELETE FROM game_wallet_entries').run();
  db.prepare('DELETE FROM game_audit_logs').run();
  db.prepare('DELETE FROM lucky_draw_tickets').run();
  db.prepare('DELETE FROM bingo_called_numbers').run();
  db.prepare('DELETE FROM bingo_players').run();
  db.prepare('DELETE FROM lucky_draws').run();
  db.prepare('DELETE FROM bingo_rooms').run();
})();

console.log('Cleared A-Pay sandbox transactions, webhook logs, and game records.');
console.log('All user accounts and payment settings were preserved.');
console.log('Before:', before);
console.log('After:', counts());
