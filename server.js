const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const session = require('express-session');
const db = require('./db');
const bcrypt = require('bcrypt');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'change-this-session-secret';
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || `http://localhost:${PORT}`;

app.use(cors({
    origin: CLIENT_ORIGIN,
    credentials: true
}));

app.use(bodyParser.json());
app.use(express.urlencoded({ extended: true }));

app.set('trust proxy', 1);
app.use(session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        maxAge: 1000 * 60 * 60 * 2
    }
}));

app.use(express.static('public'));

function auth(req, res, next) {
    if (req.session.user) return next();
    return res.status(401).json({ message: 'Unauthorized' });
}

function toPositiveInt(value) {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed <= 0) return null;
    return parsed;
}

function toNumber(value) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return null;
    return parsed;
}

app.post('/login', (req, res) => {
    console.log('LOGIN request body:', req.body);
    const { username, password } = req.body || {};

    if (!username || !password) {
        console.warn('LOGIN missing creds', req.body);
        return res.status(400).json({ success: false, message: 'Username and password are required' });
    }

    db.query('SELECT * FROM users WHERE username=?', [username], async (err, result) => {
        if (err) {
            console.error('Login DB error:', err);
            return res.status(500).json({ success: false, message: 'Database error' });
        }

        if (!result || result.length === 0) {
            console.warn('Login fail: user not found', username);
            if (username === 'admin') {
                const defaultHash = '$2b$10$3DD48UTuaKICezXJS3F9/epF0CdR54WeiAGtVt4d.68E/dacnNCpi';
                db.query('INSERT IGNORE INTO users (username, password) VALUES (?, ?)', ['admin', defaultHash], (insErr) => {
                    if (insErr) console.error('Failed to seed admin', insErr);
                    return res.json({ success: false, message: 'User not found; initial admin seeded' });
                });
                return;
            }
            return res.json({ success: false, message: 'User not found' });
        }

        const user = result[0];

        try {
            const bcryptMatch = await bcrypt.compare(password, user.password).catch(() => false);
            const plainMatch = password === user.password;
            const match = bcryptMatch || plainMatch;

            if (!match) {
                console.warn('Login fail: wrong password', { username, userPassword: user.password });
                return res.json({ success: false, message: 'Invalid username or password' });
            }

            req.session.user = username;
            return res.json({ success: true });
        } catch (compareError) {
            console.error('Login compare failed:', compareError);
            return res.status(500).json({ success: false, message: 'Authentication failed' });
        }
    });
});

app.get('/logout', (req, res) => {
    req.session.destroy(() => {
        res.redirect('/login.html');
    });
});

app.post('/add-product', auth, (req, res) => {
    const { product_name, category, price, stock_quantity } = req.body;

    const parsedPrice = toNumber(price);
    const parsedStock = toNumber(stock_quantity);

    if (!product_name || parsedPrice === null || parsedStock === null || parsedStock < 0 || parsedPrice < 0) {
        return res.status(400).json({ message: 'Invalid product data' });
    }

    db.query(
        'INSERT INTO products (product_name, category, price, stock_quantity) VALUES (?, ?, ?, ?)',
        [product_name, category || '', parsedPrice, parsedStock],
        (err) => {
            if (err) return res.status(500).json({ message: 'Failed to add product' });
            return res.json({ message: 'Product added successfully' });
        }
    );
});

app.get('/products', auth, (req, res) => {
    db.query('SELECT * FROM products ORDER BY product_id DESC', (err, result) => {
        if (err) return res.status(500).json({ message: 'Failed to fetch products' });
        return res.json(result);
    });
});

app.put('/update-product/:id', auth, (req, res) => {
    const id = toPositiveInt(req.params.id);
    const { product_name, category, price, stock_quantity } = req.body;

    const parsedPrice = toNumber(price);
    const parsedStock = toNumber(stock_quantity);

    if (!id || !product_name || parsedPrice === null || parsedStock === null || parsedPrice < 0 || parsedStock < 0) {
        return res.status(400).json({ message: 'Invalid product data' });
    }

    db.query(
        'UPDATE products SET product_name=?, category=?, price=?, stock_quantity=? WHERE product_id=?',
        [product_name, category || '', parsedPrice, parsedStock, id],
        (err) => {
            if (err) return res.status(500).json({ message: 'Failed to update product' });
            return res.json({ message: 'Updated' });
        }
    );
});

