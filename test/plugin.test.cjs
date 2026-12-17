const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

// ---------------------------------------------------------------------------
// Minimal OpenCode Desktop GUI plugin host stub
// ---------------------------------------------------------------------------

function node(type, props, children) {
  return { type, props: props || {}, children: children ? children.flat(Infinity) : [] };
}

const ui = {};
for (const kind of [
  "box",
  "row",
  "col",
  "frame",
  "spacer",
  "divider",
  "text",
  "rich",
  "icon",
  "image",
  "button",
  "iconButton",
  "switch",
  "checkbox",
  "radio",
  "field",
  "listbox",
  "option",
  "select",
  "segmented",
  "loader",
  "badge",
  "tooltip",
  "virtualList",
  "dialogHeader",
]) {
  ui[kind] = (...args) => {
    if (kind === "virtualList") {
      const props = args[0];
      return { type: kind, props, renderRow: props.renderRow, children: [] };
    }
    if (kind === "text") {
      const props = args[1] && typeof args[1] === "object" ? args[1] : {};
      return { type: "text", props: { ...props, content: args[0] }, children: [] };
    }
    if (args.length === 1) return node(kind, args[0], []);
    if (args.length === 2 && Array.isArray(args[1])) return node(kind, args[0], args[1]);
    return node(kind, args[0], Array.isArray(args[1]) ? args[1] : []);
  };
}

// The plugin package is "type": "module" for its server entry, while the
// Psychoscript GUI half is CommonJS source loaded by OpenCode's plugin runtime
// (not by Node's module loader). Compile those files as CommonJS here.
const pluginCache = new Map();
function loadGuiModule(filename) {
  const resolved = path.resolve(filename);
  if (pluginCache.has(resolved)) return pluginCache.get(resolved).exports;
  const mod = new Module(resolved, module);
  mod.filename = resolved;
  mod.paths = Module._nodeModulePaths(path.dirname(resolved));
  const localRequire = (request) => {
    if (request === "@opencode/ui") return ui;
    if (request === "@opencode/plugin") return { defineWindow: (setup) => ({ setup }) };
    if (request.startsWith(".")) {
      const target = path.resolve(path.dirname(resolved), request.endsWith(".js") ? request : `${request}.js`);
      return loadGuiModule(target);
    }
    return require(request);
  };
  pluginCache.set(resolved, mod);
  mod._compile(fs.readFileSync(resolved, "utf8"), resolved);
  return mod.exports;
}

const GUI_DIR = `${path.join(ROOT, "gui")}${path.sep}`;
const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request === "@opencode/ui") return ui;
  if (request === "@opencode/plugin") return { defineWindow: (setup) => ({ setup }) };
  if (
    parent &&
    parent.filename &&
    parent.filename.startsWith(GUI_DIR) &&
    (request.startsWith("./") || request.startsWith("../"))
  ) {
    const target = path.resolve(path.dirname(parent.filename), request.endsWith(".js") ? request : `${request}.js`);
    return loadGuiModule(target);
  }
  return originalLoad.apply(this, arguments);
};

function signal() {
  const callbacks = [];
  return {
    callbacks,
    Connect(callback) {
      callbacks.push(callback);
      return { Disconnect() {} };
    },
    Fire(...args) {
      for (const callback of [...callbacks]) callback(...args);
    },
  };
}

function makeEditor(initial) {
  let text = initial || "";
  const changed = signal();
  const submitted = signal();
  const keyPressed = signal();
  const focusChanged = signal();
  return {
    signals: { changed, submitted, keyPressed, focusChanged },
    Text: () => text,
    SetText: (value) => {
      text = value;
      changed.Fire(text);
    },
    Insert: (value) => {
      text += value;
      changed.Fire(text);
    },
    Focus: () => {},
    Blur: () => {},
    SelectAll: () => {},
    Focused: () => false,
    Version: () => text.length,
    Changed: changed,
    Submitted: submitted,
    KeyPressed: keyPressed,
    FocusChanged: focusChanged,
  };
}

