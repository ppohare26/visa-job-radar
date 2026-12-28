// Visa Job Radar: the page. Everything runs in the visitor's browser: the resume is read here and
// never sent anywhere, and only the profile and choices the visitor can see are saved (in localStorage).

import { SKILLS, FAMILIES, findSkills } from "./skills.js";
import { profileFromText, rankJobs, scoreJob } from "./match.js";
import { readResumeFile } from "./resume-file.js";
import { payChecks } from "./pay-check.js";
import {
  STATUSES, VISA, VISA_FILTERS, AGES, loadState, saveState, countryCounts, filterRanked, emptyHint,
  setStatus, trackedRows, toCSV, aiPrompt, postedLabel, tidyLocation, recordsText, listsUsed, shareHash, readShareHash,
} from "./app-core.js";

const PAGE = 50;
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const plural = (n, one, many = one + "s") => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const saved = loadState(globalThis.localStorage);
const state = {
  ...saved,
  hidden: new Set(saved.hidden),
  jobs: [],
  byId: new Map(),
  meta: null,
  rules: null, // visa-rules.json: salary minimums for the pay check in Details
  loaded: false,
  loadError: "",
  ranked: [],
  tab: "matches",
  shown: PAGE,
  open: new Set(), // jobs whose Details are open
  rows: [],
};
const persist = () => { if (!saveState(globalThis.localStorage, state)) toast("This browser isn't letting the page save, so your choices won't be remembered."); };

