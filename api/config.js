// Gives the browser the database address and its public ("publishable") key.
// Both are set in Vercel, never in the code. Until they are set, sign-in stays switched off.
module.exports = (req, res) => {
  const url = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
  res.setHeader("Cache-Control", "no-store");
  // Only a publishable key may reach a browser, so refuse a secret one pasted in by mistake.
  const problem = !url ? "SUPABASE_URL is missing or empty."
    : !/^https?:\/\/[^\s/]+$/.test(url) ? "SUPABASE_URL isn't a plain web address starting with https://."
    : !key ? "SUPABASE_PUBLISHABLE_KEY is missing or empty."
    : !key.startsWith("sb_publishable_") ? "SUPABASE_PUBLISHABLE_KEY doesn't start with sb_publishable_."
    : "";
  // Names the setting, never its value, and only on test versions.
  if (problem) return res.status(503).json({ error: "not_configured", problem: process.env.VERCEL_ENV === "production" ? undefined : problem });
  res.status(200).json({ url, key });
};
