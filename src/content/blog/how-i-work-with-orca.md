---
title: "How I coordinate AI coding agents and share project memory"
seoTitle: "AI orchestration and shared project memory"
date: "2026-12-13"
description: "How I use Git worktrees, Orca and Hindsight to split work across coding agents, share decisions between sessions and check what still holds."
tags: ["AI orchestration", "Hindsight", "Developer tools", "Orca", "Git", "Testing"]
image: "./how-i-work-with-orca.webp"
---

Imagine asking an agent to make two database writes run in parallel. It finds a lock, explains why the second write has to wait and suggests narrowing the lock. Fair enough. Now imagine you spent yesterday putting that lock there because two writers could deadlock.

What would you want the agent to know before it started?

For me, the useful bit is the pair of writes that caused the deadlock and a way to run them again. If the agent can find those, it can try a different solution. If all it finds is a note saying “keep the lock”, yesterday’s workaround can become tomorrow’s design constraint.

That’s the problem I’m working on with AI orchestration. I want several coding sessions to benefit from the same investigation while leaving room for the next one to disagree.

## What changed as the projects grew

When I wrote about [keeping Chatter’s backend together](/blog/why-i-chose-monolithic-architecture-for-chatter), I wanted to be able to follow a request through the code. Later, [moving the client from React to Rust](/blog/from-react-to-rust-native-journey) gave me a different problem. A decision about the client could depend on something I’d learned weeks earlier while working on a particular platform.

Take the time [two cryptography libraries ended up in one binary](/blog/two-cryptos-one-binary-how-rust-links-with-c). If I come back to that build months later, I might remember the library names. I’m much less likely to remember which dependency pulled in the second copy or how I checked what the linker picked up.

With several agents working at once, that gap can be as short as the time between opening two terminals.

## How the tools fit together

I use **Orca** to give each piece of work a place to run. The orchestration skill describes how to assign a task, ask for a decision and return a result. Git worktrees let two agents edit different branches without stepping on each other’s files.

A worktree gives a worker its own checkout. It also creates a question for the memory system. If the same repository lives in three directories, should it have three separate histories?

I use one shared history for the project. **Hindsight** calls that collection a bank. The coding-agent plugin resolves linked worktrees back to the main checkout. That’s the connection between the two tools. I can start a worker in a fresh directory and it can still find earlier work on the same project.

Here’s what happens in my setup.

1. **I opt a project in.** The plugin uses the repository to choose a bank. I have hooks configured for both Claude Code and Codex, so switching tools can carry the project history across.
2. **The first prompt gives memory a search query.** The plugin can bring up to three matching project pages into the session. For a question about the linker, that gives the agent a few places to look before it starts reading build scripts.
3. **The worker checks its branch.** A page can describe a fix that landed on another branch. I want the worker to find the commit, inspect the current code and run the relevant check.
4. **The session contributes to later searches.** The plugin retains session material and picks up new commit messages. That makes a failed experiment discoverable even if its branch never lands.

I run the memory service locally. The [Hindsight RS project](https://github.com/xander1421/hindsight-rs) is my Rust port of the Hindsight API. The coding-agent plugin handles the hooks and repository mapping. Starting the server alone won’t connect your editor to it.

These are the settings that tie it together in `~/.hindsight/coding-agent.json`. I’ve substituted an example repository path and left out the server configuration.

```json
{
  "optInOnly": true,
  "optInPaths": ["~/projects/example"],
  "resolveWorktrees": true,
  "autoInject": "pages",
  "pageSearchLimit": 3,
  "gitIngest": "message"
}
```

The last line changes how I write commits. A message like `fix locking` gives a future search very little to work with. I’d write `Lock the bank before replacing documents to avoid opposite-order entity deadlocks`. Now someone searching for the symptom has a route back to the patch.

The three-page limit applies to search results. Session retention is separate. Before enabling a repository, I’d check which conversations the plugin can store and who has access to that bank.

## What belongs in a handoff

Memory is useful for questions about the past. For a decision that affects another worker **right now**, I send it directly through Orca. I don’t want a worker waiting for a background update to discover that an interface changed.

The [working agreement for the Rust port](https://github.com/xander1421/hindsight-rs/blob/main/RUST-REWRITE.md) gives each worker a part of the codebase. When several changes need the same shared file, one integration step brings those edits together. The workers can carry on testing their parts without each rewriting the same registration code.

A useful handoff for the database example would look like this.

> **Implementation** · Try to reduce the time a writer holds the bank lock. Keep the response compatible with the Python server.
>
> **Independent check** · Replace two documents that mention the same entities in opposite orders. Record any retries and database errors. Repeat with the documents in different banks.
>
> **Integration** · Run both checks on the combined branch. Return the commit, commands, observed differences and anything you couldn’t test.

That second task is what I mean by adversarial review. The reviewer gets a way to challenge the change without having to accept the implementer’s explanation first.

The [actual deadlock report](https://github.com/xander1421/hindsight-rs/blob/main/hindsight-rs/parity/wave5-retain-deadlock.md) shows why the distinction matters. One writer held Alice’s queue entry and needed Bob’s. The other held Bob’s and needed Alice’s. Comparing individual API responses against Python could miss that entirely. An independent rerun with the fix completed 800 operations without a retry. It used a mock language model on an isolated server. The cost of making writers wait on a busy bank is still worth measuring.

## What I trust when memory disagrees with the code

On Chatter I keep a small index of maintained notes alongside the searchable history. I use the notes for decisions I expect to revisit. A note needs a source, such as a commit, a location in the code or a dated decision. I update the existing note when the answer changes and keep the older explanation below it.

There’s a reason for the extra step. An agent might propose a fix, discuss it for twenty minutes and abandon it. That conversation is worth finding. It would make a terrible record of what shipped.

So I check the current code and Git history first, then the open work and maintained notes. A memory search can point me to any of those. I don’t use a generated summary as evidence for another note.

## Where I’d start

For a small change, I’d keep one session and write down the check that matters. In [Kayber](/kayber/), the speed counters used to keep dropping after a typing test finished. The useful instruction was to take your hands off the keyboard, wait five seconds and compare the counters with the saved result. That fits in a few lines.

I’d add a second worker when there’s a question it can investigate independently. I’d add shared memory when I find myself explaining the same decision in a third session.

If you’re trying this yourself, pick one old bug. Open a fresh worktree and ask the agent to find the original failure, show where the fix lives and explain how it would check for a regression. Then look at what it had to guess. That’s usually the part worth writing down.
