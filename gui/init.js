const plugin = require("@opencode/plugin");

let _view = null;
function getView() {
  return _view || (_view = require("./view.js"));
}

module.exports = plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server");
  const Servers = ctx.GetService("Servers");
  const Tabs = ctx.GetService("Tabs");
  const Layout = ctx.GetService("Layout");
  const Dialog = ctx.GetService("Dialog");
  const Toast = ctx.GetService("Toast");
  const I18n = ctx.GetService("I18n");
  const Composer = ctx.GetService("Composer");
  const Sessions = ctx.GetService("Sessions");

  const changed = ctx.CreateSignal();
  const search = ctx.CreateEditor("");

  const state = {
    open: false,
    view: "projects",
    query: "",
    selected: 0,
    projects: [],
    projectsStatus: "idle",
    projectsError: "",
    multiServer: false,
    project: null,
    sessions: [],
    sessionsStatus: "idle",
    sessionsError: "",
    pendingLocation: null,
    reqId: 0,
    rev: 0,
  };

  function bump() {
    state.rev += 1;
    changed.Fire();
  }

  function errorText(error) {
    if (error == null) return "";
    if (typeof error === "string") return error;
    if (typeof error.message === "string" && error.message) return error.message;
    return String(error);
  }

  function folderBase(directory) {
    if (!directory) return "";
    const trimmed = String(directory).replace(/[\\/]+$/, "");
    if (!trimmed) return "";
    const parts = trimmed.split(/[\\/]/);
    return parts[parts.length - 1] || trimmed;
  }

  function normalizeDir(directory) {
    if (!directory) return "";
    let value = String(directory).trim().replace(/\\/g, "/");
    value = value.replace(/\/+$/, "");
    if (/^[A-Za-z]:\//.test(value) || value.startsWith("//")) value = value.toLowerCase();
    return value;
  }

  function sameDirectory(a, b) {
    const left = normalizeDir(a);
    const right = normalizeDir(b);
    if (!left || !right) return false;
    if (left === right) return true;
    return left.toLowerCase() === right.toLowerCase();
  }

  function serverAlias(key) {
    const value = String(key || "");
    return value === "sidecar" || value === "local" ? "local" : value;
  }

  function sameServer(a, b) {
    return serverAlias(a) === serverAlias(b);
  }

  function readyServers() {
    let listed = [];
    try {
      listed = Servers.List() || [];
    } catch (_error) {
      listed = [];
    }
    const ready = listed.filter(
      (server) => server && typeof server.key === "string" && (!server.state || server.state === "ready"),
    );
    if (ready.length > 0) {
      return ready
        .map((server) => ({
          ...server,
          name:
            server.isLocal || server.key === "local" || server.key === "sidecar"
              ? I18n.T("server.local")
              : server.name || server.key,
        }))
        .sort((a, b) => Number(Boolean(b.current)) - Number(Boolean(a.current)));
    }
    let key = "local";
    try {
      key = Servers.Current() || "local";
    } catch (_error) {
      key = "local";
    }
    return [{ key, name: I18n.T("server.local"), current: true }];
  }

  function activeLocation() {
    let serverKey = "";
    let directory = "";
    let projectId = "";
    let sessionId = "";

    try {
      const tabs = Tabs && typeof Tabs.List === "function" ? Tabs.List() || [] : [];
      const active = tabs.find((tab) => tab && tab.active);
      if (active) {
        if (typeof active.server === "string" && active.server) serverKey = active.server;
        if (typeof active.directory === "string" && active.directory) directory = active.directory;
        if (typeof active.sessionId === "string" && active.sessionId) sessionId = active.sessionId;
      }
    } catch (_error) {
      /* ignore */
    }

    try {
      if (Composer && typeof Composer.Directory === "function") {
        const draftDir = Composer.Directory();
        if (typeof draftDir === "string" && draftDir.trim()) directory = draftDir;
      }
    } catch (_error) {
      /* ignore */
    }

    try {
      const routed = Sessions && typeof Sessions.Routed === "function" ? Sessions.Routed() : null;
      if (routed) {
        if (typeof routed.projectId === "string" && routed.projectId) projectId = routed.projectId;
        if (!serverKey && typeof routed.serverId === "string") serverKey = routed.serverId;
        if (!directory && typeof routed.directory === "string") directory = routed.directory;
        if (!sessionId && typeof routed.id === "string") sessionId = routed.id;
      }
    } catch (_error) {
      /* ignore */
    }

    if (!serverKey) {
      try {
        serverKey = (Servers.Current && Servers.Current()) || "local";
      } catch (_error) {
        serverKey = "local";
      }
    }
    if (!directory) return null;
    return { serverKey, directory, projectId, sessionId };
  }

  function syntheticProject(location) {
    const servers = readyServers();
    const server = servers.find((item) => sameServer(item.key, location.serverKey)) || null;
    const serverKey = server ? server.key : location.serverKey;
    const serverName = server ? server.name : location.serverKey;
    const name = folderBase(location.directory) || location.directory;
    return {
      key: `adhoc:${serverKey}:${location.directory}`,
      serverKey,
      serverName,
      serverIndex: 0,
      id: location.projectId || "global",
      directory: location.directory,
      folderName: name,
      apiName: "",
      noProject: false,
      adHoc: true,
      active: 0,
    };
  }

  function findProjectForLocation(projects, location) {
    if (!location || projects.length === 0) return null;
    const candidates = projects.filter((project) => sameServer(project.serverKey, location.serverKey));
    const pool = candidates.length > 0 ? candidates : projects;

    if (location.projectId) {
      const byId = pool.find((project) => project.id === location.projectId && !project.noProject);
      if (byId) return byId;
    }

    const exact = pool.find((project) => !project.noProject && sameDirectory(project.directory, location.directory));
    if (exact) return exact;

    const target = normalizeDir(location.directory);
    const inside = pool
      .filter((project) => {
        if (project.noProject || !project.directory) return false;
        const base = normalizeDir(project.directory);
        return Boolean(base) && target.startsWith(`${base}/`);
      })
      .sort((a, b) => normalizeDir(b.directory).length - normalizeDir(a.directory).length);
    return inside[0] || null;
  }

  function decorateProject(project) {
    const name = project.apiName || (project.noProject ? I18n.T("projects.noProject") : project.folderName || I18n.T("projects.noProject"));
    const directory = project.noProject ? I18n.T("projects.noProjectHint") : project.directory;
    const subtitle = state.multiServer && project.serverName ? `${project.serverName} · ${directory}` : directory;
    const canCreate = !project.noProject && Boolean(project.directory);
    return { ...project, name, subtitle, canCreate };
  }

  function filtered() {
    const query = state.query.trim().toLowerCase();
    if (state.view === "projects") {
      let items = state.projects.map(decorateProject);
      if (query) {
        items = items.filter((project) =>
          `${project.name} ${project.directory} ${project.serverName}`.toLowerCase().includes(query),
        );
      }
      return items;
    }
    if (!query) return state.sessions;
    return state.sessions.filter((session) =>
      `${session.title} ${session.directory} ${session.id}`.toLowerCase().includes(query),
    );
  }

  async function requestJson(serverKey, path, timeoutSec) {
    const options = { server: serverKey };
    if (timeoutSec) options.timeout = timeoutSec;
    const res = await Server.RequestAsync("GET", path, null, options);
    if (!res || !res.ok) {
      let message = res && res.error;
      if (!message && res && res.json && typeof res.json === "object") {
        message = res.json.message || res.json.error;
      }
      if (!message && res && typeof res.text === "string" && res.text) {
        message = res.text.slice(0, 240);
      }
      throw new Error(message || `HTTP ${res ? res.status : 0}`);
    }
    return res.json;
  }

  async function loadProjects() {
    const req = ++state.reqId;
    const autoLocation = state.pendingLocation;
    state.projects = [];
    state.projectsStatus = "loading";
    state.projectsError = "";
    state.multiServer = false;
    state.selected = 0;
    bump();

    const servers = readyServers();
    const results = await Promise.all(
      servers.map(async (server, index) => {
        try {
          const body = await requestJson(server.key, "/api/project", 30);
          const list = Array.isArray(body) ? body : body && Array.isArray(body.data) ? body.data : [];
          return { ok: true, server, index, list };
        } catch (error) {
          return { ok: false, server, index, error: errorText(error) };
        }
      }),
    );

    if (req !== state.reqId || !state.open) return;

    const projects = [];
    const errors = [];
    let okServers = 0;
    for (const result of results) {
      if (!result.ok) {
        errors.push(`${result.server.name || result.server.key}: ${result.error}`);
        continue;
      }
      okServers += 1;
      for (const raw of result.list) {
        if (!raw || typeof raw.id !== "string") continue;
        const directory = typeof raw.canonical === "string" ? raw.canonical : "";
        const folderName = folderBase(directory);
        const apiName = typeof raw.name === "string" ? raw.name.trim() : "";
        const noProject = !apiName && (raw.id === "global" || !directory || directory === "/" || !folderName);
        const time = raw.time && typeof raw.time === "object" ? raw.time : {};
        projects.push({
          key: `${result.server.key}:${raw.id}:${directory}`,
          serverKey: result.server.key,
          serverName: result.server.name || result.server.key,
          serverIndex: result.index,
          id: raw.id,
          directory,
          folderName,
          apiName,
          noProject,
          adHoc: false,
          active: Number(time.active || time.updated || time.created) || 0,
        });
      }
    }

    projects.sort((a, b) => a.serverIndex - b.serverIndex || b.active - a.active);

    state.projects = projects;
    state.multiServer = okServers > 1;
    state.projectsStatus = projects.length > 0 || okServers > 0 ? "ready" : "error";
    state.projectsError = errors.join(" · ");
    if (state.projectsStatus === "error" && !state.projectsError) {
      state.projectsError = I18n.T("projects.error");
    }
    state.selected = 0;

    if (autoLocation && state.pendingLocation === autoLocation && state.view === "sessions") {
      state.pendingLocation = null;
      const matched = findProjectForLocation(projects, autoLocation);
      const target = decorateProject(matched || syntheticProject(autoLocation));
      state.project = target;
      state.view = "sessions";
      loadSessions(target);
      focusSearch();
      return;
    }

    bump();
  }

  async function fetchProjectSessions(project) {
    const out = [];
    const seen = new Set();
    let first;
    if (project.adHoc) {
      first = `/api/session?directory=${encodeURIComponent(project.directory)}&parentID=null&archived=false&order=desc&limit=500`;
    } else if (project.id === "global") {
      first = "/api/session?project=global&parentID=null&archived=false&order=desc&limit=500";
    } else {
      first = `/api/session?project=${encodeURIComponent(project.id)}&parentID=null&archived=false&order=desc&limit=500`;
    }
    let path = first;
    for (let page = 0; page < 50; page += 1) {
      const body = await requestJson(project.serverKey, path, 45);
      const items = Array.isArray(body) ? body : body && Array.isArray(body.data) ? body.data : [];
      let added = 0;
      for (const session of items) {
        if (!session || typeof session.id !== "string" || seen.has(session.id)) continue;
        if (session.parentID) continue;
        seen.add(session.id);
        out.push(session);
        added += 1;
      }
      const next = body && body.cursor && typeof body.cursor.next === "string" ? body.cursor.next : "";
      if (!next || items.length === 0 || added === 0 || page === 49) break;
      path = `/api/session?cursor=${encodeURIComponent(next)}`;
    }
    return out;
  }

  async function loadSessions(project) {
    const req = ++state.reqId;
    state.sessions = [];
    state.sessionsStatus = "loading";
    state.sessionsError = "";
    state.selected = 0;
    bump();

    try {
      const rows = await fetchProjectSessions(project);
      if (req !== state.reqId || !state.open) return;
      state.sessions = rows.map((raw) => {
        const time = raw.time && typeof raw.time === "object" ? raw.time : {};
        const location = raw.location && typeof raw.location === "object" ? raw.location : {};
        const title = typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : I18n.T("sessions.untitled");
        const directory =
          typeof location.directory === "string" && location.directory ? location.directory : project.directory;
        return {
          key: raw.id,
          id: raw.id,
          title,
          directory,
          updated: Number(time.updated || time.created) || 0,
        };
      });
      state.sessionsStatus = "ready";
      state.selected = 0;
    } catch (error) {
      if (req !== state.reqId || !state.open) return;
      state.sessionsStatus = "error";
      state.sessionsError = errorText(error);
    }
    bump();
  }

  function focusSearch() {
    task.defer(() => {
      if (state.open && Dialog.IsOpen("browse")) {
        try {
          search.Focus();
        } catch (_error) {
          /* the host focuses the first field by itself */
        }
      }
    });
  }

  function closeDialog() {
    state.open = false;
    state.pendingLocation = null;
    state.reqId += 1;
    if (Dialog.IsOpen("browse")) Dialog.Close();
    bump();
  }

  function openDialog() {
    if (state.open && Dialog.IsOpen("browse")) {
      try {
        search.Focus();
      } catch (_error) {
        /* ignore */
      }
      return;
    }

    const location = activeLocation();
    state.open = true;
    state.pendingLocation = location;
    state.query = "";
    state.selected = 0;
    state.projects = [];
    state.projectsStatus = "loading";
    state.projectsError = "";
    state.multiServer = false;
    state.sessions = [];
    state.sessionsError = "";
    state.reqId += 1;
    if (location) {
      state.view = "sessions";
      state.project = decorateProject(syntheticProject(location));
      state.sessionsStatus = "loading";
    } else {
      state.view = "projects";
      state.project = null;
      state.sessionsStatus = "idle";
    }
    try {
      search.SetText("");
    } catch (_error) {
      /* ignore */
    }
    bump();
    Dialog.Open("browse");
    focusSearch();
    loadProjects();
  }

  function selectProject(project) {
    state.pendingLocation = null;
    state.view = "sessions";
    state.project = project;
    state.query = "";
    state.selected = 0;
    state.sessions = [];
    state.sessionsStatus = "loading";
    state.sessionsError = "";
    try {
      search.SetText("");
    } catch (_error) {
      /* ignore */
    }
    bump();
    focusSearch();
    loadSessions(project);
  }

  function backToProjects() {
    state.pendingLocation = null;
    if (state.projectsStatus !== "loading") state.reqId += 1;
    state.view = "projects";
    state.project = null;
    state.sessions = [];
    state.sessionsStatus = "idle";
    state.sessionsError = "";
    state.query = "";
    state.selected = 0;
    try {
      search.SetText("");
    } catch (_error) {
      /* ignore */
    }
    bump();
    focusSearch();
  }

  function openSession(session) {
    const project = state.project;
    if (!project) return;
    let tab = null;
    try {
      tab = Tabs.Open({ server: project.serverKey, sessionId: session.id, focus: true });
    } catch (error) {
      Toast.Error(I18n.T("error.open"), errorText(error));
      return;
    }
    if (tab == null) {
      Toast.Error(I18n.T("error.open"));
      return;
    }
    closeDialog();
  }

  function newSession() {
    const project = state.project;
    if (!project || !project.canCreate) return;
    try {
      Layout.OpenDraft({ serverKey: project.serverKey, directory: project.directory });
    } catch (error) {
      Toast.Error(I18n.T("error.new"), errorText(error));
      return;
    }
    closeDialog();
  }

  function activateSelected() {
    if (!state.open) return;
    const items = filtered();
    if (items.length === 0) return;
    const index = Math.min(Math.max(state.selected, 0), items.length - 1);
    const item = items[index];
    if (state.view === "projects") selectProject(item);
    else openSession(item);
  }

  function moveSelection(delta) {
    if (!state.open) return;
    const items = filtered();
    if (items.length === 0) return;
    const count = items.length;
    const current = Math.min(Math.max(state.selected, 0), count - 1);
    state.selected = (current + delta + count) % count;
    bump();
  }

  search.Changed.Connect((value) => {
    if (!state.open) return;
    state.query = typeof value === "string" ? value : search.Text();
    state.selected = 0;
    bump();
  });

  search.Submitted.Connect(() => {
    activateSelected();
  });

  search.KeyPressed.Connect((key) => {
    if (!state.open) return;
    if (key === "ArrowDown") {
      moveSelection(1);
    } else if (key === "ArrowUp") {
      moveSelection(-1);
    } else if (key === "Escape") {
      if (search.Text() !== "") {
        try {
          search.SetText("");
        } catch (_error) {
          /* ignore */
        }
      } else {
        closeDialog();
      }
    }
  });

  const actions = {
    selectProject: (project) => selectProject(project),
    openSession: (session) => openSession(session),
    newSession: () => newSession(),
    back: () => backToProjects(),
    retry: () => loadProjects(),
    retrySessions: () => {
      if (state.project) loadSessions(state.project);
    },
    activate: () => activateSelected(),
  };

  let commandRegs = [];
  let dialogReg = null;

  function register() {
    for (const reg of commandRegs) {
      if (reg != null) reg.Withdraw();
    }
    commandRegs = [];
    if (dialogReg != null) dialogReg.Withdraw();

    const run = () => {
      openDialog();
      return true;
    };

    commandRegs.push(
      ctx.AddCommand({
        id: "open",
        title: I18n.T("command.open.title"),
        description: I18n.T("command.open.description"),
        keywords: "project proyecto proyectos sesiones sessions abrir open historial nueva new",
        group: I18n.T("command.group"),
        section: "navigation",
        bind: "mod+alt+s",
        slash: { name: "sesion" },
        run,
      }),
    );

    const alias = (id, name) =>
      ctx.AddCommand({
        id,
        hidden: true,
        title: I18n.T("command.open.title"),
        description: I18n.T("command.open.description"),
        section: "navigation",
        slash: { name },
        run,
      });

    commandRegs.push(alias("open-sessions", "sessions"));
    commandRegs.push(alias("open-session", "session"));
    commandRegs.push(alias("open-projects", "proyectos"));

    dialogReg = ctx.AddDialog({
      id: "browse",
      title: I18n.T("dialog.title"),
      size: "large",
      layer: "standard",
      radius: 12,
      render: (v) => {
        const visible = filtered();
        const version = `${state.rev}:${I18n.Locale().id}`;
        return v.Memo("ps-body", version, () => getView().render(I18n, state, visible, search, actions));
      },
      onDismiss: () => {
        if (!state.open) return;
        state.open = false;
        state.pendingLocation = null;
        state.reqId += 1;
        bump();
      },
    });
  }

  register();

  I18n.Changed.Connect(() => {
    register();
    bump();
  });

  ctx.Disposing.Connect(() => {
    state.open = false;
    state.pendingLocation = null;
    state.reqId += 1;
  });
});
