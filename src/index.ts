import { Plugin } from "@opencode/plugin"

/**
 * Server part of opencode-sesion-picker.
 *
 * The plugin is GUI-only: this empty server definition lets OpenCode publish
 * the Desktop `./gui-experimental` plugin.toml part under the
 * `project-sessions` id.
 */
export default Plugin.define({
  id: "project-sessions",
  async setup() {},
})
