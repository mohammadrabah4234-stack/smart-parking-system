const db = require("./db");

// Promise wrapper so route code can use async/await
const q = (sql, params = []) =>
    new Promise((resolve, reject) => db.query(sql, params, (e, r) => (e ? reject(e) : resolve(r))));

// Fire-and-forget: a failed notification must never break the main action
function notify(user_id, reservation_id, message, type) {
    db.query(
        "INSERT INTO Notifications (user_id, reservation_id, message, type) VALUES (?, ?, ?, ?)",
        [user_id, reservation_id || null, message, type || "info"],
        () => {}
    );
}

module.exports = { q, notify };
