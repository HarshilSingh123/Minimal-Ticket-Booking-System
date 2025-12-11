// index.js - corrected version
import express from 'express';
import bodyParser from 'body-parser';
import { pool } from './db.js';
import cron from 'node-cron';
import dotenv from 'dotenv';
dotenv.config();

const app = express();
app.use(bodyParser.json());

// Health
app.get('/health', (req, res) => res.json({ ok: true }));

// Admin: create show
app.post('/admin/shows', async (req, res) => {
  const { name, start_time, total_seats } = req.body;
  if (!name || !start_time || !total_seats) return res.status(400).json({ error: 'Missing fields' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const showRes = await client.query(
      'INSERT INTO shows (name, start_time, total_seats) VALUES ($1, $2, $3) RETURNING id',
      [name, start_time, total_seats]
    );
    const showId = showRes.rows[0].id;

    // seed seats in a simple parameterized loop to avoid huge single SQL with interpolation issues
    for (let i = 1; i <= total_seats; i++) {
      await client.query('INSERT INTO seats (show_id, seat_number) VALUES ($1, $2)', [showId, i]);
    }

    await client.query('COMMIT');
    res.status(201).json({ id: showId });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// Get shows (with available seats count)
app.get('/shows', async (req, res) => {
  try {
    const shows = await pool.query(
      `SELECT s.id, s.name, s.start_time, s.total_seats,
        (s.total_seats - COALESCE(b.booked,0)) AS available_seats
      FROM shows s
      LEFT JOIN (
        SELECT show_id, count(*) as booked FROM bookings WHERE status = 'CONFIRMED' GROUP BY show_id
      ) b ON b.show_id = s.id
      ORDER BY s.id`
    );
    res.json(shows.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Get seats for a show
app.get('/shows/:id/seats', async (req, res) => {
  const showId = parseInt(req.params.id, 10);
  try {
    const seats = await pool.query(
      `SELECT se.seat_number,
        CASE
          WHEN b.status = 'CONFIRMED' THEN 'BOOKED'
          WHEN b.status = 'PENDING' THEN 'PENDING'
          ELSE 'AVAILABLE'
        END as status
      FROM seats se
      LEFT JOIN bookings b ON b.show_id = se.show_id AND b.seat_number = se.seat_number
      WHERE se.show_id = $1
      ORDER BY se.seat_number`,
      [showId]
    );
    res.json(seats.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Book seats (concurrency-safe)
app.post('/shows/:id/book', async (req, res) => {
  const showId = parseInt(req.params.id, 10);
  const { user_id, seats } = req.body;
  if (!Array.isArray(seats) || seats.length === 0) return res.status(400).json({ error: 'No seats provided' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock relevant seat rows to avoid race conditions.
    // Build parameter placeholders for IN clause: ($2,$3,..)
    const seatPlaceholders = seats.map((_, i) => `$${i + 2}`).join(','); // $2, $3 ...
    const params = [showId, ...seats];
    const lockSql = `SELECT seat_number FROM seats WHERE show_id = $1 AND seat_number IN (${seatPlaceholders}) FOR UPDATE`;
    await client.query(lockSql, params);

    // Check if any seat is already CONFIRMED
    const conflictRes = await client.query(
      `SELECT seat_number FROM bookings WHERE show_id = $1 AND seat_number = ANY($2) AND status = 'CONFIRMED'`,
      [showId, seats]
    );
    if (conflictRes.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Some seats already booked', seats: conflictRes.rows.map(r => r.seat_number) });
    }

    // Insert bookings as CONFIRMED
    for (const seat of seats) {
      await client.query(
        `INSERT INTO bookings (show_id, seat_number, user_id, status) VALUES ($1, $2, $3, 'CONFIRMED')`,
        [showId, seat, user_id || 'anonymous']
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ status: 'CONFIRMED', seats });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('booking error', err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// Background job to expire old PENDING bookings
cron.schedule('*/1 * * * *', async () => {
  try {
    const sql = "UPDATE bookings SET status = 'FAILED', updated_at = now() WHERE status = 'PENDING' AND created_at < (now() - interval '2 minutes')";
    await pool.query(sql);
  } catch (err) {
    console.error('cron error', err);
  }
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, '0.0.0.0', () => console.log(`Server listening on ${PORT}`));