app.delete('/delete/:id', auth, (req, res) => {
    const id = toPositiveInt(req.params.id);
    if (!id) return res.status(400).json({ message: 'Invalid product id' });

    db.query('DELETE FROM products WHERE product_id=?', [id], (err) => {
        if (err) return res.status(500).json({ message: 'Failed to delete product' });
        return res.json({ message: 'Deleted successfully' });
    });
});

app.post('/stock-in', auth, (req, res) => {
    const productId = toPositiveInt(req.body.product_id);
    const quantity = toPositiveInt(req.body.quantity);
    const remarks = req.body.remarks || '';

    if (!productId || !quantity) {
        return res.status(400).json({ message: 'Invalid product or quantity' });
    }

    db.beginTransaction((txErr) => {
        if (txErr) return res.status(500).json({ message: 'Transaction error' });

        db.query(
            'UPDATE products SET stock_quantity = stock_quantity + ? WHERE product_id=?',
            [quantity, productId],
            (updateErr, updateResult) => {
                if (updateErr) {
                    return db.rollback(() => res.status(500).json({ message: 'Failed to update stock' }));
                }

                if (!updateResult.affectedRows) {
                    return db.rollback(() => res.status(404).json({ message: 'Product not found' }));
                }

                db.query(
                    "INSERT INTO transactions (product_id, type, quantity, remarks) VALUES (?, 'IN', ?, ?)",
                    [productId, quantity, remarks],
                    (insertErr) => {
                        if (insertErr) {
                            return db.rollback(() => res.status(500).json({ message: 'Failed to create transaction log' }));
                        }

                        db.commit((commitErr) => {
                            if (commitErr) {
                                return db.rollback(() => res.status(500).json({ message: 'Commit failed' }));
                            }
                            return res.json({ message: 'Stock added' });
                        });
                    }
                );
            }
        );
    });
});

app.post('/stock-out', auth, (req, res) => {
    const productId = toPositiveInt(req.body.product_id);
    const quantity = toPositiveInt(req.body.quantity);
    const remarks = req.body.remarks || '';

    if (!productId || !quantity) {
        return res.status(400).json({ message: 'Invalid product or quantity' });
    }

    db.beginTransaction((txErr) => {
        if (txErr) return res.status(500).json({ message: 'Transaction error' });

        db.query(
            'SELECT stock_quantity FROM products WHERE product_id=? FOR UPDATE',
            [productId],
            (selectErr, result) => {
                if (selectErr) {
                    return db.rollback(() => res.status(500).json({ message: 'Failed to read stock' }));
                }

                if (!result || result.length === 0) {
                    return db.rollback(() => res.status(404).json({ message: 'Product not found' }));
                }

                if (result[0].stock_quantity < quantity) {
                    return db.rollback(() => res.status(400).json({ message: 'Not enough stock' }));
                }

                db.query(
                    'UPDATE products SET stock_quantity = stock_quantity - ? WHERE product_id=?',
                    [quantity, productId],
                    (updateErr) => {
                        if (updateErr) {
                            return db.rollback(() => res.status(500).json({ message: 'Failed to update stock' }));
                        }

                        db.query(
                            "INSERT INTO transactions (product_id, type, quantity, remarks) VALUES (?, 'OUT', ?, ?)",
                            [productId, quantity, remarks],
                            (insertErr) => {
                                if (insertErr) {
                                    return db.rollback(() => res.status(500).json({ message: 'Failed to create transaction log' }));
                                }

                                db.commit((commitErr) => {
                                    if (commitErr) {
                                        return db.rollback(() => res.status(500).json({ message: 'Commit failed' }));
                                    }
                                    return res.json({ message: 'Stock removed' });
                                });
                            }
                        );
                    }
                );
            }
        );
    });
});

