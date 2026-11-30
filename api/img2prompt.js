// Gambar ke prompt AI. Memakai API publik imageprompt.org, sama seperti fitur .imgtoprompt di bot.
const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 8;
}

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ status: "error", message: "Metode tidak didukung." });
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ status: "error", message: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi." });

  const img = req.body?.img, lang = req.body?.lang === "id" ? "id" : "en";
  const head = typeof img === "string" ? img.slice(0, 40).match(/^data:image\/(?:jpeg|png|webp);base64,/) : null;
  const b64 = head ? img.slice(head[0].length) : "";
  if (!b64 || b64.length > 4000000 || /[^A-Za-z0-9+/=]/.test(b64)) return res.status(400).json({ status: "error", message: "Gambar tidak valid atau terlalu besar." });

  try {
    const r = await fetch("https://imageprompt.org/api/ai/prompts/image", {
      method: "POST",
      headers: {
        "user-agent": "Mozilla/5.0 (Linux; Android 10)", "content-type": "application/json",
        origin: "https://imageprompt.org", referer: "https://imageprompt.org/image-to-prompt",
      },
      body: JSON.stringify({ base64Url: `data:image/webp;base64,${b64}`, imageModelId: 0, language: lang }),
      signal: AbortSignal.timeout(55000),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.prompt) return res.status(502).json({ status: "error", message: "Gagal membuat prompt dari gambar ini. Coba lagi atau pakai gambar lain." });
    return res.status(200).json({ status: "ok", prompt: String(j.prompt), generatedAt: j.generatedAt || null });
  } catch {
    return res.status(504).json({ status: "error", message: "Server sumber terlalu lama merespons. Coba lagi." });
  }
}
