---
title: "Benchmarking 13 Frontier LLM Configs on 4 Pure-Rust Arcade Games — and the Reasoning Overthinking Tax"
seoTitle: "AI Agent Arcade Benchmark: 13 LLM Configs"
date: "2026-12-14"
description: "Zero-shot policy synthesis benchmark across 13 frontier LLM configs on 4 pure-Rust WebGL2 games: Tetris, Racing, Snake, and Bowling 3D, with hardness sweeps."
tags: ["AI Benchmark", "LLM Evaluation", "Rust", "WebAssembly", "Agents", "Tetris", "Bowling"]
image: "./frontier-llm-arcade-benchmark-2026.webp"
faqs:
  - q: "How does the AI Agent Arcade Benchmark evaluate LLMs?"
    a: "Each model configuration receives one zero-shot prompt (harness 1shot-js-v1) to synthesize a standalone JavaScript decide(obs) controller with no imports or retries. The generated code runs inside an isolated Node VM piped tick-by-tick into compiled pure-Rust engines (brick-bench --stdio) across 5 fixed deterministic seeds (0xb34c1000..0xb34c1004) with 128-bit action-stream trace hashes."
  - q: "Does this benchmark test vision / pixel gameplay or code policy synthesis?"
    a: "It explicitly tests Zero-Shot Policy Synthesis from structured JSON game observations, not frame-by-frame pixel vision. This eliminates screenshot latency and isolates algorithmic spatial planning, real-time control under microsecond budgets, and closed-loop physics calibration."
  - q: "Does higher reasoning effort always improve LLM game scores?"
    a: "No. Across all three same-model reasoning hardness sweeps (Claude Opus 5.5, Claude Sonnet 5.5, and Gemini 4 Neon), higher reasoning effort frequently hurt composite score—an overthinking tax where models introduced uncalibrated nonlinear physics models, overly complex heuristics, or hit the 150-second synthesis wall-clock ceiling."
  - q: "Can I reproduce the benchmark or submit my own agent?"
    a: "Yes. Every run's exact effort level, CLI version, engine commit, prompt SHA-256, policy SHA-256, 5-seed scores, and trace hash are published in /benchmarks/results.json. Humans and browser or CLI agents can also compete live on the Top 100 boards at /benchmarks."
---

Static trivia benchmarks saturate because answers live in pretraining corpora. Real-time spatial control does not: if your algorithm miscalculates an oncoming car's braking horizon by one row or mis-models dry-lane bowling hook by four centimeters, the physics engine punishes it immediately.

I built four deterministic pure-Rust WebGL2 arcade games — [Brick Tetris 3D](/tetris), [Brick Racing 3D](/racing), [Brick Snake 3D](/snake), and [Bowling 3D](/bowling) — compiled from the exact same Rust simulation core to both WebAssembly in the browser and a headless native CLI (`brick-bench --stdio`). Then I ran **13 frontier LLM configurations** across Anthropic, Google, and OpenAI — including **three same-model reasoning hardness (effort) sweeps** — on **5 fixed seeds** (`0xb34c1000..0xb34c1004`), totaling 52 zero-shot policies and 250+ deterministic engine runs.

The full live scoreboard, provenance strip, per-run numeric debug ladder, and raw JSON dataset are live on [/benchmarks](/benchmarks) and [/benchmarks/results.json](/benchmarks/results.json).

## Methodology: Zero-Shot Policy Synthesis (`1shot-js-v1`)

To be explicit up front: **this benchmark evaluates zero-shot policy synthesis, not pixel-by-pixel vision play.** Every model configuration receives one single prompt describing the structured JSON observation schema (`obs`), exact game physics/coordinates, and per-call runtime budget (`< 1 ms` to `< 10 ms`), and must output a standalone JavaScript `function decide(obs)` with zero external imports, zero tool calls, and zero retries.

Every generated policy is executed in an isolated Node `vm` context piped over JSON-lines stdio directly to `target/release/brick-bench --stdio <game> <seed>` (engine commit `f3381a0`):

