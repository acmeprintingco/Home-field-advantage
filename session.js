// Sign-in by emailed code. Shared by every real (non-demo) page.
// Needs vendor/supabase-js loaded first.
const HFA = (() => {
  let connecting;

  function connect() {
    return connecting = connecting || (async () => {
      const r = await fetch("/api/config");
      if (!r.headers.get("content-type")?.includes("json")) throw new Error(`/api/config answered ${r.status} without settings`);
      const c = await r.json();
      if (!c.url || !c.key) throw Object.assign(new Error("Sign-in is not set up"), { code: "not_configured", problem: c.problem });
      return supabase.createClient(c.url, c.key, { auth: { storageKey: "hfa-session", detectSessionInUrl: false } });
    })().catch(e => { connecting = null; throw e; });
  }
  const check = ({ data, error }) => { if (error) throw error; return data; };

  return {
    connect,
    async sendCode(email) { check(await (await connect()).auth.signInWithOtp({ email })); },
    async verifyCode(email, token) { check(await (await connect()).auth.verifyOtp({ email, token, type: "email" })); },
    async signedIn() { return !!check(await (await connect()).auth.getSession()).session; },
    // {email, owner, schools, teams, businesses, passes}: what this person can open. The database decides.
    async access() { return check(await (await connect()).rpc("my_access")); },
    // This device only, so signing out on a shared computer doesn't sign the person out of their phone.
    async signOut() { check(await (await connect()).auth.signOut({ scope: "local" })); }
  };
})();
