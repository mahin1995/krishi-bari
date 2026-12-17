-- First admin account. Runs once (tracked in schema_migrations).
-- DO NOTHING: never overwrites an admin that already exists.
INSERT INTO admin_users (email, username, password_hash)
VALUES (
  'admin@krishibari.local',
  'admin@krishibari.local',
  'scrypt$16384$8$1$Mx9Mt1uSgONUfYUQ2g49KA==$Ozp7nE7f0yHFligZ6PfDMjHy7KN3jX/hHlQFCOu6cJsR2pet3ORtLFFwtNrBvfZ5BGA5NAne0cDUI2DXhUR9Bg=='
)
ON CONFLICT (email) DO NOTHING;
