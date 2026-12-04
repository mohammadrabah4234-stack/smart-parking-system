const express = require("express");
const router = express.Router();
const { requireAuth } = require("../auth");
const { q, notify } = require("../notify");

router.use(requireAuth);

const DISCOUNT_MIN_VEHICLES = 3;
const DISCOUNT_CODE = "MULTI10";   // row in the Discounts table (admins can switch it off there)

// PAY FOR A RESERVATION — discount is calculated here on the server
router.post("/pay", async (req, res) => {
    const { reservation_id, payment_method } = req.body;
    if (!reservation_id || !payment_method)
        return res.status(400).json({ message: "reservation_id and payment_method are required" });

    try {
        const found = await q(`
            SELECT r.*, l.hourly_rate
            FROM Reservations r
            JOIN ParkingSlots s ON r.slot_id = s.slot_id
            JOIN ParkingLots l  ON s.lot_id  = l.lot_id
            WHERE r.reservation_id = ?`, [reservation_id]);
        if (found.length === 0) return res.status(404).json({ message: "Reservation not found" });

        const r = found[0];
        if (req.user.role !== "admin" && r.user_id !== req.user.user_id)
            return res.status(403).json({ message: "This is not your reservation" });
        if (r.status === "cancelled")
            return res.status(409).json({ message: "This reservation was cancelled" });

        const dup = await q("SELECT payment_id FROM Payments WHERE reservation_id = ? AND payment_status = 'paid'", [reservation_id]);
        if (dup.length > 0) return res.status(409).json({ message: "This reservation is already paid" });

        const cnt = await q("SELECT COUNT(*) AS n FROM Vehicles WHERE user_id = ? AND is_active = TRUE", [r.user_id]);
        const disc = await q(`
            SELECT discount_id, discount_percent FROM Discounts
            WHERE code = ? AND is_active = TRUE
              AND (valid_from  IS NULL OR valid_from  <= NOW())
              AND (valid_until IS NULL OR valid_until >= NOW())
            LIMIT 1`, [DISCOUNT_CODE]);

        const hours = Math.max(1, Math.ceil((new Date(r.end_time) - new Date(r.start_time)) / 3600000));
        const original = hours * parseFloat(r.hourly_rate);
        const eligible = cnt[0].n >= DISCOUNT_MIN_VEHICLES && disc.length > 0;
        const discount = eligible ? +(original * disc[0].discount_percent / 100).toFixed(2) : 0;
        const amount = +(original - discount).toFixed(2);

        const ins = await q(
            "INSERT INTO Payments (reservation_id, amount, payment_method, payment_status, paid_at) VALUES (?, ?, ?, 'paid', NOW())",
            [reservation_id, amount, payment_method]);
        if (eligible)
            await q("INSERT INTO ReservationDiscounts (reservation_id, discount_id) VALUES (?, ?)", [reservation_id, disc[0].discount_id]).catch(() => {});

        notify(r.user_id, r.reservation_id, `Payment of $${amount.toFixed(2)} received for reservation #${r.reservation_id}.`, "payment");
        res.status(201).json({
            message: "Payment successful",
            payment_id: ins.insertId,
            hours,
            original_amount: +original.toFixed(2),
            discount,
            amount
        });
    } catch (e) { console.log(e); res.status(500).json({ message: "Payment error" }); }
});

// MY PAYMENT HISTORY (reservations and fines)
router.get("/mine", async (req, res) => {
    try {
        const rows = await q(`
            SELECT p.payment_id, p.reservation_id, p.violation_id, p.amount,
                   p.payment_method, p.payment_status, p.paid_at
            FROM Payments p
            LEFT JOIN Reservations r ON p.reservation_id = r.reservation_id
            LEFT JOIN Violations   v ON p.violation_id   = v.violation_id
            WHERE r.user_id = ? OR v.user_id = ?
            ORDER BY p.payment_id DESC`, [req.user.user_id, req.user.user_id]);
        res.json(rows);
    } catch (e) { console.log(e); res.status(500).json({ message: "Database error" }); }
});

module.exports = router;
