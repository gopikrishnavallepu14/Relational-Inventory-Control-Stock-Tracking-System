const mysql = require('mysql2');

const conn = mysql.createConnection({
    host: 'localhost',
    user: 'inventory_user',
    password: '1234',
    database: 'inventory_db'
});

conn.connect(err => {
    if (err) {
        console.log('DB Error:', err.message);
    } else {
        console.log('DB Connected');
        conn.query('SELECT * FROM users', (e, r) => {
            if (e) {
                console.log('Query Error:', e.message);
            } else {
                console.log('Users:', r);
            }
            conn.end();
        });
    }
});