# Design

## Context

- For the same choices, `apps/web` in a monorepo equals a single app except for root-owned files: `.gitignore`, README, lockfiles, formatter config, `pnpm-workspace.yaml`, `.yarnrc.yml`, and the tsconfig base. The app's `package.json` differs in `name`, the formatter scripts and the formatter dependency. The `layout parity` test enforces this.
- A scaffold leaves no record of its choices, and by the time someone converts, they have edited files, added dependencies and maybe changed formatter settings.
- The CLI has no dependencies. Terminal and processes come in through `Io` and `Spawn`.

## Goals / Non-Goals

**Goals:** a converted app builds, checks and formats at once, and matches what `create` would have scaffolded where the user changed nothing.

**Non-Goals:** converting apps `create` didn't make, several apps, other app directory names, changing any other choice (formatter, language, UI kit), host settings.

## Decisions

### D1. A flag, not a subcommand

`--convert <single|monorepo>`. The first positional is a directory name, so `create convert` already means "scaffold into `convert/`". With `--convert` the positional is the app to convert and defaults to the current directory. It combines with `--task-runner` (to monorepo only), `--yes`, `--install` and `--no-install`. Any scaffold-only flag with it is an error.

### D2. Plan, then apply

```
read tree ─► detect ─► plan { moves, writes, edits, problems } ─► print ─► confirm ─► apply ─► install
                                        │ any problem
                                        ▼
                              list them all, exit 1, nothing changed
```

The plan is a pure function over file paths and contents, so tests need no disk. Applying writes nothing until the whole plan is computed. Without a terminal and without `--yes`, it prints the plan and exits 1.

### D3. Detection

| What            | From                                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| Current layout  | `loom.config.*` at the root, or at `apps/web` under a workspace root                                                |
| Language        | `tsconfig.json` or `jsconfig.json`                                                                                  |
| Formatter       | `biome.json` or `.prettierrc`, else none                                                                            |
| Package manager | The root's `packageManager` field, then the lockfile, then the invoking one                                         |
| Task runner     | To monorepo: `--task-runner`, else the registry's first. To single: the registry entry whose root files are present |

### D4. To monorepo: everything moves except what the root owns

Stays at the root: `.git`, `.github`, `.vscode`, `.idea`, `.gitignore`, README, `LICENSE`, lockfiles, formatter config and ignore files, `pnpm-workspace.yaml`, `.yarnrc.yml`, `.npmrc`, `.editorconfig`, `.nvmrc`, `node_modules`. Every other tracked file moves to `apps/web`, and so do ignored `.env*` files, because the app reads them. Ignored output (`build`, `.generated`) stays where it is and is named in the output, never deleted.

| File                            | Edit                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| App `package.json`              | `name` becomes `web`; `format`, `format:check` and the formatter dependency move out                         |
| Root `package.json`             | Written by the existing renderer with the old name, plus what moved out                                      |
| `tsconfig.json`                 | `compilerOptions` other than `paths` move to `tsconfig.base.json` with the user's values; the app extends it |
| `pnpm-workspace.yaml`           | `packages:` globs added; the rest kept as text                                                               |
| `.gitignore`, formatter ignores | The task runner's paths added                                                                                |

The user's own scripts stay in the app's `package.json`, and the output names them, since the root only runs `dev`, `build` and `type-check`.

### D5. To single: only while nothing else lives there

Each of these is a reason to refuse, and all are listed together: another workspace beside `apps/web`; anything in `packages/` but `.gitkeep`; a `workspace:` dependency; root dependencies or scripts the scaffold didn't put there; a path in `apps/web` that also exists at the root. Otherwise the edits in D4 run backwards. The single app takes the root's name.

### D6. Git is the undo

The directory must be in a git repository with no uncommitted or untracked files, checked before planning. Files move by rename, which git detects, so history follows them. The command ends by telling the user to review, commit, or undo it with the git commands it prints. Those commands are limited to the paths it changed. Git doesn't track the ignored `.env*` files it moves, so the printed commands move those back themselves.

### D7. Strict parsing

JSON files are edited as data and written the way both formatters print them. A `tsconfig.json` with comments can't be edited that way without losing them, so it is a listed problem, with the edit to make by hand. The same goes for a pnpm workspace file that already has `packages:`.

## Risks / Trade-offs

- [A stop halfway leaves a half-moved tree] → All reads and checks come first, and the command prints how to undo it.
- [Files outside the app point at old paths: CI workflows, a host's root directory setting] → Not edited. The output lists workflow files and says the host's root directory is now `apps/web`.
- [The lockfile no longer matches] → The install step updates it. With `--no-install` the next steps say to run it.
- [New scaffold features could break parity] → The round-trip tests run over the same combinations as the scaffold matrix.

## Migration Plan

A new flag, so existing use is unchanged. No scaffold output changes.