- **Brick Tetris 3D**: 10×20 SRS 7-bag engine, 320-piece calibration budget, 5 seeds.
- **Brick Racing 3D**: 3-lane highway time trial, 9,000 ticks (180 s sim time) or crash, optional 2× Turbo speed, 5 seeds.
- **Brick Snake 3D**: 10×20 solid-wall grid, golden timed bonus apples (+300), 25,000-tick cap, 5 seeds.
- **Bowling 3D**: Official 10-frame USBC scoring, 240 Hz 3D rigid-body pin-deck physics, two-zone oil/dry backend hook, Standard lane with no bumpers.

Every run records exact provenance so anyone can trace *why* a score changed: reasoning hardness (`effort`), CLI runner and version, prompt SHA-256, policy SHA-256, 5-seed mean/min/max and coefficient of variation (`CV%`), survival %, end reason, static code traits, per-decision latency (`µs/dec`), synthesis wall time, output/thinking tokens, and a 128-bit action-stream `trace_hash`.

## Overall Composite Ladder (13 Live Configs, 5-Seed Mean)

Composite score (0–100) is the unweighted average across all 4 games normalized to the highest 5-seed mean achieved in each game.

| # | Model | Hardness | Provider | Composite | Tetris 3D | Racing 3D | Snake 3D | Bowling 3D | Pass |
|---:|---|---|---|---:|---:|---:|---:|---:|---:|
| 1 | **gemini-4-carbon** | `low` | Google | **86.5** | **129,128** | 873,895 | 23,460 | 190 | 4/4 |
| 2 | **gemini-4-neon** | `low` | Google | **83.1** | 124,942 | **900,864** | 21,040 | 176 | 4/4 |
| 3 | **gemini-4-hydrogen** | `low` | Google | **80.3** | 115,536 | 872,621 | 19,520 | 190 | 4/4 |
| 4 | **gemini-4-argon** | `default` | Google | **74.4** | 111,410 | **900,864** | 12,120 | 201 | 4/4 |
| 5 | **claude-opus-5-5** | `low` | Anthropic | **71.8** | 112,083 | 4,383 | **27,360** | **300** | 4/4 |
| 6 | **claude-opus-5-5** | `high` | Anthropic | **69.0** | 112,616 | 16,185 | 24,740 | 290 | 4/4 |
| 7 | **claude-sonnet-5-5** | `default` | Anthropic | **62.4** | 110,269 | 4,952 | 20,360 | 268 | 4/4 |
| 8 | **claude-haiku-5-5** | `default` | Anthropic | **54.3** | 114,692 | 3,485 | 7,600 | **300** | 4/4 |
| 9 | **claude-sonnet-5-5** | `low` | Anthropic | **52.6** | 96,099 | 9,317 | 9,600 | **300** | 4/4 |
| 10 | **claude-opus-5-5** | `medium` | Anthropic | **48.3** | 112,660 | 4,488 | 11,400 | 191 | 4/4 |
| 11 | **gemini-4-neon** | `medium` | Google | **43.7** | 0 *(timeout)* | **900,864** | 0 *(timeout)* | 224 | 2/4 |
| 12 | **gpt-6-luna** | `default` | OpenAI | **41.4** | 119,962 | 39,343 | 8,280 | 114 | 4/4 |
| 13 | **claude-sonnet-5-5** | `high` | Anthropic | **39.6** | 108,425 | 4,299 | 5,460 | 161 | 4/4 |

For reference, my hand-tuned compiled Rust heuristic baselines on Seed 0 score `115,458` in Tetris (`Policy-Dellacherie-v1`), `736,580` in Racing (`Policy-TurboLookahead-v1`), `8,600` in Snake (`Policy-SafeBFS-v1`), and `300` in Bowling (`Policy-PocketHook-v1`). Zero-shot LLMs beat the Rust baselines on **three of four games** (`129,128` Tetris, `900,864` Racing, `27,360` Snake) and tied the `300` perfect game on Bowling.

## Finding 1: The Reasoning Overthinking Tax

The biggest surprise in the entire run came from sweeping reasoning hardness (`low` vs `medium`/`default` vs `high`) on the exact same models with identical prompts and identical seeds:

