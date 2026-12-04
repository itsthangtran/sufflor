# ADR-001: Speech recognition for v1

- Status: Accepted
- Date: 2026-12-03
- Decider: project owner
- Measured on: macOS 27.2.1, Apple Silicon

> Recorded in the proof of concept that preceded the fork. Paths under `spikes/`, `runtime/` and `plans/` refer to that repository, which is not public. In Sufflor, Yogurt's ASR pipeline already includes Parakeet (`app/src/main/asr/parakeet.ts`, run on Metal on a Mac), which matches this ADR's outcome: Parakeet for final transcripts.

## Context

The target meetings are in Indian-accented English with little code-switching. The engine must run on macOS, show text as people speak, and feed a transcript to the agent. PRD §8 left the ASR choice open until it had been measured.

## Decision

v1 uses **Apple SpeechTranscriber** (`Speech` framework) with locale `en-IN`, in streaming mode. `volatileResults` drives the live on-screen text, and finalized results become the transcript the agent reads.

The engine sits behind a small ASR interface owned by the app. That interface takes audio buffers and returns provisional and final segments with time ranges, so another engine can replace Apple without touching capture, storage or the agent.

The project owner chose Apple-only. This overrides the earlier rule "switch to Parakeet when Apple is more than 2 WER points worse". The replacement rule is in "Revisit when" below.

## Evidence

| Measurement | Apple `en-IN` | Parakeet TDT v2 | Source |
| --- | --- | --- | --- |
| EdACC Indian English conversation, 614 clips, 3 speakers, batch | 10.6% WER | 9.0% WER | `spikes/asr/edacc-proxy/` |
| Earnings-22, 5 Indian company calls, about 4.5 h, batch | 17.8% WER | 13.2% WER (MLX) | `spikes/asr/earnings22/` |
| Earnings-22, 3 calls, Parakeet in 8–12 s windows (FluidAudio) | 17.6% (batch) | 12.5–13.3% | `spikes/asr/streaming/` |
| Abbreviations recognized (Earnings-22) | 38% | 54% | `spikes/asr/earnings22/` |

The full analysis is in `plans/reports/research-261202-asr-indian-english.md`.

Rejected options:
- **Parakeet EOU 120M streaming:** 15.1–27.3% WER, worse than Apple.
- **Whisper large-v3-turbo:** no better than Parakeet on EdACC, and it invents words in silence.
- **Cloud ASR:** not needed while local engines are good enough.

## Consequences

- No added dependency, no model download, and one engine. Live text comes built in.
- The transcript has about 35–40% more errors than Parakeet v2 on long calls, mainly in numbers and abbreviations.
- The model cannot be pinned. A macOS update can change accuracy without the app knowing, so every measurement records the macOS version.
- Apple has not been measured in streaming mode. Its streaming accuracy may be equal to or worse than the batch figures above.

## Revisit when

1. **Harm check for the first end-to-end slice (part of its definition of done):** replay one Earnings-22 call through OMP twice, once on Apple's final transcript and once on the human reference transcript. Count suggestions that differ in substance or get numbers, names or abbreviations wrong. Pass/fail is fixed before the run: if **10% or more** of the suggestions made on Apple's transcript are wrong in a number, name or abbreviation, or differ in substance from those made on the reference transcript, adopt the measured upgrade: Parakeet v2 (FluidAudio) in 8–12 s windows as the final transcript, with Apple kept for the live display.
2. A major macOS update ships. Rerun `spikes/asr/earnings22/` with Apple and compare.
3. Users report wrong names or terms. Try `AnalysisContext.contextualStrings` on Apple first. If that is not enough, use Parakeet with FluidAudio CTC vocabulary boosting.
4. Windows work starts. Apple's engine does not exist there; Parakeet ships as ONNX.

## Harm check noise floor (amendment, 2026-12-03)

Two runs on the same transcript also differ, so the raw count in item 1 would overstate harm. This amendment fixes the rule before any run:

- The reference transcript is run twice, as arms A and B. The noise floor is the share of A-vs-B suggestion pairs that differ in substance.
- `rate = (wrongFact + max(0, differsApple − floor) · N) / N`, where:
  - `N` is the number of Apple-vs-A pairs in which at least one suggestion is not `NONE`;
  - `wrongFact` counts pairs where the Apple suggestion is wrong in a number, name or abbreviation. This is counted raw, with no noise floor subtracted.
- The threshold stays at 10%.
- Labels come from a blind LLM judge. A human checks every `wrong_fact` pair plus 30 random pairs. If the judge and human agree on less than 90% of those, a human labels all pairs.

Procedure: `plans/261203-0922-thin-slice-replay-asr-omp/phase-06-real-provider-measurement.md`.

## Outcome of the harm check (2026-12-03)

Status: revisit triggered. Parakeet v2 in 8–12 s windows becomes the final transcript, and Apple stays for display.

- Result: at least 16 of 58 Apple-vs-reference pairs (≥ 27.6%) had an Apple-caused wrong number, name or abbreviation. The threshold is 10%. Control rows, where the reference arm was wrong, were 0. Source: `runtime/results/real/harm.json`.
- This result deviates from the procedure above in two ways:
  1. On the user's instruction the agent (an LLM) did the review, not a human.
  2. Judge–review agreement was 0.771, below the 0.90 gate, and no full relabel was done.
  The decision rests on a lower bound. Unreviewed rows can only raise the rate, so it is reported as "≥ 27.6%", not as a point estimate.
- Evidence base: one Indian-English earnings call (Earnings-22 `4481221`). Apple's streaming WER on it was 11.7%.
- Apple's own final transcript holds the errors: wrong magnitudes ("INR 990000000" for 9900 million), misspelled names ("Siffy", "Vexana"), "non-gap" for non-GAAP, and a truncated phone number. Post-processing cannot recover them.
- Not measured: whether Parakeet removes these errors on this call. Measuring that is the first task of the Parakeet slice.
- Full results: `runtime/results/slice-RESULTS.md`.
