# 🅿️ Smart Parking System

A full-stack database-driven web application built for the **COMP344 Database Management Systems** course at **Beirut Arab University**.

## 👥 Team
| Name 
|---
| Mahmoud Soudah 
| Mohammad Rabah

## 📋 About
The Smart Parking System allows users to browse parking lots, reserve slots, make payments, and track violations — all through a modern web dashboard. Admins manage lots, slots, users, and view occupancy reports.

## 🛠️ Tech Stack
- **Database:** MySQL 8.0
- **Backend:** Node.js + Express.js
- **Frontend:** HTML / CSS / JavaScript
- **Tools:** XAMPP, phpMyAdmin, VS Code, Thunder Client

## 🗄️ Database
10 fully normalized tables (3NF):
`Users` • `Vehicles` • `ParkingLots` • `ParkingSlots` • `Reservations` • `Payments` • `Reviews` • `Notifications` • `Violations` • `Discounts`

## 🚀 How to Run

1. **Install dependencies:** `npm install`
2. **Database:** start MySQL (XAMPP), open phpMyAdmin and import `SmartParkingSystem.sql` (it creates the database and sample data).
3. **Environment:** copy `.env.example` to `.env` and set `DB_PASSWORD` if your MySQL root has one.
4. **Start:** `npm start`
5. **Open:** http://localhost:3000

### Sample logins
| Role  | Email            | Password |
|-------|------------------|----------|
| Admin | ADMIN@test.com   | 123      |
| User  | user@test.com    | 123456   |

(Seed passwords are plain text in the SQL file; they are converted to hashes on first login.)

## ✨ Features
- 🔐 Secure login and registration
- 🚗 Multi-vehicle management
- 🅿️ Real-time slot availability
- 📅 Online slot reservation
- 💳 Automatic payment calculation
- 🏷️ 10% discount for 3+ vehicle owners
- ⚠️ Overstay violation detection
- 👤 User dashboard
- 🔧 Admin control panel

## 📁 Project Structure
```
smart-parking-system/
├── frontend/          index.html, style.css, app.js (served by the backend)
├── routes/            users, vehicles, parkingLots, parkingSlots,
│                      reservations, payments, violations, admin_route
├── auth.js            password hashing (scrypt) + login sessions
├── db.js              MySQL connection pool
├── server.js
├── SmartParkingSystem.sql
├── .env.example
└── package.json
```

## 🧭 What users and admins can do
**User:** register/login, add and remove vehicles, browse lots and slots, book a slot, see **My Reservations** (pay, check out, cancel), pay fines, view payment history, review lots they booked, read notifications, change password.
**Admin:** add lots (slots are created automatically), edit lots, add/delete slots and change slot status, view all users and all reservations (and cancel them), reports, discount eligibility.

Checking out frees the slot and records an overstay fine ($0.50/min). Cancelling frees the slot and refunds a paid reservation.

## 🔒 Security notes
- Passwords are hashed with scrypt; login returns a session token (kept in memory, so restarting the server logs everyone out).
- `/admin/*` requires an admin token; users can only see/book/pay for their own data.
- The 10% multi-vehicle discount is calculated on the server and stored in `Payments`.
- The multi-vehicle discount is read from the `Discounts` table (code `MULTI10`); set `is_active = 0` there to switch it off.
