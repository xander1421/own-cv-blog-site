---
title: "How I use Orca to build a change and try to break it"
seoTitle: "Testing with Orca, Rust and PostgreSQL"
date: "2026-12-13"
description: "A typing test that kept losing speed and a PostgreSQL deadlock changed how I split work between coding agents and check their answers."
tags: ["Rust", "Orca", "Testing", "PostgreSQL", "Chatter", "Kayber"]
---

I finished a typing test in [Kayber](/kayber/), took my hands off the keyboard and watched my speed drop.

The results panel had one number. The live counters above it had another. The longer I sat there, the slower I got. If I’d checked the screen immediately after typing the last character, I might have missed it.

I like this bug because the most useful part of the test is the instruction to **wait**.

## How I got here

When I wrote about [rolling deployments](/blog/mastering-rolling-updates-zero-downtime-deployments), I was thinking about the interval when the old version and the new one are both serving traffic. Checking each version on its own tells you very little about that interval.

I ran into a different version of that problem building Chatter. I’d [kept the backend together](/blog/why-i-chose-monolithic-architecture-for-chatter) so I could follow a request without chasing it through a dozen services. On the client, I [moved from React to Rust](/blog/from-react-to-rust-native-journey). That gave me a new set of things to learn.

One of them was how two libraries can each work in isolation and still corrupt memory when linked into the same process. I wrote up [what happened with OpenSSL and BoringSSL](/blog/two-cryptos-one-binary-how-rust-links-with-c). The question that finally mattered was which implementation the finished binary was calling.

That experience influences the way I use coding agents. I want to see what happens when the pieces come back together.

## What I give an Orca worker

I use Orca to keep separate changes in separate Git worktrees. Each worker gets a directory, a question and a way to check the answer. The orchestration skill helps me specify which jobs can start immediately and which depend on someone else's result.

For the typing bug, I’d write the task like this.

> Finish a timed test. Record the duration, WPM and raw WPM. Wait five seconds without typing. Read all three again and compare them with the result panel. Start another test and check that the clock runs again.

That leaves room to investigate. A prompt like “fix the timer” already assumes I know which part is wrong.

In [Kayber’s test view](https://github.com/xander1421/kayber/blob/main/crates/keybr-app/src/pages/typing_test.rs), the counters now use the saved result once the test ends. While the test is running they read the clock. The label changes from remaining time to duration. Freezing the display at zero would still have left two different answers on the screen.

## A second pass with a different job

By adversarial review I mean asking someone to find a case where the proposed fix fails. I give the reviewer the behaviour I expect and ask for the smallest example that contradicts it. I can run an example. A second opinion saying the patch looks fine is harder to use.

The [Rust port of Hindsight](https://github.com/xander1421/hindsight-rs) has a useful example. Hindsight stores memories in collections called banks. To compare the port with the original, the test harness sends the same requests to the Python and Rust servers, each with its own database. It checks response codes and bodies, allowing for differences such as generated IDs and timestamps.

That comparison has a blind spot. Two writes can return exactly the expected responses when you run them one after the other.

In one test, two documents mentioned the same people in opposite orders. One transaction held the queue entry for Alice while trying to acquire Bob’s. The other held Bob’s and wanted Alice’s. PostgreSQL stopped one of them.

The [deadlock report](https://github.com/xander1421/hindsight-rs/blob/main/hindsight-rs/parity/wave5-retain-deadlock.md) includes the lock cycle, the fix and an independent rerun. Taking a lock on the bank first gave the writers a shared starting point. It also meant work on the same bank could queue up. That trade-off matters if most of your requests go to one bank.

The rerun completed 800 operations with no retain retries. It used an isolated server and a mock language model. I’d still want to measure a real workload before choosing how many workers to run.

## When I keep the work together

Splitting a task has a cost. If two workers need to change the same interface, I settle that part first. If the entire change fits in one view, I usually keep it in one place. A separate review earns its time when it can test something the first pass might miss.

For a larger change I ask for the commit, the command that reproduced the problem, the result after the fix and anything left untested. Then I run the check on the combined branch. If the only way to reproduce it is buried in a chat, I put it in a test or the project notes.

You can [try Kayber](/kayber/) or [run Hindsight locally](https://github.com/xander1421/hindsight-rs#run-locally). If you try the typing test, leave the results open for a bit.
