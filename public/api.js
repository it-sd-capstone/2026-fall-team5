// Shared helpers for talking to the MealDeal server.
// The login token is kept in localStorage and sent with every request.

function getToken() {
    try { return localStorage.getItem("mealdealToken"); } catch (e) { return null; }
}

function saveSession(token, user) {
    localStorage.setItem("mealdealToken", token);
    localStorage.setItem("mealdealUser", JSON.stringify(user));
}

function clearSession() {
    localStorage.removeItem("mealdealToken");
    localStorage.removeItem("mealdealUser");
}

// Calls the API and returns the parsed JSON. Throws an Error with a readable message.
async function api(path, method, body) {
    const headers = { "Content-Type": "application/json" };
    const token = getToken();
    if (token) headers.Authorization = "Bearer " + token;

    const response = await fetch(path, {
        method: method || "GET",
        headers: headers,
        body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json().catch(function () { return {}; });

    if (!response.ok) {
        if (response.status === 401 && token) clearSession();
        const error = new Error(data.error || "Something went wrong.");
        error.status = response.status;
        throw error;
    }
    return data;
}

// Pages that need an account call this first. Returns true when logged in.
function requireLogin(messageElement) {
    if (getToken()) return true;
    messageElement.innerHTML = 'Please <a href="login.html">log in</a> or ' +
        '<a href="register.html">create an account</a> to use this page.';
    return false;
}

// Turn the "Login" link in the menu into "Log out" while logged in.
document.addEventListener("DOMContentLoaded", function () {
    const link = document.querySelector('nav a[href="login.html"]');
    if (!link || !getToken()) return;

    link.textContent = "Log out";
    link.addEventListener("click", async function (event) {
        event.preventDefault();
        try { await api("/api/auth/logout", "POST"); } catch (e) { /* already logged out */ }
        clearSession();
        window.location.href = "index.html";
    });
});
