// backend/controllers/contactController.js
const nodemailer = require("nodemailer");
require("dotenv").config();
const db = require("../db");

const CONTACT_TO_EMAIL = process.env.CONTACT_TO_EMAIL || "support@kashcart.com";
const CONTACT_FROM_EMAIL = process.env.CONTACT_FROM_EMAIL || "KashCart Support <no-reply@kashcart.com>";

// --- Transporter factory ---
async function createTransporter() {
  const host = (process.env.SMTP_HOST || "").trim();
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();
  const port = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined;
  const secure = process.env.SMTP_SECURE === "true" || process.env.SMTP_SECURE === "1";

  if (host && user && pass) {
    const transporter = nodemailer.createTransport({
      host,
      port: port || 587,
      secure: !!secure,
      auth: { user, pass }
    });
    return { transporter, isEthereal: false };
  }

  const testAccount = await nodemailer.createTestAccount();
  const transporter = nodemailer.createTransport({
    host: testAccount.smtp.host,
    port: testAccount.smtp.port,
    secure: testAccount.smtp.secure,
    auth: { user: testAccount.user, pass: testAccount.pass }
  });
  return { transporter, isEthereal: true, etherealAccount: testAccount };
}

// --- Controller: POST /contact ---
exports.handleContact = async (req, res, next) => {
  try {
    const body = req.body || {};
    const name = (body.name || "").trim();
    const email = (body.email || "").trim();
    const subject = (body.subject || "Contact message").trim();
    const message = (body.message || "").trim();

    if (!name || !email || !message) {
      return res.status(400).json({ ok: false, error: "Missing required fields: name, email, message" });
    }

    // collect metadata (prefer cookie-session if present)
    let userId = null;
    let userRole = null;
    try {
      const sessUser = req.session && req.session.user;
      if (sessUser && sessUser.id) {
        userId = String(sessUser.id);
        userRole = String(sessUser.role || '').toLowerCase() || null;
      }
    } catch { /* ignore */ }

    // (No x-user-* headers anymore; keep body fallbacks if you like, or drop them)
    // userId = userId || (body.userId ? String(body.userId) : null);
    // userRole = userRole || (body.userRole ? String(body.userRole).toLowerCase() : null);

    const ip = req.ip || req.connection?.remoteAddress || req.socket?.remoteAddress || null;
    const ua = req.get("user-agent") || "";
    const id = `C-${Date.now()}`;
    const record = {
      id,
      name,
      email,
      subject,
      message,
      userId: userId ? String(userId) : null,
      userRole: userRole ? String(userRole) : null,
      ip,
      ua,
      createdAt: new Date().toISOString()
    };

    db.prepare(`
      INSERT INTO contacts (
        id, name, email, subject, message,
        userId, userRole, ip, ua, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      record.id,
      record.name,
      record.email,
      record.subject,
      record.message,
      record.userId,
      record.userRole,
      record.ip,
      record.ua,
      record.createdAt
    );

    let previewUrl = null;
    try {
      const { transporter } = await createTransporter();
      const mailOptions = {
        from: CONTACT_FROM_EMAIL,
        to: CONTACT_TO_EMAIL,
        replyTo: email,
        subject: `[Contact] ${subject} — ${name}`,
        text: [
          `Name: ${name}`,
          `Email: ${email}`,
          `UserId: ${record.userId || "n/a"}`,
          `UserRole: ${record.userRole || "n/a"}`,
          `IP: ${ip || "n/a"}`,
          `UA: ${ua || "n/a"}`,
          "",
          "Message:",
          message
        ].join("\n")
      };

      const info = await transporter.sendMail(mailOptions);
      const possiblePreview = nodemailer.getTestMessageUrl(info);
      if (possiblePreview) {
        previewUrl = possiblePreview;
        console.log("[contactController] Ethereal preview URL:", previewUrl);
      } else {
        console.log("[contactController] Email sent. ID:", info.messageId);
      }
    } catch (mailErr) {
      console.warn("[contactController] Failed to send email (saved to file):", mailErr.message || mailErr);
    }

    // ✅ Always respond with JSON (no redirect to deleted page)
    const resp = { ok: true, saved: record };
    if (previewUrl) resp.previewUrl = previewUrl;
    return res.status(201).json(resp);

  } catch (err) {
    console.error("contactController error:", err);
    return res.status(500).json({ ok: false, error: "Failed to handle contact" });
  }
};