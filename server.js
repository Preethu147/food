
// ============================================
// TRAVELBITE - COMPLETE BACKEND SERVER
// ============================================

const express = require("express");
const sqlite3 = require("sqlite3").verbose();
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");

const app = express();
const PORT = 3002;

// ============================================
// MIDDLEWARE
// ============================================

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ============================================
// FOLDERS
// ============================================

const databaseFolder = path.join(__dirname, "database");
const uploadFolder = path.join(__dirname, "uploads");
const publicFolder = path.join(__dirname, "public");

[databaseFolder, uploadFolder].forEach(folder => {
    if (!fs.existsSync(folder)) {
        fs.mkdirSync(folder, { recursive: true });
    }
});

// ============================================
// DATABASE
// ============================================

const db = new sqlite3.Database(
    path.join(databaseFolder, "travelbite.db"),
    err => {
        if (err) {
            console.error("Database error:", err.message);
        } else {
            console.log("SQLite database connected!");
        }
    }
);

db.run("PRAGMA foreign_keys = ON");

// ============================================
// IMAGE UPLOAD
// ============================================

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadFolder);
    },

    filename: (req, file, cb) => {
        const extension = path.extname(file.originalname).toLowerCase();

        const filename =
            Date.now() + "-" +
            crypto.randomBytes(6).toString("hex") +
            extension;

        cb(null, filename);
    }
});

const upload = multer({
    storage,
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowed = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (allowed.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error("Only JPG, PNG and WEBP images are allowed."));
        }
    }
});

app.use("/uploads", express.static(uploadFolder));
app.use(express.static(publicFolder));

// ============================================
// DATABASE TABLES
// ============================================

const createTables = `

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT,
    password TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('owner', 'customer')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS restaurants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT,
    state TEXT,
    pincode TEXT,
    latitude REAL,
    longitude REAL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(owner_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS foods (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    restaurant_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    price REAL NOT NULL,
    image_url TEXT,
    stock INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(restaurant_id) REFERENCES restaurants(id)
);

CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    restaurant_id INTEGER NOT NULL,
    food_id INTEGER NOT NULL,
    food_name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    total REAL NOT NULL,
    status TEXT DEFAULT 'Pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(customer_id) REFERENCES users(id),
    FOREIGN KEY(restaurant_id) REFERENCES restaurants(id),
    FOREIGN KEY(food_id) REFERENCES foods(id)
);

`;

// ============================================
// PASSWORD FUNCTIONS
// ============================================

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");

    const hash = crypto.scryptSync(
        password,
        salt,
        64
    ).toString("hex");

    return salt + ":" + hash;
}

function verifyPassword(password, storedPassword) {
    try {
        const [salt, originalHash] = storedPassword.split(":");

        const hash = crypto.scryptSync(
            password,
            salt,
            64
        );

        const originalBuffer = Buffer.from(originalHash, "hex");

        return originalBuffer.length === hash.length &&
            crypto.timingSafeEqual(originalBuffer, hash);

    } catch {
        return false;
    }
}

// ============================================
// DISTANCE FUNCTION
// ============================================

function calculateDistance(lat1, lon1, lat2, lon2) {
    const toRadians = value => value * Math.PI / 180;

    const earthRadius = 6371;

    const dLat = toRadians(lat2 - lat1);
    const dLon = toRadians(lon2 - lon1);

    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRadians(lat1)) *
        Math.cos(toRadians(lat2)) *
        Math.sin(dLon / 2) ** 2;

    return earthRadius * 2 * Math.atan2(
        Math.sqrt(a),
        Math.sqrt(1 - a)
    );
}

// ============================================
// SERVER STATUS
// ============================================

app.get("/api/status", (req, res) => {
    res.json({
        message: "TravelBite backend is working!",
        database: "Connected",
        imageUpload: "Enabled",
        orderPin: "Enabled"
    });
});

// ============================================
// REGISTER
// ============================================

