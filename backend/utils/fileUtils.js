// backend/utils/fileUtils.js
const fs = require('fs').promises;
const path = require('path');

/**
 * Read JSON from file safely.
 * - Returns defaultValue ([]) when file is missing, empty, or invalid JSON.
 * - Does not throw for missing file (good for dev).
 */
async function readJsonSafe(filePath, defaultValue = []) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    if (!raw || !raw.trim()) return defaultValue;
    const parsed = JSON.parse(raw);
    return parsed === undefined ? defaultValue : parsed;
  } catch (err) {
    // File missing, permission error or invalid JSON -> return default silently
    return defaultValue;
  }
}

/**
 * Write JSON to file safely (creates parent dir if needed).
 */
async function writeJsonSafe(filePath, data) {
  try {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(data ?? [], null, 2), 'utf8');
    return true;
  } catch (err) {
    throw err;
  }
}

module.exports = {
  readJsonSafe,
  writeJsonSafe
};