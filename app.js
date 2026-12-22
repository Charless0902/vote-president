"use strict";

const cfg = window.VOTE_CONFIG;
const DB = cfg.databaseURL.replace(/\/+$/, "");
const AUTH = cfg.authBase || "https://identitytoolkit.googleapis.com/v1";
const TOKEN = cfg.tokenBase || "https://securetoken.googleapis.com/v1";
const ready = Boolean(DB && cfg.apiKey);
const $ = (id) => document.getElementById(id);
const both = (fr, nl) => `${fr} / ${nl}`;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function show(id) {
  for (const s of document.querySelectorAll("main > section")) s.hidden = s.id !== id;
  window.scrollTo(0, 0);
}

function request(url, method, body) {
  const options = { method, signal: AbortSignal.timeout(12000) };
  if (body !== undefined) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body);
  }
  return fetch(url, options);
}

/* ---------- Voting ---------- */

let kvoutsa = null;
let ballotId = null;
let savedTimer;

// "Léa  Cohen" and "lea cohen" are the same person, so they share one database key.
const voterKey = (name) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

function newBallot() {
  $("ballot").reset();
  $("vote-error").textContent = "";
  // The same id is reused if this ballot is sent again after a lost connection.
  ballotId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

function openVoting(name) {
  kvoutsa = name;
  sessionStorage.setItem("kvoutsa", name);
  $("kvoutsa-name").textContent = name;
  $("saved").textContent = "";
  newBallot();
  show("vote");
}

function openStart() {
  kvoutsa = null;
  sessionStorage.removeItem("kvoutsa");
  show("start");
}

$("ballot").addEventListener("submit", async (event) => {
  event.preventDefault();
  if ($("next").disabled) return;
  const name = $("voter").value.trim().replace(/\s+/g, " ");
  const choice = new FormData(event.target).get("choice");
  const key = voterKey(name);
  $("saved").textContent = "";
  if (name.length < 2 || !key) {
    $("vote-error").textContent = both("Écris d’abord ton nom.", "Schrijf eerst je naam.");
    return $("voter").focus();
  }
  if (!choice) {
    $("vote-error").textContent = both(`Choisis ${cfg.candidates.join(" ou ")}.`, `Kies ${cfg.candidates.join(" of ")}.`);
    return;
  }
  $("vote-error").textContent = "";
  $("next").disabled = $("change").disabled = true;
  try {
    const url = `${DB}/votes/${encodeURIComponent(kvoutsa)}/${encodeURIComponent(key)}.json?print=silent`;
    const res = await request(url, "PUT", { name, choice, id: ballotId, at: { ".sv": "timestamp" } });
    if (res.status === 401 || res.status === 403) {
      $("vote-error").textContent = both(
        "Ce nom a déjà voté. Si ce n’est pas toi, écris aussi ton nom de famille.",
        "Deze naam heeft al gestemd. Ben jij dat niet, schrijf dan ook je familienaam.");
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    newBallot();
    document.activeElement?.blur();
    window.scrollTo(0, 0);
    $("vote").querySelector("h1").focus({ preventScroll: true });
    $("saved").textContent = both("Vote enregistré", "Stem opgeslagen");
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => { $("saved").textContent = ""; }, 4000);
  } catch {
    $("vote-error").textContent = both(
      "Pas enregistré. Vérifie internet et appuie encore sur Suivant.",
      "Niet opgeslagen. Controleer het internet en druk opnieuw op Volgende.");
  } finally {
    $("next").disabled = $("change").disabled = false;
  }
});

/* ---------- Madrihim ---------- */

// Kept in memory only: refreshing or closing the page signs the Madrih out.
let session = null;
let stream = null;
let retryTimer;
let tree = {};

async function signIn(password) {
  const res = await request(`${AUTH}/accounts:signInWithPassword?key=${cfg.apiKey}`, "POST",
    { email: cfg.madrihimEmail, password, returnSecureToken: true });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error("sign-in"), { code: data?.error?.message ?? "" });
  return { token: data.idToken, refresh: data.refreshToken };
}

async function renew() {
  const res = await fetch(`${TOKEN}/token?key=${cfg.apiKey}`, {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: session.refresh })
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (session) session = { token: data.id_token, refresh: data.refresh_token };
}

function applyChange(path, data, merge) {
  const keys = path.split("/").filter(Boolean);
  if (merge) {
    for (const [k, v] of Object.entries(data)) applyChange([...keys, k].join("/"), v, false);
    return;
  }
  if (!keys.length) { tree = data ?? {}; return; }
  const last = keys.pop();
  let node = tree;
  for (const k of keys) node = node[k] ??= {};
  if (data === null) delete node[last]; else node[last] = data;
}

function listen() {
  stream?.close();
  clearTimeout(retryTimer);
  const source = stream = new EventSource(`${DB}/votes.json?auth=${encodeURIComponent(session.token)}`);
  const onData = (merge) => (event) => {
    const { path, data } = JSON.parse(event.data);
    applyChange(path, data, merge);
    $("results-error").textContent = "";
    render();
  };
  source.addEventListener("put", onData(false));
  source.addEventListener("patch", onData(true));
  // Lost connection or expired login (after one hour): renew the login, then listen again.
  const reconnect = () => {
    if (source !== stream) return;
    source.close();
    $("results-error").textContent = both("Connexion perdue, nouvel essai…", "Verbinding verbroken, opnieuw proberen…");
    clearTimeout(retryTimer);
    retryTimer = setTimeout(async () => {
      try { await renew(); if (session) listen(); } catch { if (session) reconnect(); }
    }, 3000);
  };
  for (const type of ["error", "cancel", "auth_revoked"]) source.addEventListener(type, reconnect);
}