const commands = [];
const dialogs = {};
let dialogOpen = null;
let editor = null;

const projectsByServer = {
  local: [
    { id: "5c81", canonical: "D:\\proyect-actuales\\opencode-demo-templates", time: { active: 200 } },
    { id: "268c", canonical: "C:\\laragon\\www\\linguaclub", time: { active: 100 } },
    { id: "global", canonical: "/", time: { active: 50 } },
  ],
  "wsl:Ubuntu-22.04": [
    { id: "bec", canonical: "/home/evious/peopleby/voice_to_text/new_frontend", time: { active: 300 } },
  ],
};

const sessionsByProject = {
  "5c81": Array.from({ length: 22 }, (_, index) => ({
    id: `ses_demo_${String(index).padStart(2, "0")}`,
    title: `Demo session ${index + 1}`,
    location: { directory: "D:\\proyect-actuales\\opencode-demo-templates" },
    time: { created: 1700000000000 + index * 1000, updated: 1700000000000 + index * 1000 },
  })),
  global: [
    {
      id: "ses_global_1",
      title: "Global audio",
      location: { directory: "D:\\node\\mp3-tp-opus" },
      time: { updated: 1700000500000 },
    },
    {
      id: "ses_global_2",
      title: "Global css",
      location: { directory: "C:\\Users\\Fran Carlos\\Downloads\\video-to-post" },
      time: { updated: 1700000400000 },
    },
  ],
  bec: [
    {
      id: "ses_bec_1",
      title: "WSL frontend",
      location: { directory: "/home/evious/peopleby/voice_to_text/new_frontend" },
      time: { updated: 1700000600000 },
    },
  ],
  "268c": [],
};

const requestLog = [];
let pageCalls = 0;
let activeTab = null;
let composerDirectory = "";
let routedSession = null;
let deferProjects = null;

const services = {
  Server: {
    RequestAsync: async (_method, requestPath, _body, options) => {
      requestLog.push({ path: requestPath, server: options && options.server });
      const server = options && options.server;
      if (requestPath === "/api/project") {
        if (deferProjects) await deferProjects;
        if (!projectsByServer[server]) return { ok: false, status: 500, error: "unknown server" };
        return { ok: true, status: 200, json: projectsByServer[server] };
      }
      if (requestPath.startsWith("/api/session?cursor=")) {
        pageCalls += 1;
        return { ok: true, status: 200, json: { data: [], cursor: { next: null } } };
      }
      if (requestPath.startsWith("/api/session?directory=")) {
        const directory = decodeURIComponent(requestPath.split("directory=")[1].split("&")[0]);
        const data = sessionsByProject.global.filter((session) => session.location.directory === directory);
        return { ok: true, status: 200, json: { data, cursor: { next: null } } };
      }
      if (requestPath.startsWith("/api/session?project=")) {
        const projectId = decodeURIComponent(requestPath.split("project=")[1].split("&")[0]);
        const data = sessionsByProject[projectId] || [];
        return { ok: true, status: 200, json: { data, cursor: { next: "next-page-token" } } };
      }
      return { ok: false, status: 404, error: `not found: ${requestPath}` };
    },
  },
  Servers: {
    List: () => [
      { key: "local", name: "Local", state: "ready", current: true, isLocal: true },
      { key: "wsl:Ubuntu-22.04", name: "Ubuntu-22.04", state: "ready" },
    ],
    Current: () => "local",
  },
  Tabs: {
    List: () => (activeTab ? [activeTab] : []),
    Open: () => "tab_1",
  },
  Composer: { Directory: () => composerDirectory },
  Sessions: { Routed: () => routedSession },
  Layout: { OpenDraft: () => {} },
  Dialog: {
    Open: (id) => {
      dialogOpen = id;
    },
    Close: () => {
      const previous = dialogOpen;
      dialogOpen = null;
      const dialog = dialogs[previous];
      if (dialog && dialog.onDismiss) dialog.onDismiss();
    },
    IsOpen: (id) => dialogOpen === id,
  },
  Toast: { Error: () => {} },
  I18n: {
    Changed: signal(),
    Locale: () => ({ id: "es" }),
    T: (key, args) => {
      const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "gui", "locales", "es.json"), "utf8"));
      let value = catalog[key] != null ? catalog[key] : key;
      if (args) {
        value = value.replace(/\{\{(\w+)\}\}/g, (match, name) =>
          args[name] == null ? match : String(args[name]),
        );
      }
      return value;
    },
    Date: (ms) => `date-${ms}`,
  },
};

