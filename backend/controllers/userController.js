const path = require("path");
const fs = require("fs").promises;

const DATA_FILE = path.join(__dirname, "..", "data", "users.json");

// Allowed roles for this app
const allowedRoles = ["buyer", "seller", "admin"];

// Read file and return array of users; also normalize older "fullname" -> "username"
async function readUsers() {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw || "[]");

    const arr = Array.isArray(parsed) ? parsed : [];

    // Normalize and ensure minimal fields
    let changed = false;
    arr.forEach((u) => {
      if (u && typeof u === "object") {
        // older shape: fullname -> username
        if ((!u.username || u.username === "") && u.fullname) {
          u.username = u.fullname;
          delete u.fullname;
          changed = true;
        }
        // ensure id is string
        if (typeof u.id === "number") {
          u.id = String(u.id);
          changed = true;
        }
        // normalize role (default to buyer if missing)
        if (!u.role || typeof u.role !== "string" || !allowedRoles.includes(String(u.role).toLowerCase())) {
          u.role = "buyer";
          changed = true;
        } else {
          // store normalized lowercase role
          const norm = String(u.role).trim().toLowerCase();
          if (u.role !== norm) {
            u.role = norm;
            changed = true;
          }
        }
      }
    });

    // write back if normalization changed anything
    if (changed) {
      await writeUsers(arr);
    }

    return arr;
  } catch (err) {
    // if file missing or invalid, return empty array
    return [];
  }
}

// Write users array back to file
async function writeUsers(users) {
  await fs.mkdir(path.join(__dirname, "..", "data"), { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify(users || [], null, 2), "utf8");
}

// GET /users
async function listUsers(req, res, next) {
  try {
    const users = await readUsers();
    res.json(users);
  } catch (err) {
    next(err);
  }
}

// GET /users/:id
async function getUser(req, res, next) {
  try {
    const id = String(req.params.id || "");
    const users = await readUsers();
    const found = users.find(u => String(u.id) === id);
    if (!found) return res.status(404).json({ error: "User not found" });
    res.json(found);
  } catch (err) {
    next(err);
  }
}

// PUT /users/:id  (update basic profile fields)
// NOTE: intentionally DOES NOT allow changing 'role' here.
// Role changes should be performed via a separate admin-only route.
async function updateUser(req, res, next) {
  try {
    const id = String(req.params.id || "");
    const payload = req.body || {};
    const users = await readUsers();
    const idx = users.findIndex(u => String(u.id) === id);

    if (idx === -1) {
      return res.status(404).json({ error: "User not found" });
    }

    // Support legacy 'fullname' by treating it as username
    if (typeof payload.fullname !== "undefined" && typeof payload.username === "undefined") {
      payload.username = payload.fullname;
    }

    // Simple email validation (if email provided) + uniqueness check (case-insensitive)
    if (typeof payload.email !== "undefined" && payload.email !== "") {
      const rawEmail = String(payload.email).trim();
      const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRe.test(rawEmail)) {
        return res.status(400).json({ error: "Invalid email format" });
      }

      // Case-insensitive uniqueness: ensure no other user (except current) has this email
      const lower = rawEmail.toLowerCase();
      const other = users.find(u => String(u.id) !== id && (u.email || "").toString().trim().toLowerCase() === lower);
      if (other) {
        return res.status(400).json({ error: "Email already in use by another account" });
      }

      // normalise for storage (keep original casing if you prefer; here we store original trimmed)
      payload.email = rawEmail;
    }

    // Explicit allowed fields for regular update (no 'role' allowed)
    const allowed = ["username", "email", "phone", "address", "avatarUrl"];
    allowed.forEach(k => {
      if (typeof payload[k] !== "undefined") users[idx][k] = payload[k];
    });

    // We do NOT accept/modify `role` in this handler.
    // If payload.role is present, do not apply it; optionally warn the client.
    if (typeof payload.role !== "undefined") {
      // log for server-side debugging (non-blocking)
      console.warn(`PUT /users/${id} attempted to change role -> ignored`);
    }

    users[idx].updatedAt = new Date().toISOString();

    await writeUsers(users);
    res.json(users[idx]);
  } catch (err) {
    next(err);
  }
}

// POST /users  (create new user)
// Accepts username || fullname in payload. We'll set username on stored object.
// Validates 'role' and defaults to 'buyer' if absent.
// Enforces email uniqueness (case-insensitive).
async function createUser(req, res, next) {
  try {
    const payload = req.body || {};
    const users = await readUsers();

    // normalize incoming email (if provided)
    const rawEmail = (payload.email || "").toString().trim();
    const email = rawEmail === "" ? "" : rawEmail.toLowerCase();

    // If email provided, validate format
    if (email !== "") {
      const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRe.test(rawEmail)) {
        return res.status(400).json({ error: "Invalid email format" });
      }
    }

    // Ensure email uniqueness (case-insensitive) if email provided and non-empty
    if (email !== "") {
      const exists = users.some(u => (u.email || "").toString().trim().toLowerCase() === email);
      if (exists) {
        return res.status(400).json({ error: "Email already in use" });
      }
    }

    // simple id generation (numeric + 1)
    const maxId = users.reduce((m, u) => Math.max(m, Number(u.id || 0)), 0);

    // Prefer payload.username, fallback to payload.fullname for compatibility
    const username = payload.username || payload.fullname || payload.name || "";

    // Validate role (default -> buyer)
    let role = "buyer";
    if (typeof payload.role !== "undefined" && payload.role !== null && String(payload.role).trim() !== "") {
      const r = String(payload.role).trim().toLowerCase();
      if (!allowedRoles.includes(r)) {
        return res.status(400).json({ error: `Invalid role. Allowed roles: ${allowedRoles.join(", ")}` });
      }
      role = r;
    }

    const newUser = {
      id: String(maxId + 1),
      username: username || "",
      email: rawEmail || "",
      phone: payload.phone || "",
      address: payload.address || "",
      role: role,
      avatarUrl: payload.avatarUrl || (role === "seller" ? "/images/admin-avatar.avif" : "/images/avatar-placeholder.png"),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    users.push(newUser);
    await writeUsers(users);
    res.status(201).json(newUser);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listUsers,
  getUser,
  updateUser,
  createUser
};