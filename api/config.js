// Gives the browser the database address and its public ("publishable") key.
// Both are set in Vercel, never in the code. Until they are set, sign-in stays switched off.
module.exports = (req, res) => {
  const url = process.env.SUPABASE_URL || "";
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  res.setHeader("Cache-Control", "no-store");
  // Only a publishable key may reach a browser, so refuse a secret one pasted in by mistake.
  if (!url || !key.startsWith("sb_publishable_")) return res.status(503).json({ error: "not_configured" });
  res.status(200).json({ url, key });
};
