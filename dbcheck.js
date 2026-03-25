const db = require('./db');

db.query('SELECT 1 AS ok', (err, rows) => {
  if (err) {
    console.error('DB check error:', err.message);
    process.exit(1);
  }
  console.log('DB check success:', rows);
  db.end();
  process.exit(0);
});