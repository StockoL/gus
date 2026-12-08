# Platform and development priorities: proposed amendments

**Status**: proposed 8 Dec 2026, for Louis's approval. **No decision, criterion or experiment has been changed.** Nothing here selects a technology.

## 1. What would change

| | Now | Proposed |
| --- | --- | --- |
| Windows, Android | Essential | **Delivered first** |
| iOS, iPadOS | Essential | Still essential, but **may follow First Professional Use**, once early feasibility is shown (§3) |
| macOS | Essential | **Deferred** |
| Browser | Optional | **Deferred** |
| Linux | Not mentioned | **Deferred** |
| Transferable skills | Not considered | **A secondary consideration** (§4) |

**Unchanged**: every mandatory criterion; physical Android evidence before selection; D138 (recovery independent of Gus); D141 (spending); D142 (several windows).

## 2. Proposed decisions

Wording for `GUS_DECISIONS.md`:

> **D144. Platform order.** Windows and Android are delivered first. iOS and iPadOS stay essential and may follow First Professional Use, subject to D145. macOS, Linux and browser distribution are deferred: nothing is built or tested for them. Gus remains primarily a personal culinary knowledge and workflow application. *Amends D137.*

> **D145. Early Apple feasibility.** A technology may be selected on Windows and Android evidence, with desk evidence for Apple. The selection stays **provisional** until a small build of the real foundation has been tried on a physical iPad or iPhone, before development goes beyond that foundation. A fundamental failure reopens the selection. The trial needs its own authorisation. *Amends D137; clarifies Review 06B.5.*

> **D146. One foundation, open to collaborators.** Gus is one application with one set of culinary rules, and platform code kept behind clear boundaries. Someone else must be able to build and test it from the repository by following its documentation, without personal data or anyone's private credentials. No person's participation, equipment or account is a dependency, and no division of work is assumed. *Extends D137 and D142.*

> **D147. Transferable skills.** Among candidates that meet every mandatory requirement, how far the engineering skills transfer to web application work may be weighed as a secondary consideration. It never offsets a mandatory failure. *New.*

## 3. Early Apple feasibility: what would be enough?

| When | What | Cost |
| --- | --- | --- |
| **Before selection** | The existing desk evidence (`../reports/06B.1.md`, and `candidates/`): both candidates can be built for Apple, but faults are hard to diagnose without a Mac | None |
| **After selection, on the first foundation** | Build once and install on Louis's iPad. Save and kill; leave and return; type with the on-screen keyboard; VoiceOver basics | About a day, with a Mac |

Those checks cover the candidates' known Apple weak points.

**Recommended**: try only the selected candidate. Trying both first would be safer, but doubles the work and makes the choice wait for a Mac.

**Using a borrowed Mac**
- **Sign with Louis's own Apple account**, so Gus never depends on someone else's. Apple's free signing lasts 7 days at a time: enough for a trial, *not for daily use*.
- Invented data only.
- If no Mac is available, hosted Mac builds are the alternative. Installing those needs the paid membership.

## 4. Amended selection criteria

In `06B_SPECIFICATION.md`:

| Place | Amendment |
| --- | --- |
| §2, *Strength of evidence* | Add: "Apple evidence isn't needed for provisional selection (D145)." Physical Android evidence *still is* |
| §2, *Kinds of criterion* | Add: "**Secondary (S)**: considered only among candidates with no mandatory failure, after recorded differences in reliability, accessibility and editing. Described, never scored" |
| W8.2 | "each other platform reached" becomes "Android; Apple when reached" |
| W8, new **W8.6** (R) | "Can someone else build and test it from the repository alone?" Answered from existing evidence. *Not yet shown for either candidate* |
| §6 | Add transferable skills (S) to what's reported. "No weighted total" stays |

In `06B_PLAN.md`: 06B.5 no longer waits for Apple, and *Windows on macOS* is removed from §7.

**How this affects the two candidates**
- **Deferring macOS helps Flutter.** Its doubtful Mac window design stops being a present concern.
- **D147 favours Tauri**, whose interface is ordinary web code. Flutter's Dart transfers less. The benefit is real only for the parts Louis works on personally.
- Tauri's reuse of existing TypeScript is already recorded under W9, and *shouldn't be counted twice*.

## 5. Other documents, if approved

| Document | Change |
| --- | --- |
| D116, encrypted continuity | Its investigation named the iOS PWA. Prove it between **Windows and Android** first, on a design that doesn't exclude Apple |
| D124, phone, tablet, desktop | Stands. The phone context is delivered with iOS, *unless an Android phone is used* |
| `GUS_ROADMAP.md`, `DEVICE_CHECKS.md` | iOS and browser checks move to their own later delivery |
| `GUS_ARCHITECTURE.md` | Pointer only; it's rewritten after selection |

## 6. Questions for Louis

1. **Is First Professional Use acceptable without Gus on your iPhone?** You have no Android phone, and the kitchen tablet comes after Christmas. Until iOS follows, quick capture at work would be on the tablet, or by photographs brought across by hand. *If not, iOS can't follow later*, and D144 should say so.
2. **What must First Professional Use include?** It isn't defined. The roadmap says the first release is the complete scope. *Recommended: settle it after selection, as D143 already says.*
3. **Approve D144 to D147**, with §4 and §5?
