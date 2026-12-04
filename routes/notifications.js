const express = require("express");
const router = express.Router();
const { requireAuth } = require("../auth");
const { q } = require("../notify");

router.use(requireAuth);
const fail = (res, e) => { console.log(e); res.status(500).json({ message: "Database error" }); };

router.get("/", async (req, res) => {
    try {
        res.json(await q("SELECT * FROM Notifications WHERE user_id = ? ORDER BY notification_id DESC LIMIT 50", [req.user.user_id]));
    } catch (e) { fail(res, e); }
});

router.put("/read-all", async (req, res) => {
    try {
        await q("UPDATE Notifications SET is_read = TRUE WHERE user_id = ?", [req.user.user_id]);
        res.json({ message: "All marked as read" });
    } catch (e) { fail(res, e); }
});

router.put("/:id/read", async (req, res) => {
    try {
        await q("UPDATE Notifications SET is_read = TRUE WHERE notification_id = ? AND user_id = ?", [req.params.id, req.user.user_id]);
        res.json({ message: "Marked as read" });
    } catch (e) { fail(res, e); }
});

module.exports = router;
