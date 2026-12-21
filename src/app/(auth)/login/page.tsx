"use client";

import { useAuth } from "@/context/AuthContext";
import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import Script from "next/script";
import { InteractiveExperience } from "@/components/ui/InteractiveExperience";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { API_URL } from "@/lib/api/config";

const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
  "413688429189-q9elgjdcbqptpk89hea90rq6ceuv5ccm.apps.googleusercontent.com";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, setSession } = useAuth();

  // Preserved state for email/password login (commented out below)
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const [twoFactorEmail, setTwoFactorEmail] = useState("");
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorNotice, setTwoFactorNotice] = useState("");

  // Poll for GIS library readiness
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ((window as any).google?.accounts?.oauth2) {
      setGisReady(true);
      return;
    }
    const id = setInterval(() => {
      if ((window as any).google?.accounts?.oauth2) {
        setGisReady(true);
        clearInterval(id);
      }
    }, 150);
    return () => clearInterval(id);
  }, []);

  const getCallbackTarget = () => {
    const raw = searchParams.get("callbackUrl") || searchParams.get("redirect");
    if (!raw) return "/dashboard";
    try {
      const path = new URL(raw).pathname;
      return path.includes("/login") ? "/dashboard" : path;
    } catch {
      return raw.includes("/login") ? "/dashboard" : raw;
    }
  };

  // Keep the post-auth destination (e.g. an invitation link) when the visitor
  // switches from "sign in" to "create account".
  const callbackParam = searchParams.get("callbackUrl") || searchParams.get("redirect");
  const registerHref = callbackParam
    ? `/register?callbackUrl=${encodeURIComponent(callbackParam)}`
    : "/register";

  const getTargetDestination = (role: string, fallback: string) => {
    if (role === "ORGANIZER") return "/organizer";
    if (role === "ADMIN") return "/admin";
    return fallback;
  };

  // Preserved submit handler for email/password login
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setError("");
    setErrorCode("");
    setIsLoading(true);

    const cleanEmail = email.trim().toLowerCase();
    const res = await login(cleanEmail, password);

    if (!res.success) {
      if (res.requiresTwoFactor && res.email) {
        setTwoFactorEmail(res.email);
        setTwoFactorCode("");
        setTwoFactorNotice(res.error || "We sent a 6-digit code to your email.");
        setError("");
      } else {
        setError(res.error || "Invalid email or password");
        setErrorCode(res.code || "");
      }
      setIsLoading(false);
    } else {
      const role = res.user?.role;
      let destination = getTargetDestination(role || "", getCallbackTarget());
      if (role === "ATTENDEE" && res.user?.teamRole === "CO_HOST") destination = "/organizer";
      else if (role === "ATTENDEE" && res.user?.teamRole === "SCANNER") destination = "/organizer/passcontrol";
      window.location.href = destination;
    }
  };

  const handleVerifyTwoFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setError("");
    setIsLoading(true);
    try {
      const res = await fetch(`${API_URL}/auth/jwt/verify-2fa/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: twoFactorEmail, code: twoFactorCode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.detail || "That code is not valid or has expired.");
        setIsLoading(false);
        return;
      }
      const userRes = await fetch(`${API_URL}/auth/users/me/`, {
        headers: { Authorization: `Bearer ${data.access}` },
      });
      if (!userRes.ok) {
        setError("Failed to fetch user profile");
        setIsLoading(false);
        return;
      }
      const profile = await userRes.json();
      setSession(data.access, data.refresh, {
        id: profile.id,
        email: profile.email,
        username: profile.username,
        name: profile.name || profile.username,
        role: profile.role || "ATTENDEE",
        isEmailVerified: profile.is_email_verified ?? profile.is_active ?? true,
        phone_number: profile.phone_number,
        avatar: profile.avatar,
        teamRole: data.user?.team_role || "",
      } as any);
      let dest = getTargetDestination(profile.role || "ATTENDEE", getCallbackTarget());
      if ((profile.role || "ATTENDEE") === "ATTENDEE" && data.user?.team_role === "CO_HOST") dest = "/organizer";
      else if ((profile.role || "ATTENDEE") === "ATTENDEE" && data.user?.team_role === "SCANNER") dest = "/organizer/passcontrol";
      window.location.href = dest;
    } catch {
      setError("An unexpected error occurred. Please try again.");
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = () => {
    if (googleLoading) return;
    setGoogleLoading(true);

    const target = getCallbackTarget();

    // Method 1: Google Identity Services (One-tap / Popup token client)
    if (gisReady && (window as any).google?.accounts?.oauth2) {
      try {
        const client = (window as any).google.accounts.oauth2.initTokenClient({
          client_id: GOOGLE_CLIENT_ID,
          scope: "email profile",
          callback: async (tokenResponse: any) => {
            if (!tokenResponse?.access_token) {
              setGoogleLoading(false);
              return;
            }
            try {
              const userInfoRes = await fetch(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                { headers: { Authorization: `Bearer ${tokenResponse.access_token}` } }
              );
              const googleUser = await userInfoRes.json();

              const res = await fetch(`${API_URL}/auth/google/`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  email: googleUser.email,
                  name: googleUser.name,
                  role: "ATTENDEE",
                }),
              });

              if (res.ok) {
                const data = await res.json();
                if (data.two_factor_required) {
                  setTwoFactorEmail(data.email || googleUser.email);
                  setTwoFactorCode("");
                  setTwoFactorNotice(data.detail || "We sent a 6-digit code to your email.");
                  setGoogleLoading(false);
                  return;
                }
                setSession(data.access, data.refresh, {
                  id: data.id,
                  email: data.email,
                  username: data.username,
                  role: data.role,
                  isEmailVerified: true,
                });
                window.location.href = getTargetDestination(data.role, target);
                return;
              }
            } catch (err) {
              console.error("Google auth error:", err);
            }
            setGoogleLoading(false);
          },
          error_callback: () => {
            setGoogleLoading(false);
          },
        });
        client.requestAccessToken();
        return;
      } catch (e) {
        console.error("GIS popup error:", e);
      }
    }

    // Method 2: Direct Google OAuth redirect
    // Uses the registered callback URI authorized in Google Cloud Console
    const redirectUri = `${window.location.origin}/api/auth/callback/google`;
    const params = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: "token",
      scope: "email profile",
      state: target,
    });
    window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  };

  return (
    <div className="flex min-h-[calc(100vh-5rem)] w-full">
      {/* Full-screen loading overlay while Google auth is processing */}
      {googleLoading && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background/80 backdrop-blur-sm">
          <Loader2 className="w-10 h-10 animate-spin text-primary mb-3" />
          <p className="text-base font-semibold text-foreground">Signing in with Google...</p>
          <p className="text-xs text-muted-foreground mt-1">Taking you to your dashboard</p>
        </div>
      )}

      {/* Left Column: Interactive Experience */}
      <InteractiveExperience />

      {/* Right Column: Form */}
      <div className="w-full lg:w-1/2 flex flex-col items-center justify-center p-4 sm:p-8 lg:p-16 xl:p-24 bg-background z-10">
        <div className="w-full max-w-md space-y-8">
          <div className="flex flex-col items-center lg:items-start text-center lg:text-left">
            <Image 
              src="/logo.png" 
              alt="CirclePass Logo" 
              width={100} 
              height={32} 
              className="mb-4 object-contain"
              priority
            />
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-foreground">
              Welcome back
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Sign in to manage your events and tickets
            </p>
          </div>

          {searchParams.get("reason") === "session_expired" && (
            <p className="text-sm bg-amber-500/10 text-amber-700 dark:text-amber-400 p-3 rounded-lg border border-amber-500/20">
              Your session expired. Please sign in again to continue.
            </p>
          )}

          {twoFactorEmail ? (
            <form className="mt-8 space-y-6" onSubmit={handleVerifyTwoFactor}>
              <div className="text-sm bg-primary/10 text-foreground p-3 rounded-lg border border-primary/20">
                {twoFactorNotice || "We sent a 6-digit code to your email."} Signing in as <strong>{twoFactorEmail}</strong>.
              </div>
              {error && (
                <div className="text-destructive text-sm bg-destructive/10 p-3 rounded-lg border border-destructive/20">
                  {error}
                </div>
              )}
              <div>
                <label htmlFor="twoFactorCode" className="sr-only">6-digit code</label>
                <input
                  id="twoFactorCode"
                  name="twoFactorCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  className="block w-full rounded-xl border border-border bg-secondary/50 px-4 py-3.5 text-center text-2xl tracking-[0.4em] text-foreground focus:border-primary focus:bg-background focus:outline-none focus:ring-2 focus:ring-primary/20"
                  placeholder="000000"
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => { setTwoFactorEmail(""); setTwoFactorCode(""); setError(""); }}
                  className="text-sm font-semibold text-muted-foreground hover:text-foreground"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={isLoading || twoFactorCode.length !== 6}
                  className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {isLoading ? "Verifying..." : "Verify code"}
                </button>
              </div>
            </form>
          ) : (
          <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
            {error && (
              <div className="text-destructive text-sm bg-destructive/10 p-3 rounded-lg border border-destructive/20 space-y-1.5">
                <p>{error}</p>
                {errorCode === "throttled" && (
                  <p>
                    <Link href="/forgot-password" className="font-semibold underline underline-offset-2">
                      Reset your password
                    </Link>
                  </p>
                )}
                {errorCode === "no_account" && (
                  <p>
                    <Link href={registerHref} className="font-semibold underline underline-offset-2">
                      Create an account with this email
                    </Link>
                  </p>
                )}
              </div>
            )}
            
            <div className="space-y-4">
              <div>
                <label htmlFor="email" className="sr-only">Email address</label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  className="block w-full rounded-xl border border-border bg-secondary/50 px-4 py-3.5 text-foreground placeholder-muted-foreground focus:border-primary focus:bg-background focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all sm:text-sm"
                  placeholder="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="relative">
                <label htmlFor="password" className="sr-only">Password</label>
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  className="block w-full rounded-xl border border-border bg-secondary/50 px-4 py-3.5 pr-12 text-foreground placeholder-muted-foreground focus:border-primary focus:bg-background focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all sm:text-sm"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <Link
                href="/forgot-password"
                className="text-sm font-semibold text-primary hover:text-primary/80 transition-colors"
              >
                Forgot password?
              </Link>
              <button
                type="submit"
                disabled={isLoading}
                className="group relative flex justify-center rounded-xl border border-transparent bg-primary px-6 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:opacity-50 transition-colors shadow-sm"
              >
                {isLoading ? "Signing in..." : "Sign in"}
              </button>
            </div>
          </form>
          )}
          
          <div className="relative mt-8">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="bg-background px-4 text-muted-foreground font-medium">Or continue with</span>
            </div>
          </div>

          {/* Google Sign-In Button */}
          <div className="mt-8 space-y-4">
            <Script
              src="https://accounts.google.com/gsi/client"
              strategy="afterInteractive"
              onLoad={() => setGisReady(true)}
            />
            <button
              onClick={handleGoogleSignIn}
              disabled={googleLoading}
              className="flex w-full justify-center items-center gap-3 rounded-xl border border-border bg-background px-4 py-3.5 text-sm font-bold text-foreground hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:opacity-50 transition-colors shadow-sm"
            >
              {googleLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin text-primary" />
                  Connecting to Google...
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                  Continue with Google
                </>
              )}
            </button>
          </div>

          <div className="text-sm text-center flex flex-col sm:flex-row justify-center gap-4 sm:gap-8 mt-8">
            <Link href={registerHref} className="font-semibold text-primary hover:text-primary/80 transition-colors">
              Don&apos;t have an account? Sign up
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-background"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>}>
      <LoginForm />
    </Suspense>
  );
}
