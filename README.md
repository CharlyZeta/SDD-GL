# SDD-GL — Spec-Driven Development: Gate/Loop

![SDD-GL Cover](assets/sdd-gl-cover.png)

[![npm](https://img.shields.io/npm/v/sdd-gl)](https://www.npmjs.com/package/sdd-gl)
[![Version](https://img.shields.io/badge/version-0.8.0-blue)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![MCP Protocol](https://img.shields.io/badge/MCP-Protocol%20Ready-purple)](mcp/sdd-gl-mcp-spec.md)
[![Claude Code](https://img.shields.io/badge/Claude%20Code-plugin-orange)](https://docs.claude.ai/code)
[![Stack](https://img.shields.io/badge/stack-agnostic-lightgrey)](#3-recommended-stack-configuration)

🌐 **Language:** English | [**Leer en Español 🇪🇸 (README.es.md)**](README.es.md)

**▶ [Live dashboard demo](https://charlyzeta.github.io/SDD-GL/)** · the CLI in 40 seconds: Gate blocks an incomplete spec, then the Loop claims each criterion and records its evidence.

![SDD-GL CLI demo: Gate, approval and Loop on a passkey login contract](assets/sdd-gl-demo.gif)

> *The specification is not documentation: it is the contract of completeness.*

SDD-GL is a multi-platform framework and Model Context Protocol (MCP) tool that implements a Spec-Driven Development (SDD) process designed specifically for **solo developers**. It provides selective governance across **Claude Code**, **Google Antigravity CLI & IDE**, **Cursor**, **Windsurf**, **VS Code**, and **Zed**. It addresses a fundamental challenge: when working alone with AI, reviewing every single micro-iteration is impractical, yet yielding complete control over design decisions is risky.

The solution is a structured, adaptive workflow that clearly determines when human intervention is required (Gate) and when the AI can operate autonomously with full auditability (Glass Box Loop).

---

## Why SDD-GL?

Traditional SDD methodologies (such as AIUP, Kiro, or BMad) are tailored for teams with multiple roles: reviewers, stakeholders, and separate validators for each phase. For a solo developer, this model creates unnecessary friction by demanding constant human approval for minor decisions that the AI could resolve autonomously.

The opposite extreme is equally problematic: granting absolute autonomy leads to code written without validation against a spec, resulting in lost traceability and high debug costs when issues arise.

**SDD-GL resolves this tension through a clear distinction:**

- **Gate**: If there are unresolved design decisions in the specification, the process pauses and awaits human intervention.
- **Loop**: Once the specification is finalized and approved, the process executes autonomously until completion.

It is neither "reviewing every line of code" nor "granting unlimited autonomy to the AI." Instead, it is selective governance: human intervention occurs precisely when technical judgment delivers the most value.

---

## Key Concepts

### The Three Layers

```mermaid
graph LR
    subgraph Intent ["1. Intent (GATE Mode)"]
        spec["Open Specification<br/>• doc.md<br/>• Logic<br/>• Review"]
    end

    subgraph Contract ["2. Contract (Transition)"]
        gate["HO-Gate<br/>(Human Approval)"]
    end

    subgraph Resolution ["3. Resolution (LOOP Mode)"]
        loop_agents["Autonomous Execution<br/>• coder-agent<br/>• tester-agent<br/>• reviewer-agent"]
    end

    spec -->|Submit for approval| gate
    gate -->|Approved: Status APPROVED / Mode LOOP| loop_agents
    loop_agents -->|Ambiguity detected| spec

    style Intent fill:#f5f7fa,stroke:#cbd5e1,stroke-width:1px
    style Contract fill:#eff6ff,stroke:#bfdbfe,stroke-width:1px
    style Resolution fill:#f0fdf4,stroke:#bbf7d0,stroke-width:1px
```

* **Intent**: The phase where the specification is constructed. The `requirements-agent` and the `reviewer-agent` refine the contract section by section. No application code is generated during this stage. The developer reviews and validates the design before moving forward.
* **Contract (HO-Gate - Transition)**: The formal act of human approval. This is not a simple automated checkbox; it is the moment the developer validates that the specification is complete, consistent, and executable. This transition triggers the autonomous loop.
* **Resolution**: The phase where agents work autonomously. The Loop automatically infers completion criteria from the contract and does not stop until all criteria are met. If an undefined scenario is encountered, the agent makes no assumptions: it reverts to the Gate phase and requests clarification.

---

### The Two Modes

```mermaid
flowchart TD
    start([Start /sdd-feature or /sdd-fix]) --> draft[Create Contract in DRAFT]
    draft --> gate[GATE Mode]
    
    subgraph Gate_Phase [GATE Phase: Contract Validation]
        gate --> req[requirements-agent<br/>Completes section]
        req --> rev[reviewer-agent<br/>Validates consistency]
    end
    
    rev -->|Contradiction detected| amb[Record in Ambiguity Log]
    amb --> gate
    
    rev -->|Consistent Contract| ho[HO-GATE: Human Approval]
    
    ho -->|Reject or Modify| gate
    ho -->|sdd approve| loop[LOOP Mode: Autonomous Execution]
    
    subgraph Loop_Phase [LOOP Phase: Development & Testing]
        loop --> iter[coder + tester + reviewer<br/>Iterate on Completion Map]
    end
    
    iter -->|Ambiguity found| amb
    iter -->|All criteria met| resolved[RESOLVED]
    
    resolved -->|New specification / Next cycle| gate

    %% Styles
    style start fill:#e2e8f0,stroke:#64748b,stroke-width:1px
    style draft fill:#f1f5f9,stroke:#cbd5e1,stroke-width:1px
    style gate fill:#fef3c7,stroke:#f59e0b,stroke-width:2px
    style ho fill:#dbeafe,stroke:#2563eb,stroke-width:2px
    style loop fill:#dcfce7,stroke:#16a34a,stroke-width:2px
    style resolved fill:#ecfdf5,stroke:#059669,stroke-width:2px
```

> [!IMPORTANT]
> **Adaptive Gate Governance (`EXPRESS` vs `STRICT`)**:
> To eliminate *spec review fatigue*, SDD-GL v0.3.0 supports two gate governance modes:
> - **⚡ `GATE-EXPRESS`**: Automatically used for bugfixes (`FIX-XXXX`) and atomic features. Generates all required sections and consistency checks in **1 single step** for instant human approval.
> - **🛡️ `GATE-STRICT`**: Reserved for complex, multi-entity domain features (`FEAT-XXXX`). Guides the developer section by section through progressive design checkpoints.
> - **`MINI`**: Only on request (`sdd new --mini`), for small changes: an intent and 1 to 4 acceptance criteria. Approval, spec hash, evidence and the static, security and arch layers stay the same.

> [!NOTE]
> **Glass Box Loop (Auditable Telemetry)**:
> Unlike black-box autonomous agents, the Loop writes a transparent execution audit trail for every single step to `.sdd/runs/[ID]-[timestamp].md`. Developers can inspect the exact context files read, the generated diffs, test runner outputs, retry counts, and technical rationales in real time.

---

### The Completion Map

When the developer approves the contract, the Loop processes the specification and automatically infers the completion criteria, requiring no manual configuration from the user.

```markdown
COMPLETION MAP: FEAT-0001
# generated: 2026-10-02 18:30
# [item-id]|[layer]|[test-id]|[agent]|[status]
# Main Flow | functional | functional-tests:FEAT-0001-main | tester   | ❌
# Main Flow | static     | static-analysis:FEAT-0001-main  | verifier | ❌
# Main Flow | security   | security-scan:FEAT-0001-main    | verifier | ❌
# Main Flow | arch       | arch-guard:FEAT-0001-main       | verifier | ❌
# AF-01     | functional | unit-test:FEAT-0001-af01        | tester   | ❌
# BR-001    | functional | unit-test:FEAT-0001-br001        | tester   | ❌
# AC-001    | functional | assertion:FEAT-0001-ac001        | tester   | ❌
```

#### Layer & Criteria Inference Table

| Verification Layer | Purpose | Target Agent |
| :--- | :--- | :--- |
| **`functional`** | Unit, integration, and assertion tests for flows and rules | `tester-agent` |
| **`static`** | Strict typechecking, linter compliance, syntax checks | `verifier-agent` |
| **`security`** | Vulnerability scanning, secret leakage, SAST | `verifier-agent` |
| **`arch`** | Architectural boundaries and `CONSTITUTION.md` compliance | `verifier-agent` |

> [!TIP]
> The Loop will not finish execution until every item across all 4 verification layers in the Completion Map is successfully resolved (`✅`). If a localized finding occurs, the `solve-agent` automatically attempts a fast repair in $\le 3$ attempts.

---

### Interoperability with External Behavioral Skills

Global behavioral skills (style guides, "ask before acting" profiles, brevity mandates) often conflict with an autonomous Loop. SDD-GL resolves this with an additive `protocol/interop.md` layer:

* **Precedence**: the SDD-GL protocol always wins over an external behavioral skill. A skill cannot skip the Contract, the Completion Map, the Glass Box audit, or the metrics.
* **"Ask" routing**: an inline question during the Loop becomes an Ambiguity Log entry + `Mode: GATE` / `Status: DRAFT` + stop. No direct question is ever asked mid-Loop.
* **Traceability anchor**: with an `APPROVED` contract, every modified line traces back to the Contract, not to the raw user request or a skill's interpretation.
* **No trimming**: the framework ceremonial is part of the task; simplification proposals are recorded as notes for human decision.
* **Closing subordination**: a skill's "what I skipped" summary is subordinate to the official `COMPLETION REPORT`.

Without active behavioral skills, Interop Mode is a no-op: behavior is identical to the plain Gate/Loop cycle.

---

## Core Benefits & Technological Advantages

SDD-GL is engineered to bridge the gap between rapid AI code generation and strict software engineering rigor. Here is why the SDD-GL architecture delivers superior reliability for solo developers and teams:

```mermaid
flowchart LR
    subgraph Governance ["1. Selective Governance"]
        G1["Adaptive Gate<br/>(EXPRESS / STRICT)"]
        G2["Zero Spec Hallucination"]
    end

    subgraph Quality ["2. AC/DC Multi-Layer Verification"]
        Q1["Functional Layer (TDD)"]
        Q2["Static & Linter Layer"]
        Q3["Security (SAST) Layer"]
        Q4["Architecture Constitution"]
    end

    subgraph Healing ["3. Self-Healing Auto-Repair"]
        H1["solve-agent"]
        H2["≤ 3 Bounded Iterations"]
    end

    subgraph Telemetry ["4. Living Telemetry & MCP"]
        T1["Universal MCP Protocol"]
        T2["Visual Dashboard (Pages)"]
        T3["Traceability Audit (FPQR)"]
    end

    Governance --> Quality
    Quality --> Healing
    Healing --> Telemetry

    style Governance fill:#f8fafc,stroke:#64748b,stroke-width:1px
    style Quality fill:#f0fdf4,stroke:#16a34a,stroke-width:1px
    style Healing fill:#eff6ff,stroke:#2563eb,stroke-width:1px
    style Telemetry fill:#faf5ff,stroke:#9333ea,stroke-width:1px
```

### 1. 🎯 Selective Governance: Eliminate AI Hallucinations & Review Fatigue
- **The Problem**: Reading thousands of lines of LLM-generated code causes *review fatigue*, while giving AI complete autonomy inevitably introduces subtle architectural drift and hallucinated business logic.
- **The SDD-GL Solution**: Human judgment is focused exclusively at the **Gate** (approving the specification contract). Once approved, the **Glass Box Loop** executes autonomously. If an unspecified scenario emerges, the loop halts immediately and escalates back to the developer via the Ambiguity Log rather than making unfounded assumptions.
- **Adaptive Gate Flexibility**: Choose between ⚡ **`GATE-EXPRESS`** (1-step generation for hotfixes & atomic features) and 🛡️ **`GATE-STRICT`** (section-by-section checkpoints for complex domains).

### 2. 🛡️ AC/DC Layered Verification: 4 Compulsory Quality Guardrails
Traditional AI assistants only check if code compiles or basic tests pass. SDD-GL enforces four distinct verification layers across the entire Completion Map:
1. **Functional Layer**: Verifies all Acceptance Criteria (GIVEN/WHEN/THEN), Business Rules (invariants), and Alternative Flows.
2. **Static Layer**: Guarantees zero syntax errors, 100% strict type safety, and complete linter conformity.
3. **Security Layer**: Executes SAST scans, audits dependencies, blocks secret leaks, and checks for CWE vulnerabilities.
4. **Architecture Layer**: Enforces module boundaries, layering constraints, and architectural invariants declared in `CONSTITUTION.md`.

### 3. ⚡ Deterministic Self-Healing (`solve-agent`)
- When minor lint, syntax, import, or typing errors arise during verification, invoking full coder agents wastes context and time.
- The specialized **`solve-agent`** performs surgical auto-repairs in $\le 3$ bounded attempts without altering business logic or software architecture, significantly accelerating delivery and cutting LLM token overhead.

### 4. 🔌 Universal Model Context Protocol (MCP) Standard
- SDD-GL is a first-class **Model Context Protocol** server (`sdd-gl`).
- Run the exact same spec-driven governance across **Cursor**, **Windsurf**, **Claude Code & Desktop**, **Google Antigravity CLI & IDE**, **VS Code** (Cline/Roo), and **Zed** with zero lock-in.
- Exposes 8 standardized tools: `sdd_create_contract`, `sdd_validate_gate`, `sdd_step_loop`, `sdd_log_ambiguity`, `sdd_get_status`, `sdd_get_metrics`, `sdd_audit_traceability`, and `sdd_generate_dashboard`.

### 5. 📈 Quantified Quality Metrics & Continuous Traceability
- **First-Pass Quality Rate (FPQR)**: Of the items claimed and then verified, the share that passed at the first attempt, via `/sdd-metrics`.
- **Traceability Audit**: Continuous scan via `/sdd-audit` to detect orphan specifications or untracked domain code.
- **Glass Box Audit Logs**: Every execution step writes an inspectable trail to `.sdd/runs/` with diffs, outputs, and reasoning.

---

## Living Visual Dashboard & Local Usage Metrics

SDD-GL includes an interactive, publication-ready **Living Visual Dashboard**. Each user generates their own copy from their own machine:

![Living Dashboard with real metrics](docs/assets/dashboard-sample.png)

*Real capture of an example project driven through the Loop: 97.1% FPQR, 72 MCP invocations across 2 client sessions, 2 contracts resolved.*

### Key Dashboard Capabilities
* 📊 **First-Pass Quality Rate (FPQR)** & layer gauges, computed from `.sdd/metrics.json`; they read "sin datos" until real telemetry exists.
* 🛡️ **4-Layer Verification Matrix** (Functional, Static Analysis, Security SAST, Architecture Guard).
* 🌐 **Local MCP Usage Telemetry**: real tool invocations, sessions and declared clients (`clientInfo`) from `.sdd/usage.json`.
* 📋 **Feature vs. Bugfix Throughput** and gate-mode distribution, computed from the contracts on disk.
* 🔒 **Privacy-by-Design & Zero-PII**: the usage ledger stores counters, tool names, declared client/version and dates only — never arguments, prompts, file paths, usernames or tokens.
* 🌍 **Publishable, not global**: the generated HTML carries the data inline and uses no network fetch, so you can publish it as *your own* methodology usage metric. There is no central aggregation.

> [!NOTE]
> There is no global/ecosystem-wide telemetry. A local stdio MCP server cannot see other machines, so any "global" figure would be fabricated. Measuring adoption across users would require an opt-in remote endpoint, which is out of scope for now.

### Generating it

```bash
npm run dashboard         # local dashboard -> .sdd/dashboard.html (private; publish it yourself if you want)
npm run dashboard:public  # public showcase -> docs/index.html (reads only examples/contracts/)
```

The local dashboard never lands in `docs/`, so working contracts and telemetry cannot leak into the published page by accident.

### Reproducing the sample capture

The screenshot above comes from a throw-away fixture project that exercises the edge cases (DRAFT/APPROVED/RESOLVED contracts, waivers, contradictions, budget overflow, dependencies, interrupted items and MCP + CLI telemetry). It is never committed:

```bash
node test-sandbox/fixtures/demo-project.js              # builds into a temp directory
node test-sandbox/fixtures/demo-project.js ./my-demo    # or into a new or empty folder you choose
```

The script prints the project root; open `.sdd/dashboard.html` inside it.



---

## Quickstart & Installation

Follow this step-by-step guide to configure and start using SDD-GL in your preferred development environment.

### 1. Prerequisites
- **Node.js** (version `>= 18.0.0`) for MCP Server execution.
- Any supported AI client: **Cursor**, **Windsurf**, **Claude Desktop / Claude Code**, **OpenCode**, **Warp**, **Google Antigravity CLI & IDE**, **VS Code** (with Cline/Roo Code), or **Zed**.
- A development project initialized with a **Git** repository.

---

### 2. Choose Your Installation Method

#### 📦 Method 0: npm package (recommended)
Published as **`sdd-gl`** on npm — no cloning, no GitHub spec:

```bash
npm install -g sdd-gl               # two commands: sdd (CLI) and sdd-gl-mcp (server)
cd my-project
sdd init --with-agents          # .sdd/, contracts/ and the orchestrators + adapters
sdd status
```

For an MCP client configuration, point it at the server binary:

```json
{
  "mcpServers": {
    "sdd-gl": {
      "command": "npx",
      "args": ["-y", "--package", "sdd-gl", "sdd-gl-mcp"]
    }
  }
}
```

> A package with two binaries cannot be resolved by package name alone, so `npx` always names the binary: `--package sdd-gl sdd-gl-mcp`.

#### 🌐 Method 1: Universal MCP Server from GitHub (Cursor, Windsurf, OpenCode, Warp, Claude Desktop, VS Code)
No repository cloning needed. Add the MCP server directly from GitHub to your IDE / terminal client configuration (`~/.cursor/mcp.json`, `claude_desktop_config.json`, OpenCode settings, or Cline MCP settings):

```json
{
  "mcpServers": {
    "sdd-gl": {
      "command": "npx",
      "args": ["-y", "--package", "github:CharlyZeta/SDD-GL", "sdd-gl-mcp"]
    }
  }
}
```
*Or configure it locally if you cloned the repository:*
```json
{
  "mcpServers": {
    "sdd-gl": {
      "command": "node",
      "args": ["./mcp/server.js"]
    }
  }
}
```
*Instantly equips your IDE with 8 native tools: `sdd_create_contract`, `sdd_validate_gate`, `sdd_step_loop`, `sdd_log_ambiguity`, `sdd_get_status`, `sdd_get_metrics`, `sdd_audit_traceability`, and `sdd_generate_dashboard`.*

#### ⚡ Method 2: Claude Code Plugin
In your terminal, install SDD-GL as a native Claude Code plugin directly from GitHub:
```bash
claude plugin add github:CharlyZeta/SDD-GL
```
Or clone it into your local Claude plugin directory:
```bash
git clone https://github.com/CharlyZeta/SDD-GL.git ~/.claude/plugins/sdd-gl
```

#### 🤖 Method 3: Google Antigravity CLI & IDE
To install native skills, protocols, and orchestrators into your project:
```bash
git clone https://github.com/CharlyZeta/SDD-GL.git .sdd-tmp
cp -r .sdd-tmp/.agents/skills .agents/skills
cp -r .sdd-tmp/protocol protocol
cp -r .sdd-tmp/presets presets
cp .sdd-tmp/AGENTS.md .
cp .sdd-tmp/CONSTITUTION.md .
mkdir -p contracts
rm -rf .sdd-tmp
```

#### 📦 Method 4: Git Submodule
Link SDD-GL to your repository to receive upstream updates seamlessly:
```bash
git submodule add https://github.com/CharlyZeta/SDD-GL.git .sdd-gl
cp .sdd-gl/CLAUDE.md .
cp .sdd-gl/AGENTS.md .
cp -r .sdd-gl/protocol .
cp -r .sdd-gl/presets .
mkdir -p contracts
```

---

### 3. Recommended Stack Configuration & Presets
Choose a production preset from `presets/` or create a `stack.md` file in your root directory:
```markdown
# Development Stack
- Language: Java 21 / Python 3.12 / TypeScript 5
- Framework: Spring Boot 3.3 / FastAPI / Node.js
- Testing: JUnit 5 / Pytest / Vitest
- Architectural Style: Hexagonal Architecture + DDD
```
> [!NOTE]
> Presets located in `presets/` provide zero-config guidelines for Java Spring Boot, Python FastAPI, and TypeScript Node.js.

---

## Usage Guide

### Command line (no MCP client required)

The same core is available as a CLI, so SDD-GL works in a terminal or in CI:

| Command | What it does |
| :--- | :--- |
| `sdd init [--with-agents [--update]]` | prepares the project (`.sdd/config.json`, `contracts/`, `CONSTITUTION.md`); `--with-agents` also copies the orchestrators, the protocol and the adapters; `--update` refreshes the templates you have not edited and lists the ones you have; `--private` keeps contracts out of git |
| `sdd doctor` | installation diagnosis with OK / WARN / FAIL and how to fix each finding |
| `sdd status` | every contract with status, mode and Completion Map progress |
| `sdd new "story"` | creates a contract (`--type FEAT\|FIX`, `--area UI` for `FIX-UI-001`, `--gate EXPRESS\|STRICT`, or `--mini` for a small change: an intent and 1 to 4 criteria, with the same approval and checks) |
| `sdd validate <ID>` | Gate checklist + BR↔AC contradictions + atomicity (`STORY_*`, `BUDGET_EXCEEDED`) |
| `sdd next` | what to do now, honouring `depends_on` |
| `sdd loop <ID>` | claims the next item and hands the agent only the context of that item (criterion, rules, entities and assumptions), not the whole contract (`--pass`/`--fail`/`--blocked` to report); `--pass` requires `--evidence` with the real output, and `--blocked` without `--item` blocks the item in progress |
| `sdd graph` | execution order from `depends_on`, cycles and missing dependencies |
| `sdd approve <ID>` | one-screen sheet to decide: goal, criteria, rules and open assumptions; it changes nothing |
| `sdd approve <ID> --yes` | HO-Gate from the terminal: records approver, timestamp and spec hash; if the spec changes afterwards, the Loop refuses to run and sends the contract back to the Gate. `--confirm-assumptions` also confirms the open assumptions |
| `sdd split <ID>` | proposes the cut of an oversized contract (`--write` creates the drafts) |
| `sdd reconcile <ID>` | re-opens only the items whose criterion changed in the spec |
| `sdd review` | coverage heatmap per contract: which BR/AC have a test and which are orphans (same corpus and rule as the MCP `sdd_audit_traceability`; reads `test_dirs` and `source_dirs` from `.sdd/config.json`) |
| `sdd verify <ID>` | runs the project command of each layer once and closes the items it proves; an AF, BR or AC needs a green suite and a test title naming the contract and the criterion |
| `sdd watch [ID]` | live progress panel in the terminal: verified, declared and open items, current attempt and whether it needs you (`--once` prints it once) |
| `sdd dashboard` | generates the private local dashboard in `.sdd/dashboard.html` |
| `sdd sync` | checks that every agent exists in all platform adapters |
| `sdd report <ID>` | execution report: map, run events, metrics and verdict |

### Verified or declared

`sdd verify` takes each command from `SDD_LOOP_CMD_<LAYER>`, then from `.sdd/config.json`, and for the functional layer falls back to `npm test` when the project defines it:

```json
{ "commands": { "functional": "mvn -q test", "static": "npm run lint" } }
```

Every ✅ says where it comes from. **Verified** means SDD-GL ran the command and stored its exit code and commit. **Declared** means someone reported it with `sdd loop --pass`. The first-pass rate counts the items claimed with `sdd loop` and then verified, each one once, with its first result; an item that failed before does not count as first pass, and without claimed items it reads "sin datos". `sdd verify` proves that the suite passed and that a test names the criterion, not that the test is a good one.

The command is defined by the environment (`SDD_LOOP_CMD_<LAYER>`), then by the project's `.sdd/config.json`, then by `npm test`; no MCP tool argument can set it. It runs in a shell with your user's permissions, so review it before running `sdd verify` on someone else's repository.

Every command accepts `--json` (for CI) and `--root <dir>`. Exit codes are stable: `0` clean, `1` findings, `2` usage error. Read-only commands never create files in the project.

### Starting a New Feature
To design and implement a new feature, run:
```bash
/sdd-feature "register a payment between two accounts"
```
The command generates a contract in `DRAFT` status and enters the **Gate** phase:
```
✅ Contract created: contracts/FEAT-0001.md

📋 Review and complete before approving:
   - [ ] Business Rules (BR-XXX as verifiable invariants)
   - [ ] Acceptance Criteria (AC-XXX in GIVEN/WHEN/THEN format)
   - [ ] Alternative Flows (if applicable)

   ⏸️  Once ready: sdd approve FEAT-0001 --yes
```
The `requirements-agent` will help you structure the required sections, and the `reviewer-agent` will check the design consistency before you approve it.

### Starting a Bugfix
To fix a bug with a simplified Gate that does not require full use case modeling:
```bash
/sdd-fix "balance is not updated when payment fails midway"
```
You only need to define the essential details in the bugfix specification:
```markdown
## User Story
- Como: account holder
- Quiero: keep my balance when a payment fails
- Para: not lose money on a failed transaction

## Reproduction Steps
1. Initiate payment of 500 USD.
2. Simulate a failure in the accreditation step.
3. Check the balance of the origin account.

## Current Behavior
The origin account is debited even though the transaction failed.

## Expected Behavior
The balance must remain unchanged if the payment does not complete successfully.

## Acceptance Criteria
- AC-001: GIVEN payment initiated WHEN accreditation fails
          THEN the origin balance does not change and the payment status is FAILED.
```

### Checking Project Status
To view a summary of all specifications and loop progress, run:
```bash
/sdd-status
```
The system will return a detailed dashboard:
```
📊 SDD-GL Status

🔴 DRAFT (Gate — awaiting review)
   └── FEAT-0003: User registration with email verification

🟡 APPROVED (Loop in progress)
   └── FEAT-0002: International transfer [8/11 ✅]

🟢 RESOLVED
   └── FEAT-0001: Register payment between accounts [12/12 ✅]
   └── FIX-0001: Rollback balance on failed payment fix [4/4 ✅]

```

### Viewing Quality Metrics
To inspect First-Pass Quality Rates (FPQR), retry averages, and layer pass rates, run:
```bash
/sdd-metrics
```
Output:
```
📊 SDD-GL Quality Metrics Summary
=============================================
Total Contracts Evaluated: 4 (FEAT: 3, FIX: 1)

• First-Pass Quality Rate (FEAT): 80.0%
• First-Pass Quality Rate (FIX):  100.0%
• Overall First-Pass Rate:        85.0%

• Average Retries per Contract:   0.35
• Ambiguity Escalation Rate:      15.0%

Verification Layer Pass Rates (First Attempt):
  - 🧪 Functional Tests:   92.5%
  - 🔍 Static Analysis:    95.0%
  - 🛡️ Security Scans:     100.0%
  - 🏛️ Architecture Guard: 100.0%
=============================================
```

### Auditing Traceability
To audit specification coverage and detect orphan specs or unlinked domain code, run:
```bash
/sdd-audit
```
Output:
```
🔍 SDD-GL Traceability Audit Report
=============================================
Total Contracts Inspected: 4
Specification Coverage Score: 95.0%
Status: ✅ All specifications verified across active codebase.
=============================================
```

### Generating the Living Visual Dashboard
To generate or update the standalone HTML visual dashboard with real-time metrics and telemetry:
```bash
sdd dashboard

# Or invoke the MCP tool from your IDE
# Tool: sdd_generate_dashboard
```
Output:
```
✅ Dashboard generado en .sdd/dashboard.html
```

---

## Complete Contract Example

Below is a production-ready contract specification after passing the **Gate** validation phase and just before entering the autonomous development **Loop**:

```markdown
# CONTRACT: Register a payment between two accounts
# ID: FEAT-0001
# Status: APPROVED
# Mode: LOOP

## Intent
Allow a user to register a payment from an origin account
to a destination account, debiting and crediting the respective balances.

## Use Case
**Actor:** Authenticated User
**Goal:** Register a payment between two accounts

### Main Flow
1. The user selects the origin and destination accounts
2. The user enters the payment amount
3. The system registers the payment and updates the balances

### Alternative Flows
- AF-01: Insufficient funds → return INSUFFICIENT_FUNDS error without altering balances
- AF-02: Origin account = destination account → return SAME_ACCOUNT_NOT_ALLOWED error
- AF-03: Account does not belong to the user → return ACCOUNT_NOT_FOUND error

## Business Rules
- BR-001: The payment amount must be greater than zero
- BR-002: The origin account must have sufficient balance to cover the amount
- BR-003: The origin and destination accounts cannot be the same
- BR-004: The origin account must belong to the authenticated user
- BR-005: The initial status of any registered payment is PENDING

## Acceptance Criteria
- AC-001: GIVEN origin account with balance 1000 and a different destination account
          WHEN the user registers a payment of 200
          THEN origin balance is debited to 800, destination balance is credited 200,
               and payment status becomes COMPLETED
- AC-002: GIVEN origin account with balance 100
          WHEN the user tries to register a payment of 500
          THEN the system rejects with INSUFFICIENT_FUNDS and no balances change
- AC-003: GIVEN the user selects the same account as origin and destination
          WHEN they try to register the payment
          THEN the system rejects with SAME_ACCOUNT_NOT_ALLOWED

## Entities Affected
- Payment: amount, originAccount, destinationAccount, date, status
- Account: balance

## Ambiguity Log
- [x] BR-004: RESOLVED — destination account can belong to any user

## Completion Map
# generated: 2026-08-03 10:30
# Main Flow | integration-test:FEAT-0001-main  | coder+tester | ❌
# AF-01     | unit-test:FEAT-0001-af01          | tester       | ❌
# AF-02     | unit-test:FEAT-0001-af02          | tester       | ❌
# AF-03     | unit-test:FEAT-0001-af03          | tester       | ❌
# BR-001    | unit-test:FEAT-0001-br001         | tester       | ❌
# BR-002    | unit-test:FEAT-0001-br002         | tester       | ❌
# BR-003    | unit-test:FEAT-0001-br003         | tester       | ❌
# BR-004    | unit-test:FEAT-0001-br004         | tester       | ❌
# BR-005    | unit-test:FEAT-0001-br005         | tester       | ❌
# AC-001    | assertion:FEAT-0001-ac001         | tester       | ❌
# AC-002    | assertion:FEAT-0001-ac002         | tester       | ❌
# AC-003    | assertion:FEAT-0001-ac003         | tester       | ❌
```

---

## Case Study: End-to-End Framework Validation

To verify the robustness and correctness of the SDD-GL state machine, agents, and retry loops, we validated the entire framework lifecycle using a complex **Escrow Agreement Account** contract in a test sandbox (validated under QA run ID `62b817c9-f8bd-425d-af0a-84c642151b66`).

### Validation Lifecycle Phases

#### 1. Gate Mode & Contradiction Detection
* **Setup**: We created a draft contract (`FEAT-9999.md` in `Status: DRAFT` / `Mode: GATE`).
* **Conflict Injection**: We specified `BR-001` (escrow amount must be positive) but wrote a conflicting `AC-002` (escrow initialization succeeds with an amount of 0).
* **Validation**: The `reviewer-agent` ran a consistency check and successfully detected and blocked the contradiction, writing to the Ambiguity Log:
  ```markdown
  - [ ] BR-001 vs AC-002: Escrow amount must be positive, but AC-002 specifies that amount 0 succeeds.
  ```
* **Resolution**: We corrected `AC-002` to expect initialization failure. The consistency check then passed, generating the pre-approval summary.

#### 2. Loop Mode & Guided Coder Retry
* **Activation**: We approved the contract with `sdd approve`, which sets `Status: APPROVED` and `Mode: LOOP`. The system auto-generated a Completion Map with 8 testable criteria.
* **Defect Injection**: We injected a bug in the escrow system fee calculation (hardcoded a flat fee of `1.5` instead of `1.5%` of the deposited amount).
* **TDD Loop**: Running the test suite failed `AC-001`. After 3 failed implementation runs, the loop invoked the `reviewer-agent`, which analyzed the test output and suggested the exact formula fix:
  ```javascript
  this.feeCollected = 0.015 * this.deposited;
  this.releasedAmount = this.deposited - this.feeCollected;
  ```
* **Application**: The `coder-agent` applied the fix, and all 8 tests successfully passed.

#### 3. Loop Block & Gate Escalation
* **Ambiguity Injection**: We added a dispute penalty rule (`BR-004`) without defining who pays the penalty or how disputes are resolved.
* **Escalation**: The `tester-agent` flagged the rule as `NOT_WRITABLE` due to missing specs. The Loop immediately halted execution, logged the issue in the `Ambiguity Log`, and rolled the contract back to `DRAFT` / `GATE` mode:
  ```markdown
  - [ ] BR-004: The dispute penalty fee logic is ambiguous. The contract does not define how a dispute is resolved...
  ```
* **Resolution**: We clarified the dispute logic in the contract, re-approved to `LOOP` mode, implemented the code, and resumed execution.

#### 4. Final Verification
All 9 unit, integration, and assertion tests passed successfully, transitioning the contract to `Status: RESOLVED`:
```bash
✔ Main Flow: Escrow lifecycle integration (1.34ms)
✔ AF-01: Dispute period expires without action -> auto-release (0.19ms)
✔ AF-02: Refund requested before dispute period expires -> block (0.55ms)
✔ BR-001: Escrow amount must be positive (0.24ms)
✔ BR-002: System fee of 1.5% is deducted upon release (0.24ms)
✔ BR-003: Dispute period must be between 1 and 30 days (1.49ms)
✔ BR-004: Dispute penalty fee of 3% is deducted upon dispute resolution favoring Seller (0.33ms)
✔ AC-001: GIVEN dispute period 10 days WHEN release called THEN fee is 1.5% and remaining transferred (0.23ms)
✔ AC-002: GIVEN escrow with amount 0 WHEN initialized THEN it fails (0.27ms)
ℹ tests 9 | pass 9 | fail 0
```

---

## The Six Specialized Agents

SDD-GL bundles six specialized agents that collaborate seamlessly. They require no manual configuration; the orchestrator automatically invokes them with the appropriate context at each stage of the cycle.

### `requirements-agent`
Operates exclusively during the **Gate** phase. It completes the sections of the contract (iteratively in `STRICT` mode or holistically in `EXPRESS` mode) to ensure no requirements are missed. It formats business rules as logical invariants and structures acceptance criteria using the GIVEN/WHEN/THEN template.

### `reviewer-agent`
Operates across both the **Gate** and **Loop** phases.
* In the **Gate** phase, it validates internal logical consistency before human approval: detecting contradictions between business rules and acceptance criteria, references to non-existent data, and untestable criteria.
* In the **Loop** phase, it analyzes failures after three compile/test attempts to distinguish between implementation errors (which trigger a retry) and conceptual ambiguities in the contract (which pause execution and escalate back to Gate).

### `coder-agent`
Operates exclusively during the **Loop** phase. It is responsible for implementing source code and fixing structural failures reported by the test suite. It strictly respects project conventions defined in `CONSTITUTION.md`, `stack.md`, or loaded presets. If it encounters a missing design decision, it pauses execution and escalates to Gate.

### `tester-agent`
Operates during the **Loop** phase. It designs and runs the automated functional test suite verifying every business rule (BR), alternative flow (AF), and acceptance criterion (AC).

### `verifier-agent`
Operates during the **Loop** phase. It executes the non-functional verification layers:
* **Static Analysis & Types**: Validates syntax, strict typing, and linter constraints.
* **Security Scanning**: Scans for vulnerabilities, insecure dependencies, and secret leakage.
* **Architecture Guard**: Enforces module boundaries and architectural principles defined in `CONSTITUTION.md`.

### `solve-agent`
Operates as a rapid auto-repair agent within the **Loop**. When `verifier-agent` or `tester-agent` detects localized findings (lint errors, syntax issues, missing imports, minor assertion shifts), `solve-agent` applies targeted fixes in $\le 3$ attempts, avoiding heavy coder re-invocations. It is strictly prohibited from altering architecture or business rules.

---

## Critical Use Cases & Robustness

The SDD-GL protocol is optimized to handle complex day-to-day scenarios, minimizing wasted time and rework.

### 1. Contradiction Detection in the Gate Phase
Consider the following logical conflict in a specification draft:
```markdown
BR-001: The amount must be greater than zero.
AC-002: GIVEN amount=0 WHEN the user transfers THEN the system accepts the transaction.
```
* **Behavior**: The `reviewer-agent` instantly flags this inconsistency during the Gate phase. The orchestrator blocks the status transition to `APPROVED` and prompts the developer to resolve the conflict.
* **Impact**: Prevents writing tests destined to fail due to conflicting requirements, ensuring the Loop never starts with a broken design.

### 2. Fault Tolerance and Crash Recovery
If execution is interrupted during the Loop phase (due to network failure, API rate limits, or terminal termination), the progress is fully preserved on disk in the Completion Map:
```markdown
# Main Flow | integration-test:FEAT-0001-main | coder+tester | ✅
# AF-01     | unit-test:FEAT-0001-af01         | tester       | ✅
# AF-02     | unit-test:FEAT-0001-af02         | tester       | ⏳  ← Interrupted here
# BR-001    | unit-test:FEAT-0001-br001        | tester       | ❌
```
* **Behavior**: Upon resuming, the Loop reads the map from disk and restarts exactly where it was interrupted (`AF-02`). Completed tasks (`✅`) are skipped.
* **Impact**: Ensures that large feature builds or extensive test suites remain viable even across environment interruptions.

### 3. Incremental Ambiguity Resolution
Rather than guessing when it encounters missing design details, the Loop pauses and escalates the first blocking ambiguity it finds. Subsequent Gate/Loop iterations preserve the historical state of the Completion Map:
```
Cycle 1: Main Flow ✅, AFs ✅, BR-001..BR-002 ✅, BR-003 ❌ (Ambiguity) → Escalate to Gate
Cycle 2: BR-003 ✅, BR-004 ✅, AC-001 ❌ (Ambiguity) → Escalate to Gate
Cycle 3: AC-001 ✅, AC-002 ✅, AC-003 ✅ → Final Status: RESOLVED
```
* **Impact**: Resolving design doubts sequentially prevents the codebase from drifting away from requirements and avoids costly, late-stage refactoring.

---

## Methodology Comparison

| Feature / Criterion | SDD-GL | AIUP (Martinelli) | Kiro | BMad |
| :--- | :--- | :--- | :--- | :--- |
| **Target Audience** | Solo Developer | Teams | Teams | Teams |
| **Human Control** | Selective (spec level only) | At every workflow phase | At every workflow phase | At every workflow phase |
| **Criteria for Done** | Automatically inferred | Manually defined | Manually defined | Manually defined |
| **Fault Tolerance / Recovery** | ✅ Yes (Per-item persistence) | ❌ No | ❌ No | ❌ No |
| **Validation Contradictions** | ✅ Detected pre-approval | ❌ No | Partial | ❌ No |
| **Incremental Ambiguities** | ✅ Supported (Independent cycles) | ❌ No | ❌ No | ❌ No |
| **Tech Stack Compatibility** | ✅ Stack-agnostic | Partial (specific plugins) | ❌ No | ❌ No |
| **Legacy Projects (Brownfield)**| ✅ Supported (via `/sdd-fix`) | Limited | ❌ No | ❌ No |

---

## Recommended Usage

### When to Use `/sdd-feature`
- Creating new features with non-trivial domain models (involving more than two entities).
- Introducing changes that impact or redefine pre-existing business rules.
- Scenarios requiring strict, documented traceability between specifications and tests.

### When to Use `/sdd-fix`
- Fixing bugs where both current (buggy) and expected behavior are clearly understood.
- Handling regressions (functionality that was previously working).
- Applying critical or urgent hotfixes that benefit from a streamlined Gate process.

### When to Avoid SDD-GL
- Building Proof of Concepts (spikes) or performing open-ended coding exploration without predefined acceptance criteria.
- Infrastructure-only tasks, deployment scripts, or config changes devoid of business logic.
- Pure refactoring tasks that do not change external behavior (since the specification remains unchanged).
- Projects lacking a test runner or automated test suite (as the Loop relies on running tests to verify completeness).

### Best Practices for Quality Specifications
* **Business Rules (BR)**: Define rules as verifiable logical invariants rather than behavioral descriptions.
  * ❌ `BR-001: The system must validate the amount before processing.`
  * ✅ `BR-001: The transaction amount must be greater than zero.`
* **Acceptance Criteria (AC)**: Ensure that `GIVEN` conditions represent reproducible data states instead of vague descriptions.
  * ❌ `AC-001: GIVEN the user has enough balance WHEN they transfer THEN it is processed successfully.`
  * ✅ `AC-001: GIVEN an origin account with a balance of 1000 WHEN the user transfers 200 THEN the origin account balance becomes 800.`
* **Alternative Flows (AF)**: Specify the exact outcome or error code, not just the triggering condition.
  * ❌ `AF-01: Insufficient balance.`
  * ✅ `AF-01: Insufficient balance → return INSUFFICIENT_FUNDS error without modifying any balances.`

---

## Scope & Limitations

### What SDD-GL Provides
- A structured workflow and operational protocol (it does not inject code libraries into your application).
- Automated agent orchestration for specification writing, development, and test generation.
- Native traceability between contract specifications and the generated test cases.
- Early validation of conceptual inconsistencies prior to code generation.
- Execution state persistence to handle environment interruptions.

### What SDD-GL Does Not Cover
- It does not prescribe or restrict the languages, frameworks, or testing libraries of your stack.
- It does not manage or provision infrastructure (such as Docker containers, CI/CD pipelines, or DB migrations).
- It does not replace project management tools or issue trackers (such as Jira, GitHub Issues, or Linear).
- It does not guarantee test quality if the underlying contract has logical flaws or is poorly written.
- It requires a compatible runtime (such as Claude Code or Antigravity CLI) to run the agent workflows.

### Known Limitations
* **Split drafts need a human**: `sdd split --write` creates the stubs with the assigned criteria, but the User Story and the Main Flow of each part must be written by hand before approval.
* **Declared evidence is checked for presence, not truth**: `sdd loop --pass` refuses an empty evidence but cannot tell whether it is real. `sdd verify` runs the command itself, and every view separates both.
* **Retries are protocol, not code**: the 3-attempt limit and the guided reviewer retry are defined in `protocol/loop.md`; the core does not count attempts.
* **Reconciliation is textual**: the hash covers the normalized criterion text, so rewording a rule without changing its meaning still re-opens that item.

---

## Repository Structure

```
sdd-gl/
├── README.md                ← Main documentation (English).
├── README.es.md             ← Complete documentation in Spanish.
├── CHANGELOG.md             ← Version history, newest first.
├── plugin.json              ← Plugin and multi-platform manifest.
├── package.json             ← Package manifest, scripts and the `sdd` binary.
├── package-lock.json        ← Locked dependency tree (CI uses `npm ci`).
├── CLAUDE.md                ← Orchestrator for Claude Code.
├── AGENTS.md                ← Orchestrator for Antigravity CLI and IDE.
├── CONSTITUTION.md          ← Architectural laws and security guardrails.
├── LICENSE                  ← MIT.
├── bin/
│   ├── watch.js             ← Terminal progress panel (read-only).
│   └── sdd.js               ← CLI: init, status, new, validate, next, report, approve, loop, verify, watch, graph, split, reconcile, review, dashboard, sync, doctor.
├── docs/
│   ├── index.html           ← Public showcase dashboard (examples/ only, never the private contracts).
│   ├── INSTALACION.md       ← Step-by-step installation per platform.
│   ├── DEPLOY.md            ← Release checklist for maintainers.
│   └── assets/
│       └── dashboard-sample.png ← Real capture of an example project.
├── protocol/
│   ├── contract.md          ← Contract format, inference rules and atomicity budget.
│   ├── gate.md              ← Gate protocol (EXPRESS vs STRICT) and checklists.
│   ├── loop.md              ← Loop protocol, retries, Glass Box audit, ambiguity route.
│   └── interop.md           ← Behavioral skills interop (precedence, ask routing, closing).
├── presets/                 ← Zero-config stack presets.
│   ├── java-spring-boot.md
│   ├── python-fastapi.md
│   └── typescript-node.md
├── mcp/                     ← MCP stdio server and dashboard generator.
│   ├── package.json
│   ├── server.js            ← JSON-RPC server, 8 tools, local quality and usage ledgers.
│   ├── dashboard-gen.js     ← Dashboard generator (local and public showcase modes).
│   ├── dashboard-ui.js      ← Dashboard styles, icons, charts and escaping (no network, no scripts).
│   ├── run-command.js       ← Runs verification commands with a time limit.
│   ├── git.js               ← Runs git from PATH folders outside the project, without a shell.
│   └── sdd-gl-mcp-spec.md   ← Tool schemas and per-client configuration.
├── assets/
│   ├── sdd-gl-cover.png
│   └── sdd-gl-demo.gif      ← CLI demo GIF (regenerated from scripts/demo/).
├── examples/
│   └── contracts/           ← Public showcase contracts (curated and resolved).
├── contracts/               ← Local working specs (gitignored — private).
├── scripts/
│   ├── release.js           ← Version bump across manifests and README badges, plus the drift check.
│   └── demo/                ← VHS tape and fixtures that record assets/sdd-gl-demo.gif.
├── test-sandbox/            ← 15 suites: core, CLI, metrics, usage, CI, interop and fixtures.
├── .claude/
│   ├── agents/              ← 6 agent adapters (Spanish).
│   └── commands/            ← 6 slash commands.
├── .agents/skills/          ← 14 skills (orchestrators and agents, English).
└── .github/workflows/
    └── test.yml             ← CI: suite, 8-tool check, stdio handshake, clean tree.
```

---

## Roadmap

### Version 0.1.0 — Initial Core (Released)
- [x] Gate/Loop core state machine and selective governance model.
- [x] Inferred completion criteria and Ambiguity Log escalation.
- [x] Item-by-item state persistence and crash recovery.
- [x] Four bundled agents (six today) and base CLI commands (`/sdd-feature`, `/sdd-fix`, `/sdd-status`).

### Version 0.2.0 — Multi-Platform & Architectural Resilience (Released)
- [x] Native Antigravity CLI and Antigravity IDE support (`AGENTS.md` + 9 specialized skills).
- [x] Split Gate checklists for Features (`FEAT`) vs. Bugfixes (`FIX`).
- [x] Reviewer retry limit (max 1 reviewer-guided cycle to eliminate infinite loops).
- [x] Direct escalation handling for `BLOCKED` (Coder) and `NOT_WRITABLE` (Tester) states.

### Version 0.3.0 — Adaptive Governance, Glass Box & MCP Spec (Released)
- [x] Adaptive Gate Governance (`GATE-EXPRESS` vs. `GATE-STRICT`).
- [x] Glass Box Loop execution audit traces in `.sdd/runs/[ID]-[timestamp].md`.
- [x] Official Stack Presets for Spring Boot, FastAPI, and TypeScript in `presets/`.
- [x] Formal Model Context Protocol (MCP) JSON-RPC specification.

### Version 0.4.0 — Layered Verification (AC/DC), Auto-Repair & Executable MCP Server (Released)
- [x] **Layered Verification Protocol (AC/DC Layer)**: 4 verification layers (`functional`, `static`, `security`, `arch`) in tubular Completion Map format.
- [x] **Rapid Auto-Repair (`solve-agent`)**: Auto-fixes localized syntax, lint, and typing findings in $\le 3$ attempts.
- [x] **Verification Agent (`verifier-agent`)**: Executes static, security, and architectural guardrail layers.
- [x] **Quality Metrics (`/sdd-metrics`)**: Real-time First-Pass Quality Rate (FPQR) and retry tracking via `.sdd/metrics.json`.
- [x] **Traceability Audit (`/sdd-audit`)**: Automated detection of orphan specs and untracked domain code.
- [x] **Executable MCP Server (`sdd-gl`)**: Runnable Node.js JSON-RPC server in `mcp/server.js`.
- [x] **Project Constitution (`CONSTITUTION.md`)**: Architectural and security guardrails for autonomous loop operations.

### Version 0.5.x — Interop, honest ledgers, atomicity and a real CLI (Released)

- [x] **Behavioral skills interop** (`protocol/interop.md`): protocol precedence, "ask" routing through the Ambiguity Log, traceability anchor, no-trim rule and closing subordination.
- [x] **Inferred Assumptions** (`AS-XX`): every inference the requirements agent makes is recorded and must be confirmed before approval.
- [x] **Deterministic Loop ledger**: `sdd_step_loop` builds the map, claims items and records real outcomes; the simulated PASS was removed.
- [x] **Honest telemetry**: `.sdd/metrics.json` and `.sdd/usage.json` are the only sources; the dashboard says "sin datos" instead of inventing figures.
- [x] **Command line**: `sdd init/status/new/validate/next/report/approve/loop/graph/sync/doctor`, with `--json`, stable exit codes and no side effects on reads.
- [x] **Atomic contracts**: mandatory User Story with a single goal plus a calibrated budget (`STORY_*`, `BUDGET_EXCEEDED`) with explicit waivers.
- [x] **Neutral contract format**: English/Spanish section aliases, type from front-matter, contracts resolved by ID.
- [x] **CI** (`.github/workflows/test.yml`): suite, 8-tool check, stdio handshake and clean-tree gate.
- [x] **Structured run events**: `.sdd/runs/<ID>/events.ndjson` for reports and future analytics.
- [x] **`depends_on` graph**: `sdd graph` orders execution and detects cycles; `sdd next` respects it.
- [x] **`sdd split`**: proposes the cut of an oversized contract by component or by budget, and `--write` creates the DRAFT stubs.
- [x] **Placeholder guard**: a DRAFT that still contains template text (`[completar]`, `[context]`) is `INCOMPLETE`.
- [x] **`sdd review`**: coverage heatmap per contract. A criterion counts only when a test file that names the contract cites it in a test title, so contracts sharing `BR-001` do not absorb each other's coverage.
- [x] **Per-criterion invalidation**: every criterion keeps a text hash; editing one rule re-opens only that item, a new rule is appended and a deleted one is dropped. Changes in the Main Flow reset its four layer rows.

### Version 0.6.0 — Publishable package (Ready)

- [x] Curated `files`, `repository`, `engines` and `publishConfig`; `prepublishOnly` runs the suite before any publish.
- [x] A test asserts that the tarball ships the tool and never `contracts/`, `.sdd/` or `test-sandbox/`.
- [x] Published to npm as `sdd-gl` since 0.6.0. Future releases follow `docs/DEPLOY.md`.

### Ideas Backlog
- [ ] Native integration with issue tracking systems (GitHub Issues, Linear, Jira).
- [ ] Multi-agent parallelization to speed up large specs with high volumes of criteria.
- [ ] Simulation mode (`dry-run`) to preview Loop behaviors without writing code.

---

## Contributing

SDD-GL is under active development and open to improvements. We particularly welcome contributions in the following areas:

1. **Bug Reports & Edge Cases**: If you identify a scenario where the Gate/Loop protocol fails or behaves inconsistently, please open an issue describing the source contract, observed behavior, and expected outcome.
2. **Stack Presets**: Customized agent configurations (`coder-agent.md` and `tester-agent.md`) optimized for specific technologies.
3. **Contract Format Evolution**: Proposals to extend the criteria inference table to support new logical constructs in specifications.

To contribute, please fork the repository, create a feature branch, and submit a Pull Request with a clear explanation of your changes.

---

## License

This project is licensed under the [MIT License](LICENSE). See the LICENSE file for details.

Copyright © 2026 [Gerardo Maidana](https://github.com/CharlyZeta) ([LinkedIn](https://www.linkedin.com/in/gerardomaidana)).

---

*Note: SDD-GL independently aligns with methodological patterns emerging in modern development ecosystems (such as Simon Martinelli's AIUP initiative). The key difference is that SDD-GL is optimized for solo developers, where selective governance provides greater speed and flexibility than consensus-based approval models.*

---

## Antigravity CLI & IDE Integration

SDD-GL natively supports **Antigravity CLI** and **Antigravity IDE**, sharing the exact same methodology and core protocol. Only deployment paths and command wrappers differ.

### Antigravity CLI (`agy`) Configuration

#### Global Installation (Available Across All Projects)
Clone the repository into the Antigravity global extensions directory:
```bash
git clone https://github.com/CharlyZeta/sdd-gl ~/.gemini/antigravity-cli/plugins/sdd-gl
```
Verify command registration by listing installed skills:
```bash
agy /skills
# You should see: sdd-gate, sdd-loop, sdd-feature, sdd-fix, and sdd-status.
```

#### Local Installation (Per Project)
To integrate SDD-GL locally within your workspace:
```bash
mkdir -p .agents/skills
git clone https://github.com/CharlyZeta/sdd-gl /tmp/sdd-gl
cp -r /tmp/sdd-gl/.agents/skills/* .agents/skills/
cp -r /tmp/sdd-gl/protocol .
cp /tmp/sdd-gl/AGENTS.md .
mkdir -p contracts
```

### Antigravity IDE Integration
Components hosted in the `.agents/skills/` directory are auto-discovered and integrated by Antigravity IDE upon project indexing. Follow the local installation structure above.

### Antigravity Command Execution
The workflow is identical to Claude Code. You can use explicit slash commands:
```
/sdd-feature "New payments functionality"
/sdd-fix "Balance does not update when payment fails"
/sdd-status
```
Additionally, Antigravity supports natural language intent detection, routing your requests to the correct skill:
* *"I want to start a new feature for international transfers"* → Triggers `/sdd-feature`.
* *"The FEAT-0002 contract has been approved, start the implementation"* → Triggers `/sdd-loop`.

### Technical Environment Equivalencies

| Aspect | Claude Code | Antigravity Environment |
| :--- | :--- | :--- |
| **Core Orchestrator** | `CLAUDE.md` | `AGENTS.md` |
| **Command Definitions** | `.claude/commands/*.md` | `.agents/skills/*/SKILL.md` |
| **Agent Definitions** | `.claude/agents/*.md` | `.agents/skills/*/SKILL.md` |
| **Activation Mapping** | Explicit `/command` | Explicit command or natural language intent |
| **Recommended Model** | Any current frontier model with tool calling (Claude, Gemini, GPT family) |
| **Operational Protocol** | `protocol/` directory (Identical) | `protocol/` directory (Identical) |
| **Contract Directory** | `contracts/` directory (Identical) | `contracts/` directory (Identical) |

The core protocol (Gate/Loop/Contract) is 100% portable. The only variations between platforms are the integration layer and command routing.
