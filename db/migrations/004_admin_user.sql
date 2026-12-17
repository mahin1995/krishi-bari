-- Owner login: username "admin". Runs once (tracked in schema_migrations).
-- The starting password is weak on purpose (requested); change it on "আমার অ্যাকাউন্ট" right after the first login.
-- Later deploys never touch this account again, so a changed password stays changed.
INSERT INTO admin_users (username, name, role, active, password_hash)
VALUES ('admin', 'Admin', 'OWNER', TRUE,
        'scrypt$16384$8$1$Zfb23l++2Y8/JqRKM3XKbA==$B/QBmo7OyWaGHAklxnm9+IcT8VKg+tLYKiP2I1xChZrl+L5ePHsVwdwNbeGvcq9g9xFZBLeB+tmC3PE5qFDrog==')
ON CONFLICT (username) DO UPDATE
  SET password_hash = EXCLUDED.password_hash, role = 'OWNER', active = TRUE;
