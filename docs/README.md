# Sufflor help

Sufflor records your microphone and call audio, transcribes the meeting, and writes a Summary alongside your own notes. Processing stays on your computer. No bot joins the call.

## Install

Sufflor requires an Apple Silicon Mac with macOS 14.4 or later and at least 8 GB of memory. There are no public releases yet: [build a signed DMG](building.md#build-an-installer), open it, drag Sufflor into Applications, then open it from Applications.

On first run, Sufflor downloads the models it needs. Recording works as soon as setup finishes. The notes model keeps downloading in the background; notes and questions work offline once it is ready.

## Mac permissions

Microphone and call audio access let Sufflor hear both sides of a meeting. Allow them during setup, or open Settings in Sufflor to change them later. macOS lists call audio under Screen & System Audio Recording.

The other permissions are optional:

- **Calendar:** show upcoming meetings and use their titles and attendees.
- **Notifications:** offer to take notes when a call starts.
- **Accessibility:** read speaker names from supported call apps.

If a permission is off, use its button in Sufflor's Settings to open the right system pane. After changing it, return to Sufflor. Recording always waits for your click.

## Privacy

Audio, transcripts, notes, and questions are processed locally. Sufflor does not upload your meetings, and there is no telemetry.

Sufflor connects to the internet to download models from Hugging Face and get Apple's optional on-device speech assets. After setup it keeps downloading in the background: first a smaller notes model, then the best one your computer can run, which can be large (about 14 GB on a Mac with 64 GB of memory, about 63 GB with 96 GB or more). Local builds do not check for app updates. Links open in your browser. Copying and exporting does not upload your content.

If you [connect an AI app](#connect-an-ai-app), it may send what it reads to its own online model.

## Your data

Meetings, recordings, settings and downloaded models live in `~/Library/Application Support/Sufflor`.

## Backup and restore

Finish any recording, then open **Settings → Backup** to export your meetings and audio to one ZIP file. Meetings in the Trash are not included.

Import a backup from the same section. It adds meetings that are missing and leaves existing meetings unchanged. Existing portable backup ZIPs can still be imported.

The iPhone companion is no longer supported. Recordings that were already synced to your Mac remain available in Sufflor and in portable backups.

## Connect an AI app

In **Settings → AI apps**, turn on access, copy the helper command, and add it as a local MCP server in your AI app. MCP lets that app read your meetings, notes and transcripts; it cannot change them. Sufflor does not edit the other app's configuration.

Access is off by default. A connected AI app may send what it reads to its own online model. Turn access off in Sufflor to stop further reads.

## Uninstall

Quit Sufflor, then move it from Applications to the Trash.

Removing the app keeps your data. To remove that too, export a backup if you want one, then delete the Sufflor data folder listed above. This permanently removes your local meetings, recordings, settings and models.

## Report a problem

[Open a GitHub issue](https://github.com/itsthangtran/sufflor/issues) with your operating system, Sufflor version, what you did, what you expected and what happened. Leave private meeting content out of screenshots and reports.

Sufflor keeps a log on your computer, in the `logs` folder inside the Sufflor data folder listed above: `main.log` is the newest, and `main.old.log` holds what came before it. Attaching both helps a lot.
