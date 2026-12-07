# Dependency security assessment

**Status**: read-only, 7 Dec 2026, on the current lockfile. **No dependency was changed.**

**Outcome**: the five findings in the CI log of 5 Dec are still present: four moderate, one critical. All come from one build tool, `vite-plugin-pwa`. **None is in what Gus distributes, and no exploitable path was found in how Gus uses them.** Urgency: low.

## Findings

npm counts affected *packages*; the advisories number seven.

| Package | Status | Severity | Advisories |
| --- | --- | --- | --- |
| `cross-spawn` 7.0.6 | Transitive, dev | **Critical** | GHSA-ghv9-86vm-4v8m (CVE-2026-137199, critical); GHSA-m6qr-m48x-3xhh (CVE-2026-137198, high); GHSA-w3gc-668g-rf8f (CVE-2026-137197, high) |
| `glob` 11.1.0 (also deprecated) | Transitive, dev | Moderate | GHSA-3g3m-2fjr-6pw4 (CVE-2026-118773); GHSA-c6wh-w8c3-cv3g (CVE-2026-144291) |
| `minimatch` 10.2.6 | Transitive, dev | Moderate | GHSA-g3hv-75wg-m249 (CVE-2026-118764); GHSA-c859-jr93-m5j4 (CVE-2026-140006) |
| `workbox-build` 7.4.1 | Transitive, dev | Moderate | Inherited from `glob` |
| `vite-plugin-pwa` 2.0.0 | **Direct**, dev | Moderate | Inherited from `workbox-build` |

Chain: `vite-plugin-pwa` → `workbox-build` → `glob` → `minimatch`, and `glob` → `foreground-child` → `cross-spawn`.

## Exposure

| Question | Finding |
| --- | --- |
| Distributed? | No. `npm audit --omit=dev` reports none. The service worker contains Workbox's *runtime*, which isn't affected |
| `cross-spawn` | Injection on Windows when untrusted text reaches a command. Only `glob`'s command-line program loads it. The build calls `glob` as a library, so it never runs |
| `glob` | One fault concerns cancelling asynchronous searches: the build uses the synchronous call. The other needs braces in the project's folder path: there are none |
| `minimatch` | Needs hostile patterns or unusual paths. Gus's patterns are fixed in `vite.config.ts` |

This is from reading the installed code, not from testing an exploit. The development machine is Windows, so the `cross-spawn` finding is dismissed on reachability, not platform.

## Recommendation (needs approval)

1. **`cross-spawn`: update at the next routine maintenance.** 7.1.2 fixes all three advisories and is within the permitted range, so only the lockfile changes.
2. **`glob` and `minimatch`: wait.** The latest Workbox still requires the old `glob`, so there's no supported fix. Forcing a newer one is possible but untested.
3. **Don't accept npm's suggested fix.** It downgrades `vite-plugin-pwa` to 1.1.0, which doesn't support the Vite 8 that Gus uses. A forced automatic fix would apply it.
4. **Reassess sooner** if builds ever handle untrusted file names or patterns.
