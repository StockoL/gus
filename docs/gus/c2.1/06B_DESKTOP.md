# Desktop assessment (W3.7, W3.8, W6.1, W6.2)

**Status**: ready for Louis. **One session of about 1½ hours**, in the order below. Every part can be stopped after.

| Step | Minutes |
| --- | --- |
| Getting ready, below | 10 |
| **Tauri**: open with `1-tauri.cmd`, then parts A, C and B | 35 |
| Break | |
| **Flutter**: open with `2-flutter.cmd`, then parts A, C and B | 35 |
| Close with `3-close-everything.cmd`; turn Narrator off; remove the keyboards | 5 |

*If you have only an hour*: leave out A3 and A4 in both apps. The most important checks are **B10, B11, B14 and C1 to C4**.

The same checks on Tauri, then Flutter. They show whether ordinary typing and Narrator work on the real screens. *They can't show accessibility conformance.*

## Before starting

- **Nothing here opens by itself.** You start each app, and Narrator.
- All the data is invented. Close anything private: Narrator reads what's in front.
- **Dictation sends your voice to Microsoft.** Say only the words given. Skip A3 if you'd rather not.
- **Add two keyboards**: Settings → Time & language → Language & region.
  - English (United Kingdom) → **…** → Language options → Add a keyboard → **United Kingdom Extended**.
  - Add a language → **Japanese**, with only *Basic typing*. Remove both afterwards. Skip A4 if you'd rather not.
- **Windows + Space** changes keyboard.

## Opening and closing

In `F:\gus-06b\desk`:
1. `1-tauri.cmd` opens Tauri in two windows: **service** and **recipe**.
2. `2-flutter.cmd` closes Tauri and opens the same in Flutter.
3. `3-close-everything.cmd` at the end.

Answer **Y**, **P** (partly) or **N**, and note anything odd. What you type is kept, so I can check what was really saved. No need to write it down.

## A. Typing (no Narrator)

In the **recipe** window, start each in the empty row at the bottom.

| # | Do this | Is this what happens? | Tauri | Flutter |
| --- | --- | --- | --- | --- |
| A1 | Accents. Change to UK Extended. Type `cr`, then the **`** key (left of 1), then `eme` | `crème`. Nothing doubled | | |
| A2 | Emoji. New row. Type `lemon `, press **Windows + .**, choose two emoji. Wait two seconds, press **Backspace** once | Both appear; Backspace removes one whole emoji | | |
| A3 | Dictation. New row. **Windows + H**. Say "two hundred grams of butter", pause five seconds, say "and some salt" | Both parts appear once, in that row | | |
| A4 | Composition. New row. Change to Japanese. If A shows by the clock, press **Alt + `**. Type `dashi`, *wait five seconds*, press **Space**, then **Enter** | The underlined word survives the wait, and becomes Japanese text once. The row doesn't move on until you press Enter *again* | | |
| A5 | Copy out. Change back to your usual keyboard. Double-click *shallots*. **Ctrl + C**. Paste into Notepad | Just the word | | |
| A6 | Copy in. In Notepad type three lines. Copy all three; paste them in the empty row | Three rows, your exact words. **Ctrl + Z** removes all three | | |
| A7 | Plain text. Copy some bold or coloured words from any web page; paste them in a row | The words, with no formatting | | |
| A8 | Click in the middle of a row. **Alt + Tab** to service, then back | The caret is where it was. Type `x`: it goes there | | |

A5 to A7, and C1 and C3, replace what's on your clipboard.

## C. The book (no Narrator)

In the **recipe** window, choose *book* at the top. Both apps now use ordinary ready-made PDF viewers. The words are invented.

| # | Do this | Is this what happens? | Tauri | Flutter |
| --- | --- | --- | --- | --- |
| C1 | Enter page `20`, press *Go*. Drag across half a line. **Ctrl + C**; paste into Notepad | Exactly the words you dragged over | | |
| C2 | Double-click a word | That word is selected. *In automatic tests Flutter selected nothing* | | |
| C3 | Drag from the last line of page 20 into the first line of page 21. Copy; paste into Notepad | The words, with a gap where the pages meet. *In automatic tests Flutter's had none* | | |
| C4 | Click in the text. Use **Page Down**, the arrow keys, the mouse wheel, and **Ctrl** with the wheel | It scrolls and zooms as you'd expect | | |
| C5 | Scroll somewhere memorable. Choose *recipe* at the top, then *book* again | You're where you were | | |
| C6 | Find `butter`. Press *Find* again | It goes to a match, then the next | | |

**C7. Overall**: which book would you rather read for an hour?

## B. Narrator

**Windows + Ctrl + Enter** turns it on and off. Keyboard only, and **try not to look at the screen**. *Caps Lock* is Narrator's own key.

**Service window**

| # | Do this | Is this what happens? | Tauri | Flutter |
| --- | --- | --- | --- | --- |
| B1 | **Tab** to *New ticket*, press **Space**. Tab to a dish button, press **Space** | It says each was confirmed, without your moving | | |
| B2 | Tab to the new serving's *Ready*, press **Space**. Find *Undo*, press it | Both are confirmed aloud | | |
| B3 | Find the one serving with an allergy instruction, any way you can | You hear "no nuts, check sauce", **and which ticket and dish it's for** | | |
| B4 | Press **Caps Lock + Down arrow** to read on from the top | Every ticket and serving is read, in a sensible order | | |

**Recipe window**

| # | Do this | Is this what happens? | Tauri | Flutter |
| --- | --- | --- | --- | --- |
| B5 | **Alt + Tab** to it | It says which window you're in | | |
| B6 | Tab to the empty row. Type `3 eggs`. Press **Shift + Tab** to the rows before | Each row says its name *and its words* | | |
| B7 | In *2 shallots*, use the arrows to change it to `4 shallots` | Letters are spoken as you move | | |
| B8 | Find that row's *Remove* and press it | It's clear *which* ingredient it removes | | |
| B9 | Put the caret mid-row. **Alt + Tab** to service and back | You're in the same row, and it says so | | |

**Headings and reading.** Windows was offered neither by Flutter in automatic tests, so *please do these carefully*.

| # | Do this | Is this what happens? | Tauri | Flutter |
| --- | --- | --- | --- | --- |
| B10 | Recipe window. **Caps Lock + Space** turns scan mode on. Press **H** several times, then **Caps Lock + Space** again | It moves by heading: *Recipe*, *Ingredients*, *Method* | | |
| B11 | In *250g cold butter*, press **Caps Lock + Ctrl + K** (reads the word), then **Caps Lock + J** (the line) | It reads the word and the line | | |

**Library and book**

| # | Do this | Is this what happens? | Tauri | Flutter |
| --- | --- | --- | --- | --- |
| B12 | Tab to *library* at the top, press it. Tab to *Search*, type `butter` | You can tell that results came | | |
| B13 | Read through the results | Names, then book passages; you can tell which is which | | |
| B14 | Go to *book*. Enter page `20`, press *Go*. Turn scan mode on and read down the page; off again at the end | It reads the page's words, line by line, in order. You can tell which page you're on | | |

**B15. Overall**: which app would you rather use this way, and why?
