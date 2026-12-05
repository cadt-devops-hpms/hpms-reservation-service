CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE room_allocations
  ADD CONSTRAINT room_allocations_no_overlap
  EXCLUDE USING gist (room_id WITH =, stay_period WITH &&)
  WHERE (status = 'ACTIVE');
