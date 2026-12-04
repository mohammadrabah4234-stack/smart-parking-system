const express = require("express");
const router = express.Router();
const { requireAuth } = require("../auth");
const { q, notify } = require("../notify");

router.use(requireAuth);

const isAdmin = (req) => req.user.role === "admin";
const fail = (res, e) => { console.log(e); res.status(500).json({ message: "Database error" }); };

// Loads a reservation and checks that the caller owns it (admins can touch any)
async function loadOwned(req, res) {
    const rows = await q("SELECT * FROM Reservations WHERE reservation_id = ?", [req.params.id]);
    if (rows.length === 0) { res.status(404).json({ message: "Reservation not found" }); return null; }
    if (!isAdmin(req) && rows[0].user_id !== req.user.user_id) {
        res.status(403).json({ message: "This is not your reservation" }); return null;
    }
    return rows[0];
}

// BOOK SLOT
router.post("/book", async (req, res) => {
    const { slot_id, vehicle_id, start_time, end_time } = req.body;
    const user_id = req.user.user_id;

    if (!slot_id || !vehicle_id || !start_time || !end_time)
        return res.status(400).json({ message: "Missing required fields" });
    if (new Date(end_time) <= new Date(start_time))
        return res.status(400).json({ message: "End time must be after start time" });

    try {
        const veh = await q("SELECT vehicle_id FROM Vehicles WHERE vehicle_id = ? AND user_id = ? AND is_active = TRUE", [vehicle_id, user_id]);
        if (veh.length === 0) return res.status(400).json({ message: "Vehicle not found for this user" });

        // Atomic claim: only one request can flip the slot from available -> occupied
        const claim = await q("UPDATE ParkingSlots SET status = 'occupied' WHERE slot_id = ? AND status = 'available'", [slot_id]);
        if (claim.affectedRows === 0)
            return res.status(400).json({ message: "Slot not available or does not exist" });

        try {
            const ins = await q(
                "INSERT INTO Reservations (user_id, slot_id, vehicle_id, start_time, end_time, status) VALUES (?, ?, ?, ?, ?, 'active')",
                [user_id, slot_id, vehicle_id, start_time, end_time]);
            notify(user_id, ins.insertId, `Reservation #${ins.insertId} confirmed.`, "booking");
            res.status(201).json({ message: "Booking successful", reservation_id: ins.insertId });
        } catch (e) {
            await q("UPDATE ParkingSlots SET status = 'available' WHERE slot_id = ?", [slot_id]).catch(() => {});
            throw e;
        }
    } catch (e) { fail(res, e); }
});

// MY RESERVATIONS
router.get("/mine", async (req, res) => {
    try {
        const rows = await q(`
            SELECT r.reservation_id, r.start_time, r.end_time, r.actual_exit, r.status,
                   v.plate_number, s.slot_number, l.lot_name, l.hourly_rate,
                   (SELECT COUNT(*) FROM Payments p
                     WHERE p.reservation_id = r.reservation_id AND p.payment_status = 'paid') AS paid
            FROM Reservations r
            JOIN Vehicles v      ON r.vehicle_id = v.vehicle_id
            JOIN ParkingSlots s  ON r.slot_id    = s.slot_id
            JOIN ParkingLots l   ON s.lot_id     = l.lot_id
            WHERE r.user_id = ?
            ORDER BY r.reservation_id DESC`, [req.user.user_id]);
        res.json(rows);
    } catch (e) { fail(res, e); }
});

// CANCEL — frees the slot; a paid reservation is marked refunded
router.put("/:id/cancel", async (req, res) => {
    try {
        const r = await loadOwned(req, res); if (!r) return;
        if (!["pending", "active"].includes(r.status))
            return res.status(409).json({ message: `A ${r.status} reservation can't be cancelled` });

        await q("UPDATE Reservations SET status = 'cancelled' WHERE reservation_id = ?", [r.reservation_id]);
        await q("UPDATE ParkingSlots SET status = 'available' WHERE slot_id = ? AND status = 'occupied'", [r.slot_id]);
        const refund = await q("UPDATE Payments SET payment_status = 'refunded' WHERE reservation_id = ? AND payment_status = 'paid'", [r.reservation_id]);
        notify(r.user_id, r.reservation_id,
            `Reservation #${r.reservation_id} cancelled${refund.affectedRows ? " and your payment was refunded" : ""}.`, "cancel");
        res.json({ message: "Reservation cancelled", refunded: refund.affectedRows > 0 });
    } catch (e) { fail(res, e); }
});

// CHECK OUT — records the exit, frees the slot, and fines any overstay
router.put("/:id/checkout", async (req, res) => {
    try {
        const r = await loadOwned(req, res); if (!r) return;
        if (r.status !== "active")
            return res.status(409).json({ message: `A ${r.status} reservation can't be checked out` });

        await q("UPDATE Reservations SET actual_exit = NOW(), status = 'completed' WHERE reservation_id = ?", [r.reservation_id]);
        await q("UPDATE ParkingSlots SET status = 'available' WHERE slot_id = ? AND status = 'occupied'", [r.slot_id]);

        const t = await q("SELECT CEIL(TIMESTAMPDIFF(SECOND, end_time, actual_exit) / 60) AS over FROM Reservations WHERE reservation_id = ?", [r.reservation_id]);
        const overstay = Math.max(0, Number(t[0]?.over) || 0);
        const fine = +(overstay * 0.5).toFixed(2);

        if (overstay > 0) {
            await q("INSERT INTO Violations (reservation_id, user_id, overstay_minutes, fine_amount, violation_status) VALUES (?, ?, ?, ?, 'unpaid')",
                [r.reservation_id, r.user_id, overstay, fine]);
            notify(r.user_id, r.reservation_id, `You overstayed ${overstay} min on reservation #${r.reservation_id}. Fine: $${fine.toFixed(2)}.`, "violation");
        } else {
            notify(r.user_id, r.reservation_id, `Checked out of reservation #${r.reservation_id}. Thanks!`, "checkout");
        }
        res.json({ message: "Checked out", overstay_minutes: overstay, fine });
    } catch (e) { fail(res, e); }
});

module.exports = router;
