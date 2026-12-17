const ui = require("@opencode/ui");

const TITLE = Object.freeze({
  size: 13,
  weight: "medium",
  lineHeight: 18,
  color: "text-chrome",
  truncate: true,
  shrink: true,
  minW: 0,
  grow: 1,
});

const SUB = Object.freeze({
  size: 11,
  lineHeight: 15,
  color: "text-faint",
  truncate: true,
  shrink: true,
  minW: 0,
  grow: 1,
  dir: "ltr",
});

const ROW = Object.freeze({
  direction: "row",
  w: "full",
  px: 10,
  gap: 8,
  radius: 6,
  align: "center",
  hover: "surface-hover",
  hoverTransition: "instant",
});

const HINT = Object.freeze({
  size: 11,
  lineHeight: 15,
  color: "text-faint",
  shrink: false,
});

const HEAD_TITLE = Object.freeze({
  size: 13,
  weight: "medium",
  lineHeight: 18,
  color: "text-chrome",
  truncate: true,
  shrink: true,
  minW: 0,
});

const HEAD_SUB = Object.freeze({
  size: 11,
  lineHeight: 15,
  color: "text-faint",
  truncate: true,
  shrink: true,
  minW: 0,
  dir: "ltr",
});

function searchField(I18n, state, search, placeholder) {
  return ui.field({
    key: "ps-search",
    editor: search,
    placeholder,
    label: placeholder,
    icon: "magnifying-glass",
    clearable: state.query.length > 0,
    size: "large",
    w: "full",
    keys: ["ArrowDown", "ArrowUp", "Escape"],
  });
}

function busy(I18n, text) {
  return ui.col(
    { key: "ps-busy", w: "full", grow: 1, minH: 80, center: true, gap: 8 },
    [ui.loader({ size: 18 }), ui.text(text, { size: 12, lineHeight: 16, color: "text-muted" })],
  );
}

function centered(text) {
  return ui.col(
    { key: "ps-empty", w: "full", grow: 1, minH: 80, center: true },
    [ui.text(text, { size: 13, lineHeight: 18, color: "text-muted", textAlign: "center" })],
  );
}

function errorBox(I18n, title, detail, retry) {
  const children = [
    ui.text(title, { key: "ps-error-title", size: 13, weight: "medium", lineHeight: 18, color: "text-chrome", textAlign: "center" }),
  ];
  if (detail) {
    children.push(
      ui.text(String(detail), {
        key: "ps-error-detail",
        size: 12,
        lineHeight: 16,
        color: "text-muted",
        textAlign: "center",
        wrap: true,
        maxLines: 3,
      }),
    );
  }
  children.push(
    ui.button({
      key: "ps-error-retry",
      text: I18n.T("action.retry"),
      variant: "neutral",
      size: "small",
      onPress: () => retry(),
    }),
  );
  return ui.col({ key: "ps-error", w: "full", grow: 1, minH: 80, center: true, gap: 8 }, children);
}

function dateLabel(I18n, ms) {
  if (!ms) return "";
  try {
    return I18n.Date(ms, "monthDay");
  } catch (_e) {
    return "";
  }
}

function projectsView(I18n, state, items, search, actions) {
  const active = items.length ? Math.min(state.selected, items.length - 1) : 0;
  const children = [
    searchField(I18n, state, search, I18n.T("projects.search")),
  ];

  if (state.projectsStatus === "loading" && items.length === 0) {
    children.push(busy(I18n, I18n.T("projects.loading")));
  } else if (state.projectsStatus === "error" && items.length === 0) {
    children.push(errorBox(I18n, I18n.T("projects.error"), state.projectsError, actions.retry));
  } else if (items.length === 0) {
    children.push(centered(I18n.T(state.query ? "projects.noMatches" : "projects.empty")));
  } else {
    children.push(
      ui.listbox(
        {
          key: "ps-projects-listbox",
          w: "full",
          label: I18n.T("dialog.title"),
          focusGroup: true,
          keys: ["Enter"],
          onKey: () => actions.activate(),
          grow: 1,
          shrink: true,
          minH: 0,
          clip: true,
        },
        [
          ui.virtualList({
            key: "ps-projects-list",
            w: "full",
            h: "full",
            shrink: true,
            minH: 0,
            gap: 2,
            count: items.length,
            estimatedRowHeight: 48,
            version: state.rev,
            rowKey: (index) => items[index].key,
            scrollToIndex: active,
            renderRow: (index) => {
              const project = items[index];
              const selected = index === active;
              return ui.option(
                {
                  ...ROW,
                  key: `ps-project-${project.key}`,
                  h: 46,
                  selected,
                  fill: selected ? "surface-selected" : undefined,
                  label: project.name,
                  onPress: () => actions.selectProject(project),
                },
                [
                  ui.col({ grow: 1, minW: 0, gap: 1 }, [
                    ui.text(project.name, TITLE),
                    ui.text(project.subtitle, SUB),
                  ]),
                ],
              );
            },
          }),
        ],
      ),
    );
  }

  children.push(ui.text(I18n.T("hint"), HINT));
  return ui.col({ key: "ps-projects-body", w: "full", grow: 1, minH: 0, gap: 10 }, children);
}

