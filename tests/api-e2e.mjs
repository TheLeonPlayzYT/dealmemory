import assert from 'node:assert/strict';

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:3099';

const results = [];

async function runTest(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    const durationMs = Date.now() - started;
    results.push({ name, ok: true, durationMs, detail });
    console.log(`PASS [${durationMs}ms] ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (error) {
    const durationMs = Date.now() - started;
    const message =
      error instanceof Error ? error.stack || error.message : String(error);
    results.push({ name, ok: false, durationMs, error: message });
    console.error(`FAIL [${durationMs}ms] ${name}\n${message}`);
  }
}

async function requestJson(path, init = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Non-JSON response
  }
  return { response, text, json };
}

function extractCallNumberFromFact(fact) {
  if (typeof fact?.metadata?.callNumber === 'number') {
    return fact.metadata.callNumber;
  }
  if (typeof fact?.context === 'string') {
    const match = fact.context.match(/callNumber[:=]\s*(\d+)/i);
    if (match?.[1]) return Number.parseInt(match[1], 10);
  }
  const textMatch = String(fact?.text ?? '').match(/\[Call #(\d+)\]/i);
  if (textMatch?.[1]) return Number.parseInt(textMatch[1], 10);
  return null;
}

async function main() {
  console.log(`Running DealMemory E2E acceptance suite against ${BASE_URL}`);

  // 1. SSR HTML check on GET /
  await runTest(
    'GET / renders DealMemory 3-pane UI SSR markers without 500',
    async () => {
      const res = await fetch(`${BASE_URL}/`);
      assert.equal(res.status, 200, `Expected HTTP 200, got ${res.status}`);
      const html = await res.text();
      assert.ok(html.includes('DealMemory'), 'Missing DealMemory title/brand');
      assert.ok(
        html.includes('Loading deal accounts...') ||
          html.includes('Deal &amp; Timeline') ||
          html.includes('Deal & Timeline'),
        'Missing Left Pane SSR shell marker'
      );
      assert.ok(
        html.includes('Deal Copilot'),
        'Missing Center Pane marker (Deal Copilot)'
      );
      assert.ok(
        html.includes('Hindsight Recall Inspector'),
        'Missing Right Pane marker (Hindsight Recall Inspector)'
      );
      assert.ok(
        html.includes('Reset Example Deals'),
        'Missing Reset Example Deals button'
      );
      assert.ok(
        html.includes('Compare Before vs. After'),
        'Missing Compare Before vs. After button'
      );
      assert.ok(
        html.includes('Call 1: Cold Start'),
        'Missing Call 1 stage preset'
      );
      assert.ok(
        html.includes('Call 5: Account Memory'),
        'Missing Call 5 stage preset'
      );
      assert.ok(
        html.includes('Call 20: Cross-Deal Mastery'),
        'Missing Call 20 stage preset'
      );
      assert.ok(
        !html.includes('Application error') && !html.includes('__next_error__'),
        'SSR error marker found'
      );

      const chunkMatches = [
        ...html.matchAll(/\/_next\/static\/chunks\/app\/page-[^"']+\.js/g),
      ].map((m) => m[0]);
      assert.ok(
        chunkMatches.length >= 1,
        'Expected Next.js client chunk reference for app/page'
      );
      const chunkRes = await fetch(`${BASE_URL}${chunkMatches[0]}`);
      assert.equal(chunkRes.status, 200, `Expected 200 for ${chunkMatches[0]}`);
      const chunkJs = await chunkRes.text();
      assert.ok(
        chunkJs.includes('Deal & Timeline') ||
          chunkJs.includes('Log Call or Paste Transcript'),
        'Client chunk missing DealTimelinePane UI strings'
      );

      return `HTML ${html.length} chars, client chunk ${chunkMatches[0]} (200 OK)`;
    }
  );

  // 2. Initial health & seed status check (not_seeded before POST /api/seed)
  await runTest(
    'GET /api/health & GET /api/seed report initial not_seeded, storage diagnostics, and config status',
    async () => {
      const { response: healthRes, json: health } = await requestJson(
        '/api/health'
      );
      assert.equal(healthRes.status, 200);
      assert.equal(health.status, 'ok');
      assert.equal(typeof health.hindsight?.configured, 'boolean');
      assert.equal(typeof health.hindsight?.baseUrl, 'string');
      assert.ok(['live', 'fallback'].includes(health.hindsight?.mode));
      assert.equal(
        health.hindsight?.seeded,
        false,
        'Expected hindsight.seeded=false on fresh server'
      );
      assert.equal(
        health.hindsight?.lastSeedMode,
        'not_seeded',
        'Expected initial lastSeedMode=not_seeded'
      );
      assert.equal(typeof health.groq?.configured, 'boolean');
      assert.equal(health.groq?.primaryModel, 'openai/gpt-oss-120b');
      assert.equal(health.groq?.fallbackModel, 'qwen/qwen3-32b');
      assert.ok(['live', 'fallback'].includes(health.groq?.mode));
      assert.equal(health.storage?.schemaVersion, 1);
      assert.equal(health.storage?.exampleAccountCount, 3);
      assert.equal(health.storage?.customAccountCount, 0);

      const { response: seedRes, json: seed } = await requestJson('/api/seed');
      assert.equal(seedRes.status, 200);
      assert.equal(seed.accountCount, 3);
      assert.equal(seed.totalCalls, 18);
      assert.equal(seed.patternCount, 5);
      assert.equal(seed.exampleAccountCount, 3);
      assert.equal(seed.customAccountCount, 0);
      assert.equal(seed.lastSeedMode, 'not_seeded');
      assert.equal(seed.hindsightSeededAt, null);

      return `hindsight=${health.hindsight.mode}(configured=${health.hindsight.configured}), groq=${health.groq.mode}(configured=${health.groq.configured}), schemaVersion=${health.storage.schemaVersion}`;
    }
  );

  // 3. Progressive stage seeding (1 -> 5 -> 20) + POST /api/seed validation
  await runTest(
    'POST /api/seed validates bad input and supports progressive stage 1 -> 5 -> 20',
    async () => {
      const badJson = await requestJson('/api/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{bad',
      });
      assert.equal(badJson.response.status, 400);

      const badStage = await requestJson('/api/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: 99 }),
      });
      assert.equal(badStage.response.status, 400);

      const badScope = await requestJson('/api/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: 'nuclear' }),
      });
      assert.equal(badScope.response.status, 400);

      const s1 = await requestJson('/api/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: 1 }),
      });
      assert.equal(s1.response.status, 200);
      assert.equal(s1.json.ok, true);
      assert.equal(s1.json.stage, 1);
      assert.equal(s1.json.accountsSeeded, 3);
      assert.equal(
        s1.json.callsSeeded,
        3,
        'Stage 1 should retain 1 call per account (3 total)'
      );
      assert.equal(
        s1.json.patternsSeeded,
        0,
        'Stage 1 must not seed playbook-global patterns'
      );

      const s5 = await requestJson('/api/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: 5 }),
      });
      assert.equal(s5.response.status, 200);
      assert.equal(s5.json.ok, true);
      assert.equal(s5.json.stage, 5);
      assert.equal(
        s5.json.callsSeeded,
        15,
        'Stage 5 should retain 5 calls per account (15 total)'
      );
      assert.equal(
        s5.json.patternsSeeded,
        0,
        'Stage 5 must not seed playbook-global patterns'
      );

      const s20 = await requestJson('/api/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: 20 }),
      });
      assert.equal(s20.response.status, 200);
      assert.equal(s20.json.ok, true);
      assert.equal(s20.json.stage, 20);
      assert.equal(s20.json.accountsSeeded, 3);
      assert.equal(
        s20.json.callsSeeded,
        18,
        'Stage 20 should retain all 18 calls'
      );
      assert.equal(
        s20.json.patternsSeeded,
        5,
        'Stage 20 should retain all 5 anonymized patterns'
      );

      const { json: postHealth } = await requestJson('/api/health');
      assert.equal(postHealth.hindsight.seeded, true);
      assert.ok(['live', 'fallback'].includes(postHealth.hindsight.lastSeedMode));
      assert.ok(typeof postHealth.hindsight.hindsightSeededAt === 'string');

      const { json: postSeed } = await requestJson('/api/seed');
      assert.equal(postSeed.lastSeedMode, s20.json.mode);
      assert.ok(typeof postSeed.hindsightSeededAt === 'string');

      return `mode=${s20.json.mode}, stages 1(3 calls)->5(15 calls)->20(18 calls, 5 patterns)`;
    }
  );

  // 4. GET /api/accounts verification
  await runTest(
    'GET /api/accounts returns FinLedger, PayPulse, HealthGrid, 18 calls, stakeholders, objections, and 5 anonymized patterns',
    async () => {
      const { response, json } = await requestJson('/api/accounts');
      assert.equal(response.status, 200);
      assert.equal(json.totalCalls, 18);
      assert.equal(json.accounts.length, 3);
      assert.equal(json.patterns.length, 5);

      const byId = new Map(json.accounts.map((a) => [a.id, a]));
      for (const id of ['finledger', 'paypulse', 'healthgrid']) {
        const account = byId.get(id);
        assert.ok(account, `Missing account ${id}`);
        assert.equal(account.origin, 'example');
        assert.equal(account.calls.length, 6, `${id} should have 6 calls`);
        assert.equal(
          account.stakeholders.length,
          3,
          `${id} should have 3 stakeholders`
        );
        assert.ok(
          account.objections.length >= 3,
          `${id} should have >= 3 objections`
        );
        const statuses = new Set(account.objections.map((o) => o.status));
        assert.ok(
          statuses.has('open'),
          `${id} should have at least one open objection`
        );
        assert.ok(
          statuses.has('closed'),
          `${id} should have at least one closed objection`
        );
      }

      const forbiddenNames = ['finledger', 'paypulse', 'healthgrid'];
      for (const pattern of json.patterns) {
        const blob = JSON.stringify(pattern).toLowerCase();
        for (const name of forbiddenNames) {
          assert.ok(
            !blob.includes(name),
            `Anonymized pattern ${pattern.id} leaked prospect name ${name}`
          );
        }
      }

      return '3 accounts, 18 calls, 9 stakeholders, open/closed objections, 5 anonymized patterns verified';
    }
  );

  // 5. Interaction 1 -> 5 -> 20 & Memory OFF (bypassed) vs ON on FinLedger
  await runTest(
    'POST /api/copilot Memory OFF returns bypassed telemetry and generic output with empty recall',
    async () => {
      const { response, json } = await requestJson('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: 'finledger',
          taskType: 'call_brief',
          prompt: 'Address CFO Q3 budget freeze & CISO SOC2 objection',
          memoryEnabled: false,
          stageCallLimit: 20,
        }),
      });
      assert.equal(response.status, 200);
      assert.equal(json.accountId, 'finledger');
      assert.equal(json.taskType, 'call_brief');
      assert.equal(json.memoryEnabled, false);
      assert.equal(json.telemetry.hindsightMode, 'bypassed');
      assert.ok(typeof json.telemetry.requestId === 'string');
      assert.equal(typeof json.telemetry.pendingSyncCount, 'number');
      assert.ok(typeof json.output === 'string' && json.output.length > 40);
      assert.deepEqual(json.recalledAccountFacts, []);
      assert.deepEqual(json.crossDealPatterns, []);
      assert.equal(json.reflectionSummary, null);
      assert.ok(
        !json.output.includes('Tariq Hassan'),
        'Memory OFF must not cite CISO Tariq Hassan'
      );
      assert.ok(
        !json.output.includes('Maya Lin'),
        'Memory OFF must not cite CFO Maya Lin'
      );
      assert.equal(json.telemetry.accountBankId, 'deal-finledger');
      assert.equal(json.telemetry.playbookBankId, 'playbook-global');
      return `model=${json.telemetry.modelUsed}, hindsightMode=${json.telemetry.hindsightMode}, outputLen=${json.output.length}`;
    }
  );

  await runTest(
    'POST /api/copilot Call 1 (Cold Start) recalls only Call 1 facts, zero Call 5/6 resolutions, no cross-deal patterns',
    async () => {
      const { response, json } = await requestJson('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: 'finledger',
          taskType: 'call_brief',
          prompt: 'Prepare discovery call brief',
          memoryEnabled: true,
          stageCallLimit: 1,
        }),
      });
      assert.equal(response.status, 200);
      assert.equal(json.memoryEnabled, true);
      assert.ok(
        json.recalledAccountFacts.length >= 1,
        'Expected Call 1 fact recalled'
      );
      for (const fact of json.recalledAccountFacts) {
        const callNum = extractCallNumberFromFact(fact);
        assert.equal(
          callNum,
          1,
          `Call 1 Cold Start leaked Call #${callNum} fact`
        );
      }
      const factsText = json.recalledAccountFacts.map((f) => f.text).join('\n');
      assert.ok(
        factsText.includes('Devon Brooks'),
        'Expected Call 1 stakeholder Devon Brooks'
      );
      assert.ok(
        !factsText.includes('SOC2 security objection in 5 days'),
        'Call 1 must not leak Call 5 resolution'
      );
      assert.ok(
        !factsText.includes('3x ARR data-breach super-cap'),
        'Call 1 must not leak Call 6 MSA redlines'
      );
      assert.deepEqual(
        json.crossDealPatterns,
        [],
        'Call 1 must have zero crossDealPatterns'
      );
      assert.ok(
        typeof json.reflectionSummary === 'string' &&
          json.reflectionSummary.length > 0
      );

      assert.ok(
        !json.output.includes('Maya Lin'),
        'Call 1 Cold Start output leaked future stakeholder Maya Lin'
      );
      assert.ok(
        !json.output.includes('Tariq Hassan'),
        'Call 1 Cold Start output leaked future stakeholder Tariq Hassan'
      );
      assert.ok(
        !json.output.includes('Security Cleared / Legal Redlines'),
        'Call 1 Cold Start output leaked late deal stage'
      );

      return `facts=${json.recalledAccountFacts.length} (all Call #1), patterns=0, zero Cold Start leakage`;
    }
  );

  await runTest(
    'POST /api/copilot Call 5 (Account Memory) recalls Calls 1..5, zero Call 6 MSA facts, no cross-deal patterns',
    async () => {
      const { response, json } = await requestJson('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: 'finledger',
          taskType: 'call_brief',
          prompt: 'Address CFO Q3 budget freeze & CISO SOC2 objection',
          memoryEnabled: true,
          stageCallLimit: 5,
        }),
      });
      assert.equal(response.status, 200);
      assert.ok(
        json.recalledAccountFacts.length >= 3,
        'Expected multiple Calls 1..5 facts'
      );
      for (const fact of json.recalledAccountFacts) {
        const callNum = extractCallNumberFromFact(fact);
        assert.ok(
          callNum !== null && callNum <= 5,
          `Call 5 leaked Call #${callNum} fact`
        );
      }
      const factsText = json.recalledAccountFacts.map((f) => f.text).join('\n');
      assert.ok(
        factsText.includes('Maya Lin') && factsText.includes('Q3'),
        'Call 5 should recall CFO Maya Lin Q3 budget context'
      );
      assert.ok(
        factsText.includes('Tariq Hassan') && factsText.includes('SOC2'),
        'Call 5 should recall CISO Tariq Hassan SOC2 brief resolution'
      );
      assert.ok(
        !factsText.includes('3x ARR data-breach super-cap'),
        'Call 5 must not leak Call 6 MSA redlines'
      );
      assert.deepEqual(
        json.crossDealPatterns,
        [],
        'Call 5 must have zero crossDealPatterns'
      );
      return `facts=${json.recalledAccountFacts.length} (Calls <=5), patterns=0`;
    }
  );

  await runTest(
    'POST /api/copilot Call 20 (Cross-Deal Mastery) recalls full history + playbook-global patterns + reflectionSummary',
    async () => {
      const { response, json } = await requestJson('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: 'finledger',
          taskType: 'follow_up_email',
          prompt:
            'Address CFO Q3 budget freeze & CISO SOC2 objection and MSA redline next steps',
          memoryEnabled: true,
          stageCallLimit: 20,
        }),
      });
      assert.equal(response.status, 200);
      assert.ok(
        json.recalledAccountFacts.length >= 5,
        'Expected full account history facts'
      );
      assert.ok(
        json.crossDealPatterns.length >= 1,
        'Expected playbook-global crossDealPatterns at Call 20'
      );
      assert.ok(
        typeof json.reflectionSummary === 'string' &&
          json.reflectionSummary.includes('playbook-global'),
        'Expected reflectionSummary to include playbook-global cross-deal insight'
      );
      assert.ok(
        json.output.includes('FinLedger'),
        'Expected grounded output referencing FinLedger'
      );
      return `facts=${json.recalledAccountFacts.length}, patterns=${json.crossDealPatterns.length}, model=${json.telemetry.modelUsed}`;
    }
  );

  // 6. Custom deal creation, soft archiving, 0-call cold start, transcript extraction, call logging, and hardened PII scrubbing
  let customAccountId = '';
  const customUniqueToken = 'QuantumCustomCloud2026';

  await runTest(
    'POST /api/accounts creates custom user deal and PATCH /api/accounts/[id] handles archiving safely',
    async () => {
      const badCreate = await requestJson('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Missing Industry' }),
      });
      assert.equal(badCreate.response.status, 400);

      const created = await requestJson('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Acme Cloud, Inc.',
          industry: 'Fintech',
          dealValueArr: '$140k ARR',
          targetCloseQuarter: 'Q4 2026',
          summary: 'Custom fintech cloud reconciliation evaluation.',
        }),
      });
      assert.equal(created.response.status, 201);
      assert.equal(created.json.account.origin, 'user');
      assert.equal(created.json.account.archived, false);
      assert.ok(/^[a-z0-9][a-z0-9-]{1,48}$/.test(created.json.account.id));
      customAccountId = created.json.account.id;

      // Reject archiving example account with 403
      const archiveExample = await requestJson('/api/accounts/finledger', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ archived: true }),
      });
      assert.equal(archiveExample.response.status, 403);

      // Archive then unarchive custom account
      const archivedRes = await requestJson(
        `/api/accounts/${customAccountId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ archived: true }),
        }
      );
      assert.equal(archivedRes.response.status, 200);
      assert.equal(archivedRes.json.account.archived, true);

      const { json: activeOnly } = await requestJson('/api/accounts');
      assert.ok(
        !activeOnly.accounts.some((a) => a.id === customAccountId),
        'Archived account should be hidden from default GET /api/accounts'
      );
      assert.equal(activeOnly.archivedCount, 1);

      const { json: withArchived } = await requestJson(
        '/api/accounts?includeArchived=true'
      );
      assert.ok(
        withArchived.accounts.some((a) => a.id === customAccountId),
        'Archived account should appear with ?includeArchived=true'
      );

      const restoredRes = await requestJson(
        `/api/accounts/${customAccountId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ archived: false }),
        }
      );
      assert.equal(restoredRes.response.status, 200);
      assert.equal(restoredRes.json.account.archived, false);

      return `created=${customAccountId}, archive/restore verified`;
    }
  );

  await runTest(
    'POST /api/copilot supports 0-call cold start on custom deal with includePlaybook toggle',
    async () => {
      const withPlaybook = await requestJson('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: customAccountId,
          taskType: 'call_brief',
          memoryEnabled: true,
          stageCallLimit: 1, // ignored for user deals
          includePlaybook: true,
        }),
      });
      assert.equal(withPlaybook.response.status, 200);
      assert.deepEqual(withPlaybook.json.recalledAccountFacts, []);
      assert.ok(
        withPlaybook.json.crossDealPatterns.length >= 1,
        '0-call user deal should still query playbook-global when includePlaybook=true'
      );

      const withoutPlaybook = await requestJson('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: customAccountId,
          taskType: 'call_brief',
          memoryEnabled: true,
          includePlaybook: false,
        }),
      });
      assert.equal(withoutPlaybook.response.status, 200);
      assert.deepEqual(withoutPlaybook.json.crossDealPatterns, []);

      return `0-call cold start verified (patterns with=${withPlaybook.json.crossDealPatterns.length}, without=0)`;
    }
  );

  await runTest(
    'POST /api/calls/extract validates 35,000-char limit and extracts structured draft from raw transcript',
    async () => {
      const emptyRes = await requestJson('/api/calls/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: customAccountId, rawText: '   ' }),
      });
      assert.equal(emptyRes.response.status, 400);

      const oversizedRes = await requestJson('/api/calls/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: customAccountId,
          rawText: 'a'.repeat(35001),
        }),
      });
      assert.equal(oversizedRes.response.status, 400);

      const rawTranscript = [
        'Jordan Vance (CISO): Acme Cloud cannot sign off until SOC2 Type II audit timing is addressed.',
        'Mark Chen (VP Engineering): Reach me at mark.chen@acmecloud.io or 415-555-0199; check https://acmecloud.io/security.',
        'AE: We proposed sending our 2-page security brief and bridge letter upfront for $140k ARR.',
        'Jordan Vance (CISO): Pending review of the bridge letter by Friday.',
      ].join('\n');

      const extractRes = await requestJson('/api/calls/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: customAccountId,
          rawText: rawTranscript,
        }),
      });
      assert.equal(extractRes.response.status, 200);
      assert.ok(extractRes.json.draft?.title);
      assert.ok(extractRes.json.draft?.stakeholderName);
      assert.ok(extractRes.json.draft?.summary);
      assert.ok(extractRes.json.draft?.outcome);
      assert.ok(['live', 'fallback'].includes(extractRes.json.extractionMode));

      return `extractionMode=${extractRes.json.extractionMode}, model=${extractRes.json.modelUsed}`;
    }
  );

  await runTest(
    'POST /api/calls logs custom deal call with idempotency, auto-upserts stakeholder, scrubs PII, and recalls in Copilot',
    async () => {
      const clientRequestId = 'e2e-req-custom-1';
      const rawTranscript = [
        'Jordan Vance (CISO): Acme Cloud needs SOC2 Type II assurance.',
        'Dr. Nadia Patel (VP Compliance): Please email nadia@acmecloud.io or call 415-555-0188 via https://acmecloud.io.',
      ].join('\n');

      const callPayload = {
        accountId: customAccountId,
        title: `Discovery & Security Alignment (${customUniqueToken})`,
        stakeholderName: 'Jordan Vance',
        stakeholderRole: 'CISO',
        summary: `Acme Cloud CISO Jordan Vance and Dr. Nadia Patel reviewed ${customUniqueToken} controls.`,
        pricingDiscussed: '$140k ARR annual commitment',
        objectionRaised: `Acme Cloud and Jordan Vance raised SOC2 Type II timing concern (${customUniqueToken}).`,
        objectionCategory: 'security_compliance',
        tacticUsed: `Delivered Acme Cloud CISO Jordan Vance and nadia@acmecloud.io (415-555-0188, https://acmecloud.io) a 2-page security brief for ${customUniqueToken}.`,
        outcome: `Acme Cloud team (Jordan Vance & Dr. Nadia Patel) advanced ${customUniqueToken} into pilot.`,
        nextStep: 'Schedule security brief walkthrough.',
        rawTranscript,
        clientRequestId,
        promoteToPlaybook: true,
      };

      const res1 = await requestJson('/api/calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(callPayload),
      });
      assert.equal(res1.response.status, 201);
      assert.equal(res1.json.call.callNumber, 1);
      assert.equal(res1.json.account.stakeholders.length, 1);
      assert.equal(res1.json.account.stakeholders[0].name, 'Jordan Vance');
      assert.ok(res1.json.redactionSummary?.redactionsApplied >= 1);

      // Idempotent retry with same clientRequestId must not append a duplicate call
      const resDup = await requestJson('/api/calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(callPayload),
      });
      assert.equal(resDup.response.status, 200);
      assert.equal(resDup.json.account.calls.length, 1);

      const { json: accountsAfter } = await requestJson('/api/accounts');
      const promoted = accountsAfter.patterns.find((p) =>
        JSON.stringify(p).includes(customUniqueToken)
      );
      assert.ok(promoted, 'Expected user-promoted pattern to exist');
      const blob = JSON.stringify(promoted);
      assert.ok(!/acme\s*cloud/i.test(blob), 'Leaked company full name');
      assert.ok(!/\bacme\b/i.test(blob), 'Leaked company core stem Acme');
      assert.ok(!/jordan\s+vance/i.test(blob), 'Leaked speaker Jordan Vance');
      assert.ok(!/\bvance\b/i.test(blob), 'Leaked surname Vance');
      assert.ok(!/nadia\s+patel/i.test(blob), 'Leaked unlisted speaker Nadia Patel');
      assert.ok(!/acmecloud\.io/i.test(blob), 'Leaked email/domain acmecloud.io');
      assert.ok(!/415-555-0188/.test(blob), 'Leaked phone number');

      return `call #1 saved, idempotency verified, ${res1.json.redactionSummary.redactionsApplied} PII redactions applied`;
    }
  );

  // 7. Bidirectional objection lifecycle & Copilot grounding
  await runTest(
    'PATCH /api/accounts/[id]/objections/[objectionId] supports open <-> mitigated <-> closed and grounds Copilot',
    async () => {
      const { json: accountsBefore } = await requestJson('/api/accounts');
      const customAcct = accountsBefore.accounts.find(
        (a) => a.id === customAccountId
      );
      assert.ok(customAcct && customAcct.objections.length >= 1);
      const obj = customAcct.objections[0];
      assert.equal(obj.status, 'open');

      // open -> mitigated
      const mitRes = await requestJson(
        `/api/accounts/${customAccountId}/objections/${obj.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'mitigated',
            resolutionTactic: 'Delivered signed SOC2 bridge letter.',
          }),
        }
      );
      assert.equal(mitRes.response.status, 200);
      assert.equal(mitRes.json.objection.status, 'mitigated');

      // mitigated -> closed
      const closeRes = await requestJson(
        `/api/accounts/${customAccountId}/objections/${obj.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'closed',
            resolutionTactic: 'CISO signed off on SOC2 bridge letter.',
          }),
        }
      );
      assert.equal(closeRes.response.status, 200);
      assert.equal(closeRes.json.objection.status, 'closed');
      assert.ok(typeof closeRes.json.objection.closedInCallNumber === 'number');

      // closed -> open (clears closedInCallNumber)
      const reopenRes = await requestJson(
        `/api/accounts/${customAccountId}/objections/${obj.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'open' }),
        }
      );
      assert.equal(reopenRes.response.status, 200);
      assert.equal(reopenRes.json.objection.status, 'open');
      assert.equal(reopenRes.json.objection.closedInCallNumber, undefined);

      // Re-close for Copilot verification
      await requestJson(
        `/api/accounts/${customAccountId}/objections/${obj.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'closed',
            resolutionTactic: 'Final CISO SOC2 clearance received.',
          }),
        }
      );

      const copilotRes = await requestJson('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: customAccountId,
          taskType: 'call_brief',
          memoryEnabled: true,
        }),
      });
      assert.equal(copilotRes.response.status, 200);
      assert.ok(
        copilotRes.json.recalledAccountFacts.length >= 1,
        'Expected custom deal call/objection facts recalled'
      );

      return 'bidirectional open <-> mitigated <-> closed transitions verified';
    }
  );

  // 8. Scoped POST /api/seed preserves custom deals and user-promoted patterns
  await runTest(
    'POST /api/seed (default scope=examples) preserves custom deals and user-promoted playbook patterns',
    async () => {
      const seedRes = await requestJson('/api/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: 20 }),
      });
      assert.equal(seedRes.response.status, 200);
      assert.equal(seedRes.json.accountsSeeded, 3);
      assert.equal(seedRes.json.callsSeeded, 18);
      assert.equal(seedRes.json.patternsSeeded, 5);
      assert.equal(seedRes.json.customAccountCount, 1);

      const { json: accountsAfter } = await requestJson('/api/accounts');
      assert.ok(
        accountsAfter.accounts.some((a) => a.id === customAccountId),
        'Scoped example reset must preserve custom user deal'
      );
      assert.ok(
        accountsAfter.patterns.some((p) =>
          JSON.stringify(p).includes(customUniqueToken)
        ),
        'Scoped example reset must preserve user-promoted playbook pattern'
      );

      return `custom deal ${customAccountId} & promoted pattern preserved after example reset`;
    }
  );

  // 9. POST /api/sync & validation checks (400 malformed vs 404 missing)
  await runTest(
    'POST /api/sync succeeds and API routes distinguish 400 malformed vs 404 missing accountId',
    async () => {
      const syncRes = await requestJson('/api/sync', { method: 'POST' });
      assert.equal(syncRes.response.status, 200);
      assert.equal(syncRes.json.ok, true);
      assert.equal(typeof syncRes.json.syncedCount, 'number');
      assert.equal(typeof syncRes.json.remainingPending, 'number');

      const malformedCopilot = await requestJson('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: 'Bad Slug!',
          taskType: 'call_brief',
          memoryEnabled: true,
        }),
      });
      assert.equal(malformedCopilot.response.status, 400);

      const missingCopilot = await requestJson('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: 'nonexistent-acme',
          taskType: 'call_brief',
          memoryEnabled: true,
        }),
      });
      assert.equal(missingCopilot.response.status, 404);

      const missingCallAccount = await requestJson('/api/calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: 'nonexistent-acme',
          title: 'Test',
          stakeholderName: 'Alex',
          stakeholderRole: 'CFO',
          summary: 'Summary',
          outcome: 'Outcome',
        }),
      });
      assert.equal(missingCallAccount.response.status, 404);

      const badTask = await requestJson('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: 'finledger',
          taskType: 'pitch_deck',
          memoryEnabled: true,
        }),
      });
      assert.equal(badTask.response.status, 400);

      return 'sync OK; 400 malformed vs 404 missing verified';
    }
  );

  // Clean up test workspace back to clean seeded example state using scope='all'
  await runTest(
    'POST /api/seed with scope=all restores isolated clean demo state at end of suite',
    async () => {
      const res = await requestJson('/api/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: 20, scope: 'all' }),
      });
      assert.equal(res.response.status, 200);
      assert.equal(res.json.callsSeeded, 18);
      assert.equal(res.json.patternsSeeded, 5);
      assert.equal(res.json.customAccountCount, 0);
      return 'restored 3 example accounts / 18 calls / 5 patterns';
    }
  );

  const failed = results.filter((r) => !r.ok);
  console.log(
    `\nSummary: ${results.length - failed.length}/${results.length} passed`
  );
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
