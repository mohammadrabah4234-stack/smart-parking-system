const express = require("express");
const router = express.Router();
const { requireAuth } = require("../auth");
const { q } = require("../notify");

// Anyone can read reviews of a lot
router.get("/lot/:lot_id", async (req, res) => {
    try {
        const rows = await q(`
            SELECT rv.review_id, rv.rating, rv.comment, u.full_name
            FROM Reviews rv JOIN Users u ON rv.user_id = u.user_id
            WHERE rv.lot_id = ? ORDER BY rv.review_id DESC`, [req.params.lot_id]);
        const average = rows.length ? +(rows.reduce((a, r) => a + r.rating, 0) / rows.length).toFixed(1) : null;
        res.json({ average, count: rows.length, reviews: rows });
    } catch (e) { console.log(e); res.status(500).json({ message: "Database error" }); }
});

// Leave (or update) your review — only for lots you have booked
router.post("/", requireAuth, async (req, res) => {
    const lot_id = parseInt(req.body.lot_id);
    const rating = parseInt(req.body.rating);
    const comment = String(req.body.comment || "").slice(0, 1000);
    if (!lot_id || !(rating >= 1 && rating <= 5))
        return res.status(400).json({ message: "lot_id and a rating from 1 to 5 are required" });

    try {
        const used = await q(`
            SELECT r.reservation_id FROM Reservations r
            JOIN ParkingSlots s ON r.slot_id = s.slot_id
            WHERE r.user_id = ? AND s.lot_id = ? AND r.status <> 'cancelled' LIMIT 1`, [req.user.user_id, lot_id]);
        if (used.length === 0)
            return res.status(403).json({ message: "You can only review lots you have booked" });

        const existing = await q("SELECT review_id FROM Reviews WHERE user_id = ? AND lot_id = ?", [req.user.user_id, lot_id]);
        if (existing.length > 0) {
            await q("UPDATE Reviews SET rating = ?, comment = ? WHERE review_id = ?", [rating, comment, existing[0].review_id]);
            return res.json({ message: "Review updated" });
        }
        await q("INSERT INTO Reviews (user_id, lot_id, rating, comment) VALUES (?, ?, ?, ?)", [req.user.user_id, lot_id, rating, comment]);
        res.status(201).json({ message: "Review added" });
    } catch (e) { console.log(e); res.status(500).json({ message: "Database error" }); }
});

module.exports = router;
