# Changelog

## 1.1.0

- `stoit-voice.js`: wake words and a hands-free call with your twin, shared by every app.
  - Presets: Hey twin, Yo twin, Ay twin, Hey STOIT. Custom phrases too. Each app sets its default; each person picks their own.
  - `createWake` listens only while the page is open and visible, pauses during a call, and stops for good if the mic is denied.
  - `createCall` greets (or answers the rest of the wake sentence), listens, asks your twin, speaks the reply, and ends on "bye" or silence.
  - Types in `stoit-voice.d.ts`. Import as `stoit-sdk/voice`.

## 1.0.0

- `stoit.json` manifest spec and `validateManifest` (errors and advice).
- `matches`: how well a tool fits a task, for STOIT's suggestions.
- Launch (`launchUrl`, `context`) and return (`complete`, `progress`, `listen`, `readResult`) protocol.
- JSON Schema for editors: `schema/stoit.schema.json`.
