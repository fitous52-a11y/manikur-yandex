CREATE TABLE services (
  id Utf8 NOT NULL,
  name Utf8 NOT NULL,
  duration_min Uint32 NOT NULL,
  price Uint32 NOT NULL,
  active Bool NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE appointments (
  id Utf8 NOT NULL,
  date Utf8 NOT NULL,
  time Utf8 NOT NULL,
  duration_min Uint32 NOT NULL,
  service_id Utf8 NOT NULL,
  service_name Utf8 NOT NULL,
  client_name Utf8 NOT NULL,
  client_phone Utf8 NOT NULL,
  phone_normalized Utf8 NOT NULL,
  note Utf8 NOT NULL,
  status Utf8 NOT NULL,
  blocked Bool NOT NULL,
  created_at Uint64 NOT NULL,
  PRIMARY KEY (id), INDEX idx_date GLOBAL SYNC ON (date), INDEX idx_phone GLOBAL SYNC ON (phone_normalized)
);
CREATE TABLE settings (
  id Utf8 NOT NULL,
  master_name Utf8 NOT NULL,
  master_title Utf8 NOT NULL,
  pin_hash Utf8 NOT NULL,
  work_start Utf8 NOT NULL,
  work_end Utf8 NOT NULL,
  slot_step_min Uint32 NOT NULL,
  work_days Utf8 NOT NULL,
  booking_days_ahead Uint32 NOT NULL,
  PRIMARY KEY (id)
);
