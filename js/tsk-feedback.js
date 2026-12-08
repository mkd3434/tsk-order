/* Turkish Stars Kebab — customer ideas box (8 Dec 2026).
   Sends answers to the Wix standalone form "Customer ideas" (62497241-5fd4-4d4c-9642-d364fe7b22df).
   Read them in Wix: Customers & Leads → Forms & Submissions → Customer ideas. */
const CLIENT_ID = "82fe5446-1397-4074-a231-7b605ab773a1";
const FORM_ID = "62497241-5fd4-4d4c-9642-d364fe7b22df";
const FIELD_IDEA = "long_answer_82f9";
const FIELD_WHERE = "short_answer_6b73";
const API = "https://www.wixapis.com";

let anon = null;
async function token() {
  try {
    const t = JSON.parse(localStorage.getItem("wix-visitor-" + CLIENT_ID) || "null");
    if (t && t.accessToken && t.expiresAt > Date.now() + 60000) return t.accessToken;
  } catch (e) {}
  if (anon && anon.exp > Date.now() + 60000) return anon.tok;
  const r = await fetch(API + "/oauth2/token", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId: CLIENT_ID, grantType: "anonymous" })
  });
  if (!r.ok) throw new Error("token " + r.status);
  const j = await r.json();
  anon = { tok: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return anon.tok;
}

export async function sendIdea(text, where) {
  const idea = String(text || "").trim().slice(0, 1000);
  if (idea.length < 2) throw new Error("empty");
  const r = await fetch(API + "/form-submission-service/v4/submissions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: await token() },
    body: JSON.stringify({ submission: { formId: FORM_ID, submissions: { [FIELD_IDEA]: idea, [FIELD_WHERE]: String(where || "").slice(0, 80) } } })
  });
  if (!r.ok) throw new Error("send " + r.status);
  try { if (window.tskTrack) window.tskTrack("idea", { where: where }); } catch (e) {}
  return true;
}
