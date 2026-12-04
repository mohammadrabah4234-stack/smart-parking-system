require("dotenv").config();

const path = require("path");
const express = require("express");
const cors = require("cors");
const db = require("./db");

const adminRoute = require("./routes/admin_route");
const userRoutes = require("./routes/users");
const vehicleRoutes = require("./routes/vehicles");
const parkingLotsRoutes = require("./routes/parkingLots");
const parkingSlotsRoutes = require("./routes/parkingSlots");
const reservationRoutes = require("./routes/reservations");
const paymentRoutes = require("./routes/payments");
const violationRoutes = require("./routes/violations");
const reviewRoutes = require("./routes/reviews");
const notificationRoutes = require("./routes/notifications");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// API
app.use("/admin", adminRoute);
app.use("/users", userRoutes);
app.use("/vehicles", vehicleRoutes);
app.use("/lots", parkingLotsRoutes);
app.use("/slots", parkingSlotsRoutes);
app.use("/reservations", reservationRoutes);
app.use("/payments", paymentRoutes);
app.use("/violations", violationRoutes);
app.use("/reviews", reviewRoutes);
app.use("/notifications", notificationRoutes);

app.get("/test-db", (req, res) => {
    db.query("SELECT 1 + 1 AS result", (err, results) => {
        if (err) return res.status(500).json({ message: "Database connection failed", error: err.message });
        res.json({ message: "Database connection successful!", data: results });
    });
});

// Frontend (only the frontend/ folder is public — never the project root)
app.use(express.static(path.join(__dirname, "frontend")));

// Unknown routes
app.use((req, res) => {
    res.status(404).json({ message: `Endpoint Not Found: ${req.method} ${req.originalUrl}` });
});

app.listen(PORT, () => {
    console.log(`🚀 Open http://localhost:${PORT}`);
});