app.post("/api/register", (req, res) => {
    const { name, email, phone, password, role } = req.body;

    if (!name || !email || !password || !role) {
        return res.status(400).json({
            message: "Please fill all required fields."
        });
    }

    if (!["owner", "customer"].includes(role)) {
        return res.status(400).json({
            message: "Invalid account type."
        });
    }

    if (String(password).length < 6) {
        return res.status(400).json({
            message: "Password must contain at least 6 characters."
        });
    }

    db.run(
        `INSERT INTO users
        (name, email, phone, password, role)
        VALUES (?, ?, ?, ?, ?)`,
        [
            name.trim(),
            email.trim().toLowerCase(),
            phone || "",
            hashPassword(String(password)),
            role
        ],
        function(err) {
            if (err) {
                const duplicate = err.message.includes("UNIQUE");

                return res.status(duplicate ? 409 : 500).json({
                    message: duplicate
                        ? "Email already registered."
                        : "Registration failed."
                });
            }

            res.status(201).json({
                message: "Registration successful!",
                userId: this.lastID
            });
        }
    );
});

// ============================================
// LOGIN
// ============================================

app.post("/api/login", (req, res) => {
    const { email, password, role } = req.body;

    if (!email || !password || !role) {
        return res.status(400).json({
            message: "Email, password and role are required."
        });
    }

    db.get(
        "SELECT * FROM users WHERE email = ? AND role = ?",
        [email.trim().toLowerCase(), role],
        (err, user) => {
            if (err) {
                return res.status(500).json({
                    message: "Login failed."
                });
            }

            if (!user || !verifyPassword(String(password), user.password)) {
                return res.status(401).json({
                    message: "Incorrect email or password."
                });
            }

            res.json({
                message: "Login successful!",
                user: {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    phone: user.phone,
                    role: user.role
                }
            });
        }
    );
});

// ============================================
// ADD RESTAURANT
// ============================================