function signOut() {
  stream?.close();
  clearTimeout(retryTimer);
  stream = session = null;
  tree = {};
  render();
  $("results-error").textContent = "";
  openStart();
}

function render() {
  const only = $("filter").value;
  const votes = Object.entries(tree)
    .flatMap(([k, voters]) => Object.entries(voters ?? {}).map(([key, v]) => ({ ...v, key, kvoutsa: k })))
    .filter((v) => !only || v.kvoutsa === only)
    .sort((a, b) => a.kvoutsa.localeCompare(b.kvoutsa) || a.name.localeCompare(b.name));
  $("count").textContent = both(
    `${votes.length} ${votes.length === 1 ? "vote" : "votes"}`,
    `${votes.length} ${votes.length === 1 ? "stem" : "stemmen"}`);
  const totals = [], lists = [];
  cfg.candidates.forEach((candidate, i) => {
    const mine = votes.filter((v) => v.choice === candidate);
    const total = el("div", { className: "total" }, el("span", {}, candidate), el("b", {}, String(mine.length)));
    const list = el("div", {}, el("h3", {}, `${candidate} (${mine.length})`), el("ul", {}, ...mine.map((v) => {
      const remove = el("button", { type: "button", className: "remove", ariaLabel: both(`Effacer ${v.name}`, `${v.name} wissen`) }, "×");
      remove.addEventListener("click", () => erase(`/${encodeURIComponent(v.kvoutsa)}/${encodeURIComponent(v.key)}`,
        both(`Effacer le vote de ${v.name} ?`, `De stem van ${v.name} wissen?`)));
      return el("li", {}, el("div", {}, v.name, el("small", {}, v.kvoutsa)), remove);
    })));
    for (const node of [total, list]) node.style.setProperty("--c", `var(--c${i})`);
    totals.push(total);
    lists.push(list);
  });
  $("totals").replaceChildren(...totals);
  $("lists").replaceChildren(...lists);
}

async function erase(path, question) {
  if (!confirm(question)) return;
  const send = () => request(`${DB}/votes${path}.json?auth=${encodeURIComponent(session.token)}`, "DELETE");
  try {
    let res = await send();
    if (res.status === 401) { await renew(); res = await send(); }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    $("results-error").textContent = "";
  } catch {
    $("results-error").textContent = both("Pas effacé. Essaie encore.", "Niet gewist. Probeer opnieuw.");
  }
}

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.target.querySelector("button");
  $("login-error").textContent = "";
  button.disabled = true;
  try {
    session = await signIn($("password").value);
    $("password").value = "";
    $("filter").value = "";
    render();
    $("count").textContent = both("Chargement…", "Laden…");
    show("results");
    listen();
  } catch (error) {
    const wrong = /PASSWORD|CREDENTIAL|EMAIL/.test(error.code ?? "");
    const blocked = /TOO_MANY/.test(error.code ?? "");
    $("login-error").textContent = wrong ? both("Mot de passe incorrect.", "Verkeerd wachtwoord.")
      : blocked ? both("Trop d’essais. Attends quelques minutes.", "Te veel pogingen. Wacht enkele minuten.")
      : both("Connexion impossible. Vérifie internet.", "Geen verbinding. Controleer het internet.");
  } finally {
    button.disabled = false;
  }
});

/* ---------- Start ---------- */

$("kvoutsot").append(...cfg.kvoutsot.map((name) => {
  const button = el("button", { type: "button", disabled: !ready }, name);
  button.addEventListener("click", () => openVoting(name));
  return button;
}));
$("candidates").append(...cfg.candidates.map((name, i) => {
  const label = el("label", { className: "candidate" },
    el("input", { type: "radio", name: "choice", value: name }), el("span", {}, name));
  label.style.setProperty("--c", `var(--c${i})`);
  return label;
}));
$("filter").append(el("option", { value: "" }, both("Toutes les Kvoutsot", "Alle Kvoutsot")),
  ...cfg.kvoutsot.map((name) => el("option", { value: name }, name)));
$("filter").addEventListener("change", render);
$("change").addEventListener("click", openStart);
$("to-madrihim").addEventListener("click", () => { $("login-error").textContent = ""; show("login"); $("password").focus(); });
$("to-madrihim").disabled = !ready;
$("login-back").addEventListener("click", () => { $("password").value = ""; show("start"); });
$("logout").addEventListener("click", signOut);
$("reset").addEventListener("click", () => erase("", both(
  "Effacer TOUS les votes de toutes les Kvoutsot ? C’est définitif.",
  "ALLE stemmen van alle Kvoutsot wissen? Dit is definitief.")));

$("offline").hidden = ready;
const remembered = sessionStorage.getItem("kvoutsa");
if (ready && cfg.kvoutsot.includes(remembered)) openVoting(remembered); else show("start");
