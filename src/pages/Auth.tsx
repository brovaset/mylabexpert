import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type View = "login" | "signup" | "forgot";
type ThrottleAction = "login" | "reset" | "signup";

const LOCAL_LOCKOUT_KEY = "auth_lockout_v1";
const MAX_LOCAL_FAILS = 5;
const LOCAL_LOCKOUT_MINUTES = 15;

type LocalLockout = { email: string; failures: number; lockedUntil: number | null };

function readLocalLockout(email: string): LocalLockout {
  try {
    const raw = localStorage.getItem(LOCAL_LOCKOUT_KEY);
    if (!raw) return { email, failures: 0, lockedUntil: null };
    const parsed: LocalLockout = JSON.parse(raw);
    if (parsed.email !== email) return { email, failures: 0, lockedUntil: null };
    return parsed;
  } catch {
    return { email, failures: 0, lockedUntil: null };
  }
}

function writeLocalLockout(state: LocalLockout) {
  try {
    localStorage.setItem(LOCAL_LOCKOUT_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

function clearLocalLockout() {
  try {
    localStorage.removeItem(LOCAL_LOCKOUT_KEY);
  } catch {
    /* ignore */
  }
}

async function callThrottle(
  action: ThrottleAction,
  email: string,
  mode: "check" | "fail",
): Promise<{ allowed: boolean; retryAfter: number }> {
  try {
    const { data, error } = await supabase.functions.invoke("auth-throttle", {
      body: { action, email, mode },
    });
    if (error) {
      // Fail open on transport errors so users aren't locked out by infra issues
      console.warn("auth-throttle error, failing open:", error.message);
      return { allowed: true, retryAfter: 0 };
    }
    return {
      allowed: data?.allowed ?? true,
      retryAfter: data?.retry_after_seconds ?? 0,
    };
  } catch (e) {
    console.warn("auth-throttle threw, failing open:", e);
    return { allowed: true, retryAfter: 0 };
  }
}

function formatRetry(seconds: number): string {
  if (seconds <= 60) return `${seconds} seconds`;
  const mins = Math.ceil(seconds / 60);
  return `${mins} minute${mins === 1 ? "" : "s"}`;
}

const Auth = () => {
  const [view, setView] = useState<View>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: window.location.origin,
      });
      if (result.error) {
        throw result.error;
      }
      if (result.redirected) return;
      navigate("/history");
    } catch (error: any) {
      toast({
        title: "Google sign-in failed",
        description: error.message || "Something went wrong. Please try again.",
        variant: "destructive",
      });
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const action: ThrottleAction =
      view === "login" ? "login" : view === "forgot" ? "reset" : "signup";
    const normalizedEmail = email.trim().toLowerCase();

    try {
      // --- 1. Local UI lockout (instant feedback, easy bypass) ---
      const local = readLocalLockout(normalizedEmail);
      if (local.lockedUntil && Date.now() < local.lockedUntil) {
        const secs = Math.ceil((local.lockedUntil - Date.now()) / 1000);
        toast({
          title: "Too many attempts",
          description: `Please wait ${formatRetry(secs)} before trying again.`,
          variant: "destructive",
        });
        return;
      }

      // --- 2. Server-enforced throttle check (per IP + per email) ---
      const pre = await callThrottle(action, normalizedEmail, "check");
      if (!pre.allowed) {
        toast({
          title: "Too many attempts",
          description: `Please wait ${formatRetry(pre.retryAfter)} before trying again.`,
          variant: "destructive",
        });
        return;
      }

      // --- 3. Run the actual auth call ---
      if (view === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        clearLocalLockout();
        toast({
          title: "Check your email",
          description: "If that account exists, we've sent a password reset link.",
        });
        setView("login");
      } else if (view === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (error) throw error;
        clearLocalLockout();
        navigate("/history");
      } else {
        const { error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        clearLocalLockout();
        toast({
          title: "Account created!",
          description: "Check your email to confirm your account.",
        });
      }
    } catch (error: any) {
      // --- 4. On failure, record on server + bump local counter ---
      try {
        await callThrottle(action, normalizedEmail, "fail");
      } catch {
        /* ignore */
      }

      const prev = readLocalLockout(normalizedEmail);
      const failures = prev.failures + 1;
      const lockedUntil =
        failures >= MAX_LOCAL_FAILS ? Date.now() + LOCAL_LOCKOUT_MINUTES * 60 * 1000 : null;
      writeLocalLockout({ email: normalizedEmail, failures, lockedUntil });

      if (lockedUntil) {
        toast({
          title: "Too many failed attempts",
          description: `Account temporarily locked. Try again in ${LOCAL_LOCKOUT_MINUTES} minutes or reset your password.`,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Error",
          description: error.message,
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const title = view === "login" ? "Welcome back" : view === "signup" ? "Create an account" : "Reset your password";
  const subtitle = view === "login"
    ? "Sign in to view your saved lab results."
    : view === "signup"
    ? "Sign up to save and track your lab results over time."
    : "Enter your email and we'll send you a reset link.";

  return (
    <div className="min-h-screen flex flex-col">
      <header className="px-5 sm:px-8 py-4 flex items-center max-w-6xl mx-auto w-full">
        <button onClick={() => navigate("/")} className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-5 h-5" />
          <span className="text-2xl font-bold text-primary font-heading">MyLEx</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 sm:px-8">
        <div className="w-full max-w-sm">
          <h1 className="text-3xl font-bold font-heading mb-2">{title}</h1>
          <p className="text-muted-foreground mb-8 text-base leading-relaxed">{subtitle}</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>
            {view !== "forgot" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  {view === "login" && (
                    <button
                      type="button"
                      onClick={() => setView("forgot")}
                      className="text-xs text-primary hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  minLength={6}
                />
              </div>
            )}
            <Button type="submit" className="w-full rounded-full text-base py-6" disabled={loading}>
              {loading && <Loader2 className="w-5 h-5 animate-spin" />}
              {view === "login" ? "Sign In" : view === "signup" ? "Sign Up" : "Send Reset Link"}
            </Button>
          </form>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">Or continue with</span>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full rounded-full text-base py-6"
            onClick={handleGoogleSignIn}
            disabled={googleLoading}
          >
            {googleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
              </svg>
            )}
            Sign in with Google
          </Button>

          <p className="text-center text-sm text-muted-foreground mt-6">
            {view === "login" ? (
              <>
                Don't have an account?{" "}
                <button onClick={() => setView("signup")} className="text-primary font-semibold hover:underline">
                  Sign Up
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button onClick={() => setView("login")} className="text-primary font-semibold hover:underline">
                  Sign In
                </button>
              </>
            )}
          </p>
        </div>
      </main>
    </div>
  );
};

export default Auth;