app.post("/api/restaurant", (req, res) => {
    const {
        owner_id,
        name,
        address,
        city,
        state,
        pincode,
        latitude,
        longitude
    } = req.body;

    if (!owner_id || !name || !address) {
        return res.status(400).json({
            message: "Owner ID, restaurant name and address are required."
        });
    }

    db.get(
        "SELECT id FROM users WHERE id = ? AND role = 'owner'",
        [owner_id],
        (err, owner) => {
            if (err || !owner) {
                return res.status(400).json({
                    message: "Valid owner account not found."
                });
            }

            db.run(
                `INSERT INTO restaurants
                (owner_id, name, address, city, state, pincode, latitude, longitude)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    owner_id,
                    name.trim(),
                    address.trim(),
                    city || "",
                    state || "",
                    pincode || "",
                    latitude === "" || latitude == null ? null : Number(latitude),
                    longitude === "" || longitude == null ? null : Number(longitude)
                ],
                function(insertError) {
                    if (insertError) {
                        return res.status(500).json({
                            message: "Could not add restaurant."
                        });
                    }

                    res.status(201).json({
                        message: "Restaurant added successfully!",
                        restaurantId: this.lastID
                    });
                }
            );
        }
    );
});

// ============================================
// GET ALL RESTAURANTS
// ============================================

app.get("/api/restaurants", (req, res) => {
    db.all(
        `SELECT restaurants.*, users.name AS owner_name
         FROM restaurants
         LEFT JOIN users ON restaurants.owner_id = users.id
         ORDER BY restaurants.id DESC`,
        [],
        (err, restaurants) => {
            if (err) {
                return res.status(500).json({
                    message: "Could not load restaurants."
                });
            }

            res.json(restaurants);
        }
    );
});

// ============================================
// GET OWNER RESTAURANTS
// ============================================

app.get("/api/owner-restaurants/:ownerId", (req, res) => {
    db.all(
        `SELECT * FROM restaurants
         WHERE owner_id = ?
         ORDER BY id DESC`,
        [req.params.ownerId],
        (err, restaurants) => {
            if (err) {
                return res.status(500).json({
                    message: "Could not load owner restaurants."
                });
            }

            res.json(restaurants);
        }
    );
});

// ============================================
// NEARBY RESTAURANTS - 10 KM
// ============================================

app.get("/api/nearby-restaurants", (req, res) => {
    const latitude = Number(req.query.latitude);
    const longitude = Number(req.query.longitude);

    if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 ||
        longitude < -180 || longitude > 180
    ) {
        return res.status(400).json({
            message: "Valid latitude and longitude are required."
        });
    }

    db.all(
        `SELECT * FROM restaurants
         WHERE latitude IS NOT NULL
         AND longitude IS NOT NULL`,
        [],
        (err, restaurants) => {
            if (err) {
                return res.status(500).json({
                    message: "Could not find nearby restaurants."
                });
            }

            const nearby = restaurants
                .map(restaurant => ({
                    ...restaurant,
                    distance: Number(
                        calculateDistance(
                            latitude,
                            longitude,
                            restaurant.latitude,
                            restaurant.longitude
                        ).toFixed(2)
                    )
                }))
                .filter(restaurant => restaurant.distance <= 10)
                .sort((a, b) => a.distance - b.distance);

            res.json(nearby);
        }
    );
});

// ============================================
// ADD FOOD WITH IMAGE UPLOAD
// ============================================

app.post("/api/foods", (req, res) => {
    upload.single("image")(req, res, function(uploadError) {
        if (uploadError) {
            return res.status(400).json({
                message: uploadError.message
            });
        }

        const { restaurant_id, name, price, stock } = req.body || {};

        if (
            !restaurant_id ||
            !name ||
            !Number.isFinite(Number(price)) ||
            Number(price) <= 0
        ) {
            if (req.file) fs.unlink(req.file.path, () => {});

            return res.status(400).json({
                message: "Enter valid restaurant, food name and price."
            });
        }

        const quantity = Number(stock);

        if (!Number.isInteger(quantity) || quantity < 0) {
            if (req.file) fs.unlink(req.file.path, () => {});

            return res.status(400).json({
                message: "Enter valid available plates."
            });
        }

        if (!req.file) {
            return res.status(400).json({
                message: "Image file was not received."
            });
        }

        const imageUrl = "/uploads/" + req.file.filename;

        db.get(
            "SELECT id FROM restaurants WHERE id = ?",
            [restaurant_id],
            (err, restaurant) => {
                if (err || !restaurant) {
                    fs.unlink(req.file.path, () => {});

                    return res.status(404).json({
                        message: "Restaurant not found."
                    });
                }

                db.run(
                    `INSERT INTO foods
                    (restaurant_id, name, description, price, image_url, stock)
                    VALUES (?, ?, ?, ?, ?, ?)`,
                    [
                        restaurant_id,
                        name.trim(),
                        "",
                        Number(price),
                        imageUrl,
                        quantity
                    ],
                    function(insertError) {
                        if (insertError) {
                            fs.unlink(req.file.path, () => {});

                            return res.status(500).json({
                                message: "Could not save food."
                            });
                        }

                        res.status(201).json({
                            message: "Food added successfully!",
                            foodId: this.lastID,
                            image_url: imageUrl
                        });
                    }
                );
            }
        );
    });
});

// ============================================
// GET FOODS
// ============================================

app.get("/api/foods/:restaurantId", (req, res) => {
    db.all(
        `SELECT * FROM foods
         WHERE restaurant_id = ?
         ORDER BY id DESC`,
        [req.params.restaurantId],
        (err, foods) => {
            if (err) {
                return res.status(500).json({
                    message: "Could not load food menu."
                });
            }

            res.json(foods);
        }
    );
});

// ============================================
// UPDATE FOOD
// ============================================

app.put("/api/foods/:id", (req, res) => {
    const { name, description, price, image_url, stock } = req.body;

    const quantity = Number(stock);

    if (
        !name ||
        !Number.isFinite(Number(price)) ||
        Number(price) < 0 ||
        !Number.isInteger(quantity) ||
        quantity < 0
    ) {
        return res.status(400).json({
            message: "Enter valid food details."
        });
    }

    db.run(
        `UPDATE foods
         SET name = ?, description = ?, price = ?, image_url = ?, stock = ?
         WHERE id = ?`,
        [
            name,
            description || "",
            Number(price),
            image_url || "",
            quantity,
            req.params.id
        ],
        function(err) {
            if (err) {
                return res.status(500).json({
                    message: "Could not update food."
                });
            }

            if (!this.changes) {
                return res.status(404).json({
                    message: "Food not found."
                });
            }

            res.json({
                message: "Food updated successfully!"
            });
        }
    );
});

// ============================================
// DELETE FOOD
// ============================================

app.delete("/api/foods/:id", (req, res) => {
    db.get(
        "SELECT image_url FROM foods WHERE id = ?",
        [req.params.id],
        (err, food) => {
            if (err) {
                return res.status(500).json({
                    message: "Could not find food."
                });
            }

            if (!food) {
                return res.status(404).json({
                    message: "Food not found."
                });
            }

            db.run(
                "DELETE FROM foods WHERE id = ?",
                [req.params.id],
                function(deleteError) {
                    if (deleteError) {
                        return res.status(500).json({
                            message: "Could not delete food."
                        });
                    }

                    if (food.image_url) {
                        const filename = path.basename(food.image_url);
                        const imagePath = path.join(uploadFolder, filename);

                        fs.unlink(imagePath, () => {});
                    }

                    res.json({
                        message: "Food deleted successfully!"
                    });
                }
            );
        }
    );
});

// ============================================
// UPDATE FOOD STOCK
// ============================================

app.put("/api/foods/:id/stock", (req, res) => {
    const stock = Number(req.body.stock);

    if (!Number.isInteger(stock) || stock < 0) {
        return res.status(400).json({
            message: "Enter a valid stock quantity."
        });
    }

    db.run(
        "UPDATE foods SET stock = ? WHERE id = ?",
        [stock, req.params.id],
        function(err) {
            if (err) {
                return res.status(500).json({
                    message: "Could not update stock."
                });
            }

            if (!this.changes) {
                return res.status(404).json({
                    message: "Food not found."
                });
            }

            res.json({
                message: "Stock updated successfully!"
            });
        }
    );
});

// ============================================
// GENERATE UNIQUE ORDER PIN
// ============================================

function generateUniqueOrderPin(callback, attempts = 0) {
    if (attempts >= 100) {
        return callback(new Error("Could not generate a unique PIN."));
    }

    const pin = String(crypto.randomInt(1000, 10000));

    db.get(
        "SELECT id FROM orders WHERE order_pin = ?",
        [pin],
        (err, existing) => {
            if (err) return callback(err);

            if (existing) {
                return generateUniqueOrderPin(callback, attempts + 1);
            }

            callback(null, pin);
        }
    );
}

// ============================================
// PLACE ORDER WITH UNIQUE PIN
// ============================================

app.post("/api/orders", (req, res) => {
    const { customer_id, food_id, quantity } = req.body;

    const orderQuantity = Number(quantity);

    if (
        !customer_id ||
        !food_id ||
        !Number.isInteger(orderQuantity) ||
        orderQuantity <= 0
    ) {
        return res.status(400).json({
            message: "Valid customer, food and quantity are required."
        });
    }

    db.get(
        "SELECT id FROM users WHERE id = ? AND role = 'customer'",
        [customer_id],
        (customerError, customer) => {
            if (customerError || !customer) {
                return res.status(400).json({
                    message: "Customer account not found."
                });
            }

            db.serialize(() => {
                db.run("BEGIN IMMEDIATE", beginError => {
                    if (beginError) {
                        return res.status(500).json({
                            message: "Could not start order."
                        });
                    }

                    db.get(
                        "SELECT * FROM foods WHERE id = ?",
                        [food_id],
                        (foodError, food) => {
                            if (foodError || !food) {
                                return db.run("ROLLBACK", () => {
                                    res.status(404).json({
                                        message: "Food not found."
                                    });
                                });
                            }

                            if (food.stock < orderQuantity) {
                                return db.run("ROLLBACK", () => {
                                    res.status(400).json({
                                        message: "Not enough food stock available."
                                    });
                                });
                            }

                            generateUniqueOrderPin((pinError, orderPin) => {
                                if (pinError) {
                                    return db.run("ROLLBACK", () => {
                                        res.status(500).json({
                                            message: "Could not generate order PIN."
                                        });
                                    });
                                }

                                const total = Number(
                                    (food.price * orderQuantity).toFixed(2)
                                );

                                db.run(
                                    `UPDATE foods
                                     SET stock = stock - ?
                                     WHERE id = ? AND stock >= ?`,
                                    [orderQuantity, food_id, orderQuantity],
                                    function(updateError) {
                                        if (updateError || this.changes !== 1) {
                                            return db.run("ROLLBACK", () => {
                                                res.status(400).json({
                                                    message: "Could not reserve food stock."
                                                });
                                            });
                                        }

                                        db.run(
                                            `INSERT INTO orders
                                            (customer_id, restaurant_id, food_id,
                                             food_name, quantity, total, status, order_pin)
                                            VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?)`,
                                            [
                                                customer_id,
                                                food.restaurant_id,
                                                food.id,
                                                food.name,
                                                orderQuantity,
                                                total,
                                                orderPin
                                            ],
                                            function(orderError) {
                                                if (orderError) {
                                                    return db.run("ROLLBACK", () => {
                                                        res.status(500).json({
                                                            message: "Could not place order."
                                                        });
                                                    });
                                                }

                                                const orderId = this.lastID;

                                                db.run("COMMIT", commitError => {
                                                    if (commitError) {
                                                        return res.status(500).json({
                                                            message: "Could not complete order."
                                                        });
                                                    }

                                                    res.status(201).json({
                                                        message: "Order placed successfully!",
                                                        orderId,
                                                        total,
                                                        orderPin
                                                    });
                                                });
                                            }
                                        );
                                    }
                                );
                            });
                        }
                    );
                });
            });
        }
    );
});

// ============================================
// GET ALL ORDERS
// ============================================

app.get("/api/orders", (req, res) => {
    db.all(
        `SELECT orders.*,
                restaurants.name AS restaurant_name,
                users.name AS customer_name
         FROM orders
         LEFT JOIN restaurants ON orders.restaurant_id = restaurants.id
         LEFT JOIN users ON orders.customer_id = users.id
         ORDER BY orders.id DESC`,
        [],
        (err, orders) => {
            if (err) {
                return res.status(500).json({
                    message: "Could not load orders."
                });
            }

            res.json(orders);
        }
    );
});

// ============================================
// GET OWNER ORDERS
// ============================================

app.get("/api/owner-orders/:ownerId", (req, res) => {
    db.all(
        `SELECT orders.*,
                restaurants.name AS restaurant_name,
                users.name AS customer_name,
                users.phone AS customer_phone
         FROM orders
         JOIN restaurants ON orders.restaurant_id = restaurants.id
         JOIN users ON orders.customer_id = users.id
         WHERE restaurants.owner_id = ?
         ORDER BY orders.id DESC`,
        [req.params.ownerId],
        (err, orders) => {
            if (err) {
                return res.status(500).json({
                    message: "Could not load owner orders."
                });
            }

            res.json(orders);
        }
    );
});

// ============================================
// GET CUSTOMER ORDERS
// ============================================

app.get("/api/customer-orders/:customerId", (req, res) => {
    db.all(
        `SELECT orders.*,
                restaurants.name AS restaurant_name,
                restaurants.address AS restaurant_address,
                restaurants.city AS restaurant_city,
                restaurants.state AS restaurant_state,
                restaurants.pincode AS restaurant_pincode
         FROM orders
         JOIN restaurants ON orders.restaurant_id = restaurants.id
         WHERE orders.customer_id = ?
         ORDER BY orders.id DESC`,
        [req.params.customerId],
        (err, orders) => {
            if (err) {
                return res.status(500).json({
                    message: "Could not load customer orders."
                });
            }

            res.json(orders);
        }
    );
});

// ============================================
// UPDATE ORDER STATUS WITH PIN VERIFICATION
// ============================================

app.put("/api/orders/:id/status", (req, res) => {

    const allowedStatuses = [
        "Pending",
        "Accepted",
        "Preparing",
        "Ready",
        "Completed",
        "Cancelled"
    ];

    const { status, pin } = req.body;
    const orderId = req.params.id;

    if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
            message: "Invalid order status."
        });
    }

    // PIN is compulsory for Completed and Cancelled status
    if (status === "Completed" || status === "Cancelled") {

        if (!/^\d{4}$/.test(String(pin || ""))) {
            return res.status(400).json({
                message: "Enter the valid 4-digit customer PIN."
            });
        }

        db.get(
            "SELECT order_pin FROM orders WHERE id = ?",
            [orderId],
            (err, order) => {

                if (err) {
                    return res.status(500).json({
                        message: "Could not verify order PIN."
                    });
                }

                if (!order) {
                    return res.status(404).json({
                        message: "Order not found."
                    });
                }

                if (String(order.order_pin) !== String(pin)) {
                    return res.status(400).json({
                        message: "Wrong PIN! Order not completed."
                    });
                }

                db.run(
                    "UPDATE orders SET status = ? WHERE id = ?",
                    ["Completed", orderId],
                    function(updateError) {

                        if (updateError) {
                            return res.status(500).json({
                                message: "Could not complete order."
                            });
                        }

                        res.json({
                            message: status === "Completed" ? "PIN verified. Order completed successfully!" : "PIN verified. Order cancelled successfully!"
                        });
                    }
                );
            }
        );

        return;
    }

    // Other statuses do not require PIN
    db.run(
        "UPDATE orders SET status = ? WHERE id = ?",
        [status, orderId],
        function(err) {

            if (err) {
                return res.status(500).json({
                    message: "Could not update order status."
                });
            }

            if (!this.changes) {
                return res.status(404).json({
                    message: "Order not found."
                });
            }

            res.json({
                message: "Order status updated successfully!"
            });
        }
    );
});

// ============================================
// UNKNOWN API ROUTE
// ============================================

app.use("/api", (req, res) => {
    res.status(404).json({
        message: "API route not found."
    });
});

// ============================================
// ERROR HANDLER
// ============================================

app.use((err, req, res, next) => {
    console.error("Server error:", err.stack || err.message);

    if (res.headersSent) {
        return next(err);
    }

    res.status(500).json({
        message: err.message || "Something went wrong on the server."
    });
});

// ============================================
// START SERVER + DATABASE MIGRATION
// ============================================

db.exec(createTables, err => {
    if (err) {
        console.error("Database setup failed:", err.message);
        process.exit(1);
    }

    console.log("Database tables ready.");

    db.all("PRAGMA table_info(orders)", (columnError, columns) => {
        if (columnError) {
            console.error("Could not inspect orders table:", columnError.message);
            process.exit(1);
        }

        const pinExists = columns.some(
            column => column.name === "order_pin"
        );

        const startServer = () => {
            db.run(
                `CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_order_pin
                 ON orders(order_pin)
                 WHERE order_pin IS NOT NULL`,
                indexError => {
                    if (indexError) {
                        console.error("PIN index error:", indexError.message);
                        process.exit(1);
                    }

                    console.log("Order PIN column ready.");

                    app.listen(PORT, () => {
                        console.log(`TravelBite running at http://localhost:${PORT}`);
                        console.log("Image upload enabled.");
                        console.log("Unique Order PIN enabled.");
                    });
                }
            );
        };

        if (pinExists) {
            return startServer();
        }

        db.run(
            "ALTER TABLE orders ADD COLUMN order_pin TEXT",
            addError => {
                if (addError) {
                    console.error("PIN column error:", addError.message);
                    process.exit(1);
                }

                startServer();
            }
        );
    });
});

// ============================================
// CLOSE SERVER
// ============================================

process.on("SIGINT", () => {
    db.close(() => {
        console.log("Database connection closed.");
        process.exit(0);
    });
});

