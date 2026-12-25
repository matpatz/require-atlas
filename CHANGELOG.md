# Changelog

## 1.1.1

- Fixed `\u{...}` and `\x` escapes in quoted strings skipping characters after
  the escape, which could swallow the closing quote and break tokenization.
- Recognized the `require "x"` and `require[[x]]` shorthand forms.
- Resolved bare instance requires such as `require(script)`.
- Supported bracket member access on instance chains, e.g.
  `require(script["Parent"]["Builder"])` and
  `require(script["Parent"]:WaitForChild("Builder"))`.
- Skipped shadowed `require` names such as `local require = ...`.
- Resolved requires in parallel instead of one at a time.

## 1.0.0

- Ctrl+click and Go to Definition for darklua alias, `@self`, relative, bare,
  absolute, data-file and Roblox instance requires.
- Reads `aliases`/`sources`, `module_folder_name` and `use_luau_configuration`
  from `bundle.require_mode`, or from the `convert_require` rule's `current` mode.
- Resolves `.luaurc` aliases from the nearest configuration file.
- Maps instance requires through `default.project.json` / `*.project.json`
  (including `$path`, nested projects and `$ignoreUnknownInstances`) or a Rojo
  sourcemap, with the `src/<Service>` convention as a fallback.
- Remaps staged bundle targets onto the source tree.
- Case-insensitive, Rojo-naming aware module resolution (`*.module.lua`,
  `*.server.lua`, `name/init.*`, data files).