// ---------- Resume ----------
async function useText(text, label) {
  const p = profileFromText(text);
  state.profile = { skills: p.skills, years: p.years, families: p.families, manages: p.manages };
  state.hasProfile = true;
  state.yearsSource = p.yearsSource;
  persist();
  rerank();
  renderProfile();
  render();
  const yrs = p.yearsSource === "none" ? "but couldn't tell your years of experience, so please enter them" : `and ${plural(p.years, "year")} of experience`;
  status(`${label}: found ${plural(p.skills.length, "skill")} ${yrs}. Check your profile below. Your matches are updated.`);
  $("#step-profile").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

async function handleFile(file) {
  if (!file) return;
  status(`Reading ${file.name}…`, "busy");
  try {
    await useText(await readResumeFile(file), file.name);
  } catch (e) {
    status(e.message || "We couldn't read that file. Try pasting the text instead.", "error");
  }
}

function status(msg, kind = "") {
  const el = $("#file-status");
  el.textContent = msg;
  el.className = `status ${kind}`;
}

// ---------- Ranking ----------
function rerank() {
  state.ranked = rankJobs(state.jobs, state.profile);
  state.scoreById = new Map(state.ranked.map((r) => [r.job.id, r.score]));
}
const scoreOf = (job) => state.scoreById?.get(job.id) || scoreJob(job, state.profile);

// ---------- Rendering ----------
function renderProfile() {
  const { skills, years, families, manages } = state.profile;
  $("#chips").innerHTML = skills.length
    ? skills.map((s) => `<li class="chip">${esc(s)}<button type="button" data-skill="${esc(s)}" aria-label="Remove ${esc(s)}">×</button></li>`).join("")
    : `<li class="muted small">No skills yet. Add your resume above, or add skills here.</li>`;
  $("#n-skills").textContent = skills.length ? `(${skills.length})` : "";
  $("#years").value = String(years);
  $("#years-hint").textContent = { dates: "Worked out from the dates in your experience.", stated: "Taken from your resume.", none: "We couldn't tell from your resume. Please enter it." }[state.yearsSource] || "";
  const main = families[0];
  $("#main-family").innerHTML = Object.entries(FAMILIES).map(([k, v]) => `<option value="${k}" ${k === main ? "selected" : ""}>${esc(v)}</option>`).join("");
  $("#other-families").innerHTML = Object.entries(FAMILIES).filter(([k]) => k !== main)
    .map(([k, v]) => `<label class="check"><input type="checkbox" value="${k}" ${families.includes(k) ? "checked" : ""}> ${esc(v)}</label>`).join("");
  $("#manages").checked = manages;
}

function renderPrefs() {
  const p = state.prefs;
  const counts = countryCounts(state.jobs);
  for (const c of p.countries) if (!counts.some((x) => x.country === c)) counts.push({ country: c, count: 0 });
  $("#countries").innerHTML = counts.map(({ country, count }) =>
    `<label class="check"><input type="checkbox" value="${esc(country)}" ${p.countries.includes(country) ? "checked" : ""}> ${esc(country)}${state.loaded ? ` <span class="muted">${count.toLocaleString()}</span>` : ""}</label>`).join("");
  $("#visa").innerHTML = Object.entries(VISA_FILTERS).map(([k, v]) => `<option value="${k}" ${k === p.visa ? "selected" : ""}>${esc(v.label)}</option>`).join("");
  $("#age").innerHTML = AGES.map((d) => `<option value="${d}" ${d === p.age ? "selected" : ""}>${d === 1 ? "1 day" : `${d} days`}</option>`).join("");
  $("#fit").value = p.fit;
  $("#remote-only").checked = p.remoteOnly;
  $("#hide-levels").checked = p.hideLevels;
  $("#q").value = p.q;
}

function skillsHTML(job, score) {
  const mine = new Set(score.matched);
  const list = [...score.matched, ...(job.skills || []).filter((s) => !mine.has(s))];
  const shown = list.slice(0, 8).map((k) => (mine.has(k) ? `<b>${esc(k)}</b>` : esc(k))).join(", ");
  return shown ? shown + (list.length > 8 ? ` <span class="muted">+${list.length - 8}</span>` : "") : `<span class="muted">–</span>`;
}

function recordsHTML(j) {
  const recs = Array.isArray(j.records) ? j.records : [];
  if (!recs.length) return "";
  return `<p class="records-h"><b>Official sponsor records</b></p><ul class="records">${recs.map((r) => `<li><b>${esc(r.country)}:</b> ${esc(r.text)}</li>`).join("")}</ul>`;
}

const dayLabel = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Pay vs. visa minimum: one line per minimum for each country of the job that has rules, then where
// each amount comes from. A country where nothing could be compared gets a single line saying why.
function payHTML(j) {
  const checks = payChecks(j, state.rules);
  if (!checks.length) return "";
  const byCountry = new Map();
  for (const c of checks) byCountry.set(c.country, [...(byCountry.get(c.country) || []), c]);
  const items = [...byCountry].map(([country, cs]) => {
    const same = cs.every((c) => c.result === cs[0].result && c.text === cs[0].text);
    const lines = same && cs.length > 1 && (cs[0].result === "not-compared" || cs[0].result === "stale")
      ? [`<span class="pay-${cs[0].result}">${esc(cs[0].text)}</span>`]
      : cs.map((c) => `<span class="pay-${c.result}">${esc(c.text)}</span>`);
    const sources = [...new Map(cs.map((c) => [c.source, c])).values()]
      .map((c) => `<a href="${esc(c.source)}" target="_blank" rel="noopener noreferrer">${esc(new URL(c.source).hostname)}</a>, checked ${esc(dayLabel(c.checked))}`).join("; ");
    const notes = [...new Set(cs.map((c) => c.note).filter(Boolean))].map(esc).join(" ");
    return `<li><b>${esc(country)}, ${esc(cs[0].scheme)}:</b><br>${lines.join("<br>")}
      <br><span class="muted small">${notes ? `${notes} ` : ""}Source: ${sources}.</span></li>`;
  });
  return `<p class="records-h"><b>Pay vs. visa minimum</b></p><ul class="records pay">${items.join("")}</ul>
    <p class="muted small">A guide, not immigration advice: the real minimum can depend on the job, your age and other conditions. Check the official page.</p>`;
}

function detailHTML({ job: j, score: s, closed }, id) {
  const v = VISA[j.sponsorship] || VISA.unknown;
  const ask = [j.yearsMin != null ? `${j.yearsMin}+ years` : null, j.level && j.level !== "mid" ? `${j.level} level` : null].filter(Boolean).join(", ");
  const app = state.apps[j.id];
  return `<tr class="detail" id="${id}"><td colspan="8"><div class="detail-in">
    <div><h3>Fit ${esc(s.grade)}: ${s.total}/100</h3>
      <p>Skills ${s.parts.skills}/60 · Kind of role ${s.parts.role}/25 · Experience ${s.parts.experience}/15</p>
      <p><b>You have:</b> ${s.matched.length ? esc(s.matched.join(", ")) : "none of the skills it mentions"}</p>
      ${s.missing.length ? `<p><b>It also mentions:</b> ${esc(s.missing.join(", "))}</p>` : ""}
      ${ask ? `<p><b>Asks for:</b> ${esc(ask)}</p>` : ""}
      ${j.salary ? `<p><b>Pay:</b> ${esc(j.salary)}</p>` : ""}
      ${payHTML(j)}</div>
    <div><h3>Visa: ${esc(v.label)}</h3><p>${esc(v.tip)}</p>
      ${j.evidence ? `<blockquote>“${esc(j.evidence)}”</blockquote>` : ""}
      ${recordsHTML(j)}
      <p class="muted small">${closed ? "This posting is no longer listed. " : ""}Always confirm sponsorship with the employer.</p></div>
    ${app ? `<div class="note"><label for="note-${id}"><b>Your note</b></label><textarea id="note-${id}" class="app-note" data-id="${esc(j.id)}" rows="3" maxlength="500" placeholder="Recruiter, referral, next step…">${esc(app.note)}</textarea></div>` : ""}
  </div></td></tr>`;
}

function rowHTML(r, i) {
  const { job: j, score: s, closed } = r;
  const id = `det-${i}`;
  const open = state.open.has(j.id);
  const v = VISA[j.sponsorship] || VISA.unknown;
  const status = state.apps[j.id]?.status || "";
  const sub = [j.company, j.salary, j.remote ? "Remote" : null].filter(Boolean).map(esc).join(" · ");
  const place = tidyLocation(j.location);
  const loc = place.length > 80 ? place.slice(0, 78) + "…" : place;
  return `<tr class="job${closed ? " closed" : ""}" data-id="${esc(j.id)}">
    <td data-label="Fit"><span class="fit ${s.grade === "–" ? "D" : s.grade}" title="Fit ${s.total}/100">${esc(s.grade)}<span class="sr-only">, ${s.total} out of 100</span></span></td>
    <td class="role"><a href="${esc(j.url)}" target="_blank" rel="noopener noreferrer">${esc(j.title)}<span class="sr-only"> (opens the company's site)</span></a><span class="sub">${sub}</span>${closed ? `<span class="sub warn">No longer listed</span>` : ""}</td>
    <td class="loc" data-label="Location" title="${esc(j.location)}">${esc(loc)}</td>
    <td class="nowrap" data-label="Posted" title="${esc(j.posted)}">${postedLabel(j.posted)}</td>
    <td data-label="Visa"><span class="badge ${esc(j.sponsorship)}" title="${esc(v.tip + (j.evidence ? `\n“${j.evidence}”` : "") + (recordsText(j) ? `\n${recordsText(j)}` : ""))}">${esc(v.label)}</span></td>
    <td class="skills" data-label="Skills">${skillsHTML(j, s)}</td>
    <td data-label="Application"><select class="app" aria-label="Application status for ${esc(j.title)} at ${esc(j.company)}">
      <option value="">Not tracked</option>${STATUSES.map((x) => `<option ${x === status ? "selected" : ""}>${x}</option>`).join("")}</select></td>
    <td class="acts"><button type="button" class="linkish toggle" aria-expanded="${open}" aria-controls="${id}">Details</button>${state.tab === "matches" ? `<button class="hide-btn" type="button" aria-label="Hide ${esc(j.title)} at ${esc(j.company)}" title="Hide this job">×</button>` : ""}</td>
  </tr>${open ? detailHTML(r, id) : ""}`;
}

function render() {
  const filtered = filterRanked(state.ranked, state.prefs, { hidden: state.hidden });
  const mine = trackedRows(state.apps, state.byId, scoreOf);
  $("#n-matches").textContent = state.loaded && state.hasProfile ? filtered.rows.length.toLocaleString() : "";
  $("#n-mine").textContent = mine.length ? String(mine.length) : "";
  const matchesTab = state.tab === "matches";
  state.rows = matchesTab ? (state.hasProfile ? filtered.rows : []) : mine;

  $("#jobs tbody").innerHTML = state.rows.slice(0, state.shown).map(rowHTML).join("");
  $("#more").hidden = state.rows.length <= state.shown;
  $("#more").textContent = `Show more (${(state.rows.length - state.shown).toLocaleString()} left)`;
  $(".table-wrap").hidden = !state.rows.length;
  $("#csv").disabled = $("#prompt").disabled = !state.rows.length;
  const nHidden = state.hidden.size;
  $("#unhide").hidden = !matchesTab || !nHidden;
  $("#unhide").textContent = `Unhide (${nHidden})`;
  $(".search").hidden = !matchesTab;

  const empty = $("#empty");
  empty.hidden = state.rows.length > 0;
  if (!state.rows.length) {
    empty.textContent = !matchesTab ? "Jobs you mark as Saved, Applied or anything else show up here, and stay here after the posting closes."
      : state.loadError ? state.loadError
      : !state.loaded ? "Loading jobs…"
      : !state.hasProfile ? "Add your resume above (or add skills to your profile) to see the jobs that fit you."
      : `No jobs match these choices. ${emptyHint(filtered.why)}`;
  }
  const p = state.prefs;
  $("#summary").textContent = !matchesTab ? `${plural(mine.length, "job")} you're tracking, saved in this browser only.`
    : state.loaded && state.hasProfile ? `${plural(filtered.rows.length, "job")} posted in the last ${plural(p.age, "day")}${p.countries.length ? ` in ${p.countries.join(", ")}` : ""}, best fit first.`
    : "";
  $("#caption").textContent = matchesTab ? "Matching jobs, best fit first" : "Jobs you're tracking";
}

function renderMeta() {
  const el = $("#updated");
  const m = state.meta;
  if (!state.loaded) { el.textContent = state.loadError ? "Job list unavailable" : "Loading today's jobs…"; return; }
  if (!m?.generatedAt) { el.textContent = `${plural(state.jobs.length, "open job")}`; return; }
  const when = new Date(m.generatedAt);
  const hrs = Math.round((Date.now() - when) / 36e5);
  const age = hrs < 1 ? "just now" : hrs < 36 ? `${hrs} h ago` : `${Math.round(hrs / 24)} days ago`;
  el.textContent = `${plural(m.jobs ?? state.jobs.length, "open job")} from ${plural(m.companies ?? 0, "company", "companies")} · updated ${age}`;
  el.classList.toggle("warn", hrs >= 36);
  el.title = `Last updated ${when.toLocaleString()}`;
  const lists = listsUsed(m);
  const li = $("#lists");
  li.hidden = !lists.length;
  $("#lists-used").textContent = lists.map((l) => l.text).join(" · ");
}

// ---------- Actions ----------
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 4000);
}

