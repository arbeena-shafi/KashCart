//backend/services/userStore.js
const db = require('../db');

exports.findById = (id) =>
  db.prepare(`SELECT * FROM users WHERE id=?`).get(String(id));

exports.findByEmail = (email) =>
  db.prepare(`SELECT * FROM users WHERE lower(email)=lower(?)`).get(String(email));