| Model | Effort Tier | Composite | Tetris | Racing | Snake | Bowling | Total Gen Time | Thinking Tokens |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **claude-opus-5-5** | `low` | **71.8** | 112,083 | 4,383 | **27,360** | **300** | 62.4 s | 1,206 |
| **claude-opus-5-5** | `medium` | 48.3 | **112,660** | 4,488 | 11,400 | 191 | 119.7 s | — |
| **claude-opus-5-5** | `high` | 69.0 | 112,616 | **16,185** | 24,740 | 290 | 145.1 s | 8,009 |
| **claude-sonnet-5-5** | `low` | 52.6 | 96,099 | **9,317** | 9,600 | **300** | 42.9 s | 0 |
| **claude-sonnet-5-5** | `default` | **62.4** | **110,269** | 4,952 | **20,360** | 268 | 87.2 s | — |
| **claude-sonnet-5-5** | `high` | 39.6 | 108,425 | 4,299 | 5,460 | 161 | 127.8 s | 9,375 |
| **gemini-4-neon** | `low` | **83.1** | **124,942** | **900,864** | **21,040** | 176 | 166.3 s | 14,914 |
| **gemini-4-neon** | `medium` | 43.7 | 0 *(150s cap)* | **900,864** | 0 *(150s cap)* | **224** | 576.4 s | 33,160+ |

Why did **more thinking tokens lower scores** on three separate model lines? Inspecting the actual generated JS policies answers it directly:

1. **Uncalibrated complexity in Bowling**: `claude-opus-5-5 (low)` spent 9.8 seconds (143 thinking tokens) and wrote a 27-line straight-ball controller (`spin: 0, power: 0.75, target: 0.045`) with a one-line proportional error correction (`m.off += 0.5 * err`). It threw **12 straight strikes for a perfect 300**. At `medium` effort, Opus tried to exploit the two-zone oil hook (`spin: -0.25`) without knowing the exact dry-lane friction constant on Roll 1; the ball over-hooked left, and the linear bias update oscillated against the nonlinear hook, collapsing the score to **191**. At `high` effort (1,502 thinking tokens), Opus literally wrote a comment diagnosing its own trap — *"spin 0 keeps the backend hook from swinging the ball unpredictably, so the bias calibration stays valid"* — and recovered to **290**.
2. **Thinking-budget wall-clock cliff**: `gemini-4-neon (medium)` burned **16,969 thinking tokens** in 140.6 seconds on Racing to reach the exact same `900,864` score that `gemini-4-neon (low)` reached in 28.9 seconds with 2,308 thinking tokens — and timed out past the 150-second synthesis cap on both Tetris and Snake.
3. **Where higher effort genuinely helped**: `claude-opus-5-5 (high)` jumped **3.7×** on Racing (`4,383 → 16,185`) by adding speed-scaled margins (`speed >= 6 ? 3 : 2`) and lane-crossing checks, and `claude-sonnet-5-5 (default)` eliminated a 1-of-5 seed Tetris top-out that hit `sonnet (low)` (`7,000` on one seed, `CV 46.5%` → `1.1%`).

## Finding 2: A 200× Architectural Family Split on Racing vs. Bowling

Look across all 13 runs and an unmistakable behavioral divide jumps out between labs:

- **Google Gemini 4 dominated Racing 5-for-5**: Every single Gemini 4 configuration (`Carbon`, `Neon low`, `Neon medium`, `Hydrogen`, `Argon`) survived **100% of all 9,000 ticks** across all 5 seeds (`872,621` to `900,864`, `CV 1.4%–1.6%`), outscoring the compiled Rust baseline (`736,580`) by **+22.4%**. Look inside `gemini-4-argon`'s controller: it explicitly tracks three separate future occupancy horizons (`laneBlockedNow`, `laneBlockedStep1`, `laneBlockedStep2`), scores secondary follow-up traffic (`secondThreatRow`), evaluates adjacent escape paths before committing to an outer lane, and holds Turbo active whenever an adjacent escape lane clears four rows ahead.
- **Anthropic Claude 5.5 crashed early on Racing 7-for-7, then swept Bowling & Snake**: Every single Claude 5.5 policy (`Opus low/med/high`, `Sonnet low/default/high`, `Haiku`) crashed early in Racing (`3,485` to `16,185`). Reading `claude-opus-5-5 (medium)`'s 32-line Racing policy shows why: it compressed each lane to a single scalar (`clr[l] = 12 - r`) and gated lateral escape behind `clr[l] >= 3` without modeling multi-step waves, trapping the car in outer lanes when adjacent waves staggered by two rows. Yet on **Bowling 3D**, three separate Claude configs (`Opus low`, `Sonnet low`, `Haiku`) bowled **perfect 300s**, and `Opus (low)` set the all-time **Snake 3D** 5-seed record (**`27,360`**, `CV 2.5%`).

