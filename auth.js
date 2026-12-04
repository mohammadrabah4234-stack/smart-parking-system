const crypto = require("crypto");

// ── Password hashing (built-in scrypt, no extra dependency) ───
function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(password, salt, 64).toString("hex");
    return `scrypt$${salt}$${hash}`;
}

function sha(s) { return crypto.createHash("sha256").update(String(s)).digest(); }

// Returns { ok, needsUpgrade }. Plain-text passwords (like the seeded
// admin '123') still work once, then get upgraded to a hash on login.
function verifyPassword(password, stored) {
    if (typeof stored !== "string") return { ok: false };
    if (stored.startsWith("scrypt$")) {
        const [, salt, hash] = stored.split("$");
        const test = crypto.scryptSync(password, salt, 64);
        const real = Buffer.from(hash, "hex");
        return { ok: test.length === real.length && crypto.timingSafeEqual(test, real) };
    }
    return { ok: crypto.timingSafeEqual(sha(password), sha(stored)), needsUpgrade: true };
}

// ── Sessions (in memory: restarting the server logs everyone out) ──
const SESSION_MS = 8 * 60 * 60 * 1000;
const sessions = new Map();

function createSession(user) {
    const token = crypto.randomBytes(32).toString("hex");
    sessions.set(token, { user_id: user.user_id, role: user.role, expires: Date.now() + SESSION_MS });
    return token;
}

function requireAuth(req, res, next) {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    const s = token && sessions.get(token);
    if (!s || s.expires < Date.now()) {
        if (token) sessions.delete(token);
        return res.status(401).json({ message: "Please log in again" });
    }
    req.user = { user_id: s.user_id, role: s.role };
    next();
}

function requireAdmin(req, res, next) {
    requireAuth(req, res, () => {
        if (req.user.role !== "admin") return res.status(403).json({ message: "Admins only" });
        next();
    });
}

function destroySession(req) {
    const header = req.headers.authorization || "";
    if (header.startsWith("Bearer ")) sessions.delete(header.slice(7));
}

module.exports = { hashPassword, verifyPassword, createSession, requireAuth, requireAdmin, destroySession };