app.get('/transactions', auth, (req, res) => {
    db.query(
        `
        SELECT t.transaction_id, t.product_id, p.product_name, t.type, t.quantity, t.remarks, t.date
        FROM transactions t
        JOIN products p ON t.product_id = p.product_id
        ORDER BY t.transaction_id DESC
        `,
        (err, result) => {
            if (err) return res.status(500).json({ message: 'Failed to fetch transactions' });
            return res.json(result);
        }
    );
});

app.delete('/transactions/:id', auth, (req, res) => {
    const transactionId = toPositiveInt(req.params.id);
    if (!transactionId) return res.status(400).json({ message: 'Invalid transaction id' });

    db.beginTransaction((txErr) => {
        if (txErr) return res.status(500).json({ message: 'Transaction error' });

        db.query(
            'SELECT transaction_id, product_id, type, quantity FROM transactions WHERE transaction_id=? FOR UPDATE',
            [transactionId],
            (selectTxnErr, txnRows) => {
                if (selectTxnErr) {
                    return db.rollback(() => res.status(500).json({ message: 'Failed to load transaction' }));
                }

                if (!txnRows || txnRows.length === 0) {
                    return db.rollback(() => res.status(404).json({ message: 'Transaction not found' }));
                }

                const txn = txnRows[0];

                db.query(
                    'SELECT stock_quantity FROM products WHERE product_id=? FOR UPDATE',
                    [txn.product_id],
                    (selectProductErr, productRows) => {
                        if (selectProductErr) {
                            return db.rollback(() => res.status(500).json({ message: 'Failed to load product stock' }));
                        }

                        if (!productRows || productRows.length === 0) {
                            return db.rollback(() => res.status(404).json({ message: 'Product for transaction not found' }));
                        }

                        const currentStock = Number(productRows[0].stock_quantity);
                        let nextStock = currentStock;

                        if (txn.type === 'IN') {
                            nextStock = currentStock - Number(txn.quantity);
                            if (nextStock < 0) {
                                return db.rollback(() =>
                                    res.status(400).json({
                                        message: 'Cannot delete this IN transaction because stock would become negative'
                                    })
                                );
                            }
                        } else if (txn.type === 'OUT') {
                            nextStock = currentStock + Number(txn.quantity);
                        }

                        db.query(
                            'UPDATE products SET stock_quantity=? WHERE product_id=?',
                            [nextStock, txn.product_id],
                            (updateErr) => {
                                if (updateErr) {
                                    return db.rollback(() => res.status(500).json({ message: 'Failed to adjust product stock' }));
                                }

                                db.query(
                                    'DELETE FROM transactions WHERE transaction_id=?',
                                    [transactionId],
                                    (deleteErr) => {
                                        if (deleteErr) {
                                            return db.rollback(() => res.status(500).json({ message: 'Failed to delete transaction' }));
                                        }

                                        db.commit((commitErr) => {
                                            if (commitErr) {
                                                return db.rollback(() => res.status(500).json({ message: 'Commit failed' }));
                                            }
                                            return res.json({ message: 'Transaction deleted successfully' });
                                        });
                                    }
                                );
                            }
                        );
                    }
                );
            }
        );
    });
});

app.get('/revenue', auth, (req, res) => {
    db.query(
        `
        SELECT COALESCE(SUM(t.quantity * p.price), 0) AS revenue
        FROM transactions t
        JOIN products p ON t.product_id = p.product_id
        WHERE t.type = 'OUT'
        `,
        (err, result) => {
            if (err) return res.status(500).json({ message: 'Failed to calculate revenue' });
            return res.json({ revenue: Number(result[0].revenue || 0) });
        }
    );
});

app.get('/export', auth, (req, res) => {
    db.query('SELECT * FROM products ORDER BY product_id ASC', (err, result) => {
        if (err) return res.status(500).json({ message: 'Failed to export products' });

        let csv = 'ID,Name,Category,Price,Stock\n';
        result.forEach((p) => {
            csv += `${p.product_id},${p.product_name},${p.category},${p.price},${p.stock_quantity}\n`;
        });

        res.header('Content-Type', 'text/csv');
        res.attachment('inventory_report.csv');
        return res.send(csv);
    });
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
