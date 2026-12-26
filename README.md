# VBfocusclock

[中文说明 (README_zh.md)](README_zh.md)

A modular focus workbench built around random micro-breaks, wakeful-rest long breaks, a desk pet companion (**Xiaonai / 小🥛**), interruption logging, and daily study reports. Available both as an **Obsidian plugin** (`VBfocusclock`, plugin ID `replay-focus-clock`) and as a standalone **Web app** at [https://veibaequant.cn/clock](https://veibaequant.cn/clock).

## Overview

VBfocusclock unifies focused work sessions, customizable modular cards, Xiaonai companionship, structured rest, and daily review across both Web and Obsidian:

- **Obsidian Plugin (`VBfocusclock` 0.6.0)**: Lightweight offline bundle (`main.js` ~600 KB, well under Obsidian Sync's 5 MB limit) running natively inside Obsidian with modular free layouts persisted to `data.json`, 45/60/90m presets, digital/analog clock views, offline Xiaonai companion, interruption logs, and daily PDF reports saved directly to your vault (`VBfocusclock Reports/`).
- **Web App ([veibaequant.cn/clock](https://veibaequant.cn/clock))**: Browser workspace with modular free layouts, dual-track floating windows (Document Picture-in-Picture and Canvas-to-Video PiP fallback), single-task focus anchoring, Replay Purity session stamps, energy self-ratings, and export to PDF, Markdown, or Obsidian Daily Notes via `obsidian://daily`.

## Features

- **Personalized Modular Layout (Web & Obsidian)**:
  - Permanent **Clock** module plus 4 freely removable/re-addable modules: **Today's Tasks**, **Daily Report**, **Interruptions**, and **Desk Pet (Xiaonai)**.
  - Toggle **Customize Layout** (`自定义布局`) to switch each module between `S` / `M` / `L` widths, reorder by drag-and-drop or keyboard arrows (`↑` / `↓`), add back removed modules, or apply 3 one-click presets: **Minimal Zen**, **Standard Two-Column**, and **Full Review**.
  - During active focus sessions, non-essential modules fold away cleanly into Zen mode and restore automatically on pause or completion.
- **Xiaonai Desk Pet & Sign-Holding Floating Clock**:
  - Loops `xiaonai-idle.mp4` muted with automatic fallback to `xiaonai-static.jpg` (respecting `prefers-reduced-motion`) and calm paper speech bubbles aligned with timer phases (hidden during focus with subtle breathing, *"闭眼放空，别切屏"* during micro/long rest, brief encouragement on completion).
  - Supports uploading custom local images or short videos with automatic alpha transparency detection (preserves alpha without darkening; blends white-background defaults seamlessly into the warm paper surface) plus one-click reset.
  - Choose between **Classic Minimal** and **Xiaonai Sign-Holding** floating clock styles: Document Picture-in-Picture with hover Pause/Accept controls when supported, automatically falling back to real-time Canvas `captureStream()` standard Video PiP and mobile in-page floating panels.
- **Session Presets, Precision Timing & Reliability**:
  - Built-in presets: **Light Sprint (`45m` / `10m`)** default, **Deep Reasoning (`60m` / `15m`, continuous mode on)**, and **Standard Replay (`90m` / `20m`)**, plus collapsible `0.1`-step custom inputs.
  - Timestamp countdown (`targetTimestamp - Date.now()`) with clock-rollback guard, >60s system sleep exclusion from net focus time, idle/paused tick throttling, 180-day storage pruning, corruption backup, and multi-tab sync.
- **Replay Purity Stamps, Interruptions & Daily Reports**:
  - Post-session **Replay Purity** stamp (`Solid`, `Encoded`, or `Interrupted`), optional energy rating (`Flow` / `Normal` / `Tired`), 2.5-second hold reset with reason selection, and explicit **Interrupt → Resume**.
  - Export daily reports as local **PDF** (downloaded on Web; saved into `VBfocusclock Reports/` in Obsidian), **Copy Markdown**, or **Write to Obsidian** (`obsidian://daily`, with automatic Markdown copy fallback if the encoded URI exceeds 4,000 characters).
- **Unified 21 Built-in Sound Cues**:
  - 20 CC0 Kenney interface sounds plus the original 740 Hz sine tone (21 total across Web and Obsidian), with non-repeating random selection, automatic `AudioContext.resume()`, and clear toast feedback when previewing while muted or in continuous mode.

## Installation

### Option 1: Obsidian Community Plugins (Recommended once listed)

1. In Obsidian, open **Settings → Community plugins**.
2. Turn off **Restricted mode** if prompted, then select **Browse**.
3. Search for **VBfocusclock**, click **Install**, and then click **Enable**.

### Option 2: Manual Installation in Obsidian (GitHub Releases)

1. Download `main.js`, `manifest.json`, and `styles.css` (or unzip `replay-focus-clock-0.6.0.zip`) from the [latest GitHub Release](https://github.com/veibae37/replay-focus-clock/releases/latest).
2. Copy `main.js`, `manifest.json`, and `styles.css` into your vault at:
   ```text
   <YourVault>/.obsidian/plugins/replay-focus-clock/
   ```
   *(All 21 audio cues and Xiaonai assets are bundled offline inside `main.js`, totaling ~600 KB.)*
3. In Obsidian, go to **Settings → Community plugins**, reload installed plugins, and enable **VBfocusclock**.

### Option 3: Web App

- Open [https://veibaequant.cn/clock](https://veibaequant.cn/clock) directly in any modern browser, or open the self-contained [index.html](index.html) locally offline.

## Basic Usage

1. **Open the Workbench**:
   - **Obsidian**: Run **Open VBfocusclock** from the Command Palette or click the timer icon in the left ribbon.
   - **Web**: Visit [https://veibaequant.cn/clock](https://veibaequant.cn/clock) and click **Customize Layout** (`自定义布局`) to pick a layout preset or arrange modules freely.
2. **Configure Presets, Audio & Floating Style**:
   - Click **Settings** (`设置`) or the countdown digits to pick `45m` / `60m` / `90m`, switch between digital and analog dial (with optional red second hand), pick **Classic** or **Xiaonai Sign-Holding** floating mode, preview the 21 cues, or upload a custom desk pet avatar.
3. **Focus, Micro-Breaks & Rest**:
   - Add tasks in **Today's Tasks** and click a task title to pin it above the clock, then press **Start Focus** (or `Space`).
   - Confirm micro-breaks via the button or `Enter`, rest during the low-stimulation micro/long break screens, and use **Interrupt → Resume** whenever you step away.
4. **Review & Export Daily Reports**:
   - Inspect net focus time, Replay Purity stamps, tasks, rest disturbances, and interruptions in **Daily Report** and **Interruptions**, then export **PDF**, **Copy Markdown**, or **Write to Obsidian**.

## Research Basis

Evidence supporting brief **wakeful rest** for memory consolidation is relatively strong, with many studies using roughly 10-minute rest intervals; the 10–20 minute long-break range in VBfocusclock is a practical product configuration. **Random micro-breaks** are inspired by waking motor-skill replay and vigilance-decrement research, and their learning effect during general study remains heuristic and unverified. This tool does not present 20-minute durations, randomized intervals, or software purity stamps as measured neural replay.

## References

- Wamsley, E. J. (2025). [Wakeful rest and memory consolidation](https://doi.org/10.3758/s13423-025-02778-3). *Psychonomic Bulletin & Review*.
- Buch, E. R., Claudino, L., Quentin, R., Bönstrup, M., & Cohen, L. G. (2021). [Consolidation of human skill linked to waking hippocampo-neocortical replay](https://doi.org/10.1016/j.celrep.2021.109193). *Cell Reports*.
- Ariga, A., & Lleras, A. (2011). [Brief and rare mental "breaks" keep you focused: Deactivation and reactivation of task goals preempt vigilance decrements](https://doi.org/10.1016/j.cognition.2010.12.007). *Cognition*.
- Dianita, O., Kitayama, K., Ueda, K., Ishii, H., Shimoda, H., & Obayashi, F. (2024). [Systematic micro-breaks affect concentration during cognitive comparison tasks: quantitative and qualitative measurements](https://doi.org/10.1007/s43674-024-00074-6) (fixed-schedule micro-break reference; see [docs/guide.md](docs/guide.md)).
- Kenney [Interface Sounds](https://kenney.nl/assets/interface-sounds) and [UI Audio](https://kenney.nl/assets/ui-audio) under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/); see [docs/audio-licenses.md](docs/audio-licenses.md).

## Documentation & Pure-Node Build

- Chinese README: [README_zh.md](README_zh.md)
- Detailed Usage Guide (Chinese): [docs/guide.md](docs/guide.md)
- Verification & Build Hashes: [docs/verification.md](docs/verification.md)
- Web Deployment: Copy [dist/web/clock/](dist/web/clock/) to your site's `clock/` path (static assets: `/clock/index.html`, `/clock/assets/audio.js`, `/clock/assets/pet/xiaonai-idle.mp4`, `/clock/assets/pet/xiaonai-static.jpg`).
- Reproducible Pure-Node Build: Requires **Node.js 22+** only (zero Python or external npm build dependencies). Run `npm run build` to rebuild `index.html`, `dist/web/clock/`, `dist/obsidian/`, and `dist/replay-focus-clock-0.6.0.zip`.

## License

Original source code is licensed under the [MIT License](LICENSE). Bundled audio cues retain their CC0 1.0 license: [Audio Licenses](docs/audio-licenses.md).
