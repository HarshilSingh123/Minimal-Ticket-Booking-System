-- Create shows table
CREATE TABLE IF NOT EXISTS shows (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  start_time TIMESTAMP NOT NULL,
  total_seats INT NOT NULL,
  created_at TIMESTAMP DEFAULT now()
);

-- Create seats table
CREATE TABLE IF NOT EXISTS seats (
  id SERIAL PRIMARY KEY,
  show_id INT NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  seat_number INT NOT NULL,
  created_at TIMESTAMP DEFAULT now(),
  UNIQUE (show_id, seat_number)
);

-- Drop type first if it exists (safe for all versions)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'booking_status') THEN
    -- do nothing, type exists
  ELSE
    CREATE TYPE booking_status AS ENUM ('PENDING','CONFIRMED','FAILED');
  END IF;
END
$$;

-- Create bookings table
CREATE TABLE IF NOT EXISTS bookings (
  id SERIAL PRIMARY KEY,
  show_id INT NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
  seat_number INT NOT NULL,
  user_id TEXT,
  status booking_status DEFAULT 'PENDING',
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now()
);

-- Unique index to prevent double-booking
CREATE UNIQUE INDEX IF NOT EXISTS idx_booking_show_seat ON bookings(show_id, seat_number);
