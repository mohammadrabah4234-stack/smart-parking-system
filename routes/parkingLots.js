const express = require("express");
const router = express.Router();
const db = require("../db");

// GET ALL PARKING LOTS (total_slots is counted from the real slots)
router.get("/", (req, res) => {
    const sql = `
        SELECT l.lot_id, l.admin_id, l.lot_name, l.address, l.city, l.hourly_rate,
               l.open_time, l.close_time, l.is_active,
               (SELECT COUNT(*) FROM ParkingSlots s WHERE s.lot_id = l.lot_id) AS total_slots
        FROM ParkingLots l`;
    db.query(sql, (err, results) => {
        if (err) { console.log(err); return res.status(500).json({ message: "Database error" }); }
        res.json(results);
    });
});

module.exports = router;
