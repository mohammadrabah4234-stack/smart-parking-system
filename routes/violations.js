const express = require("express");
const router = express.Router();
const db = require("../db");
const { requireAuth } = require("../auth");
const { q, notify } = require("../notify");

router.use(requireAuth);

const FINE_PER_MINUTE = 0.5;

// CHECK OVERSTAY — frontend sends exit_time, older clients sent actual_exit
router.post("/check", (req, res) => {
    const { reservation_id } = req.body;
    const exit = req.body.exit_time || req.body.actual_exit;

    if (!reservation_id || !exit) {
        return res.status(400).json({ message: "reservation_id and exit_time are required" });
    }
    const exitTime = new Date(exit);
    if (isNaN(exitTime)) return res.status(400).json({ message: "exit_time is not a valid date" });

    db.query("SELECT * FROM Reservations WHERE reservation_id = ?", [reservation_id], (err, result) => {
        if (err) { console.log(err); return res.status(500).json({ message: "Database error" }); }
        if (result.length === 0) return res.status(404).json({ message: "Reservation not found" });

        const reservation = result[0];
        if (req.user.role !== "admin" && reservation.user_id !== req.user.user_id) {
            return res.status(403).json({ message: "This is not your reservation" });
        }

        const endTime = new Date(reservation.end_time);
        const overstayMinutes = exitTime > endTime ? Math.ceil((exitTime - endTime) / 60000) : 0;
        const fine = +(overstayMinutes * FINE_PER_MINUTE).toFixed(2);

        // No overstay -> nothing to record
        if (overstayMinutes === 0) {
            return res.status(200).json({ message: "No violation", overstay_minutes: 0, fine: 0, fine_amount: 0 });
        }

        db.query("SELECT * FROM Violations WHERE reservation_id = ? LIMIT 1", [reservation_id], (xErr, existing) => {
          if (xErr) { console.log(xErr); return res.status(500).json({ message: "Database error" }); }
          // Don't fine the same reservation twice (checkout may have recorded it already)
          if (existing.length > 0) {
            const e = existing[0];
            return res.status(200).json({
                message: "Violation already recorded",
                overstay_minutes: e.overstay_minutes,
                fine: Number(e.fine_amount),
                fine_amount: Number(e.fine_amount),
                violation_id: e.violation_id
            });
          }
        db.query(
            "INSERT INTO Violations (reservation_id, user_id, overstay_minutes, fine_amount, violation_status) VALUES (?, ?, ?, ?, 'unpaid')",
            [reservation_id, reservation.user_id, overstayMinutes, fine],
            (iErr, iRes) => {
                if (iErr) { console.log(iErr); return res.status(500).json({ message: "Violation insert error" }); }
                res.status(201).json({
                    message: "Violation recorded",
                    overstay_minutes: overstayMinutes,
                    fine,
                    fine_amount: fine,
                    violation_id: iRes.insertId
                });
            }
        );
        });
    });
});

// MY FINES
router.get("/mine", async (req, res) => {
    try {
        res.json(await q("SELECT * FROM Violations WHERE user_id = ? ORDER BY violation_id DESC", [req.user.user_id]));
    } catch (e) { console.log(e); res.status(500).json({ message: "Database error" }); }
});

// PAY A FINE
router.post("/:id/pay", async (req, res) => {
    const { payment_method } = req.body;
    if (!payment_method) return res.status(400).json({ message: "payment_method is required" });
    try {
        const found = await q("SELECT * FROM Violations WHERE violation_id = ?", [req.params.id]);
        if (found.length === 0) return res.status(404).json({ message: "Violation not found" });
        const v = found[0];
        if (req.user.role !== "admin" && v.user_id !== req.user.user_id)
            return res.status(403).json({ message: "This is not your fine" });
        if (v.violation_status === "paid") return res.status(409).json({ message: "This fine is already paid" });

        const ins = await q(
            "INSERT INTO Payments (violation_id, amount, payment_method, payment_status, paid_at) VALUES (?, ?, ?, 'paid', NOW())",
            [v.violation_id, v.fine_amount, payment_method]);
        await q("UPDATE Violations SET violation_status = 'paid', payment_id = ? WHERE violation_id = ?", [ins.insertId, v.violation_id]);
        notify(v.user_id, v.reservation_id, `Fine of $${Number(v.fine_amount).toFixed(2)} paid. Thank you.`, "payment");
        res.status(201).json({ message: "Fine paid", payment_id: ins.insertId, amount: Number(v.fine_amount) });
    } catch (e) { console.log(e); res.status(500).json({ message: "Database error" }); }
});

module.exports = router;
