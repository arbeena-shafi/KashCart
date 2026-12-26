// backend/seller/controllers/supportController.js
// Tickets (file-backed) + Config-only system status (no live probing)

const path = require('path');
const fs = require('fs').promises;
const nodemailer = require('nodemailer');
const { toCanonicalSellerId } = require('../utils/ids');

require('dotenv').config();

const DATA_DIR = path.join(__dirname, '..', 'data', 'support');
const TICKETS_FILE = path.join(DATA_DIR, 'tickets.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

// Email config – consistent with contact controller
const SUPPORT_TO_EMAIL   = process.env.SUPPORT_TO_EMAIL   || process.env.CONTACT_TO_EMAIL || 'support@kashcart.com';
const SUPPORT_FROM_EMAIL = process.env.SUPPORT_FROM_EMAIL || process.env.CONTACT_FROM_EMAIL || 'KashCart Support <no-reply@kashcart.com>';

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function readTickets() {
  try {
    const raw = await fs.readFile(TICKETS_FILE, 'utf8');
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function writeTickets(list) {
  await ensureDir(DATA_DIR);
  await fs.writeFile(TICKETS_FILE, JSON.stringify(list, null, 2), 'utf8');
}

function makeId() {
  return 't-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
}

function sanitizePriority(p) {
  const allowed = ['Low', 'Normal', 'High', 'Urgent'];
  const v = String(p || 'Normal');
  return allowed.includes(v) ? v : 'Normal';
}

// --- Email transporter (same pattern as contact) ---
async function createTransporter() {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const port = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined;
  const secure = process.env.SMTP_SECURE === 'true' || process.env.SMTP_SECURE === '1';

  if (host && user && pass) {
    return {
      transporter: nodemailer.createTransport({
        host,
        port: port || 587,
        secure: !!secure,
        auth: { user, pass }
      }),
      isEthereal: false
    };
  }

  const testAccount = await nodemailer.createTestAccount();
  return {
    transporter: nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      auth: { user: testAccount.user, pass: testAccount.pass }
    }),
    isEthereal: true,
    etherealAccount: testAccount
  };
}

// --- POST /seller/support/tickets  (multipart/form-data; field "attach" optional) ---
async function createTicket(req, res) {
  try {
    const sellerIdRaw = (req.user && req.user.id) || req.headers['x-user-id'];
    const sellerId = toCanonicalSellerId(sellerIdRaw);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });

    const subject = String(req.body?.subject || '').trim() || '(no subject)';
    const priority = sanitizePriority(req.body?.priority);
    const message = String(req.body?.message || '').trim();

    const file = req.file || null;
    const attachment = file ? {
      filename: file.originalname,
      path: path.relative(path.join(__dirname, '..', '..'), file.path).replace(/\\/g, '/'),
      mime: file.mimetype,
      size: file.size
    } : null;

    // Build a public URL (works with the static route above)
    const publicAttachmentUrl = file
      ? `/support/uploads/${path.basename(file.path)}`
      : null;

    const list = await readTickets();
    const record = {
      id: makeId(),
      sellerId: String(sellerId),
      subject,
      priority,
      message,
      attachment,
      attachmentUrl: publicAttachmentUrl,
      status: 'open',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    list.unshift(record);
    await writeTickets(list);

    // Best-effort email (does not affect API success)
    try {
      const { transporter } = await createTransporter();
      const mail = {
        from: SUPPORT_FROM_EMAIL,
        to: SUPPORT_TO_EMAIL,
        subject: `[Admin Support] ${subject} — Seller ${sellerId} (${priority})`,
        text: [
          `SellerId: ${sellerId}`,
          `Priority: ${priority}`,
          '',
          'Message:',
          message || '(no message)'
        ].join('\n'),
        attachments: attachment && attachment.path ? [{
          filename: attachment.filename,
          path: path.join(__dirname, '..', '..', attachment.path)
        }] : []
      };
      const info = await transporter.sendMail(mail);
      const preview = nodemailer.getTestMessageUrl(info);
      if (preview) console.log('[supportController] Ethereal preview:', preview);
    } catch (mailErr) {
      console.warn('[supportController] email failed:', mailErr.message || mailErr);
    }

    return res.status(201).json(record);
  } catch (err) {
    console.error('createTicket error', err);
    return res.status(500).json({ error: 'Failed to create ticket' });
  }
}

// --- GET /seller/support/tickets  (only my tickets) ---
async function listMyTickets(req, res) {
  try {
    const sellerIdRaw = (req.user && req.user.id) || req.headers['x-user-id'];
    const sellerId = toCanonicalSellerId(sellerIdRaw);
    if (!sellerId) return res.status(401).json({ error: 'Authentication required' });

    const all = await readTickets();
    const mine = all.filter(t => String(t.sellerId) === String(sellerId));
    return res.json(mine);
  } catch (err) {
    console.error('listMyTickets error', err);
    return res.status(500).json({ error: 'Failed to list tickets' });
  }
}

// --- GET /seller/support/status  (config-only; no probing) ---
async function getStatus(req, res) {
  try {
    // values: 'operational' | 'degraded' | 'na'
    const api       = process.env.STATUS_API       || 'operational';
    const payments  = process.env.STATUS_PAYMENTS  || 'na';
    const jobs      = process.env.STATUS_JOBS      || 'na';
    const database  = process.env.STATUS_DATABASE  || 'operational';

    return res.json({
      api,
      payments,
      jobs,
      database,
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    console.error('getStatus error', err);
    return res.json({
      api: 'degraded',
      payments: 'na',
      jobs: 'na',
      database: 'degraded',
      updatedAt: new Date().toISOString()
    });
  }
}

module.exports = {
  // tickets
  createTicket,
  listMyTickets,
  // status
  getStatus,
  // exports for router setup
  ensureDir,
  UPLOADS_DIR
};