function sessionsView(I18n, state, items, search, actions) {
  const project = state.project;
  const active = items.length ? Math.min(state.selected, items.length - 1) : 0;

  const header = ui.row({ key: "ps-session-head", w: "full", h: 38, shrink: false, align: "center", gap: 8 }, [
    ui.button({
      key: "ps-back",
      text: I18n.T("nav.back"),
      variant: "ghost",
      size: "small",
      onPress: () => actions.back(),
    }),
    ui.col({ grow: 1, minW: 0, gap: 0 }, [
      ui.text(project.name, HEAD_TITLE),
      ui.text(project.subtitle, HEAD_SUB),
    ]),
  ]);

  const children = [
    header,
    searchField(I18n, state, search, I18n.T("sessions.search", { project: project.name })),
  ];

  if (state.sessionsStatus === "loading") {
    children.push(busy(I18n, I18n.T("sessions.loading")));
  } else if (state.sessionsStatus === "error") {
    children.push(errorBox(I18n, I18n.T("sessions.error"), state.sessionsError, actions.retrySessions));
  } else if (items.length === 0) {
    children.push(centered(I18n.T(state.query ? "sessions.noMatches" : "sessions.empty")));
  } else {
    children.push(
      ui.listbox(
        {
          key: "ps-sessions-listbox",
          w: "full",
          label: I18n.T("sessions.listLabel"),
          focusGroup: true,
          keys: ["Enter"],
          onKey: () => actions.activate(),
          grow: 1,
          shrink: true,
          minH: 0,
          clip: true,
        },
        [
          ui.virtualList({
            key: "ps-sessions-list",
            w: "full",
            h: "full",
            shrink: true,
            minH: 0,
            gap: 2,
            count: items.length,
            estimatedRowHeight: 50,
            version: state.rev,
            rowKey: (index) => items[index].key,
            scrollToIndex: active,
            renderRow: (index) => {
              const session = items[index];
              const selected = index === active;
              const date = dateLabel(I18n, session.updated);
              const rowChildren = [
                ui.col({ grow: 1, minW: 0, gap: 1 }, [
                  ui.text(session.title, TITLE),
                  ui.text(session.directory, SUB),
                ]),
              ];
              if (date) {
                rowChildren.push(
                  ui.text(date, {
                    size: 11,
                    lineHeight: 15,
                    color: "text-faint",
                    shrink: false,
                    noWrap: true,
                  }),
                );
              }
              return ui.option(
                {
                  ...ROW,
                  key: `ps-session-${session.id}`,
                  h: 48,
                  selected,
                  fill: selected ? "surface-selected" : undefined,
                  label: session.title,
                  onPress: () => actions.openSession(session),
                },
                rowChildren,
              );
            },
          }),
        ],
      ),
    );
  }

  const canCreate = project.canCreate;
  children.push(
    ui.button({
      key: "ps-new-session",
      text: I18n.T("sessions.new"),
      variant: "primary",
      size: "normal",
      w: "full",
      disabled: !canCreate,
      help: canCreate ? undefined : I18n.T("sessions.newUnavailable"),
      onPress: () => actions.newSession(),
    }),
  );
  children.push(ui.text(I18n.T("hint"), HINT));

  return ui.col({ key: "ps-sessions-body", w: "full", grow: 1, minH: 0, gap: 8 }, children);
}

function render(I18n, state, visible, search, actions) {
  const body =
    state.view === "sessions"
      ? sessionsView(I18n, state, visible, search, actions)
      : projectsView(I18n, state, visible, search, actions);
  return ui.col({ key: "ps-dialog", w: "full", h: "full" }, [
    ui.dialogHeader({
      key: "ps-dialog-header",
      title: I18n.T("dialog.title"),
      closeLabel: I18n.T("action.close"),
      wrapTitle: false,
    }),
    ui.col({ key: "ps-dialog-content", w: "full", grow: 1, minH: 0, px: 24, pt: 2, pb: 20, gap: 8 }, [body]),
  ]);
}

module.exports = { render };
