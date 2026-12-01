import { createClient, type SupportedStorage } from "@supabase/supabase-js";

const storageKey = "it-recovery-pkce";
const verifierKey = `${storageKey}-code-verifier`;

export function createRecoveryClient(verifier?: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;

  let current = verifier;
  let captured: string | undefined;
  const storage: SupportedStorage = {
    getItem: (name) => name === verifierKey ? current ?? null : null,
    setItem(name, value) {
      if (name === verifierKey) current = captured = value;
    },
    removeItem(name) {
      if (name === verifierKey) current = undefined;
    },
  };

  const { auth } = createClient(url, key, {
    auth: {
      storage,
      storageKey,
      flowType: "pkce",
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: true,
    },
  });
  return { auth, capturedVerifier: () => captured };
}
