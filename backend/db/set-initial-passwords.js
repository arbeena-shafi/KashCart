//backend/db/set-initial-password.js
const bcrypt = require('bcryptjs');
const db = require('./index');

async function setPwd(id, raw) {
  const hash = await bcrypt.hash(raw, 10);
  db.prepare(`UPDATE users SET password_hash=? , updatedAt=? WHERE id=?`)
    .run(hash, new Date().toISOString(), String(id));
  console.log(`✅ Set password for user ${id}`);
}

(async () => {
  await setPwd('2', 'Seller@123'); // seller
  await setPwd('6', 'Buyer@123');  // buyer
})();
