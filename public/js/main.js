
// ============================================
// TRAVELBITE - MAIN JAVASCRIPT
// ============================================

document.addEventListener("DOMContentLoaded", function () {

    // Navigation active link
    const navLinks = document.querySelectorAll(".navbar a");

    navLinks.forEach(function (link) {
        link.addEventListener("click", function () {

            navLinks.forEach(function (item) {
                item.classList.remove("active");
            });

            this.classList.add("active");
        });
    });


    // Location selector
    const locationBox = document.querySelector(".location");

    if (locationBox) {
        locationBox.addEventListener("click", function () {
            alert("Location selection will be available soon!");
        });
    }


    // Cart button
    const cartButton = document.querySelector(".cart");

    if (cartButton) {
        cartButton.addEventListener("click", function (event) {
            event.preventDefault();

            window.location.href = "/customer-auth.html";
        });
    }


    // Order buttons
    const orderButtons = document.querySelectorAll(
        ".order-btn, .restaurant-preview-card a"
    );

    orderButtons.forEach(function (button) {
        button.addEventListener("click", function (event) {

            const customerPage = this.getAttribute("href");

            if (customerPage === "/customer-auth.html") {
                window.location.href = customerPage;
            }

        });
    });


    // Welcome message
    console.log("TravelBite website loaded successfully!");

});
