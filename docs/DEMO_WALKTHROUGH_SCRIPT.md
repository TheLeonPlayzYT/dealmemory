# DealMemory — Demo Walkthrough Script & Talking Points

This document provides both a **60-second elevator demo** (for fast hackathon judging) and a **3-minute full live walkthrough** covering **Before vs. After (Memory OFF vs. ON)**, the **Interaction 1 → 5 → 20** learning curve, and **live Call Note retention + `playbook-global` promotion**.

---

## Pre-Demo Checklist (30 Seconds Before Presenting)

1. Ensure `.env.local` has valid `HINDSIGHT_API_KEY`, `HINDSIGHT_BASE_URL=https://api.hindsight.vectorize.io`, and `GROQ_API_KEY`.
2. Start the app (`npm run dev` or `npm run build && npm run start`) and open `http://localhost:3000`.
3. Click **Reset Example Deals** in the Top Bar.
4. Confirm the Top Bar badges show **Hindsight: Live** and **Groq: Live** (and the seeded timestamp updates).

---

## Part 1: 60-Second Hackathon Pitch Walkthrough

**Goal:** Immediately prove the core thesis—*stateless AI writes generic fluff; Hindsight Memory turns every call into compounding deal intelligence*.

| Time | UI Action | What Judges See | Spoken Talking Points |
| :--- | :--- | :--- | :--- |
| **0:00 – 0:15** | Select **FinLedger** in the **Left Pane** (`Deal & Timeline`). Keep Top Bar stage at **Call 20: Cross-Deal Mastery**. | Left Pane shows 3 named stakeholders (`Devon Brooks`, `Maya Lin`, `Tariq Hassan`), 3 tracked objections (1 mitigated, 1 closed, 1 open), and 6 chronological calls. | *"B2B reps juggle 15+ multi-month deals at once. When you ask a normal LLM for a call brief or follow-up, it forgets who blocked the deal three weeks ago and what actually worked across similar deals."* |
| **0:15 – 0:30** | In the **Center Pane** (`Deal Copilot`), click **Compare Before vs. After** (or run with **Memory OFF** then **Memory ON**). | **Memory OFF** generates a generic B2B template (*"Confirm current business priorities..."*); Right Pane shows Memory Disabled. **Memory ON** cites Maya Lin's Q3 budget freeze, Tariq Hassan's closed SOC2 review, and FinLedger's open 3x ARR MSA indemnity redline. | *"Look at the Before vs. After toggle. With Memory OFF, you get generic AI slop. Flip Hindsight Memory ON—same account, same prompt—and DealMemory recalls exact stakeholder stances, closed vs. open objections, and pricing context."* |
| **0:30 – 0:45** | Point to the **Right Pane** (`Hindsight Recall Inspector`). | Right Pane displays **Account Facts (`deal-finledger`)**, **Cross-Deal Win Patterns (`playbook-global`)**—e.g. Fintech CFO/CISO SOC2 brief closing 75% faster—and **Hindsight Reflect Insight**. | *"Here's why it works: Hindsight separates private per-deal memory in `deal-finledger` from anonymized win tactics in `playbook-global`. Right here in the Recall Inspector, you see the exact recalled facts and cross-deal patterns behind the brief."* |
| **0:45 – 1:00** | Click **Call 1: Cold Start** → **Call 5: Account Memory** → **Call 20: Cross-Deal Mastery** in the Top Bar (or summarize the progression). | Output visibly compounds from generic discovery (Call 1) → stakeholder/objection recall (Call 5) → cross-deal mastery (Call 20). | *"From Call 1 cold start, to Call 5 remembering every objection in the room, to Call 20 applying anonymized tactics proven across 4 other Fintech deals—DealMemory gets smarter every single call."* |

---

## Part 2: 3-Minute Full Live Demo Script

### Scene 1 — Setup & Problem Framing (0:00 – 0:30)
- **Click**: Verify **Reset Example Deals** has been run; point to the **Top Bar** status badges (`Hindsight: Live`, `Groq: Live`, `Examples: Live`, model `openai/gpt-oss-120b`).
- **Look at Left Pane (`Deal & Timeline`)**: Switch briefly between **FinLedger ($180k ARR)**, **PayPulse ($260k ARR)**, and **HealthGrid ($210k ARR)**, then land on **FinLedger**.
- **Say**:
  > *"DealMemory runs on dual Hindsight Memory banks—one isolated bank per account (`deal-finledger`, `deal-paypulse`, `deal-healthgrid`) and one anonymized `playbook-global` bank—paired with Groq `openai/gpt-oss-120b` inference. Across these three accounts, we seeded 18 chronological sales calls, 9 stakeholders, and 5 anonymized cross-deal win patterns."*

