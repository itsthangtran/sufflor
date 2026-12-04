# ADR-004: Sign local Mac builds with a self-signed identity

- Status: Accepted
- Date: 2026-12-03
- Decider: project owner

## Context

Sufflor has no Apple Developer ID, so it cannot notarize or publish Mac releases. macOS ties microphone, screen and system-audio permissions to an app's code signature. An ad-hoc signature changes on every build, so each rebuild loses those permissions. An unsigned build of a hardened app does not launch.

## Decision

Build locally with upstream's `app/scripts/release-mac.sh` and a self-signed code-signing identity named `Sufflor Local`, created once in Keychain Access and set to Always Trust for code signing:

```sh
cd app && YOGURT_SIGN_ID='Sufflor Local' YOGURT_NOTARIZE=0 sh scripts/release-mac.sh
```

The build has no release feed, so it does not try to update itself.

## Alternatives

- **Ad-hoc signing.** Rejected: permissions are lost on every rebuild.
- **An Apple Developer ID.** Not now: it costs money and is only needed for public releases.

## Consequences

- Permissions survive rebuilds on the computer that holds the identity. Another computer needs its own identity, and macOS asks for the permissions once there.
- There are no public Mac builds. Users build Sufflor themselves (`docs/building.md`).
- The broker's code-signature checks ([ADR-003](ADR-003-rust-broker.md)) depend on this identity being stable.
