---
"@orelvo/tpl-toolkit": minor
---

`copyPackageJsonPlugin` no longer returns `PluginResult | void`: the unreachable `void` branch is replaced by an exhaustive `never` check, and overloads narrow the return type to the plugin shape for the given `type` (so the shortcut wrappers need no casts). Documented that `createVitestConfig`/`createTsdownConfig` merge overrides shallowly (`overrides.test` replaces the preset's `test` block) and fixed the wrong README example. Removed the inert `started` flag in `tsdownDevNodemonPlugin`.
