// backend/db/seed-users-from-json.js
const fs = require('fs');
const path = require('path');
const db = require('./index');

const usersPath = path.join(__dirname, '..', 'data', 'users.json');
const raw = fs.readFileSync(usersPath, 'utf8');
const users = JSON.parse(raw);

// upsert (insert or update if id already exists)
const stmt = db.prepare(`
  INSERT INTO users (id, username, email, role, phone, address, avatarUrl, createdAt, updatedAt)
  VALUES (@id, @username, @email, @role, @phone, @address, @avatarUrl, @createdAt, @updatedAt)
  ON CONFLICT(id) DO UPDATE SET
    username=excluded.username,
    email=excluded.email,
    role=excluded.role,
    phone=excluded.phone,
    address=excluded.address,
    avatarUrl=excluded.avatarUrl,
    createdAt=excluded.createdAt,
    updatedAt=excluded.updatedAt
`);

const tx = db.transaction((rows) => {
  rows.forEach(u => stmt.run(u));
});

tx(users);
console.log('✅ Seeded users into SQLite from backend/data/users.json');
