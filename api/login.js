import crypto from "node:crypto";

const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function safeCompare(a, b) {
  const bufA = Buffer.from(String(a ?? ""), "utf8");
  const bufB = Buffer.from(String(b ?? ""), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionToken(expMs, secret) {
  const payload = `${expMs}.wrf_auth_v1`;
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

function verifySessionToken(token, secret) {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expStr, tag, sig] = parts;
  const expMs = Number(expStr);
  if (!Number.isFinite(expMs) || tag !== "wrf_auth_v1" || Date.now() > expMs) {
    return false;
  }
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`${expStr}.${tag}`)
    .digest("hex");
  return safeCompare(sig, expectedSig);
}

export default async function handler(req, res) {
  const expectedUser = process.env.WRF_LOGIN_USER ?? "";
  const expectedPass = process.env.WRF_LOGIN_PASSWORD || "WRFbyFatuh";
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY || "";
  const signingSecret =
    process.env.AUTH_SESSION_SECRET ||
    turnstileSecret ||
    `wrf-secret-${expectedPass}`;

  // Verifikasi sesi aktif saat halaman di-refresh (GET /api/login?token=...)
  if (req.method === "GET") {
    const token = req.query?.token || "";
    const valid = verifySessionToken(token, signingSecret);
    return res.status(valid ? 200 : 401).json({ valid });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {};

    const username = String(body.username ?? "").trim();
    const password = String(body.password ?? "");
    const turnstileToken = String(body.turnstileToken ?? "");
    const rememberMe = Boolean(body.rememberMe);

    // 1. Verifikasi Cloudflare Turnstile di sisi server
    if (turnstileSecret) {
      if (!turnstileToken) {
        return res.status(400).json({
          error:
            "Silakan selesaikan verifikasi keamanan Cloudflare terlebih dahulu.",
        });
      }

      const clientIp = String(req.headers["x-forwarded-for"] || "")
        .split(",")[0]
        .trim();

      const formData = new URLSearchParams();
      formData.append("secret", turnstileSecret);
      formData.append("response", turnstileToken);
      if (clientIp) formData.append("remoteip", clientIp);

      const cfRes = await fetch(TURNSTILE_VERIFY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString(),
      });
      const cfData = await cfRes.json();

      if (!cfData.success) {
        return res.status(403).json({
          error:
            "Verifikasi anti-bot Cloudflare gagal atau kedaluwarsa. Coba lagi.",
        });
      }
    }

    // 2. Validasi Username (kosong) & Password (WRFbyFatuh)
    const isUserValid = safeCompare(username, expectedUser);
    const isPassValid = safeCompare(password, expectedPass);

    if (!isUserValid || !isPassValid) {
      return res.status(401).json({
        error:
          "Kredensial tidak sesuai. Kosongkan User Name dan periksa Password.",
      });
    }

    // 3. Terbitkan token sesi (7 hari jika Remember me dicentang, 12 jam jika tidak)
    const ttlMs = rememberMe ? 7 * 24 * 3600 * 1000 : 12 * 3600 * 1000;
    const expMs = Date.now() + ttlMs;
    const sessionToken = signSessionToken(expMs, signingSecret);

    return res.status(200).json({
      ok: true,
      token: sessionToken,
      exp: expMs,
    });
  } catch {
    return res.status(500).json({
      error: "Terjadi gangguan pada server autentikasi.",
    });
  }
}
