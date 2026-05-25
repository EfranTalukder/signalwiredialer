import { redirect } from "next/navigation";
import { createSession, isAuthed, verifyPassword } from "@/lib/auth";

async function login(formData: FormData) {
  "use server";
  const password = String(formData.get("password") ?? "");
  const ok = await verifyPassword(password);
  if (!ok) redirect("/login?error=1");
  await createSession();
  redirect("/dialer");
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await isAuthed()) redirect("/dialer");
  const sp = await searchParams;

  return (
    <main className="min-h-screen grid place-items-center bg-bg text-text px-4 py-12 relative overflow-hidden">
      {/* Subtle background glow effect */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-accent/5 rounded-full blur-[120px] pointer-events-none" />

      <form
        action={login}
        className="w-full max-w-[380px] bg-surface/80 backdrop-blur-xl border border-border/60 rounded-3xl p-8 sm:p-10 shadow-card relative z-10 animate-slide-up"
        style={{
          boxShadow: "0 24px 48px -12px rgba(0,0,0,0.18), 0 0 0 1px rgba(255,255,255,0.02) inset"
        }}
      >
        <div className="w-12 h-12 bg-elevated rounded-2xl flex items-center justify-center mb-6 border border-border/50 shadow-inner">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-accent"
          >
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
          </svg>
        </div>
        
        <h1 className="text-2xl font-semibold tracking-tight mb-1.5">Dialer Pro</h1>
        <p className="text-sm text-muted mb-8">Enter your password to continue</p>
        
        <div className="space-y-4">
          <div>
            <label className="text-[10px] uppercase tracking-[0.15em] text-muted font-medium block mb-1.5 ml-1">
              Password
            </label>
            <input
              type="password"
              name="password"
              required
              autoFocus
              className="input w-full bg-elevated/50 py-3 transition-all duration-200"
              placeholder="••••••••"
            />
          </div>
          
          {sp.error && (
            <p className="text-[13px] text-danger animate-fade-in bg-danger/10 border border-danger/20 rounded-xl px-3 py-2">
              Incorrect password. Please try again.
            </p>
          )}
        </div>

        <button
          type="submit"
          className="mt-8 w-full btn btn-primary py-3 text-base shadow-glow hover:shadow-card-hover"
        >
          Sign in
        </button>
      </form>
    </main>
  );
}
