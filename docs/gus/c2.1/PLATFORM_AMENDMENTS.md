# Platform and development priorities

**Status**: approved by Louis and applied, 8 Dec 2026. The decisions are **D144–D147** in `../GUS_DECISIONS.md`. They select no technology and authorise no experiment, implementation, deployment or spending.

## 1. What changed

| | Before | Now |
| --- | --- | --- |
| Windows, Android | Essential | **Delivered first** |
| iOS, iPadOS | Essential | Still essential; **may follow First Professional Use** |
| macOS | Essential | **Deferred** |
| Browser | Optional | **Deferred** |
| Linux | Not mentioned | **Deferred** |
| Transferable skills | Not considered | **Secondary**: qualitative, never scored |

**Unchanged**: every other mandatory requirement; physical Android evidence before selection (*amended by D158, 11 Dec 2026: deferred, not waived; no longer before selection or implementation*); the eventual iPhone capture requirements; D138, D141 and D142.

**Capture until iOS follows**: on the Android tablet, with ordinary iPhone photographs imported by hand.

## 2. The steps to a confirmed architecture

| Step | Needs | Allows |
| --- | --- | --- |
| **Provisional selection** | Satisfactory Windows *and physical Android* evidence, and Louis's explicit choice | With implementation authorised: permanent Windows and Android development |
| **Apple feasibility**, reasonably early, perhaps in parallel | The chosen foundation on a physical iPad or iPhone: meaningful shared functions, native persistence, file access, editing, basic recovery | |
| **Final confirmation** | That feasibility shown | |
| **Full iOS and iPadOS** | May follow First Professional Use | |

**Accepted risk**: if Apple reveals a material incompatibility, some architecture may have to be reworked.

## 3. What it means for each candidate

| | Tauri | Flutter |
| --- | --- | --- |
| **macOS deferred** | Little effect | **Helps**: its doubtful Mac window design isn't a present concern |
| **Apple evidence later**: what might cause rework (desk evidence) | iOS can end the page's process; keyboard and resume defects are reported | It draws and describes its own controls, so editing and VoiceOver would need particular care |
| **Transferable skills** (S) | **Helps**: its interface is ordinary web code. Rust transfers less | Dart transfers less; general ideas about interfaces do |
| **Built by someone else** (W8.6) | *Not yet shown* | *Not yet shown* |

- Skills transfer only through the parts Louis works on personally.
- Tauri's reuse of existing TypeScript is already recorded under W9, and *isn't counted twice*.
- **Portability isn't deferred.** A shortcut that works only on Windows and Android would need approval.

## 4. Documents amended

`GUS_DECISIONS.md` (D144–D147; notes on D116, D124 and D137), `06B_SPECIFICATION.md` (§2, W8, §6), `06B_PLAN.md` (§1, §7), `GUS_ROADMAP.md`, `DEVICE_CHECKS.md` and `GUS_ARCHITECTURE.md`.
