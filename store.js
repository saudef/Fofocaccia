// FoFocaccia Tracker — sign-in and the shared live store (Supabase).
// Exposes window.FofoStore = { configured, connect(), signOut(), email }.
// connect() shows the sign-in screen until someone signs in, then resolves with a tiny
// document-store API (doc / collection, get / set / delete / onSnapshot) that the tracker uses.
(() => {
"use strict";
const cfg = window.FOFO_CONFIG || {};
const configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase && window.supabase.createClient);
let sb = null;
const client = () => sb || (sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY));
const fromResetEmail = /[#&]type=recovery\b/.test(location.hash || ""); // read before the client takes the reset link's details out of the address
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

// ---------- document store on one table: docs(path, collection, data) ----------
function makeDb(){
  const db = client();
  const docCbs = new Map();   // path -> Set(cb)
  const colls  = new Map();   // collection -> {rows: Map(id -> data), cbs: Set(cb)}
  const splitPath = p => { const i = p.indexOf("/"); return [p.slice(0, i), p.slice(i + 1)]; };
  const snap = (path, data) => ({ exists: data != null, id: splitPath(path)[1], data: () => data });
  const emitColl = name => { const c = colls.get(name); if (!c) return; const docs = [...c.rows].map(([id, data]) => ({ id, data: () => data })); c.cbs.forEach(cb => cb({ docs })); };
  const apply = (path, data) => { // update local mirrors and tell listeners
    (docCbs.get(path) || []).forEach(cb => cb(snap(path, data)));
    const [name, id] = splitPath(path); const c = colls.get(name);
    if (c){ if (data == null) c.rows.delete(id); else c.rows.set(id, data); emitColl(name); } };
  let live = false, joined = false, lastSync = 0, writes = 0;
  // A screen that slept, lost its connection or sat in the background misses the changes made meanwhile, and they are not sent again.
  // So when it wakes, comes back online or reconnects, it reads everything it follows afresh.
  const resync = force => { if (!live || (!force && Date.now() - lastSync < 5000)) return; lastSync = Date.now(); const w = writes;
    colls.forEach((c, name) => db.from("docs").select("path,data").eq("collection", name).then(({ data, error }) => { if (error || !data) return;
      if (w !== writes){ setTimeout(() => resync(true), 1500); return; } // something was saved from here meanwhile: read again rather than show the older list
      c.rows = new Map(data.map(r => [splitPath(r.path)[1], r.data])); emitColl(name); }, () => {}));
    docCbs.forEach((cbs, path) => { if (cbs.size) db.from("docs").select("data").eq("path", path).maybeSingle().then(({ data, error }) => { if (!error && w === writes) cbs.forEach(cb => cb(snap(path, data ? data.data : null))); }, () => {}); }); };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (!document.hidden) resync(); });
  if (typeof window !== "undefined") window.addEventListener("online", () => resync());
  const goLive = () => { if (live) return; live = true;
    db.channel("docs-live").on("postgres_changes", { event: "*", schema: "public", table: "docs" }, p => {
      const row = p.eventType === "DELETE" ? p.old : p.new; if (!row || !row.path) return;
      apply(row.path, p.eventType === "DELETE" ? null : row.data);
    }).subscribe(st => { if (st === "SUBSCRIBED"){ if (joined) resync(); joined = true; } }); };
  const doc = path => ({
    async get(){ const { data, error } = await db.from("docs").select("data").eq("path", path).maybeSingle(); if (error) throw error; return snap(path, data ? data.data : null); },
    async set(body){ const { error } = await db.from("docs").upsert({ path, data: body }, { onConflict: "path" }); if (error) throw error; writes++; apply(path, body); },
    async delete(){ const { error } = await db.from("docs").delete().eq("path", path); if (error) throw error; writes++; apply(path, null); },
    onSnapshot(cb, onErr){ goLive(); if (!docCbs.has(path)) docCbs.set(path, new Set()); docCbs.get(path).add(cb);
      this.get().then(cb).catch(onErr || console.warn); return () => docCbs.get(path).delete(cb); }
  });
  const collection = name => ({
    doc: id => doc(name + "/" + id),
    onSnapshot(cb, onErr){ goLive(); let c = colls.get(name); if (!c){ c = { rows: new Map(), cbs: new Set() }; colls.set(name, c); } c.cbs.add(cb);
      db.from("docs").select("path,data").eq("collection", name).then(({ data, error }) => { if (error){ (onErr || console.warn)(error); return; }
        c.rows = new Map(data.map(r => [splitPath(r.path)[1], r.data])); emitColl(name); });
      return () => c.cbs.delete(cb); }
  });
  const bulkSet = async rows => { // [{path, data}] in chunks; used by the backup importer
    for (let i = 0; i < rows.length; i += 200){ const part = rows.slice(i, i + 200); const { error } = await db.from("docs").upsert(part.map(r => ({ path: r.path, data: r.data })), { onConflict: "path" }); if (error) throw error; writes++; part.forEach(r => apply(r.path, r.data)); } };
  return { doc, collection, bulkSet };
}

