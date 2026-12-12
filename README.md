<p align="center"><img src="media/icon.png" alt="Require Atlas" width="96" /></p>

# Require Atlas

Ctrl+click (Go to Definition also works) on a Luau `require` to open the file it
resolves to, the way Roblox Studio does.

## Resolved forms

| Form | Example |
| --- | --- |
| darklua alias | `require("@server/Ast/Normalize")` |
| `.luaurc` alias | `require("@app/Foo")` |
| darklua `@self` | `require("@self/Ast/Builder")` |
| Relative, bare, absolute | `require("./Foo")`, `require("Ast/Foo")`, `require("/src/app/Foo")` |
| Data file | `require("./data.json")`, `require("images")` |
| Roblox instance | `require(script.Parent.Foo)`, `require(game:GetService("ReplicatedStorage").Shared.Foo)` |
| Instance methods | `require(script.Parent:WaitForChild("Foo"))`, `require(script.Parent["Foo"])` |

## How it resolves

- aliases come from `bundle.require_mode.aliases` (luau) or `.sources` (path), or
  from the `convert_require` rule's `current` mode; the config is found by walking
  up for `.darklua.json5`, `.darklua.json`, `darklua.json5` or `darklua.json`
- the nearest `.luaurc` supplies its own aliases, with values relative to that
  file, unless the config sets `use_luau_configuration: false`
- folders resolve through `module_folder_name` (default `init`), and files match
  Rojo naming: `Name.module.lua`, `Name.server.lua`, `Name.client.lua`,
  `Name/init.*`; `.luau` and case-insensitive variants are accepted
- instance chains follow `default.project.json` / `*.project.json` or a Rojo
  sourcemap: `$path`, nested project files and `$ignoreUnknownInstances`
  included; without one the `src/<Service>/...` convention is used
- alias targets that point into a staged `.bundle` are remapped onto `sourceRoot`
- data files and literal paths are resolved as-is

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `requireAtlas.enabled` | `true` | Turn links and definition jumps off. |
| `requireAtlas.instanceRequires` | `true` | Link `script`/`game` instance requires. |
| `requireAtlas.sourceRoot` | `"src"` | Folder that mirrors the DataModel; falls back to the workspace root. |
| `requireAtlas.configFile` | `""` | Explicit darklua config; empty searches upwards. |
| `requireAtlas.projectFile` | `""` | Rojo project or sourcemap; empty auto-detects. |
| `requireAtlas.bundleDirectories` | `[".bundle", "bundle"]` | Staged copies remapped onto `sourceRoot`. |
| `requireAtlas.aliases` | `{}` | Extra aliases that override all other sources. |

## Not linked

`require(variable)`, requires inside comments or strings, `object.require(...)`,
interpolated backtick strings, instance chains the project does not define, and
targets that exist only in the generated bundle.

## Install

From a VSIX (any VS Code, VSCodium or Cursor build):

```powershell
code --install-extension require-atlas.vsix
```

Grab the file from [Releases](https://github.com/matpatz/require-atlas/releases).
`Ctrl+Shift+P` → `Developer: Reload Window` after installing.

Open VSX (used by VSCodium, Cursor and Gitpod) also serves it once published:

```powershell
curl.exe -L -o require-atlas.vsix https://open-vsx.org/api/matpatz/require-atlas/latest/file/matpatz.require-atlas-1.0.0.vsix
code --install-extension require-atlas.vsix
```

## Development

```powershell
npm install
npm run check      # typecheck, unit tests, bundle
npm run package    # produce require-atlas.vsix
```

<kbd>F5</kbd> launches an Extension Development Host. `src/core` has no VS Code
imports and is tested against an in-memory filesystem.