const ctx = {
  CreateSignal: () => signal(),
  CreateEditor: (initial) => (editor = makeEditor(initial)),
  GetService: (name) => services[name],
  AddCommand: (spec) => {
    commands.push(spec);
    return { Withdraw() {} };
  },
  AddDialog: (spec) => {
    dialogs[spec.id] = spec;
    return { Withdraw() {} };
  },
  Disposing: signal(),
};

global.task = {
  defer: (callback) => Promise.resolve().then(callback),
  delay: () => ({}),
  spawn: (callback) => Promise.resolve().then(callback),
};

const plugin = loadGuiModule(path.join(ROOT, "gui", "init.js"));
plugin.setup(ctx);

const flush = async () => {
  for (let index = 0; index < 12; index += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

const memoView = { Memo: (_key, _version, build) => build() };

function renderDialog() {
  return dialogs.browse.render(memoView);
}

function collectTexts(value, out = []) {
  if (!value || typeof value !== "object") return out;
  if (value.type === "text") out.push(value.props.content);
  if (value.children) for (const child of value.children) collectTexts(child, out);
  return out;
}

function findByType(value, type, out = []) {
  if (!value || typeof value !== "object") return out;
  if (value.type === type) out.push(value);
  if (value.children) for (const child of value.children) findByType(child, type, out);
  return out;
}

function closeDialogIfOpen() {
  if (dialogOpen) services.Dialog.Close();
}

function virtualList(tree) {
  return findByType(tree, "virtualList")[0];
}

function backButton(tree) {
  return findByType(tree, "button").find((button) => button.props.key === "ps-back");
}

async function main() {
  assert.deepEqual(
    commands.map((command) => ({ id: command.id, slash: command.slash.name, bind: command.bind || null })),
    [
      { id: "open", slash: "sesion", bind: "mod+alt+s" },
      { id: "open-sessions", slash: "sessions", bind: null },
      { id: "open-session", slash: "session", bind: null },
      { id: "open-projects", slash: "proyectos", bind: null },
    ],
  );

  const open = commands[0];

  // 1. A draft with a selected project opens that project's sessions directly.
  activeTab = {
    id: "tab_draft",
    kind: "draft",
    server: "local",
    directory: "D:\\proyect-actuales\\opencode-demo-templates",
    active: true,
  };
  composerDirectory = "D:\\proyect-actuales\\opencode-demo-templates";
  routedSession = null;
  open.run();
  await flush();
  let tree = renderDialog();
  assert.equal(virtualList(tree).props.count, 22, "draft project should list all 22 sessions");
  assert.match(collectTexts(tree).join(" / "), /opencode-demo-templates/);
  assert.ok(backButton(tree), "sessions view should have a back button");
  assert.match(
    requestLog.find((entry) => entry.path.startsWith("/api/session"))?.path || "",
    /project=5c81/,
  );
  assert.ok(pageCalls >= 1, "session list should follow cursor pagination");

  // 2. Back shows all projects; selecting another project shows its sessions.
  backButton(tree).props.onPress({});
  await flush();
  tree = renderDialog();
  assert.equal(virtualList(tree).props.count, 4, "project browser should list every project");
  virtualList(tree).renderRow(1).props.onPress({});
  await flush();
  tree = renderDialog();
  assert.equal(virtualList(tree), undefined, "empty project has no session rows");
  assert.match(collectTexts(tree).join(" / "), /No hay sesiones en este proyecto/);
  backButton(tree).props.onPress({});
  await flush();
  assert.equal(virtualList(renderDialog()).props.count, 4);

  // 3. An active WSL session opens its WSL project's sessions directly.
  closeDialogIfOpen();
  activeTab = {
    id: "tab_wsl",
    kind: "session",
    server: "wsl:Ubuntu-22.04",
    directory: "/home/evious/peopleby/voice_to_text/new_frontend",
    sessionId: "ses_bec_1",
    active: true,
  };
  composerDirectory = "/home/evious/peopleby/voice_to_text/new_frontend";
  routedSession = {
    id: "ses_bec_1",
    serverId: "wsl:Ubuntu-22.04",
    directory: "/home/evious/peopleby/voice_to_text/new_frontend",
    projectId: "bec",
  };
  requestLog.length = 0;
  open.run();
  await flush();
  tree = renderDialog();
  assert.equal(virtualList(tree).props.count, 1);
  assert.match(collectTexts(tree).join(" / "), /new_frontend/);
  assert.match(collectTexts(tree).join(" / "), /Ubuntu-22\.04/);
  assert.equal(
    requestLog.find((entry) => entry.path.startsWith("/api/session"))?.server,
    "wsl:Ubuntu-22.04",
  );

  // 4. Without an active project, fall back to the project list.
  closeDialogIfOpen();
  activeTab = null;
  composerDirectory = "";
  routedSession = null;
  open.run();
  await flush();
  tree = renderDialog();
  assert.equal(virtualList(tree).props.count, 4);
  assert.equal(findByType(tree, "field")[0].props.clearable, false);

  // 5. A non-git folder opens an ad-hoc project queried by directory.
  closeDialogIfOpen();
  activeTab = {
    id: "tab_scratch",
    kind: "draft",
    server: "local",
    directory: "D:\\node\\mp3-tp-opus",
    active: true,
  };
  composerDirectory = "D:\\node\\mp3-tp-opus";
  requestLog.length = 0;
  open.run();
  await flush();
  tree = renderDialog();
  assert.equal(virtualList(tree).props.count, 1);
  assert.match(collectTexts(tree).join(" / "), /mp3-tp-opus/);
  assert.match(
    decodeURIComponent(requestLog.find((entry) => entry.path.startsWith("/api/session"))?.path || ""),
    /directory=D:\\node\\mp3-tp-opus/,
  );
  assert.equal(
    findByType(tree, "button").find((button) => button.props.key === "ps-new-session").props.disabled,
    false,
  );

  // 6. Pressing back while projects are still loading keeps the project list.
  closeDialogIfOpen();
  let releaseProjects;
  deferProjects = new Promise((resolve) => {
    releaseProjects = resolve;
  });
  activeTab = {
    id: "tab_loading",
    kind: "draft",
    server: "local",
    directory: "C:\\laragon\\www\\linguaclub",
    active: true,
  };
  composerDirectory = "C:\\laragon\\www\\linguaclub";
  open.run();
  await flush();
  assert.match(collectTexts(renderDialog()).join(" / "), /Cargando sesiones/);
  backButton(renderDialog()).props.onPress({});
  deferProjects = null;
  releaseProjects();
  await flush();
  tree = renderDialog();
  assert.equal(virtualList(tree).props.count, 4);

  // 7. Slash aliases open the same dialog.
  closeDialogIfOpen();
  activeTab = null;
  composerDirectory = "";
  commands.find((command) => command.slash.name === "sessions").run();
  await flush();
  assert.equal(virtualList(renderDialog()).props.count, 4);

  console.log("All tests passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