### Scene 2 — Before vs. After: Memory OFF vs. Memory ON (0:30 – 1:10)
- **Click**: In **Center Pane (`Deal Copilot`)**, select **Follow-Up Email**, toggle **Memory OFF**, and click generate.
- **What Judges See**:
  - **Center Pane**: Generic email (*"Thank you for taking the time to speak with us regarding FinLedger's Fintech workflow goals..."*). Zero stakeholder names, zero mention of the $180k ARR 2-phase ramp or 2x cyber-liability cap.
  - **Right Pane (`Hindsight Recall Inspector`)**: Empty / Memory OFF state (`0` account facts, `0` cross-deal patterns, `null` reflection).
- **Click**: Toggle **Memory ON** (or use **Compare Before vs. After** side-by-side) and run the exact same **Follow-Up Email** request.
- **What Judges See**:
  - **Center Pane**: Personalized email citing **Maya Lin (CFO)**, the **2-phase ramp ($30k Q3 pilot credited to $180k ARR)**, **CISO Tariq Hassan's closed SOC2 clearance**, and the **2x ARR cyber-liability cap counter-proposal** for legal.
  - **Right Pane**: Populated with recalled `deal-finledger` facts, `playbook-global` patterns, and a synthesized Hindsight Reflection insight.

### Scene 3 — The Interaction 1 → 5 → 20 Learning Curve (1:10 – 2:10)
Switch to **Call Brief** in the Center Pane with **Memory ON**, and step through the 3 stage pills in the Top Bar:

1. **Click `Call 1: Cold Start`** (`stageCallLimit: 1`) and run **Call Brief**:
   - **Left / Center / Right**: Only Call 1 (`API Discovery & Ledger Reconciliation Scope` with VP Eng Devon Brooks) is active. `playbook-global` is skipped.
   - **Say**: *"At Call 1, DealMemory only knows Devon's 140 hours/month reconciliation pain and initial $150k–$190k pricing band. It doesn't hallucinate future objections."*
2. **Click `Call 5: Account Memory`** (`stageCallLimit: 5`) and run **Call Brief**:
   - **Left / Center / Right**: Calls 1–5 are recalled from `deal-finledger` (strictly filtered so Call 6 never leaks). Copilot references Maya Lin's Q3 budget freeze, the 12-month TCO payback sheet ($245k/yr savings), and Tariq Hassan's 5-day SOC2 clearance. `playbook-global` is still empty.
   - **Say**: *"By Call 5, Hindsight recalls every stakeholder stance and prior tactical win inside FinLedger—knowing SOC2 is closed and Q3 budget freeze was mitigated by the 2-phase ramp."*
3. **Click `Call 20: Cross-Deal Mastery`** (`stageCallLimit: 20`) and run **Call Brief**:
   - **Left / Center / Right**: Full deal history **plus** `playbook-global` `recall` + `reflect` activate. Right Pane shows **Cross-Deal Win Patterns** (e.g., *Fintech | CFO & CISO | SOC2 timing → 75% faster close*; *Fintech | CFO | Q3/Q4 budget freeze → 80% unlock rate*).
   - **Say**: *"At Call 20, DealMemory combines FinLedger's open MSA indemnity status with anonymized tactics proven across 4–5 prior Fintech deals—with zero prospect PII leaked across banks."*

### Scene 4 — Live Call Retention & `playbook-global` Promotion (2:10 – 3:00)
- **Click**: Switch to **PayPulse** (or **HealthGrid**) in the Left Pane. Open the **Log Call or Paste Transcript** form at the bottom of the Left Pane (**Structured Review** or **Paste Transcript** tab) and enter a live call:
  - **Title**: `Procurement SLA Cap Breakthrough`
  - **Stakeholder**: `Elena Rostova` · Role: `Head of Procurement`
  - **Summary**: `Elena agreed to 12% tiered SLA credit cap when paired with pre-holiday Nov 15 cutover guarantee.`
  - **Objection Raised**: `10% vs 15% SLA credit cap gap`
  - **Tactic Used**: `Offered 12% tiered SLA credit cap tied to committed Nov 15 go-live milestone`
  - **Outcome**: `Procurement approved $260k multi-entity order form for signature`
  - **Check**: **`Promote tactic to playbook-global (anonymized)`**
- **Click**: **Save & Retain Call** (`POST /api/calls`).
- **What Judges See**:
  - Call #7 immediately appears in PayPulse's Left Pane timeline with `Synced`.
  - Run **Call Brief** on **PayPulse** (or another account with a similar procurement objection): the Right Pane immediately surfaces the newly retained account fact AND the newly promoted anonymized `playbook-global` pattern (`Enterprise Payments | Head of Procurement`, zero mention of "PayPulse" or "Elena Rostova").
- **Closing Line**:
  > *"Every call you log compounds both account memory and your team's anonymized global playbook—turning tribal sales knowledge into repeatable revenue."*
