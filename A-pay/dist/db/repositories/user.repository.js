import crypto from 'node:crypto';
import { getDatabase } from '../connection.js';
export class UserRepository {
    /**
     * Hashes a password using PBKDF2 / scrypt
     */
    static hashPassword(password, salt) {
        return crypto.scryptSync(password, salt, 64).toString('hex');
    }
    /**
     * Find a user by their email address
     */
    findByEmail(email) {
        const db = getDatabase();
        const row = db
            .prepare('SELECT * FROM users WHERE email = ? AND is_active = 1')
            .get(email.trim().toLowerCase());
        return row || null;
    }
    /**
     * Find user by ID
     */
    findById(id) {
        const db = getDatabase();
        const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
        return row || null;
    }
    /**
     * Verify credentials and return AuthUser if valid
     */
    verifyCredentials(email, password) {
        const user = this.findByEmail(email);
        if (!user)
            return null;
        const hash = UserRepository.hashPassword(password, user.password_salt);
        if (hash !== user.password_hash) {
            return null;
        }
        return {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
            merchant_name: user.merchant_name,
        };
    }
    /**
     * Create a new user with secure password hash
     */
    create(data) {
        const db = getDatabase();
        const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
        const salt = crypto.randomBytes(16).toString('hex');
        const hash = UserRepository.hashPassword(data.password, salt);
        const now = Math.floor(Date.now() / 1000);
        const role = data.role || 'merchant';
        db.prepare(`
      INSERT INTO users (
        id, email, password_hash, password_salt, name, role, merchant_name, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(id, data.email.trim().toLowerCase(), hash, salt, data.name.trim(), role, data.merchant_name.trim(), now, now);
        return {
            id,
            email: data.email.trim().toLowerCase(),
            name: data.name.trim(),
            role,
            merchant_name: data.merchant_name.trim(),
        };
    }
    /**
     * Create a new session token for a user
     */
    createSession(userId, durationSeconds = 86400 * 7) {
        const db = getDatabase();
        const token = `session_${crypto.randomBytes(24).toString('hex')}`;
        const now = Math.floor(Date.now() / 1000);
        const expiresAt = now + durationSeconds;
        db.prepare(`
      INSERT INTO sessions (token, user_id, expires_at, created_at)
      VALUES (?, ?, ?, ?)
    `).run(token, userId, expiresAt, now);
        return token;
    }
    /**
     * Validate session token and return user profile
     */
    validateSession(token) {
        const db = getDatabase();
        const now = Math.floor(Date.now() / 1000);
        const row = db
            .prepare(`
        SELECT u.id, u.email, u.name, u.role, u.merchant_name
        FROM sessions s
        JOIN users u ON s.user_id = u.id
        WHERE s.token = ? AND s.expires_at > ? AND u.is_active = 1
      `)
            .get(token, now);
        if (!row)
            return null;
        return {
            id: row.id,
            email: row.email,
            name: row.name,
            role: row.role,
            merchant_name: row.merchant_name,
        };
    }
    /**
     * Delete a session token (logout)
     */
    deleteSession(token) {
        const db = getDatabase();
        db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    }
    /**
     * Delete expired sessions
     */
    cleanupExpiredSessions() {
        const db = getDatabase();
        const now = Math.floor(Date.now() / 1000);
        db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
    }
    /**
     * Admin: List all merchants with performance metrics
     */
    getMerchantsOverview() {
        const db = getDatabase();
        const rows = db
            .prepare(`
        SELECT 
          u.id,
          u.email,
          u.name,
          u.role,
          u.merchant_name,
          u.is_active,
          u.created_at,
          COUNT(t.order_id) as total_transactions,
          COALESCE(SUM(CASE WHEN t.status = 'Success' THEN t.amount ELSE 0 END), 0) as total_volume_etb
        FROM users u
        LEFT JOIN transactions t ON t.merchant_id = u.id
        WHERE u.role = 'merchant' AND u.id NOT LIKE 'usr_admin_%'
        GROUP BY u.id
        ORDER BY u.created_at DESC
      `)
            .all();
        return rows;
    }
    /**
     * Admin: Toggle merchant active/suspended state
     */
    toggleMerchantStatus(userId, isActive) {
        const db = getDatabase();
        const now = Math.floor(Date.now() / 1000);
        const res = db
            .prepare('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?')
            .run(isActive ? 1 : 0, now, userId);
        if (!isActive) {
            db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
        }
        return res.changes > 0;
    }
    /**
     * Admin: Count total active merchants
     */
    getActiveMerchantsCount() {
        const db = getDatabase();
        const row = db
            .prepare("SELECT COUNT(*) as count FROM users WHERE role = 'merchant' AND is_active = 1")
            .get();
        return row?.count || 0;
    }
}
export const userRepository = new UserRepository();
