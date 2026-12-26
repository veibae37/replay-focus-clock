# VBfocusclock

[中文说明 (README_zh.md)](README_zh.md)

A focus timer built around random micro-breaks, wakeful-rest long breaks, interruption logging, and daily study reports. Available both as an **Obsidian plugin** (`VBfocusclock`, plugin ID `replay-focus-clock`) and as a standalone **Web app** at [https://veibaequant.cn/clock](https://veibaequant.cn/clock).

## Overview

VBfocusclock combines focused work sessions, brief micro-breaks, structured rest periods, task tracking, and daily review in a single calm workspace:

- **Obsidian Plugin (`VBfocusclock`)**: Runs natively inside Obsidian with digital and analog clock views, random micro-breaks, explicit interruption logging, daily PDF reports saved directly into your vault, and long-term plans with offline DOCX, PDF, Markdown, and public URL document import/preview.
- **Web App ([veibaequant.cn/clock](https://veibaequant.cn/clock))**: Streamlined browser experience featuring 45m / 60m / 90m presets, single-task focus anchoring, a distraction-free running layout, Replay Purity session stamps, energy self-ratings, and export to PDF, Markdown, or Obsidian Daily Notes via `obsidian://daily`.

## Features

- **Session Presets & Fine-Grained Customization (Web)**:
  - **Light Sprint (`45m` / `10m` long break)** — default for first-time Web users, continuous mode off.
  - **Deep Reasoning (`60m` / `15m` long break)** — continuous mode on to respect natural task boundaries.
  - **Standard Replay (`90m` / `20m` long break)** — classic 90/20 cycle, continuous mode off.
  - All presets use `20s` micro-breaks at `7–15m` random intervals, with an expandable **Advanced Custom** panel supporting `0.1`-step inputs and next-round application.
- **Random Micro-Breaks & Wakeful-Rest Long Breaks**:
  - Timestamp-based countdown (`targetTimestamp - Date.now()`) survives tab switches, reloads, and sleep without duplicate settlements or catch-up chimes.
  - Micro-break prompts use a lightweight confirmation button (or `Enter`) leading into a low-stimulation rest screen; long breaks enter a calm eyes-closed / distant-gaze state and track continuous away-time exceeding 15 seconds as a rest disturbance.
- **Digital & Analog Clock Views + Floating Window**:
  - Switch between clean tabular-numeral digital display and an analog dial with an optional thin red second hand.
  - Desktop Chrome supports Document Picture-in-Picture floating windows synchronized with the main timer, falling back to an in-page floating panel elsewhere.
- **Replay Purity Stamps, Interruptions & Energy Self-Rating**:
  - No mid-session scores or pop-ups. After each session, the settlement card and daily report display a **Replay Purity** stamp (`Solid`, `Encoded`, or `Interrupted`) plus an optional one-click energy rating (`Flow`, `Normal`, `Tired`).
  - Resetting/abandoning a session requires a 2.5-second hold (mouse, touch, or keyboard) and a reason selection; explicit **Interrupt → Resume** pauses and restores exact elapsed time with quick reasons and notes.
- **Single-Task Focus & Daily Reports**:
  - Pin one task from Today's Tasks as the focus anchor above the clock; while running, the task/report sidebar hides cleanly and returns on pause or completion.
  - Daily reports track net focus time, completed focus blocks, full cycles, tasks, rest disturbances, and interruptions, with local **PDF export**, **Copy Markdown**, and **Write to Obsidian** (`obsidian://daily?vault=...&append=true&heading=Focus&spacing=newline&content=...`).
- **Obsidian Plugin Extras**:
  - Includes offline local parsing and preview for `.docx`, `.pdf`, and `.md` files (plus public HTTP/HTTPS links via Obsidian's `requestUrl`), task extraction from documents, and direct PDF report saving into the vault's report folder.
- **21 Built-in Sound Cues**:
  - 20 CC0 Kenney interface sounds plus the original 740 Hz sine tone (21 cues total), selectable individually or in non-repeating random mode.

## Installation

### Option 1: Obsidian Community Plugins (Recommended once listed)

1. In Obsidian, open **Settings → Community plugins**.
2. Turn off **Restricted mode** if prompted, then select **Browse**.
3. Search for **VBfocusclock**, click **Install**, and then click **Enable**.

### Option 2: Manual Installation in Obsidian (GitHub Releases)

1. Download `main.js`, `manifest.json`, and `styles.css` (or unzip `replay-focus-clock-<version>.zip`) from the [latest GitHub Release](https://github.com/veibae37/replay-focus-clock/releases/latest).
2. Copy `main.js`, `manifest.json`, and `styles.css` into your vault at:
   ```text
   <YourVault>/.obsidian/plugins/replay-focus-clock/
   ```
   *(All audio cues and document-preview dependencies are bundled in `main.js`.)*
3. In Obsidian, go to **Settings → Community plugins**, reload the installed plugin list (or restart Obsidian), and enable **VBfocusclock**.

### Option 3: Web App

- Open [https://veibaequant.cn/clock](https://veibaequant.cn/clock) directly in any modern browser, or open the self-contained [index.html](index.html) locally offline.

## Basic Usage

1. **Open the Timer**:
   - **Obsidian**: Run **Open Focus Clock** (`打开专注钟`) from the Command Palette or click the timer icon in the left ribbon.
   - **Web**: Open [https://veibaequant.cn/clock](https://veibaequant.cn/clock) and click **Settings** (or the countdown digits) to pick a preset (`45m`, `60m`, or `90m`), customize intervals, switch between digital/analog views, or preview the 21 sound cues.
2. **Pin a Task & Start Focusing**:
   - Add tasks in **Today's Tasks** (press `Enter`) and click a task title on Web to pin it above the clock.
   - Click **Start Focus** (or press `Space` outside inputs/dialogs on Web) to begin. On Web, the sidebar hides automatically while running and reappears when paused or finished.
3. **Handle Micro-Breaks & Long Breaks**:
   - When a micro-break cue arrives on Web, click **Start Micro-Break** or press `Enter` to enter the low-stimulation short break.
   - When the focus block ends, rest during the calm long-break screen (eyes closed or looking away from the screen). Avoid switching tabs for more than 15 continuous seconds during long rest if you want an undisturbed (`Solid`) session.
4. **Log Interruptions & Resume**:
   - If you must step away, click **Interrupt** (`打断`) to freeze the timer and mute cues; choose a quick reason or add a note, then click **Resume** (`回来继续`) when back.
   - To abandon an active Web session, hold the reset button for 2.5 seconds and pick a reason.
5. **Review & Export Daily Reports**:
   - Open the **Daily Report** tab to inspect net focus duration, completed blocks, full cycles, Replay Purity stamps, tasks, and interruptions by date.
   - Export a local **PDF** (downloaded in Web, or saved directly to your vault in Obsidian), **Copy Markdown**, or click **Write to Obsidian** on Web to append the dated report to today's Daily Note via `obsidian://daily`.

## Scope & Platform Notes

- **Foreground Timing**: Both the Web app and Obsidian plugin rely on foreground execution. After device sleep or background throttling, timers reconcile from timestamps without firing catch-up chimes.
- **Local Storage**: Web data is stored in browser `localStorage` (preserving existing legacy plans and IndexedDB attachments without destructive migration); Obsidian plugin data is stored inside the vault's plugin directory.
- **Obsidian URI Compatibility**: Web's **Write to Obsidian** action only fires on explicit user confirmation and uses `obsidian://daily?vault=...&append=true&heading=Focus&spacing=newline&content=...` per the [Obsidian URI specification](https://obsidian.md/help/uri). Support for `heading` and `spacing` depends on the installed Obsidian client version (for example, Obsidian 1.8.9 appends cleanly to the end of today's daily note).

## Research Basis

Evidence supporting brief **wakeful rest** for memory consolidation is relatively strong, with many studies using roughly 10-minute rest intervals; the 10–20 minute long-break range in VBfocusclock is a practical product configuration. **Random micro-breaks** are inspired by waking motor-skill replay and vigilance-decrement research, and their learning effect during general study remains heuristic and unverified. This tool does not present 20-minute durations, randomized intervals, or software purity stamps as measured neural replay.

## References

- Wamsley, E. J. (2025). [Wakeful rest and memory consolidation](https://doi.org/10.3758/s13423-025-02778-3). *Psychonomic Bulletin & Review*.
- Buch, E. R., Claudino, L., Quentin, R., Bönstrup, M., & Cohen, L. G. (2021). [Consolidation of human skill linked to waking hippocampo-neocortical replay](https://doi.org/10.1016/j.celrep.2021.109193). *Cell Reports*.
- Ariga, A., & Lleras, A. (2011). [Brief and rare mental "breaks" keep you focused: Deactivation and reactivation of task goals preempt vigilance decrements](https://doi.org/10.1016/j.cognition.2010.12.007). *Cognition*.
- Dianita, O., Kitayama, K., Ueda, K., Ishii, H., Shimoda, H., & Obayashi, F. (2024). [Systematic micro-breaks affect concentration during cognitive comparison tasks: quantitative and qualitative measurements](https://doi.org/10.1007/s43674-024-00074-6) (fixed-schedule micro-break reference; see [docs/guide.md](docs/guide.md)).
- Kenney [Interface Sounds](https://kenney.nl/assets/interface-sounds) and [UI Audio](https://kenney.nl/assets/ui-audio) under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/); see [docs/audio-licenses.md](docs/audio-licenses.md).

## Documentation & Build

- Chinese README: [README_zh.md](README_zh.md)
- Detailed Usage Guide (Chinese): [docs/guide.md](docs/guide.md)
- Verification & Build Hashes: [docs/verification.md](docs/verification.md)
- Web Deployment: Copy [dist/web/clock/](dist/web/clock/) to your site's `clock/` path (runtime loads only `/clock/` and `/clock/assets/audio.js`).
- Reproducible Build: Requires Node.js 22+ and Python 3.10+. Run `npm ci && npm run build` to rebuild `index.html`, `dist/web/clock/`, `dist/obsidian/`, and the release ZIP.

## License

Original source code is licensed under the [MIT License](LICENSE). Bundled audio cues and document-preview dependencies retain their respective licenses: [Audio Licenses](docs/audio-licenses.md) · [Document Dependency Licenses](docs/document-licenses.md).
