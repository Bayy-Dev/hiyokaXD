// Konfigurasi PM2 untuk relay. Membaca ../.env sendiri, jadi tidak bergantung versi Node (--env-file).
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const env = {};
try {
  for (const line of fs.readFileSync(path.join(root, ".env"), "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2];
  }
} catch { /* .env dibuat oleh setup.sh */ }
module.exports = { apps: [{ name: "hiyoka-relay", script: path.join(__dirname, "server.mjs"), cwd: root, env, max_restarts: 20, restart_delay: 2000 }] };
