# Changelog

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