import React, { useState } from 'react';
import { useMusic } from '../context/MusicContext';
import { Radio, CheckCircle2, AlertCircle } from 'lucide-react';

export const AuthGate: React.FC = () => {
  const { signInWithGoogle, authError, clearAuthError, continueOfflinePreview } = useMusic();
  const [isLoading, setIsLoading] = useState(false);

  const handleSignIn = async () => {
    clearAuthError();
    setIsLoading(true);
    try {
      await signInWithGoogle();
    } finally {
      setIsLoading(false);
    }
  };

  const canOfferLocalPreview = Boolean(
    authError && /popup|authorized|domain/i.test(authError)
  );

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col justify-center items-center p-4 relative overflow-hidden select-none">
      {/* Background ambient glows */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-gradient-to-tr from-cyan-500/10 via-violet-600/10 to-pink-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 max-w-md w-full bg-neutral-900/90 border border-neutral-800 rounded-3xl p-8 shadow-2xl backdrop-blur-xl text-center space-y-6">
        {/* Brand Icon */}
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-cyan-500 to-violet-600 flex items-center justify-center mx-auto shadow-xl shadow-cyan-500/20">
          <Radio className="w-8 h-8 text-white" />
        </div>

        {/* Title & Tagline */}
        <div className="space-y-2">
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            AetherWave
          </h1>
          <p className="text-xs text-neutral-400 max-w-xs mx-auto">
            The premier decentralized publishing & streaming platform for AI music, AudioMod audio DSP, and Waves video shorts.
          </p>
        </div>

        {/* Core Pillars */}
        <div className="space-y-2.5 text-left text-xs text-neutral-300 bg-neutral-950/70 p-4 rounded-2xl border border-neutral-800/80 font-mono">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>Drop your real music files & stream in-browser</span>
          </div>
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0" />
            <span>Post & watch Waves video shorts (&le; 1 min)</span>
          </div>
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-pink-400 shrink-0" />
            <span>Real-time AudioMod DSP effects (8D, Bass, Lo-Fi)</span>
          </div>
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Community voting, charts & creator analytics</span>
          </div>
        </div>

        {authError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 text-left text-xs text-red-200 bg-red-950/50 border border-red-800/70 rounded-xl p-3.5 select-text"
          >
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{authError}</span>
          </div>
        )}

        {/* Mandatory Sign In Button */}
        <div className="space-y-3 pt-1">
          <button
            type="button"
            onClick={handleSignIn}
            disabled={isLoading}
            className="w-full flex items-center justify-center gap-3 py-3.5 px-6 rounded-xl bg-white hover:bg-neutral-100 text-neutral-950 font-bold text-sm shadow-xl transition-all active:scale-[0.98] disabled:opacity-50"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>{isLoading ? 'Authenticating...' : 'Continue with Google'}</span>
          </button>

          {canOfferLocalPreview && (
            <div className="space-y-1">
              <button
                type="button"
                onClick={continueOfflinePreview}
                className="w-full py-2.5 px-4 rounded-xl bg-neutral-800/80 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-semibold transition-colors"
              >
                Continue in local-only preview
              </button>
              <p className="text-[10px] text-neutral-500">
                Local preview stays on this browser and will not sync published songs to other accounts.
              </p>
            </div>
          )}

          <p className="text-[11px] text-neutral-500 font-mono">
            Sign in with Google to publish audio, see shared releases, vote, and follow artists.
          </p>
        </div>
      </div>
    </div>
  );
};
