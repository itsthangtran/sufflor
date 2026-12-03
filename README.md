# Sufflor

The prompter for your engineering meetings.

Today Sufflor is the private meeting notes app it was forked from, under a new name: it records your microphone and call audio with no bot in the call, then transcribes and summarizes on your computer. Next come agent features that follow a meeting as it happens and answer from your own code, with every source cited.

Sufflor is a fork of [Yogurt](https://github.com/FrigadeHQ/yogurt) by Frigade, used under the MIT License. <!-- rebrand:keep -->

## Build from source

There are no signed releases yet. See [docs/building.md](docs/building.md) for the toolchain and development builds.

Local Mac builds are signed with a self-signed `Sufflor Local` code-signing identity (create it once in Keychain Access, set Code Signing to Always Trust), so macOS keeps its microphone and screen permissions across rebuilds:

```sh
cd app && YOGURT_SIGN_ID='Sufflor Local' YOGURT_NOTARIZE=0 sh scripts/release-mac.sh
```

How the fork follows upstream is described in [FORK.md](FORK.md).

## License

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
