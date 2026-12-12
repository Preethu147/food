const sqlite3 = require("sqlite3").verbose();
const crypto = require("crypto");
const readline = require("readline");

const db = new sqlite3.Database("./database/travelbite.db");

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

rl.question("Enter customer email: ", (email) => {
    rl.question("Enter new password: ", (password) => {

        if (!password || password.length < 8) {
            console.log("Password must be at least 8 characters.");
            db.close();
            rl.close();
            return;
        }

        const salt = crypto.randomBytes(16).toString("hex");

        const hash = crypto.scryptSync(password, salt, 64).toString("hex");

        const storedPassword = salt + ":" + hash;

        db.run(
            "UPDATE users SET password = ? WHERE email = ? AND role = ?",
            [storedPassword, email.trim().toLowerCase(), "customer"],
            function (err) {
                if (err) {
                    console.log("Error:", err.message);
                } else if (this.changes === 0) {
                    console.log("Customer account not found.");
                } else {
                    console.log("Customer password updated successfully!");
                }

                db.close();
                rl.close();
            }
        );
    });
});