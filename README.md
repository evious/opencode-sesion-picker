<p align="center">
  <strong>OpenCode Sesion Picker</strong><br>
  Pick a project. Open one of its sessions or start a new one — right from OpenCode Desktop.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/opencode-sesion-picker"><img alt="npm version" src="https://img.shields.io/npm/v/opencode-sesion-picker?color=8b7cf6"></a>
  <a href="https://www.npmjs.com/package/opencode-sesion-picker"><img alt="npm downloads" src="https://img.shields.io/npm/dm/opencode-sesion-picker"></a>
  <a href="https://github.com/evious/opencode-sesion-picker/blob/main/LICENSE"><img alt="MIT license" src="https://img.shields.io/github/license/evious/opencode-sesion-picker"></a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/evious/opencode-sesion-picker/main/images/readme-hero.png" alt="Project sessions dialog showing the sessions of the selected project" width="100%">
</p>

An [OpenCode](https://opencode.ai) Desktop plugin that opens the session history of the project you are currently working in. Press `Ctrl+Alt+S` or run `/sesion` (or `/sessions` in English) from a draft or an open session: instead of a global list of recent sessions, you get the sessions of that project, with a quick way to jump to any other project or start a new session in it.

> **Version requirement:** the Desktop GUI part uses OpenCode's Psychoscript `plugin.toml` format and requires **OpenCode Desktop 2.6.1 or newer**. The plugin GUI API is experimental and may need updates in future OpenCode releases.

## Features

- **Opens your current project's sessions directly.** In a new-session draft it uses the project selected at the bottom of the composer; in an open session it uses that session's project. It also follows the active server, so projects in WSL work too.
- **Pick another project in one click.** The `← Proyectos` button shows every project, with search; select one to see its sessions. From there the same button brings you back to the project list.
- **Open or create.** Click a session (or press `Enter`) to open it in a tab, or press **Nueva sesión en este proyecto** / **New session in this project** to open a fresh draft in that folder.
- **Every session, not just recent ones.** Sessions are loaded from the server with cursor pagination for the selected project, without the 64/114/500-session home-index limits.
- **Works with folders outside Git.** Starting from a folder without a project opens that folder's own sessions and still lets you create a new one there.
- **Keyboard friendly.** Type to filter, `↑`/`↓` to move, `Enter` to open, `Esc` to close. The UI follows OpenCode's interface language (English and Spanish included).
- **Slash commands and a shortcut.** `Ctrl+Alt+S` (`Cmd+Alt+S` on macOS), `/sesion`, `/sessions`, `/session` and `/proyectos` all open the picker.

## See it in action

| Sessions of the active project | Browse all projects with `← Proyectos` |
|:---:|:---:|
| <img src="https://raw.githubusercontent.com/evious/opencode-sesion-picker/main/images/readme-sessions.png" width="360" alt="Sessions dialog for a project, with back button, search, session list and new session button"> | <img src="https://raw.githubusercontent.com/evious/opencode-sesion-picker/main/images/readme-projects.png" width="360" alt="Project list with search and Local server paths"> |

<p align="center">
  <img src="https://raw.githubusercontent.com/evious/opencode-sesion-picker/main/images/readme-slash.png" alt="Slash command autocomplete showing /sesion, /session, /sessions and /proyectos with the CTRL ALT S shortcut" width="720">
</p>

## Installation

### With the OpenCode CLI

Requires **OpenCode 2.6.1+** (Desktop).

```bash
opencode plugin add opencode-sesion-picker@latest
```

Approve the plugin when OpenCode Desktop asks to enable it. If it is not listed, open **Settings → Extensions → Plugins** and press **Reload** (or restart Desktop). The command adds the plugin to your global `opencode.json(c)`.

### Manual configuration

Add the package to the `plugins` array of your global `~/.config/opencode/opencode.json(c)` (on Windows: `C:\Users\<you>\.config\opencode\opencode.jsonc`):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-sesion-picker"]
}
```

Save the file; OpenCode watches the config and reloads plugins. Approve the plugin if prompted, or press **Reload** in **Settings → Extensions → Plugins**.

To remove it later:

```bash
opencode plugin remove opencode-sesion-picker
```

## Usage

Open a new-session draft or any session, then:

- Press **`Ctrl+Alt+S`** (`Cmd+Alt+S` on macOS), or
- Type **`/sesion`** in the composer — English aliases: **`/sessions`**, **`/session`** (legacy alias: **`/proyectos`**), or
- Run **“Proyecto: abrir sesión o nueva”** from the command palette.

### What happens

1. The dialog opens **directly on the sessions of your current project**.
   - On a draft, the current project is the one selected in the composer's bottom location bar.
   - Inside a session, it is that session's project.
   - If no active project can be detected (for example on Home with no project selected), the full project list opens instead.
2. Search by session title, path or id; use `↑`/`↓` and `Enter`, or click a row to open the session in a tab.
3. Press **← Proyectos** to browse all projects on every connected server (local and WSL), pick another project, and see its sessions. The back button from those sessions returns to the project list.
4. Press **Nueva sesión en este proyecto** to open a new draft in that project's folder.

The aggregate **Sin proyecto / No project** entry in the project list groups sessions from folders outside any Git project; new sessions should be started from a concrete folder (or from a draft where that folder is selected, which opens the folder's own session list instead).

### Change the shortcut

The default binding is `mod+alt+s`. To change it, open **Settings → Shortcuts**, search for **“Proyecto: abrir sesión o nueva”** and assign another shortcut. The slash aliases continue to work.

## How it works

- A small server part (`src/index.ts`) publishes the Desktop GUI part (`gui/plugin.toml`) under the `project-sessions` id.
- `gui/init.js` reads the active tab's server and directory and the composer's directory to find the current project. It loads projects from `/api/project` on every ready server and matches the active checkout (exact path, subfolder, or project id).
- Sessions are fetched with `/api/session?project=<id>&parentID=null&archived=false&order=desc&limit=500`, following `cursor.next` until complete. For a folder without a project, it queries `/api/session?directory=<folder>` instead. Archived sessions and subagent sessions are not listed, matching OpenCode's Home list.
- Opened sessions use the Desktop `Tabs.Open` API; new sessions use `Layout.OpenDraft`.

## Troubleshooting

- **The old behaviour is still showing, or the plugin is missing:** Desktop syncs local plugins when the window regains focus. Wait a few seconds, or open **Settings → Extensions → Plugins** and press **Reload** / restart Desktop.
- **`/sesion` does not appear in the composer:** make sure the plugin is enabled in **Settings → Extensions → Plugins** and that you are running OpenCode Desktop 2.6.1+.
- **A project does not appear:** the project list comes from the server's `/api/project`; open the folder once in OpenCode or add it via the project switcher so the server knows about it.
- **WSL sessions:** make sure the WSL server is listed and ready in OpenCode; the picker lists projects from every ready server and labels them with the server name.
- **Future OpenCode updates:** the Desktop GUI plugin API is experimental. If a newer OpenCode release changes the contract, update the plugin; pinning a known OpenCode version is recommended in managed environments.

## Development

```bash
git clone https://github.com/evious/opencode-sesion-picker.git
cd opencode-sesion-picker
npm install
npm test
```

Project layout:

```text
gui/              Desktop GUI plugin (plugin.toml, CommonJS init.js/view.js, locales)
src/index.ts      Minimal server entry that publishes the GUI part
test/             Host-simulated tests (node:test-free, plain assert)
images/           Screenshots used by this README
.github/workflows CI and release automation
```

To develop against a local checkout without publishing, add the absolute folder path to `plugins` in your global `opencode.jsonc` (for example `"C:/Users/you/opencode-plugins/opencode-sesion-picker"`) instead of the npm package name.

Releases are automated: pushing a `v*` tag runs `.github/workflows/release.yml`, which publishes to npm when the `NPM_TOKEN` repository secret is configured and creates a GitHub release.

## Resumen en español

**OpenCode Sesion Picker** añade a OpenCode Desktop un selector de sesiones por proyecto:

- Pulsa `Ctrl+Alt+S` o escribe `/sesion` (también `/sessions`, `/session` o `/proyectos`) en el compositor.
- Se abren directamente las sesiones del proyecto seleccionado en ese momento (el del borrador o el de la sesión abierta).
- Con `← Proyectos` ves todos los proyectos (locales y WSL), eliges otro y navegas a sus sesiones.
- Puedes abrir una sesión existente o crear una nueva en ese proyecto.

Instalación: `opencode plugin add opencode-sesion-picker@latest` y aprueba el plugin en Desktop. Requiere OpenCode Desktop 2.6.1 o superior.

## License

[MIT](LICENSE) © 2026 Fran Carlos