function downloadCSV() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([toCSV(state.rows, state.apps)], { type: "text/csv;charset=utf-8" }));
  a.download = `visa-job-radar-${state.tab === "mine" ? "applications" : "matches"}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function copyText(text, done, title, hint) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    $("#copy-title").textContent = title;
    $("#copy-hint").textContent = hint;
    $("#copy-text").value = text;
    $("#copy-dialog").showModal();
    $("#copy-text").select();
  }
}

const copyPrompt = () => copyText(aiPrompt(state.profile, state.prefs, state.rows), "Copied. Paste it into any AI chat for a second opinion.",
  "Copy this text", "Your browser didn't allow copying automatically. Select all the text below, copy it, and paste it into any AI chat.");

// The link holds the filters, plus the profile's skills, years and kinds of role only if the box is ticked.
function shareLink() {
  return `${location.origin}${location.pathname}${shareHash(state.prefs, state.profile, $("#share-skills").checked && state.hasProfile)}`;
}
const copyLink = () => copyText(shareLink(), $("#share-skills").checked ? "Link copied, with your skills. It never includes your resume." : "Link copied. It has your countries and filters, not your skills.",
  "Copy this link", "Your browser didn't allow copying automatically. Select the link below and copy it.");

// Opening a shared link: its filters replace the saved ones. Its profile is used only if this browser has
// none yet, so a link never overwrites someone's own profile. The "#…" is then removed from the address.
function openShared() {
  const shared = readShareHash(location.hash);
  if (!shared) return false;
  state.prefs = shared.prefs;
  let msg = "Opened a shared search: its countries and filters are set.";
  if (shared.profile && !state.hasProfile) {
    state.profile = shared.profile;
    state.hasProfile = true;
    msg = "Opened a shared search, with its skills. Add your own resume to see your own fit.";
  } else if (shared.profile) msg += " It had skills too, but your own profile was kept.";
  persist();
  history.replaceState(null, "", location.pathname + location.search);
  toast(msg);
  return true;
}

function setTab(tab, focus = false) {
  state.tab = tab;
  state.shown = PAGE;
  for (const b of $$(".tab")) {
    const on = b.dataset.tab === tab;
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus();
  }
  $("#panel").setAttribute("aria-labelledby", `tab-${tab}`);
  render();
}

function profileChanged() {
  state.hasProfile = true;
  persist();
  rerank();
  render();
}

function prefsChanged() {
  state.shown = PAGE;
  persist();
  render();
}

// ---------- Wiring ----------
function wire() {
  const drop = $("#drop");
  $("#file").addEventListener("change", async (e) => { await handleFile(e.target.files[0]); e.target.value = ""; });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); handleFile(e.dataTransfer.files[0]); });
  $("#use-paste").addEventListener("click", () => {
    const text = $("#paste").value;
    if (text.replace(/\s/g, "").length < 50) { status("That's too short to be a resume. Paste the whole text.", "error"); return; }
    useText(text, "Pasted text");
  });

  // Profile
  $("#chips").addEventListener("click", (e) => {
    const s = e.target.closest("button[data-skill]")?.dataset.skill;
    if (!s) return;
    state.profile.skills = state.profile.skills.filter((x) => x !== s);
    renderProfile();
    profileChanged();
    $("#skill-input").focus();
  });
  $("#skill-list").innerHTML = SKILLS.map(([n]) => `<option value="${esc(n)}"></option>`).join("");
  const addSkill = () => {
    const v = $("#skill-input").value.trim();
    if (!v) return;
    const canon = SKILLS.find(([n]) => n.toLowerCase() === v.toLowerCase())?.[0] || findSkills(v)[0];
    if (!canon) { toast(`We don't track "${v}" yet. Pick a skill from the list.`); return; }
    if (!state.profile.skills.includes(canon)) state.profile.skills.push(canon);
    $("#skill-input").value = "";
    renderProfile();
    profileChanged();
  };
  $("#add-skill").addEventListener("click", addSkill);
  $("#skill-input").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addSkill(); } });
  $("#years").addEventListener("change", (e) => {
    const n = Math.max(0, Math.min(50, Math.round(Number(e.target.value) || 0)));
    e.target.value = String(n);
    state.profile.years = n;
    state.yearsSource = "";
    $("#years-hint").textContent = "";
    profileChanged();
  });
  $("#main-family").addEventListener("change", (e) => {
    state.profile.families = [e.target.value, ...state.profile.families.filter((f) => f !== e.target.value)];
    renderProfile();
    profileChanged();
  });
  $("#other-families").addEventListener("change", () => {
    const others = new Set($$("#other-families input:checked").map((i) => i.value));
    state.profile.families = [state.profile.families[0], ...Object.keys(FAMILIES).filter((f) => others.has(f))];
    profileChanged();
  });
  $("#manages").addEventListener("change", (e) => { state.profile.manages = e.target.checked; profileChanged(); });

  // Choices
  $("#countries").addEventListener("change", () => { state.prefs.countries = $$("#countries input:checked").map((i) => i.value); prefsChanged(); });
  $("#visa").addEventListener("change", (e) => { state.prefs.visa = e.target.value; prefsChanged(); });
  $("#age").addEventListener("change", (e) => { state.prefs.age = Number(e.target.value); prefsChanged(); });
  $("#fit").addEventListener("change", (e) => { state.prefs.fit = e.target.value; prefsChanged(); });
  $("#remote-only").addEventListener("change", (e) => { state.prefs.remoteOnly = e.target.checked; prefsChanged(); });
  $("#hide-levels").addEventListener("change", (e) => { state.prefs.hideLevels = e.target.checked; prefsChanged(); });
  let typing;
  $("#q").addEventListener("input", (e) => { clearTimeout(typing); typing = setTimeout(() => { state.prefs.q = e.target.value.slice(0, 100); prefsChanged(); }, 150); });

  // Tabs (arrow keys move between them, as screen-reader users expect)
  for (const b of $$(".tab")) b.addEventListener("click", () => setTab(b.dataset.tab));
  $(".tabs").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    setTab(state.tab === "matches" ? "mine" : "matches", true);
  });

  // Table
  const body = $("#jobs tbody");
  body.addEventListener("change", (e) => {
    if (!e.target.matches("select.app")) return;
    const id = e.target.closest("tr").dataset.id;
    const job = state.byId.get(id) || state.apps[id]?.job;
    if (!job) return;
    state.apps = setStatus(state.apps, job, e.target.value);
    persist();
    render();
    toast(e.target.value ? `Marked as ${e.target.value}. It's in My applications.` : "No longer tracked.");
  });
  body.addEventListener("input", (e) => {
    if (!e.target.matches(".app-note")) return;
    const a = state.apps[e.target.dataset.id];
    if (a) { a.note = e.target.value.slice(0, 500); persist(); }
  });
  body.addEventListener("click", (e) => {
    const tr = e.target.closest("tr.job");
    if (!tr) return;
    const id = tr.dataset.id;
    if (e.target.matches(".toggle")) {
      if (state.open.has(id)) state.open.delete(id); else state.open.add(id);
      render();
      $(`tr.job[data-id="${CSS.escape(id)}"] .toggle`)?.focus();
    } else if (e.target.matches(".hide-btn")) {
      state.hidden.add(id);
      persist();
      const next = tr.nextElementSibling?.matches(".detail") ? tr.nextElementSibling.nextElementSibling : tr.nextElementSibling;
      const nextId = next?.dataset.id;
      render();
      ($(`tr.job[data-id="${CSS.escape(nextId || "")}"] .toggle`) || $("#q")).focus();
      toast("Hidden. Use Unhide to bring hidden jobs back.");
    }
  });
  $("#more").addEventListener("click", () => {
    const first = state.shown;
    state.shown += PAGE;
    render();
    $$("#jobs tbody tr.job")[first]?.querySelector("a")?.focus();
  });
  $("#unhide").addEventListener("click", () => { state.hidden.clear(); persist(); render(); toast("Hidden jobs are back."); });
  $("#csv").addEventListener("click", downloadCSV);
  $("#prompt").addEventListener("click", copyPrompt);
  $("#share").addEventListener("click", copyLink);
  // A shared link opened in a tab that already shows the site changes only the "#…", with no reload.
  window.addEventListener("hashchange", () => {
    if (!openShared()) return;
    state.shown = PAGE;
    rerank();
    renderProfile();
    renderPrefs();
    render();
  });
  $("#copy-close").addEventListener("click", () => $("#copy-dialog").close());

  // Theme and privacy
  $("#theme").value = state.theme;
  $("#theme").addEventListener("change", (e) => {
    state.theme = e.target.value;
    if (state.theme === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = state.theme;
    persist();
  });
  $("#forget").addEventListener("click", () => {
    if (!confirm("Forget your profile, choices and tracked applications on this device?")) return;
    try { localStorage.clear(); } catch { /* nothing saved */ }
    location.reload();
  });
}

// ---------- Data ----------
async function load() {
  try {
    const res = await fetch("data/jobs.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(String(res.status));
    const jobs = await res.json();
    if (!Array.isArray(jobs)) throw new Error("bad data");
    state.jobs = jobs.filter((j) => j && typeof j.id === "string" && typeof j.title === "string" && /^https:\/\//.test(j.url || ""));
    state.byId = new Map(state.jobs.map((j) => [j.id, j]));
    state.meta = await fetch("data/meta.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    state.rules = await fetch("visa-rules.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    state.loaded = true;
    // Forget hidden jobs that are no longer listed, so storage doesn't grow forever.
    const stillListed = [...state.hidden].filter((id) => state.byId.has(id));
    if (stillListed.length !== state.hidden.size) { state.hidden = new Set(stillListed); persist(); }
  } catch {
    state.loadError = "Today's job list isn't available right now. Please try again later. Your tracked applications are still in My applications.";
  }
  rerank();
  renderMeta();
  renderPrefs();
  render();
  document.body.dataset.ready = "true";
}

openShared();
wire();
renderProfile();
renderPrefs();
render();
load();
