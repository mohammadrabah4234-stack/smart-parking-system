const mysql = require("mysql2");
require("dotenv").config();

// A pool (instead of a single connection) reconnects automatically,
// so the server doesn't die after MySQL closes an idle connection.
const pool = mysql.createPool({
    host: process.env.DB_HOST || "localhost",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "SmartParkingSystem",
    port: process.env.DB_PORT || 3306,
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true   // return DATETIME as plain strings (no timezone shifts)
});

pool.getConnection((err, conn) => {
    if (err) {
        console.log("❌ Database connection failed:", err.message);
    } else {
        console.log("✅ Connected to MySQL Database");
        conn.release();
    }
});

module.exports = pool;
