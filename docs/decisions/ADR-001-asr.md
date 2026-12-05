# ADR-001: Keep Yogurt's speech recognition

- Status: Accepted
- Date: 2026-12-03, revised 2026-12-05
- Decider: project owner

## Context

The target meetings are in Indian-accented English. The agent reads the final transcript, so wrong numbers, names and abbreviations in it become wrong suggestions. Before the fork, a proof of concept measured Apple's speech engine against Parakeet on Indian English.

## Decision

Use Yogurt's ASR pipeline as it is. On a Mac, Apple SpeechAnalyzer supplies the live words and Parakeet (or Whisper, depending on the language and hardware) produces the saved transcript. The agent reads only saved (final) lines.

## Evidence

Measured in the proof of concept on macOS 27, Apple Silicon. The raw data lives in that repository, which is not public.

| Measurement | Apple `en-IN` | Parakeet TDT v2 |
| --- | --- | --- |
| EdACC Indian English conversation, 614 clips, batch WER | 10.6% | 9.0% |
| Earnings-22, 5 Indian company calls (about 4.5 h), batch WER | 17.8% | 13.2% |
| Abbreviations recognized (Earnings-22) | 38% | 54% |

A harm check replayed one Earnings-22 call through the agent twice: once on Apple's final transcript, once on the human reference. At least 16 of 58 suggestion pairs (≥ 27.6%) carried an Apple-caused wrong number, name or abbreviation, against a 10% threshold. Apple-only final transcripts were rejected; Parakeet for the final transcript was adopted. Yogurt already works this way.

## Consequences

- No ASR work is needed for the agent.
- Final lines arrive seconds after speech, in windows. That delay is part of the speech-to-suggestion latency.

## Revisit when

- Suggestions in real meetings get names or terms wrong: try Yogurt's custom words first.
- Final-line delay dominates the measured speech-to-suggestion latency.
