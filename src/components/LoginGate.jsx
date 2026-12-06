import React, { useEffect, useRef, useState } from "react";
import { Check, Eye, EyeOff, Lock } from "lucide-react";

const TURNSTILE_SITE_KEY =
  import.meta.env.VITE_TURNSTILE_SITE_KEY ||
  import.meta.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
  "";

export default function LoginGate({ onLoginSuccess }) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const turnstileContainerRef = useRef(null);
  const widgetIdRef = useRef(null);

  // Muat script resmi Cloudflare Turnstile tanpa perlu install package npm tambahan
  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;

    let cancelled = false;

    const mountWidget = () => {
      if (
        cancelled ||
        !window.turnstile ||
        !turnstileContainerRef.current ||
        widgetIdRef.current !== null
      ) {
        return;
      }
      widgetIdRef.current = window.turnstile.render(
        turnstileContainerRef.current,
        {
          sitekey: TURNSTILE_SITE_KEY,
          theme: "dark",
          callback: (token) => {
            if (!cancelled) {
              setTurnstileToken(token);
              setErrorMsg("");
            }
          },
          "expired-callback": () => {
            if (!cancelled) setTurnstileToken("");
          },
          "error-callback": () => {
            if (!cancelled) setTurnstileToken("");
          },
        },
      );
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      const existing = document.querySelector(
        'script[src*="challenges.cloudflare.com/turnstile"]',
      );
      if (existing) {
        existing.addEventListener("load", mountWidget);
      } else {
        const script = document.createElement("script");
        script.src =
          "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.onload = mountWidget;
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      if (window.turnstile && widgetIdRef.current !== null) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Abaikan jika widget sudah dibersihkan
        }
        widgetIdRef.current = null;
      }
    };
  }, []);

  const resetTurnstile = () => {
    setTurnstileToken("");
    if (window.turnstile && widgetIdRef.current !== null) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Abaikan
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    if (!password) {
      setErrorMsg("Masukkan password terlebih dahulu.");
      return;
    }

    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setErrorMsg("Tunggu atau centang verifikasi Cloudflare terlebih dahulu.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "",
          password,
          turnstileToken,
          rememberMe,
        }),
      });

      // Fallback khusus saat uji lokal dengan `npm run dev` (tanpa `vercel dev`)
      if (import.meta.env.DEV && res.status === 404) {
        if (password === "WRFbyFatuh") {
          const devExp = Date.now() + 12 * 3600 * 1000;
          onLoginSuccess(`${devExp}.wrf_auth_v1.dev_local`, rememberMe);
          return;
        }
        setErrorMsg("Password tidak sesuai. Silakan periksa kembali.");
        resetTurnstile();
        return;
      }

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.ok) {
        setErrorMsg(
          res.status === 401
            ? "Password tidak sesuai. Silakan periksa kembali."
            : data.error || "Login gagal. Silakan periksa kembali.",
        );
        resetTurnstile();
        return;
      }

      onLoginSuccess(data.token, rememberMe);
    } catch {
      setErrorMsg(
        "Gagal menghubungi server autentikasi. Periksa koneksi Anda.",
      );
      resetTurnstile();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="wrf-login-screen"
      style={{ backgroundImage: 'url("/login.jpg")' }}
    >
      <div className="wrf-login-backdrop" />

      <form
        className="wrf-login-glass-card"
        onSubmit={handleSubmit}
        autoComplete="off"
      >
        <h1 className="wrf-login-title">Login</h1>
        <p className="wrf-login-subtitle">
          Welcome back, please enter password to access WRF-ARW v4 Dashboard.
        </p>

        {/* Input Password + Tombol Show/Hide */}
        <div className="wrf-glass-field">
          <Lock size={18} className="wrf-field-icon" />
          <input
            type={showPassword ? "text" : "password"}
            name="wrf_password_field"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete="current-password"
            aria-label="Password"
            autoFocus
          />
          <button
            type="button"
            className="wrf-eye-btn"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={
              showPassword ? "Sembunyikan Password" : "Lihat Password"
            }
            tabIndex={-1}
          >
            {showPassword ? <Eye size={18} /> : <EyeOff size={18} />}
          </button>
        </div>

        {/* Baris Remember Me */}
        <label className="wrf-remember-row">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
          />
          <span className="wrf-custom-check">
            {rememberMe && <Check size={13} strokeWidth={3.2} />}
          </span>
          <span>Remember me</span>
        </label>

        {/* Widget Anti-Bot Cloudflare Turnstile */}
        {TURNSTILE_SITE_KEY && (
          <div className="wrf-turnstile-wrap">
            <div ref={turnstileContainerRef} />
          </div>
        )}

        {errorMsg && <div className="wrf-login-error">{errorMsg}</div>}

        <button
          type="submit"
          className="wrf-login-submit-btn"
          disabled={submitting}
        >
          {submitting ? "Verifying..." : "Login"}
        </button>

        <div className="wrf-login-footer mono">
          Samarinda &amp; APT Pranoto (WALS) · ©️ 2026 Fatuh Hidayatullah
        </div>
      </form>
    </div>
  );
}