// ---------- private links ----------
// A private link is the page's address with a key after it: #k~KEY, #baker~KEY or #packaging~KEY. The key is one account's email and password, encoded, so opening the link signs that account in with no sign-in screen. Whoever holds the link holds that sign-in.
const b64 = { to: t => btoa(unescape(encodeURIComponent(t))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), from: t => decodeURIComponent(escape(atob(t.replace(/-/g, "+").replace(/_/g, "/")))) };
const linkKey = (em, pw) => b64.to(JSON.stringify([em, pw]));
function readLink(){ const m = (location.hash || "").match(/^#(?:k|baker|packaging)~([A-Za-z0-9_-]+)$/); if (!m) return null; try { const a = JSON.parse(b64.from(m[1])); return Array.isArray(a) && a[0] && a[1] ? { em: String(a[0]), pw: String(a[1]) } : null; } catch (e){ return null; } }
function linksHtml(em, pw){ const k = linkKey(em, pw), dir = new URL("./", location.href).href, booth = new URL("booth.html", location.href).href;
  const row = (label, url) => `<label style="display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted)">${label}<span style="display:flex;gap:6px"><input class="in" readonly value="${esc(url)}" data-link style="flex:1;min-width:0;font-size:13px;padding:8px 10px" onfocus="this.select()"><button class="btn sec" type="button" data-copy>Copy</button></span></label>`;
  return `<div style="max-width:560px;margin:40px auto"><div class="panel"><h2 style="font-size:22px;margin-bottom:4px">Your private links</h2>
    <p class="note" style="margin:0 0 12px">Each link opens without the sign-in screen, signed in as <b>${esc(em)}</b>. Open a link on the device that needs it and save it there: a bookmark, or Share → Add to Home Screen on an iPad.</p>
    <div id="linkList" style="display:grid;gap:10px">${row("Till", booth + "#k~" + k)}${row("Baker's iPad", booth + "#baker~" + k)}${row("Packaging iPad", booth + "#packaging~" + k)}${row("Tracker and Owner overview", dir + "#k~" + k)}</div>
    <p class="note" style="margin:12px 0 0">Treat a link like the password itself: anyone who gets one is signed in as this account. For the stand's iPads, make the links from a staff sign-in, which opens the booth only. Changing this account's password switches all of its links off; make new ones here afterwards.</p>
    <p id="loginMsg" class="note" style="margin:10px 0 0;min-height:1.2em"></p>
    <button class="btn" type="button" id="linkGo" style="font-size:15px;padding:10px;width:100%">Continue on this device</button></div></div>`; }

// ---------- sign-in screen ----------
function loginHtml(mode, msg, bad){
  const biz = esc(cfg.BUSINESS || "FoFocaccia");
  const field = (id, label, type, extra="") => `<label style="display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted)">${label}<input class="in" id="${id}" type="${type}" ${extra} style="width:100%;font-size:15px;padding:9px 10px"></label>`;
  const body = mode === "recover"
    ? `<p class="note">Choose a new password for your account.</p>${field("pw", "New password", "password", 'autocomplete="new-password" minlength="6" required')}<button class="btn" type="submit" style="font-size:15px;padding:10px">Save password</button>`
    : mode === "link"
    ? `<p class="note">Type the email and password one last time. You get links that open the till, the baker's and packaging screens and the Tracker with no sign-in screen.</p>${field("em", "Email", "email", 'autocomplete="email" required')}${field("pw", "Password", "password", 'autocomplete="current-password" minlength="6" required')}<button class="btn" type="submit" style="font-size:15px;padding:10px">Make my links</button><button class="btn sec" type="button" data-mode="in">Back to sign in</button>`
    : mode === "reset"
    ? `<p class="note">We will email you a link to set a new password.</p>${field("em", "Email", "email", 'autocomplete="email" required')}<button class="btn" type="submit" style="font-size:15px;padding:10px">Send reset link</button><button class="btn sec" type="button" data-mode="in">Back to sign in</button>`
    : `${field("em", "Email", "email", 'autocomplete="email" required')}${field("pw", "Password", "password", `autocomplete="${mode === "up" ? "new-password" : "current-password"}" minlength="6" required`)}
       <button class="btn" type="submit" style="font-size:15px;padding:10px">${mode === "up" ? "Create account" : "Sign in"}</button>
       <div class="row" style="justify-content:space-between;font-size:13px">${cfg.ALLOW_SIGNUP === false ? "<span></span>" : `<button class="btn sec" type="button" data-mode="${mode === "up" ? "in" : "up"}">${mode === "up" ? "I already have an account" : "Create an account"}</button>`}<button class="btn sec" type="button" data-mode="reset">Forgot password?</button></div>
       <button class="btn sec" type="button" data-mode="link" style="font-size:13px">Open without signing in: make a private link</button>`;
  return `<div style="max-width:380px;margin:40px auto"><div class="panel"><h2 style="font-size:22px;margin-bottom:4px">${mode === "up" ? "Create your account" : mode === "recover" ? "New password" : mode === "reset" ? "Reset password" : mode === "link" ? "Private link" : "Sign in"}</h2>
    <p class="note" style="margin:0 0 12px">${biz} books. Everyone who signs in works on the same live numbers.</p>
    <form id="loginForm" style="display:grid;gap:10px">${body}</form>
    <p id="loginMsg" class="note" style="margin:10px 0 0;min-height:1.2em;${bad ? "color:var(--red)" : ""}">${esc(msg || "")}</p></div></div>`;
}
function connect(){
  return new Promise(resolve => {
    const db = client();
    let mode = fromResetEmail ? "recover" : "in", done = false, hold = false; const link = fromResetEmail ? null : readLink(); /* hold: a sign-in is being turned into links, or a private link is being tried: do not open the app yet */
    const finish = session => { if (done || !session) return; done = true; const who = session.user.email || "guest"; /* a visitor let in by the public link has no email */ FofoStore.email = who; resolve({ db: makeDb(), email: who }); };
    const show = (msg, bad) => { const keep = ($("#em") || {}).value || ""; $("#view").innerHTML = loginHtml(mode, msg, bad); if ($("#em")) $("#em").value = keep; const st = $("#status"); if (st) st.textContent = "sign in to continue";
      $("#loginForm").addEventListener("click", e => { const b = e.target.closest("[data-mode]"); if (!b) return; mode = b.dataset.mode; show(); });
      $("#loginForm").addEventListener("submit", submit); const f = $("#em") || $("#pw"); if (f) f.focus(); };
    const showLinks = (em, pw, session) => { hold = true; $("#view").innerHTML = linksHtml(em, pw); const st = $("#status"); if (st) st.textContent = "private links";
      $("#linkList").addEventListener("click", async e => { const b = e.target.closest("[data-copy]"); if (!b) return; const inp = b.parentElement.querySelector("[data-link]"); inp.select(); let ok = false; try { await navigator.clipboard.writeText(inp.value); ok = true; } catch (err){ try { ok = document.execCommand("copy"); } catch (e2){} } $("#loginMsg").textContent = ok ? "Copied. Send it to the device that needs it." : "Press and hold the link to copy it."; });
      $("#linkGo").addEventListener("click", () => { hold = false; finish(session); }); };
    const submit = async e => { e.preventDefault(); const em = ($("#em") || {}).value, pw = ($("#pw") || {}).value; const btn = e.target.querySelector("[type=submit]"); btn.disabled = true; $("#loginMsg").textContent = "…";
      try {
        if (mode === "in"){ const { error } = await db.auth.signInWithPassword({ email: em, password: pw }); if (error) throw error; }
        else if (mode === "up"){ const { data, error } = await db.auth.signUp({ email: em, password: pw, options: { emailRedirectTo: location.origin + location.pathname } }); if (error) throw error;
          if (!data.session){ mode = "in"; show("Account created. Check your email for the confirmation link, then sign in.", false); return; } }
        else if (mode === "link"){ hold = true; const { data, error } = await db.auth.signInWithPassword({ email: em, password: pw }); if (error){ hold = false; throw error; } showLinks(data.session.user.email || em, pw, data.session); return; }
        else if (mode === "reset"){ const { error } = await db.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname }); if (error) throw error; mode = "in"; show("If that address has an account, a reset link is on its way.", false); return; }
        else if (mode === "recover"){ const { error } = await db.auth.updateUser({ password: pw }); if (error) throw error; const { data } = await db.auth.getSession(); if (data.session && data.session.user.email) showLinks(data.session.user.email, pw, data.session); else { hold = false; finish(data.session); } return; }
      } catch (err){ show(err.message || String(err), true); return; }
    };
    db.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY"){ mode = "recover"; hold = true; show("", false); return; }
      if (event === "SIGNED_OUT"){ if (done) location.reload(); return; }
      if (session && !hold) finish(session);
    });
    const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
    hold = !!link || fromResetEmail || !!cfg.OPEN_ACCESS; // arriving from a reset email: the new-password form comes first, the app only after the password is saved
    db.auth.getSession().then(async ({ data }) => { let session = data.session;
      if (mode === "recover"){ if (session){ if (!$("#loginForm")) show("", false); } else { mode = "in"; hold = false; show("This reset link has expired or was already used. Ask for a new one with Forgot password.", true); } return; }
      if (link && mode !== "recover" && !(session && same(session.user.email, link.em))){ // a private link signs its own account in, whoever was signed in on this device before
        const r = await db.auth.signInWithPassword({ email: link.em, password: link.pw }).catch(e => ({ error: e }));
        if (r.error || !r.data || !r.data.session){ hold = false; if (session) return finish(session); if (!done) show(/invalid|credential/i.test((r.error || {}).message || "") ? "This private link no longer works. Sign in with the password, then make a new link." : "Could not sign in with this private link: " + ((r.error || {}).message || "no connection") + ".", true); return; }
        session = r.data.session; }
      if (!session && cfg.OPEN_ACCESS){ // public link: no sign-in screen, the page lets every visitor in as a guest. Needs "Allow anonymous sign-ins" switched on in Supabase.
        const r = await db.auth.signInAnonymously().catch(e => ({ error: e }));
        if (r.error || !r.data || !r.data.session){ hold = false; if (!done) show(/anonymous|disabled/i.test((r.error || {}).message || "") ? "Opening without sign-in is not switched on yet: in Supabase, turn on Allow anonymous sign-ins." : "Could not open without sign-in: " + ((r.error || {}).message || "no connection") + ".", true); return; }
        session = r.data.session; }
      hold = false;
      if (session) finish(session); else if (!done) show(); });
  });
}
async function signOut(){ try { await client().auth.signOut(); } catch (e){} location.reload(); }
// Call one of the project's Edge Functions as the signed-in user; resolves with its JSON, or throws with its error text.
async function invoke(name, body){
  const { data, error } = await client().functions.invoke(name, { body });
  if (error){ let msg = error.message || String(error); try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (e){} const err = new Error(msg); err.status = error.context && error.context.status; throw err; }
  return data;
}
const FofoStore = { configured, connect, signOut, invoke: configured ? invoke : null, email: null };
window.FofoStore = FofoStore;
})();
