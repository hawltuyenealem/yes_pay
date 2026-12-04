import 'dotenv/config';
import crypto from 'node:crypto';
import { runMigrations } from '../src/db/migrator.js';
import { getDatabase } from '../src/db/connection.js';
import { UserRepository, userRepository } from '../src/db/repositories/user.repository.js';
import { settingsRepository } from '../src/db/repositories/settings.repository.js';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Demo accounts can only be seeded outside production.');
}

runMigrations();
const settings = settingsRepository.getSettings();
if (process.env.USE_MOCK_SANDBOX !== 'true' && !settings.use_mock_sandbox) {
  throw new Error('Demo accounts require the A-Pay sandbox. Set USE_MOCK_SANDBOX=true first.');
}

const db = getDatabase();
const now = Math.floor(Date.now() / 1000);
const demoPlayer = { email: 'gamer.demo@a-pay.local', password: 'PlayLocal2026!', name: 'A-Pay Games Demo', merchant_name: 'A-Pay Play Demo' };
const demoAdmin = { email: 'games.admin@a-pay.local', password: 'ManageGames2026!', name: 'Games Demo Admin', merchant_name: 'A-Pay Play Admin' };

function ensureAccount(account: typeof demoPlayer, role: 'merchant' | 'admin') {
  const user = db.prepare('SELECT id, role FROM users WHERE email=?').get(account.email) as { id: string; role: string } | undefined;
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = UserRepository.hashPassword(account.password, salt);
  if (user && user.role !== role) throw new Error(`Refusing to change the role of ${account.email}.`);
  if (user) {
    db.prepare('UPDATE users SET password_hash=?,password_salt=?,name=?,merchant_name=?,is_active=1,updated_at=? WHERE id=?')
      .run(hash, salt, account.name, account.merchant_name, now, user.id);
    return user.id;
  }
  return userRepository.create({ ...account, role }).id;
}

ensureAccount(demoPlayer, 'merchant');
ensureAccount(demoAdmin, 'admin');

console.log('A-Pay Play sandbox accounts are ready. No game, transaction, or wallet records were created.');
console.log(`Player: ${demoPlayer.email} / ${demoPlayer.password}`);
console.log(`Admin:  ${demoAdmin.email} / ${demoAdmin.password}`);
console.log('Both accounts start with no wallet funds.');
