const mysql = require('mysql2');

const connection = mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'Gopi@888',
    database: process.env.DB_NAME || 'inventory_db'
});

connection.connect((err) => {
    if (err) {
        console.error(
            `Database connection failed (${connection.config.user}@${connection.config.host}:${connection.config.port}/${connection.config.database}):`,
            err.message
        );
        return;
    }
    console.log('Connected to MySQL Database');
});

module.exports = connection;
