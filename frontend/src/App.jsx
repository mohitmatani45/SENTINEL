import { useEffect, useMemo, useState } from "react";

const DEFAULT_API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000";
const STORAGE_KEY = "sentinel_ops_session_v4";
const THEME_KEY = "sentinel_theme_v1";

const DEMO_USERS = [
  { email: "admin@sentinel.io", name: "Mohit Matani", role: "admin", pass: "sentinel123" },
  { email: "responder@sentinel.io", name: "On-Call Responder", role: "responder", pass: "ops123" },
  { email: "viewer@sentinel.io", name: "Audit Viewer", role: "viewer", pass: "view123" },
];

const TABS = [
  { id: "incidents", label: "Triage" },
  { id: "ingest", label: "Ingest" },
  { id: "audit", label: "Audit Trail" },
  { id: "chaos", label: "Chaos Eval" },
  { id: "security", label: "Security" },
  { id: "settings", label: "Settings" },
];

function norm(val) {
  return String(val || "").trim().toUpperCase();
}

function badgeStyle(kind, isDark) {
  const k = norm(kind);
  if (isDark) {
    const map = {
      OPEN: "bg-amber-500/15 text-amber-300 border-amber-500/35",
      APPROVED: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
      REJECTED: "bg-rose-500/15 text-rose-300 border-rose-500/35",
      CRITICAL: "bg-rose-500/20 text-rose-200 border-rose-500/45",
      HIGH: "bg-orange-500/15 text-orange-300 border-orange-500/35",
      MEDIUM: "bg-indigo-500/15 text-indigo-300 border-indigo-500/35",
      OK: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
      READY: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
    };
    return map[k] || "bg-slate-800 text-slate-300 border-slate-700";
  }
  const map = {
    OPEN: "bg-amber-50 text-amber-800 border-amber-200",
    APPROVED: "bg-teal-50 text-teal-800 border-teal-200",
    REJECTED: "bg-red-50 text-red-800 border-red-200",
    CRITICAL: "bg-red-100 text-red-900 border-red-300",
    HIGH: "bg-orange-50 text-orange-800 border-orange-200",
    MEDIUM: "bg-stone-100 text-stone-700 border-stone-300",
    OK: "bg-teal-50 text-teal-800 border-teal-200",
    READY: "bg-teal-50 text-teal-800 border-teal-200",
  };
  return map[k] || "bg-stone-100 text-stone-700 border-stone-200";
}

function loadSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function loadTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export default function App() {
  const saved = useMemo(() => loadSession(), []);
  const [theme, setTheme] = useState(loadTheme);
  const isDark = theme === "dark";

  const [session, setSession] = useState(saved);
  const [loginEmail, setLoginEmail] = useState((saved && saved.email) || "admin@sentinel.io");
  const [loginPassword, setLoginPassword] = useState("sentinel123");
  const [loginError, setLoginError] = useState("");

  const [tab, setTab] = useState("incidents");
  const [health, setHealth] = useState(null);
  const [ready, setReady] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [chaos, setChaos] = useState(null);

  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [showRawJson, setShowRawJson] = useState(false);

  const [apiBase, setApiBase] = useState((saved && saved.apiBase) || DEFAULT_API_BASE);
  const [ingestApiKey, setIngestApiKey] = useState((saved && saved.ingestApiKey) || "");
  const [pollSeconds, setPollSeconds] = useState((saved && saved.pollSeconds) || 0);
  const [lockRoleToSession, setLockRoleToSession] = useState(
    saved && typeof saved.lockRoleToSession === "boolean" ? saved.lockRoleToSession : true
  );
  const [redactTraces, setRedactTraces] = useState(
    saved && typeof saved.redactTraces === "boolean" ? saved.redactTraces : false
  );

  const [actor, setActor] = useState((saved && saved.actor) || "mohit");
  const [role, setRole] = useState((saved && saved.role) || "admin");
  const [reason, setReason] = useState("Verified during incident triage");

  const [simService, setSimService] = useState("checkout-api");
  const [simEnv, setSimEnv] = useState("prod");
  const [simLatency, setSimLatency] = useState("2450");
  const [simStatusCode, setSimStatusCode] = useState("502");
  const [simErrorRate, setSimErrorRate] = useState("0.32");
  const [simCpu, setSimCpu] = useState("91");
  const [simMessage, setSimMessage] = useState("Payment gateway timeout during checkout");

  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);

  function notify(type, message) {
    setToast({ type, message });
    window.clearTimeout(window.__sentinelToastTimer);
    window.__sentinelToastTimer = window.setTimeout(() => setToast(null), 4500);
  }

  function toggleTheme(nextTheme) {
    const chosen = nextTheme || (isDark ? "light" : "dark");
    setTheme(chosen);
    try {
      localStorage.setItem(THEME_KEY, chosen);
    } catch {
      // ignore
    }
  }

  function persistSession(nextSession) {
    setSession(nextSession);
    try {
      if (nextSession) localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  function handleLogin(e) {
    e.preventDefault();
    const matched = DEMO_USERS.find(
      (u) => u.email.toLowerCase() === loginEmail.trim().toLowerCase() && u.pass === loginPassword
    );
    if (!matched) {
      setLoginError("Credentials match nahi hue. Niche diye presets use karo.");
      return;
    }
    setLoginError("");
    const next = {
      email: matched.email,
      name: matched.name,
      role: matched.role,
      actor: matched.email.split("@")[0],
      apiBase,
      ingestApiKey,
      pollSeconds,
      lockRoleToSession,
      redactTraces,
      signedInAt: new Date().toISOString(),
    };
    setActor(next.actor);
    setRole(next.role);
    persistSession(next);
    notify("success", `Signed in as ${matched.name} (${matched.role})`);
  }

  function handleLogout() {
    persistSession(null);
    setTab("incidents");
    notify("success", "Session locked");
  }

  function saveSettings() {
    const cleanBase = apiBase.trim().replace(/\/+$/, "") || DEFAULT_API_BASE;
    setApiBase(cleanBase);
    if (session) {
      persistSession({
        ...session,
        apiBase: cleanBase,
        ingestApiKey,
        pollSeconds: Number(pollSeconds) || 0,
        lockRoleToSession,
        redactTraces,
      });
    }
    notify("success", "Settings saved");
    refreshAll(cleanBase);
  }

  async function api(path, options = {}, overrideBase) {
    const base = (overrideBase || apiBase || DEFAULT_API_BASE).replace(/\/+$/, "");
    const extraHeaders = options.headers || {};
    const res = await fetch(`${base}${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...extraHeaders },
    });
    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      if (data && typeof data === "object") {
        detail = Array.isArray(data.detail)
          ? data.detail.map((d) => d.msg || JSON.stringify(d)).join("; ")
          : data.detail || data.error || detail;
      }
      throw new Error(`${res.status}: ${detail}`);
    }
    return data;
  }

  async function refreshAll(overrideBase) {
    setBusy(true);
    try {
      const [h, r, inc, logs] = await Promise.allSettled([
        api("/healthz", {}, overrideBase),
        api("/readyz", {}, overrideBase),
        api("/incidents?limit=100", {}, overrideBase),
        api("/audit-logs?limit=100", {}, overrideBase),
      ]);
      if (h.status === "fulfilled") setHealth(h.value);
      if (r.status === "fulfilled") setReady(r.value);
      if (inc.status === "fulfilled") {
        const list = Array.isArray(inc.value) ? inc.value : [];
        setIncidents(list);
        if (list.length && !list.some((x) => x.id === selectedId)) {
          setSelectedId(list[0].id);
        }
      }
      if (logs.status === "fulfilled") {
        setAuditLogs(Array.isArray(logs.value) ? logs.value : []);
      }
    } catch (err) {
      notify("error", err.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!session) return;
    refreshAll();
  }, [session]);

  useEffect(() => {
    if (!session || !pollSeconds || Number(pollSeconds) <= 0) return;
    const timer = window.setInterval(() => refreshAll(), Number(pollSeconds) * 1000);
    return () => window.clearInterval(timer);
  }, [session, pollSeconds, apiBase]);

  const effectiveRole = lockRoleToSession && session ? session.role : role;

  const filteredIncidents = useMemo(() => {
    const wantedStatus = norm(statusFilter);
    const wantedSev = norm(severityFilter);
    const q = search.trim().toLowerCase();

    return incidents.filter((item) => {
      const itemStatus = norm(item.status);
      const itemSev = norm(item.severity);
      const matchesStatus = wantedStatus === "ALL" || itemStatus === wantedStatus;
      const matchesSev = wantedSev === "ALL" || itemSev === wantedSev;
      const ev = item.evidence || {};
      const matchesSearch =
        !q ||
        (item.service && item.service.toLowerCase().includes(q)) ||
        String(item.id).includes(q) ||
        itemStatus.toLowerCase().includes(q) ||
        itemSev.toLowerCase().includes(q) ||
        (ev.message && ev.message.toLowerCase().includes(q)) ||
        (ev.trace_id && ev.trace_id.toLowerCase().includes(q));
      return matchesStatus && matchesSev && matchesSearch;
    });
  }, [incidents, statusFilter, severityFilter, search]);

  const selectedIncident = useMemo(() => {
    if (filteredIncidents.length) {
      const match = filteredIncidents.find((i) => i.id === selectedId);
      if (match) return match;
    }
    return incidents.find((i) => i.id === selectedId) || filteredIncidents[0] || null;
  }, [filteredIncidents, incidents, selectedId]);

  const stats = useMemo(() => {
    const total = incidents.length;
    const open = incidents.filter((i) => norm(i.status) === "OPEN").length;
    const approved = incidents.filter((i) => norm(i.status) === "APPROVED").length;
    const latencySum = incidents.reduce(
      (acc, i) => acc + Number(i.evidence && i.evidence.latency_ms ? i.evidence.latency_ms : 0),
      0
    );
    const avgLatency = total ? Math.round(latencySum / total) : 0;
    return { total, open, approved, avgLatency };
  }, [incidents]);

  async function runChaos() {
    setBusy(true);
    try {
      const res = await api("/eval/chaos", { method: "POST" });
      setChaos(res);
      setTab("chaos");
      notify("success", `Chaos P=${res.precision}, R=${res.recall}`);
    } catch (err) {
      notify("error", err.message);
    } finally {
      setBusy(false);
    }
  }

  async function decideIncident(decision) {
    if (!selectedIncident) return;
    setBusy(true);
    try {
      const res = await api(`/incidents/${selectedIncident.id}/approval`, {
        method: "POST",
        body: JSON.stringify({
          actor: (actor || session?.actor || "operator").trim(),
          role: effectiveRole,
          decision,
          reason: (reason || "Verified during triage").trim(),
        }),
      });
      notify("success", `Incident #${res.incident_id} -> ${res.status}`);
      await refreshAll();
    } catch (err) {
      notify("error", `Blocked (${effectiveRole}): ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function triggerDryRun() {
    if (!selectedIncident) {
      notify("error", "Pehle ek incident select karo.");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        action_type: "drain_and_restart_pool",
        target_service: selectedIncident.service || "checkout-api",
        requested_by: (actor || session?.actor || "operator").trim(),
        role: effectiveRole,
        dry_run: true,
      };
      const res = await api(`/incidents/${selectedIncident.id}/remediations`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      notify("success", `Dry-run remediation #${res.remediation_id} (${res.status || "queued"})`);
      await refreshAll();
    } catch (err) {
      notify("error", `Dry-run failed (${effectiveRole}): ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function sendSimulatedEvent(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const headers = {};
      if (ingestApiKey.trim()) headers["X-API-Key"] = ingestApiKey.trim();
      const res = await api("/telemetry/ingest", {
        method: "POST",
        headers,
        body: JSON.stringify({
          service: simService.trim() || "checkout-api",
          env: simEnv,
          trace_id: `tr-${Date.now()}`,
          latency_ms: Number(simLatency) || 0,
          status_code: Number(simStatusCode) || 500,
          error_rate: Number(simErrorRate) || 0,
          cpu_pct: Number(simCpu) || 0,
          message: simMessage.trim() || "Simulated anomaly",
        }),
      });
      notify("success", `Ingest: ${res.status}`);
      await refreshAll();
      setTab("incidents");
    } catch (err) {
      notify("error", `Ingest failed: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  function exportIncidentsJson() {
    const blob = new Blob([JSON.stringify(incidents, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sentinel-incidents-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("success", "Exported JSON");
  }

  const surface = isDark
    ? "bg-[#0b0f17] text-slate-100"
    : "bg-[#f7f5f0] text-stone-900";
  const card = isDark
    ? "border-slate-800 bg-[#111827]"
    : "border-stone-200 bg-white";
  const subCard = isDark
    ? "border-slate-800 bg-[#0b0f17]"
    : "border-stone-200 bg-[#faf9f6]";
  const inputCls = isDark
    ? "border-slate-700 bg-[#0b0f17] text-slate-100 placeholder:text-slate-500"
    : "border-stone-300 bg-[#faf9f6] text-stone-900 placeholder:text-stone-400";
  const muted = isDark ? "text-slate-400" : "text-stone-500";
  const accentBtn = isDark
    ? "bg-indigo-600 text-white hover:bg-indigo-500"
    : "bg-[#c2410c] text-white hover:bg-[#9a3412]";

  if (!session) {
    return (
      <div className={`flex min-h-screen items-center justify-center px-4 ${surface}`}>
        <div className={`w-full max-w-md rounded-2xl border p-8 shadow-sm ${card}`}>
          <div className="flex items-center justify-between border-b border-stone-200/30 pb-4">
            <span className="font-serif text-2xl tracking-tight">Sentinel</span>
            <button
              type="button"
              onClick={() => toggleTheme()}
              className={`rounded-lg border px-2.5 py-1 text-xs ${inputCls}`}
            >
              {isDark ? "Light Mode" : "Dark Mode"}
            </button>
          </div>

          <h1 className="mt-5 text-base font-semibold">Sign in to continue</h1>
          <p className={`mt-1 text-xs ${muted}`}>
            Role-based triage, deduplicated telemetry, and audit logs.
          </p>

          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label className={`mb-1 block text-xs font-medium ${muted}`}>Email</label>
              <input
                type="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className={`w-full rounded-lg border px-3 py-2 text-sm outline-none ${inputCls}`}
                required
              />
            </div>
            <div>
              <label className={`mb-1 block text-xs font-medium ${muted}`}>Password</label>
              <input
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className={`w-full rounded-lg border px-3 py-2 text-sm outline-none ${inputCls}`}
                required
              />
            </div>
            {loginError && (
              <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">
                {loginError}
              </div>
            )}
            <button
              type="submit"
              className={`w-full rounded-lg py-2.5 text-sm font-medium ${accentBtn}`}
            >
              Enter Workspace
            </button>
          </form>

          <div className="mt-6 border-t border-stone-200/30 pt-4">
            <div className={`mb-2 text-[11px] font-medium ${muted}`}>Quick role presets</div>
            <div className="grid grid-cols-3 gap-2">
              {DEMO_USERS.map((u) => (
                <button
                  key={u.email}
                  type="button"
                  onClick={() => {
                    setLoginEmail(u.email);
                    setLoginPassword(u.pass);
                    setLoginError("");
                  }}
                  className={`rounded-lg border p-2 text-left ${subCard}`}
                >
                  <div className="text-xs font-semibold">{u.role}</div>
                  <div className={`truncate text-[10px] ${muted}`}>{u.email}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const pgStatus = (health && health.checks && health.checks.postgres) || "unknown";
  const redisStatus = (health && health.checks && health.checks.redis) || "unknown";
  const apiStatus = (health && health.status) || "unknown";

  return (
    <div className={`min-h-screen ${surface}`}>
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-md ${
            toast.type === "error"
              ? "border-red-400 bg-red-950 text-red-100"
              : "border-emerald-400 bg-emerald-950 text-emerald-100"
          }`}
        >
          {toast.message}
        </div>
      )}

      <header className={`sticky top-0 z-30 border-b backdrop-blur ${card}`}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3.5">
          <div className="flex items-center gap-4">
            <span className="font-serif text-2xl tracking-tight">Sentinel</span>
            <div className="hidden items-center gap-1.5 sm:flex">
              {[
                ["API", apiStatus],
                ["PG", pgStatus],
                ["Redis", redisStatus],
                ["Ready", ready && ready.status],
              ].map(([k, v]) => (
                <span
                  key={k}
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] ${badgeStyle(
                    v,
                    isDark
                  )}`}
                >
                  {k}: {v || "..."}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={`hidden text-xs md:inline ${muted}`}>
              {session.name} · <strong className="font-mono">{session.role}</strong>
            </span>
            <button
              type="button"
              onClick={() => toggleTheme()}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${inputCls}`}
            >
              {isDark ? "Light" : "Dark"}
            </button>
            <button
              type="button"
              onClick={() => refreshAll()}
              disabled={busy}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-50 ${inputCls}`}
            >
              {busy ? "Syncing..." : "Refresh"}
            </button>
            <button
              type="button"
              onClick={runChaos}
              disabled={busy}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium disabled:opacity-50 ${accentBtn}`}
            >
              Run Chaos Eval
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${inputCls}`}
            >
              Lock
            </button>
          </div>
        </div>

        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto border-t border-stone-200/20 px-6">
          {TABS.map((t) => {
            const active = tab === t.id;
            const activeCls = isDark
              ? "border-indigo-400 text-indigo-300"
              : "border-[#c2410c] text-[#c2410c]";
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-medium transition ${
                  active ? activeCls : `border-transparent ${muted}`
                }`}
              >
                {t.label}
                {t.id === "incidents" && ` (${filteredIncidents.length})`}
                {t.id === "audit" && ` (${auditLogs.length})`}
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-6">
        <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            ["Open Queue", stats.open],
            ["Approved", stats.approved],
            ["Total Events", stats.total],
            ["Avg Latency", `${stats.avgLatency} ms`],
          ].map(([label, val]) => (
            <div key={label} className={`rounded-xl border px-4 py-3.5 ${card}`}>
              <div className={`text-[11px] font-medium ${muted}`}>{label}</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">{val}</div>
            </div>
          ))}
        </section>

        {tab === "incidents" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <div className="flex flex-wrap gap-2">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search service, trace, #id..."
                  className={`min-w-[140px] flex-1 rounded-lg border px-3 py-2 text-xs outline-none ${inputCls}`}
                />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className={`rounded-lg border px-2.5 py-2 text-xs ${inputCls}`}
                >
                  <option value="ALL">All Status</option>
                  <option value="OPEN">OPEN</option>
                  <option value="APPROVED">APPROVED</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
                <select
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                  className={`rounded-lg border px-2.5 py-2 text-xs ${inputCls}`}
                >
                  <option value="ALL">All Sev</option>
                  <option value="CRITICAL">CRITICAL</option>
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                </select>
              </div>

              <div className="space-y-2">
                {filteredIncidents.map((inc) => {
                  const active = selectedIncident && inc.id === selectedIncident.id;
                  const ev = inc.evidence || {};
                  return (
                    <button
                      key={inc.id}
                      type="button"
                      onClick={() => setSelectedId(inc.id)}
                      className={`w-full rounded-xl border p-4 text-left transition ${card} ${
                        active
                          ? isDark
                            ? "ring-1 ring-indigo-400"
                            : "ring-1 ring-[#c2410c]"
                          : "opacity-90 hover:opacity-100"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold">
                          #{inc.id} · {inc.service}
                        </span>
                        <div className="flex gap-1">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${badgeStyle(
                              inc.severity,
                              isDark
                            )}`}
                          >
                            {norm(inc.severity)}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${badgeStyle(
                              inc.status,
                              isDark
                            )}`}
                          >
                            {norm(inc.status)}
                          </span>
                        </div>
                      </div>
                      <p className={`mt-1.5 line-clamp-1 text-xs ${muted}`}>
                        {ev.message || "Anomaly detected"}
                      </p>
                    </button>
                  );
                })}
                {filteredIncidents.length === 0 && (
                  <div className={`rounded-xl border border-dashed p-8 text-center text-xs ${card} ${muted}`}>
                    No incidents match ({statusFilter} / {severityFilter}).
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7">
              {selectedIncident ? (
                <div className={`space-y-5 rounded-xl border p-6 ${card}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200/20 pb-4">
                    <div>
                      <div className={`font-mono text-[11px] ${muted}`}>
                        INCIDENT #{selectedIncident.id}
                      </div>
                      <h2 className="font-serif text-2xl">{selectedIncident.service}</h2>
                      <p className={`mt-1 text-xs ${muted}`}>
                        {(selectedIncident.evidence && selectedIncident.evidence.message) ||
                          "No summary"}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeStyle(
                          selectedIncident.severity,
                          isDark
                        )}`}
                      >
                        {norm(selectedIncident.severity)}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeStyle(
                          selectedIncident.status,
                          isDark
                        )}`}
                      >
                        {norm(selectedIncident.status)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      [
                        "Latency",
                        `${(selectedIncident.evidence && selectedIncident.evidence.latency_ms) ?? "-"} ms`,
                      ],
                      [
                        "Status",
                        (selectedIncident.evidence && selectedIncident.evidence.status_code) ?? "-",
                      ],
                      [
                        "Error Rate",
                        (selectedIncident.evidence && selectedIncident.evidence.error_rate) ?? "-",
                      ],
                      [
                        "CPU",
                        `${(selectedIncident.evidence && selectedIncident.evidence.cpu_pct) ?? "-"}%`,
                      ],
                    ].map(([label, val]) => (
                      <div key={label} className={`rounded-lg border p-3 ${subCard}`}>
                        <div className={`text-[10px] font-medium uppercase ${muted}`}>{label}</div>
                        <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                          {val}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className={`font-mono text-[11px] ${muted}`}>
                        trace:{" "}
                        {redactTraces
                          ? "[REDACTED]"
                          : (selectedIncident.evidence && selectedIncident.evidence.trace_id) || "n/a"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowRawJson((v) => !v)}
                        className="font-medium underline"
                      >
                        {showRawJson ? "Hide payload" : "Inspect JSON"}
                      </button>
                    </div>
                    {showRawJson && (
                      <pre className={`max-h-56 overflow-auto rounded-lg border p-3 font-mono text-[11px] ${subCard}`}>
                        {JSON.stringify(selectedIncident.evidence, null, 2)}
                      </pre>
                    )}
                  </div>

                  <div className={`space-y-3 rounded-xl border p-4 ${subCard}`}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">Approval & Remediation</span>
                      <span className="font-mono text-[11px]">role: {effectiveRole}</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <input
                        value={actor}
                        onChange={(e) => setActor(e.target.value)}
                        placeholder="Actor"
                        className={`rounded-lg border px-3 py-2 text-xs ${inputCls}`}
                      />
                      <select
                        value={effectiveRole}
                        disabled={lockRoleToSession}
                        onChange={(e) => setRole(e.target.value)}
                        className={`rounded-lg border px-3 py-2 text-xs disabled:opacity-60 ${inputCls}`}
                      >
                        <option value="viewer">viewer (403)</option>
                        <option value="responder">responder</option>
                        <option value="admin">admin</option>
                      </select>
                      <input
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Reason"
                        className={`rounded-lg border px-3 py-2 text-xs ${inputCls}`}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => decideIncident("approve")}
                        disabled={busy}
                        className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => decideIncident("reject")}
                        disabled={busy}
                        className="rounded-lg border border-red-400/50 bg-red-500/15 px-3.5 py-2 text-xs font-medium hover:bg-red-500/25 disabled:opacity-50"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={triggerDryRun}
                        disabled={busy}
                        className={`rounded-lg border px-3.5 py-2 text-xs font-medium disabled:opacity-50 ${inputCls}`}
                      >
                        Dry-Run Remediation
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className={`rounded-xl border p-12 text-center text-xs ${card} ${muted}`}>
                  Select an incident to inspect telemetry.
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "ingest" && (
          <form onSubmit={sendSimulatedEvent} className={`space-y-4 rounded-xl border p-6 ${card}`}>
            <h2 className="font-serif text-xl">Telemetry Ingest</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                ["Service", simService, setSimService, "text"],
                ["Status Code", simStatusCode, setSimStatusCode, "number"],
                ["Latency (ms)", simLatency, setSimLatency, "number"],
                ["Error Rate (0-1)", simErrorRate, setSimErrorRate, "number"],
                ["CPU %", simCpu, setSimCpu, "number"],
              ].map(([label, val, setter, type]) => (
                <div key={label}>
                  <label className={`mb-1 block text-xs ${muted}`}>{label}</label>
                  <input
                    type={type}
                    step={label.includes("Rate") ? "0.01" : undefined}
                    value={val}
                    onChange={(e) => setter(e.target.value)}
                    className={`w-full rounded-lg border px-3 py-2 font-mono text-xs ${inputCls}`}
                  />
                </div>
              ))}
              <div>
                <label className={`mb-1 block text-xs ${muted}`}>Environment</label>
                <select
                  value={simEnv}
                  onChange={(e) => setSimEnv(e.target.value)}
                  className={`w-full rounded-lg border px-3 py-2 text-xs ${inputCls}`}
                >
                  <option value="prod">prod</option>
                  <option value="staging">staging</option>
                  <option value="dev">dev</option>
                </select>
              </div>
            </div>
            <div>
              <label className={`mb-1 block text-xs ${muted}`}>Failure Summary</label>
              <input
                value={simMessage}
                onChange={(e) => setSimMessage(e.target.value)}
                className={`w-full rounded-lg border px-3 py-2 text-xs ${inputCls}`}
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className={`rounded-lg px-4 py-2 text-xs font-medium ${accentBtn}`}
            >
              Dispatch Event
            </button>
          </form>
        )}

        {tab === "audit" && (
          <div className={`overflow-x-auto rounded-xl border ${card}`}>
            <table className="w-full text-left text-xs">
              <thead className={`border-b text-[10px] uppercase ${subCard} ${muted}`}>
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Incident</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200/20 font-mono">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className={`px-4 py-2.5 ${muted}`}>#{log.id}</td>
                    <td className="px-4 py-2.5">#{log.incident_id}</td>
                    <td className="px-4 py-2.5">{log.actor}</td>
                    <td className="px-4 py-2.5">{log.role}</td>
                    <td className="px-4 py-2.5">{log.action}</td>
                    <td className="px-4 py-2.5 font-sans">{log.reason}</td>
                    <td className={`px-4 py-2.5 text-[11px] ${muted}`}>
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "chaos" && (
          <div className={`rounded-xl border p-6 ${card}`}>
            {chaos ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  ["TP", chaos.tp],
                  ["FP", chaos.fp],
                  ["TN", chaos.tn],
                  ["FN", chaos.fn],
                  ["Precision", chaos.precision],
                  ["Recall", chaos.recall],
                ].map(([label, val]) => (
                  <div key={label} className={`rounded-lg border p-4 ${subCard}`}>
                    <div className={`text-[11px] ${muted}`}>{label}</div>
                    <div className="mt-1 font-mono text-2xl font-semibold">{val}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className={`text-xs ${muted}`}>
                Top bar se <strong>Run Chaos Eval</strong> click karo.
              </p>
            )}
          </div>
        )}

        {tab === "security" && (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className={`space-y-4 rounded-xl border p-6 ${card}`}>
              <h2 className="font-serif text-xl">Session & RBAC</h2>
              <div className={`font-mono text-xs ${muted}`}>
                <div>user: {session.email}</div>
                <div>role: {session.role}</div>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={lockRoleToSession}
                  onChange={(e) => setLockRoleToSession(e.target.checked)}
                />
                Lock approval role to signed-in account
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={redactTraces}
                  onChange={(e) => setRedactTraces(e.target.checked)}
                />
                Redact trace IDs in UI
              </label>
              <button
                type="button"
                onClick={saveSettings}
                className={`rounded-lg px-4 py-2 text-xs font-medium ${accentBtn}`}
              >
                Save Policy
              </button>
            </div>
            <div className={`space-y-4 rounded-xl border p-6 ${card}`}>
              <h2 className="font-serif text-xl">Ingestion Key</h2>
              <input
                type="password"
                value={ingestApiKey}
                onChange={(e) => setIngestApiKey(e.target.value)}
                placeholder="Optional X-API-Key"
                className={`w-full rounded-lg border px-3 py-2 text-xs ${inputCls}`}
              />
              <p className={`text-xs ${muted}`}>
                Public launch se pehle backend pe JWT/OIDC aur strict CORS lagana.
              </p>
            </div>
          </div>
        )}

        {tab === "settings" && (
          <div className={`space-y-4 rounded-xl border p-6 ${card}`}>
            <h2 className="font-serif text-xl">Workspace Settings</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className={`mb-1 block text-xs ${muted}`}>API Base URL</label>
                <input
                  value={apiBase}
                  onChange={(e) => setApiBase(e.target.value)}
                  className={`w-full rounded-lg border px-3 py-2 font-mono text-xs ${inputCls}`}
                />
              </div>
              <div>
                <label className={`mb-1 block text-xs ${muted}`}>Polling Interval</label>
                <select
                  value={pollSeconds}
                  onChange={(e) => setPollSeconds(Number(e.target.value))}
                  className={`w-full rounded-lg border px-3 py-2 text-xs ${inputCls}`}
                >
                  <option value={0}>Manual only</option>
                  <option value={10}>10s</option>
                  <option value={30}>30s</option>
                  <option value={60}>60s</option>
                </select>
              </div>
              <div>
                <label className={`mb-1 block text-xs ${muted}`}>Theme</label>
                <select
                  value={theme}
                  onChange={(e) => toggleTheme(e.target.value)}
                  className={`w-full rounded-lg border px-3 py-2 text-xs ${inputCls}`}
                >
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={saveSettings}
                className={`rounded-lg px-4 py-2 text-xs font-medium ${accentBtn}`}
              >
                Save & Reconnect
              </button>
              <button
                type="button"
                onClick={exportIncidentsJson}
                className={`rounded-lg border px-4 py-2 text-xs font-medium ${inputCls}`}
              >
                Export JSON
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}