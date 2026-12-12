
const loginForm = document.getElementById("customerLoginForm");
const registerForm = document.getElementById("customerRegisterForm");
const toggleAuth = document.getElementById("toggleAuth");
const toggleText = document.getElementById("toggleText");
const authMessage = document.getElementById("authMessage");

// Switch between Login and Registration
function showRegister() {
    loginForm.classList.add("hidden");
    registerForm.classList.remove("hidden");

    toggleText.textContent = "Already have an account?";
    toggleAuth.textContent = "Login";
    authMessage.textContent = "";
}

function showLogin() {
    registerForm.classList.add("hidden");
    loginForm.classList.remove("hidden");

    toggleText.textContent = "Don't have an account?";
    toggleAuth.textContent = "Register Now";
    authMessage.textContent = "";
}

toggleAuth.addEventListener("click", function (event) {
    event.preventDefault();

    if (registerForm.classList.contains("hidden")) {
        showRegister();
    } else {
        showLogin();
    }
});

// Customer Registration
registerForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    const button = registerForm.querySelector('button[type="submit"]');

    const data = {
        name: registerForm.elements["name"].value.trim(),
        phone: registerForm.elements["phone"].value.trim(),
        email: registerForm.elements["email"].value.trim(),
        password: registerForm.elements["password"].value,
        role: "customer"
    };

    button.disabled = true;
    authMessage.textContent = "Creating account...";

    try {
        const response = await fetch("/api/register", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(data)
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Registration failed.");
        }

        registerForm.reset();
        showLogin();
        authMessage.textContent = "Registration successful! Please login.";

    } catch (error) {
        authMessage.textContent = error.message;
    } finally {
        button.disabled = false;
    }
});

// Customer Login
loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    const button = loginForm.querySelector('button[type="submit"]');

    const data = {
        email: loginForm.elements["email"].value.trim(),
        password: loginForm.elements["password"].value,
        role: "customer"
    };

    button.disabled = true;
    authMessage.textContent = "Logging in...";

    try {
        const response = await fetch("/api/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(data)
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Login failed.");
        }

        if (!result.user || result.user.role !== "customer") {
            throw new Error("Invalid customer account.");
        }

        localStorage.setItem(
            "travelbiteUser",
            JSON.stringify(result.user)
        );

        window.location.href = "/customer.html";

    } catch (error) {
        authMessage.textContent = error.message;
    } finally {
        button.disabled = false;
    }
});

// Open registration when requested from homepage
if (new URLSearchParams(window.location.search).get("mode") === "register") {
    showRegister();
}