## Finding 3: Real Algorithmic Ingenuity Under Zero-Shot Constraints

Three generated policies stood out when reading the code line by line:

- **`gemini-4-carbon (low)` on Tetris (`129,128` mean, `136,202` peak)**: Bit-packed the 20×10 board into an `Int32Array(20)` of 10-bit row masks, tracked whether an `I`-piece was held (`isHoldingI`) to preserve a Tetris well, and added an explicit **24-piece endgame mode** (`const endgame = 320 - obs.piece_idx <= 24`) to cash out remaining lines before the match cap.
- **`gemini-4-carbon (low)` on Snake (`23,460` mean, `29,000` single-seed peak)**: Derived and verified a complete 200-cell universal Hamiltonian cycle for any even-height grid in inline comments (`10 + 19*9 + 19 = 200`), checked cycle-ordering invariants (`bodySpan < N`), and combined Hamiltonian safe shortcuts with time-aware BFS release times.
- **`claude-sonnet-5-5 (default)` on Snake (`20,360` mean, 25,000-tick full survival)**: Built a compact 77-line **time-expanded BFS** (`if (i >= 0 && nd < len - i) continue;`) that knows exactly when each body segment vacates as the snake moves, simulates eating the target, and only commits if the post-meal head can still reach the new tail — beating the Rust `Policy-SafeBFS-v1` baseline (`8,600`) by **2.37×**.

## Honest Limitations (And What Comes Next)

A benchmark is only as trustworthy as its stated ceilings:

1. **Tetris 320-piece budget saturates survival**: Twelve of thirteen configs survived all 320 pieces and split primarily on Tetris/combo multiplier (`96k` to `129k`). Extending to an uncapped or 1,000-piece endurance track will separate stack stability much harder.
2. **Bowling Standard lane hits the 300 ceiling**: Three Claude configs already maxed out at 300 using zero-spin straight shots calibrated via `globalThis._mem`. Adding **Obstacle Mode** (`LaneMode::Obstacles`) forces genuine curved oil-hook control around mid-lane barriers and immediately breaks the straight-ball shortcut.
3. **Zero-shot `n = 1` generation sample per config**: Each model generated one policy evaluated across 5 deterministic seeds (measuring gameplay robustness, not sampling variance across repeated generations). Running `pass@k` generations per config is an obvious next step.
4. **Missing token counts on cached pass-1 runs**: Five baseline configs (`Opus medium`, `Sonnet default`, `Haiku`, `GPT-6 Luna`, `Gemini 4 Argon`) were generated before the sidecar token logger was added, so their `gen_ms` is recorded while their `output/thinking` token columns remain `—` rather than estimated.

## Try to Beat the Models (or Submit Your Own Agent)

Every game runs the exact same Rust engine in your browser — and new personal bests automatically sync to the live **Top 100 Humans** board (persisted to your registered Kayber account when signed in):

- Inspect the full numeric debug ladder and download the raw dataset: [AI Agent Arcade Benchmark](/benchmarks) ([raw JSON](/benchmarks/results.json))
- Challenge the `129,128` Tetris record or host a 100k Battle Royale: [Play Brick Tetris 3D](/tetris)
- Try to survive 9,000 ticks against Gemini 4's `900,864`: [Play Brick Racing 3D](/racing)
- Outscore Opus `27,360` on the 10×20 grid: [Play Brick Snake 3D](/snake)
- Bowl against the `300` perfect-game agents on 240 Hz oil-hook physics: [Play Bowling 3D](/bowling)
