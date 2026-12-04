const express = require("express");
const router = express.Router();
const db = require("../db");
const { requireAuth } = require("../auth");
const { q } = require("../notify");

router.use(requireAuth);

// ADD VEHICLE — always attached to the logged-in user (admins may pass user_id)
router.post("/add", (req, res) => {
    const { plate_number, vehicle_type, brand, color } = req.body;
    const user_id = req.user.role === "admin" && req.body.user_id ? req.body.user_id : req.user.user_id;

    if (!plate_number || !vehicle_type) {
        return res.status(400).json({ message: "plate_number and vehicle_type are required" });
    }

    db.query(
        "INSERT INTO Vehicles (user_id, plate_number, vehicle_type, brand, color) VALUES (?, ?, ?, ?, ?)",
        [user_id, plate_number, vehicle_type, brand || null, color || null],
        (err, result) => {
            if (err) {
                if (err.code === "ER_DUP_ENTRY") {
                    // A plate you removed earlier can be re-added by you
                    return db.query(
                        "UPDATE Vehicles SET is_active = TRUE, vehicle_type = ?, brand = ?, color = ? WHERE plate_number = ? AND user_id = ? AND is_active = FALSE",
                        [vehicle_type, brand || null, color || null, plate_number, user_id],
                        (e2, r2) => {
                            if (!e2 && r2.affectedRows > 0) return res.status(201).json({ message: "Vehicle added successfully" });
                            res.status(409).json({ message: "Plate number already registered" });
                        });
                }
                console.log(err);
                return res.status(500).json({ message: "Database error" });
            }
            res.status(201).json({ message: "Vehicle added successfully", vehicle_id: result.insertId });
        }
    );
});

// GET USER VEHICLES — own vehicles only (admins can see anyone's)
router.get("/user/:id", (req, res) => {
    if (req.user.role !== "admin" && String(req.user.user_id) !== String(req.params.id)) {
        return res.status(403).json({ message: "Not allowed" });
    }
    db.query("SELECT * FROM Vehicles WHERE user_id = ? AND is_active = TRUE", [req.params.id], (err, results) => {
        if (err) { console.log(err); return res.status(500).json({ message: "Database error" }); }
        res.status(200).json(results);
    });
});

// REMOVE VEHICLE (soft delete, so past reservations keep their history)
router.delete("/:id", async (req, res) => {
    try {
        const v = await q("SELECT * FROM Vehicles WHERE vehicle_id = ? AND is_active = TRUE", [req.params.id]);
        if (v.length === 0) return res.status(404).json({ message: "Vehicle not found" });
        if (req.user.role !== "admin" && v[0].user_id !== req.user.user_id)
            return res.status(403).json({ message: "Not allowed" });
        const open = await q("SELECT reservation_id FROM Reservations WHERE vehicle_id = ? AND status IN ('pending','active') LIMIT 1", [req.params.id]);
        if (open.length > 0)
            return res.status(409).json({ message: "This vehicle has an active reservation. Cancel or check out first." });
        await q("UPDATE Vehicles SET is_active = FALSE WHERE vehicle_id = ?", [req.params.id]);
        res.json({ message: "Vehicle removed" });
    } catch (e) { console.log(e); res.status(500).json({ message: "Database error" }); }
});

module.exports = router;
