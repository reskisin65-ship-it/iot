ALTER TABLE devices
  ADD COLUMN template VARCHAR(20) NOT NULL DEFAULT 'generic'
  CHECK (template IN ('generic', 'smart_room'));
