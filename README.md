# Sufflor

The prompter for your engineering meetings.

Today Sufflor is the private meeting notes app it was forked from, under a new name: it records your microphone and call audio with no bot in the call, then transcribes and summarizes on your computer. A meeting agent follows the call as it happens and suggests what to say from your own code, with every source cited; it runs on your installed [Oh My Pi](https://github.com/can1357/oh-my-pi) and its models.

Sufflor is a fork of [Yogurt](https://github.com/FrigadeHQ/yogurt) by Frigade, used under the MIT License. <!-- rebrand:keep -->

## Models and credits

Transcription uses Parakeet TDT 0.6B v3 (NVIDIA, CC BY 4.0) for the 25 languages it covers and Whisper for the rest, both through whisper.cpp; Whisper is large-v3-turbo or a smaller model depending on your computer. On supported Macs, Apple SpeechAnalyzer supplies live words while Parakeet or Whisper produces the saved transcript. After a meeting, the other side's speakers are told apart by voice with TitaNet Large (NVIDIA, CC BY 4.0) through sherpa-onnx and ONNX Runtime. Summaries and answers use a local open-weight model from the Gemma 4, gpt-oss or Qwen3 families, chosen for your hardware and run through llama.cpp. The app uses Electron and needs no account.

## Build from source

Sufflor runs on Apple Silicon Macs with macOS 14.4 or later. There are no public releases yet. See [docs/building.md](docs/building.md) for the toolchain and development builds.

Local Mac builds are signed with a self-signed `Sufflor Local` code-signing identity (create it once in Keychain Access, set Code Signing to Always Trust), so macOS keeps its microphone and screen permissions across rebuilds:

```sh
cd app && YOGURT_SIGN_ID='Sufflor Local' YOGURT_NOTARIZE=0 sh scripts/release-mac.sh
```

How the fork follows upstream is described in [FORK.md](FORK.md).

## License

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
