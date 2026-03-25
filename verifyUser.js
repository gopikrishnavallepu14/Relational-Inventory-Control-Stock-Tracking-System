const db = require('./db');

db.query('SELECT username,password FROM users WHERE username = ?', ['admin'], (err, rows) => {
  if (err) {
    console.error('DB error:', err.message);
    process.exit(1);
  }
  console.log('admin row:', rows);
  db.end();
});