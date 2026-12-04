const express = require("express");
const router = express.Router();
const db = require("../db");
const { hashPassword, verifyPassword, createSession, requireAuth, destroySession } = require("../auth");

// REGISTER — role is always 'user'; admins are created directly in the DB
router.post("/register", (req, res) => {
    const { full_name, email, phone } = req.body;
    const password = req.body.password || req.body.password_hash; // old name still accepted

    if (!full_name || !email || !phone || !password) {
        return res.status(400).json({ message: "Please fill all required fields" });
    }
    if (String(password).length < 6) {
        return res.status(400).json({ message: "Password must be at least 6 characters" });
    }

    db.query("SELECT user_id FROM Users WHERE email = ?", [email], (checkErr, found) => {
        if (checkErr) { console.log(checkErr); return res.status(500).json({ message: "Database error" }); }
        if (found.length > 0) return res.status(409).json({ message: "Email already exists" });

        db.query(
            "INSERT INTO Users (full_name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'user')",
            [full_name, email, phone, hashPassword(String(password))],
            (err, result) => {
                if (err) { console.log(err); return res.status(500).json({ message: "Database error" }); }
                res.status(201).json({ message: "User registered successfully", user_id: result.insertId });
            }
        );
    });
});

// LOGIN — returns a session token the frontend sends as "Authorization: Bearer <token>"
router.post("/login", (req, res) => {
    const { email } = req.body;
    const password = req.body.password || req.body.password_hash;

    if (!email || !password) return res.status(400).json({ message: "Please enter email and password" });

    db.query("SELECT * FROM Users WHERE email = ?", [email], (err, result) => {
        if (err) { console.log(err); return res.status(500).json({ message: "Database error" }); }
        if (result.length === 0) return res.status(404).json({ message: "User not found" });

        const user = result[0];
        if (!user.is_active) return res.status(403).json({ message: "Account is disabled" });

        const check = verifyPassword(String(password), user.password_hash);
        if (!check.ok) return res.status(401).json({ message: "Invalid password" });

        // Upgrade legacy plain-text passwords to a hash
        if (check.needsUpgrade) {
            db.query("UPDATE Users SET password_hash = ? WHERE user_id = ?",
                [hashPassword(String(password)), user.user_id], () => {});
        }

        res.status(200).json({
            message: "Login successful",
            token: createSession(user),
            user_id: user.user_id,
            full_name: user.full_name,
            email: user.email,
            role: user.role
        });
    });
});

router.post("/logout", requireAuth, (req, res) => {
    destroySession(req);
    res.json({ message: "Logged out" });
});

// CHANGE PASSWORD
router.put("/password", requireAuth, (req, res) => {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password)
        return res.status(400).json({ message: "current_password and new_password are required" });
    if (String(new_password).length < 6)
        return res.status(400).json({ message: "New password must be at least 6 characters" });

    db.query("SELECT password_hash FROM Users WHERE user_id = ?", [req.user.user_id], (err, rows) => {
        if (err || rows.length === 0) { console.log(err); return res.status(500).json({ message: "Database error" }); }
        if (!verifyPassword(String(current_password), rows[0].password_hash).ok)
            return res.status(401).json({ message: "Current password is wrong" });
        db.query("UPDATE Users SET password_hash = ? WHERE user_id = ?",
            [hashPassword(String(new_password)), req.user.user_id],
            (e2) => e2 ? res.status(500).json({ message: "Database error" }) : res.json({ message: "Password changed" }));
    });
});

module.exports = router;
