const express = require("express");
const router  = express.Router();
const db      = require("../db");
const { requireAdmin } = require("../auth");

// Every /admin endpoint requires a logged-in admin
router.use(requireAdmin);

router.get("/", (req, res) => {
  res.json({ message: "Admin root route is working! 🔐" });
});

// ── GET all users ─────────────────────────────────────────────
router.get("/users", (req, res) => {
  db.query("SELECT user_id, full_name, email, phone, role, created_at FROM Users", (err, results) => {
    if (err) return res.status(500).json({ message: "Database error" });
    res.json(results);
  });
});

// ── GET all reservations (full join) ─────────────────────────
router.get("/reservations", (req, res) => {
  const sql = `
    SELECT r.reservation_id, r.start_time, r.end_time, r.status,
           u.full_name, u.email,
           v.plate_number, v.vehicle_type,
           ps.slot_number, ps.slot_type,
           pl.lot_name, pl.city
    FROM   Reservations r
    JOIN   Users        u  ON r.user_id    = u.user_id
    JOIN   Vehicles     v  ON r.vehicle_id = v.vehicle_id
    JOIN   ParkingSlots ps ON r.slot_id    = ps.slot_id
    JOIN   ParkingLots  pl ON ps.lot_id    = pl.lot_id
    ORDER  BY r.reservation_id DESC`;
  db.query(sql, (err, results) => {
    if (err) return res.status(500).json({ message: "Database error" });
    res.json(results);
  });
});

// ── POST add a parking lot (also creates its parking slots) ───
router.post("/lots", (req, res) => {
  const { lot_name, address, city, hourly_rate, open_time, close_time } = req.body;
  const total_slots = parseInt(req.body.total_slots);
  if (!lot_name || !address || !city || !hourly_rate || !total_slots)
    return res.status(400).json({ message: "lot_name, address, city, total_slots, hourly_rate are required" });
  if (total_slots < 1 || total_slots > 200)
    return res.status(400).json({ message: "total_slots must be between 1 and 200" });

  const sql = `INSERT INTO ParkingLots (admin_id, lot_name, address, city, total_slots, hourly_rate, open_time, close_time)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
  db.query(sql, [req.user.user_id, lot_name, address, city, total_slots, hourly_rate, open_time || "07:00:00", close_time || "23:00:00"], (err, result) => {
    if (err) { console.log(err); return res.status(500).json({ message: "Database error" }); }

    const lot_id = result.insertId;
    const rows = Array.from({ length: total_slots }, (_, i) => [lot_id, "S" + String(i + 1).padStart(2, "0"), 0, "standard", "available"]);
    db.query("INSERT INTO ParkingSlots (lot_id, slot_number, floor_level, slot_type, status) VALUES ?", [rows], (e2) => {
      if (e2) { console.log(e2); return res.status(500).json({ message: "Lot created but slots failed", lot_id }); }
      res.status(201).json({ message: "Parking lot added", lot_id, slots_created: total_slots });
    });
  });
});

// ── PUT edit a parking lot ────────────────────────────────────
router.put("/lots/:lot_id", (req, res) => {
  const allowed = ["lot_name", "address", "city", "hourly_rate", "open_time", "close_time"];
  const sets = [], vals = [];
  for (const f of allowed) {
    if (req.body[f] !== undefined && req.body[f] !== "") { sets.push(`${f} = ?`); vals.push(req.body[f]); }
  }
  if (!sets.length) return res.status(400).json({ message: "Nothing to update" });
  if (req.body.hourly_rate !== undefined && !(parseFloat(req.body.hourly_rate) > 0))
    return res.status(400).json({ message: "hourly_rate must be greater than 0" });

  db.query(`UPDATE ParkingLots SET ${sets.join(", ")} WHERE lot_id = ?`, [...vals, req.params.lot_id], (err, r) => {
    if (err) { console.log(err); return res.status(500).json({ message: "Database error" }); }
    if (r.affectedRows === 0) return res.status(404).json({ message: "Lot not found" });
    res.json({ message: "Lot updated" });
  });
});

// ── POST add a parking slot ───────────────────────────────────
router.post("/slots", (req, res) => {
  const { lot_id, slot_number, floor_level, slot_type } = req.body;
  if (!lot_id || !slot_number)
    return res.status(400).json({ message: "lot_id and slot_number are required" });
  const sql = `INSERT INTO ParkingSlots (lot_id, slot_number, floor_level, slot_type, status)
               VALUES (?, ?, ?, ?, 'available')`;
  db.query(sql, [lot_id, slot_number, floor_level || 1, slot_type || "standard"], (err, result) => {
    if (err) return res.status(500).json({ message: "Database error", error: err.message });
    res.status(201).json({ message: "Slot added", slot_id: result.insertId });
  });
});

// ── PUT update slot status ────────────────────────────────────
router.put("/slots/:slot_id/status", (req, res) => {
  const { status } = req.body;
  if (!["available", "occupied", "maintenance"].includes(status))
    return res.status(400).json({ message: "status must be available, occupied or maintenance" });
  db.query("UPDATE ParkingSlots SET status = ? WHERE slot_id = ?", [status, req.params.slot_id], (err) => {
    if (err) return res.status(500).json({ message: "Database error" });
    res.json({ message: "Slot status updated" });
  });
});

// ── DELETE a slot (only if it has no booking history) ─────────
router.delete("/slots/:slot_id", (req, res) => {
  db.query("DELETE FROM ParkingSlots WHERE slot_id = ?", [req.params.slot_id], (err, r) => {
    if (err) {
      if (err.code === "ER_ROW_IS_REFERENCED_2")
        return res.status(409).json({ message: "This slot has booking history. Set it to maintenance instead." });
      console.log(err);
      return res.status(500).json({ message: "Database error" });
    }
    if (r.affectedRows === 0) return res.status(404).json({ message: "Slot not found" });
    res.json({ message: "Slot deleted" });
  });
});

module.exports = router;