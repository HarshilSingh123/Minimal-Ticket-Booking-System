# Modex — Minimal Ticket Booking (Submission)

## How to run (Windows)

1. Install PostgreSQL and create database `tickets`.
2. Run migration:
   psql -h localhost -U postgres -d tickets -f backend/migrations/001_create_tables.sql
3. Configure backend:
   cd backend
   copy .env.example .env
   # Edit .env if your DB credentials differ
4. Install and start backend:
   & "C:\Program Files\nodejs\npm.cmd" install
   & "C:\Program Files\nodejs\node.exe" index.js
5. Open frontend:
   Open frontend/index.html in browser. Set API Base = http://localhost:4000

## APIs
- GET /health
- POST /admin/shows {name, start_time, total_seats}
- GET /shows
- GET /shows/:id/seats
- POST /shows/:id/book { user_id, seats: [n,...] }

## Concurrency control
Bookings use Postgres transactions and `SELECT ... FOR UPDATE` on seats before inserting confirmed bookings. This prevents double-booking under concurrent requests.

## Notes
- Use PowerShell for the provided concurrency test script.
- `.env.example` included. Do not commit actual secrets.