import { extractSpeakersFromText } from '@/lib/anonymize';
import { VALID_OBJECTION_CATEGORIES } from '@/lib/format';
import type {
  CrossDealPattern,
  DealAccount,
  DealObjection,
  ExtractedCallDraft,
  MemoryMode,
  ObjectionStatus,
  RecalledFact,
} from '@/types/deal';

export const GROQ_PRIMARY_MODEL = 'openai/gpt-oss-120b';
export const GROQ_FALLBACK_MODEL = 'qwen/qwen3-32b';

const GROQ_CHAT_COMPLETIONS_URL =
  'https://api.groq.com/openai/v1/chat/completions';

export interface GenerateCopilotInput {
  account: DealAccount;
  taskType: 'call_brief' | 'follow_up_email';
  userPrompt?: string;
  memoryEnabled: boolean;
  recalledAccountFacts: RecalledFact[];
  crossDealPatterns: CrossDealPattern[];
  reflectionSummary: string | null;
  stageCallLimit?: number;
  includePlaybook?: boolean;
}

export interface GenerateCopilotResult {
  text: string;
  modelUsed: string;
  mode: MemoryMode;
  warnings: string[];
}

export interface ExtractCallResult {
  draft: ExtractedCallDraft;
  extractionMode: MemoryMode;
  modelUsed: string;
  warnings: string[];
}

declare global {
  var __dealMemoryGroqMode: MemoryMode | undefined;
  var __dealMemoryGroqError: string | null | undefined;
}

function recordGroqTelemetry(mode: MemoryMode, error?: string | null): void {
  globalThis.__dealMemoryGroqMode = mode;
  if (error) {
    globalThis.__dealMemoryGroqError = error;
  } else if (mode === 'live') {
    globalThis.__dealMemoryGroqError = null;
  }
}

export function getGroqTelemetry(): {
  mode: MemoryMode;
  lastError: string | null;
} {
  if (!isGroqConfigured()) {
    return {
      mode: 'fallback',
      lastError: globalThis.__dealMemoryGroqError ?? null,
    };
  }
  return {
    mode: globalThis.__dealMemoryGroqMode ?? 'live',
    lastError: globalThis.__dealMemoryGroqError ?? null,
  };
}

function getGroqApiKey(): string {
  return process.env.GROQ_API_KEY?.trim() ?? '';
}

export function isGroqConfigured(): boolean {
  const key = getGroqApiKey();
  return (
    key.length > 0 &&
    !key.startsWith('gsk_your_') &&
    !key.includes('your_groq_api_key')
  );
}

export function sanitizeModelOutput(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .trim();
}

function stripJsonCodeFences(raw: string): string {
  const sanitized = sanitizeModelOutput(raw);
  const fenced = sanitized.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }
  const firstBrace = sanitized.indexOf('{');
  const lastBrace = sanitized.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return sanitized.slice(firstBrace, lastBrace + 1);
  }
  return sanitized;
}

function getAuthoritativeObjectionsForPrompt(input: GenerateCopilotInput): {
  active: Array<DealObjection & { effectiveStatus: ObjectionStatus }>;
  settled: Array<DealObjection & { effectiveStatus: ObjectionStatus }>;
} {
  const isStagedExample =
    input.account.origin === 'example' &&
    input.stageCallLimit !== undefined &&
    input.stageCallLimit < 20 &&
    input.stageCallLimit < input.account.calls.length;

  const limit = input.stageCallLimit;
  const active: Array<DealObjection & { effectiveStatus: ObjectionStatus }> = [];
  const settled: Array<DealObjection & { effectiveStatus: ObjectionStatus }> =
    [];

  for (const obj of input.account.objections) {
    if (isStagedExample && limit !== undefined && obj.raisedInCallNumber > limit) {
      continue;
    }

    let effectiveStatus: ObjectionStatus = obj.status;
    if (isStagedExample && limit !== undefined) {
      if (obj.status === 'closed' && (obj.closedInCallNumber ?? 999) > limit) {
        effectiveStatus = 'open';
      } else if (
        obj.status === 'mitigated' &&
        (obj.mitigatedInCallNumber ?? obj.raisedInCallNumber) > limit
      ) {
        effectiveStatus = 'open';
      }
    }

    const tagged = { ...obj, effectiveStatus };
    if (effectiveStatus === 'closed') {
      settled.push(tagged);
    } else {
      active.push(tagged);
    }
  }

  return { active, settled };
}

function buildGenericPrompt(input: GenerateCopilotInput): {
  system: string;
  user: string;
} {
  const taskLabel =
    input.taskType === 'call_brief' ? 'Pre-Call Brief' : 'Follow-Up Email';
  const focus = input.userPrompt?.trim()
    ? `User focus: ${input.userPrompt.trim()}`
    : `Prepare a standard ${taskLabel.toLowerCase()}.`;

  return {
    system: [
      'You are a generic B2B SaaS sales assistant operating WITHOUT account memory.',
      'You do NOT have access to prior call notes, stakeholder names, pricing discussions, open objections, or cross-deal win patterns.',
      'Write a polite, generic template suitable for an enterprise software prospect in the given industry.',
      'Do NOT invent specific past call details or stakeholder names.',
    ].join(' '),
    user: [
      `Task: ${taskLabel}`,
      `Account Name: ${input.account.name}`,
      `Industry: ${input.account.industry}`,
      focus,
      'Provide a concise, standard response.',
    ].join('\n'),
  };
}

function buildMemoryGroundedPrompt(input: GenerateCopilotInput): {
  system: string;
  user: string;
} {
  const taskLabel =
    input.taskType === 'call_brief' ? 'Pre-Call Brief' : 'Follow-Up Email';

  const isZeroCalls = input.account.calls.length === 0;
  const isStagedColdStart =
    input.account.origin === 'example' && input.stageCallLimit === 1;

  const factBlock = isZeroCalls
    ? 'No calls logged yet for this deal (0-Call Cold Start — use account metadata and applicable playbook patterns only).'
    : input.recalledAccountFacts.length > 0
      ? input.recalledAccountFacts
          .map((f, idx) => `[Fact ${idx + 1}] ${f.text}`)
          .join('\n')
      : 'No prior account facts recalled yet (Cold Start — Call 1).';

  const patternBlock =
    input.crossDealPatterns.length > 0
      ? input.crossDealPatterns
          .map(
            (p, idx) =>
              `[Pattern ${idx + 1}] ${p.industry} | ${p.persona} | Objection: ${p.objection} | Proven Tactic: ${p.tactic} | Outcome: ${p.outcome}`
          )
          .join('\n')
      : input.includePlaybook === false
        ? 'Cross-deal playbook patterns excluded by user toggle.'
        : 'No cross-deal playbook patterns applied at this interaction stage.';

  const stakeholderBlock = isStagedColdStart
    ? 'Only initial discovery contact is known at Call 1.'
    : input.account.stakeholders.length > 0
      ? input.account.stakeholders
          .map(
            (s) =>
              `- ${s.name} (${s.role}, stance: ${s.stance}): Priorities: ${
                s.priorities.length > 0 ? s.priorities.join('; ') : 'TBD'
              }. Comm style: ${s.communicationPreference}`
          )
          .join('\n')
      : 'No stakeholders recorded yet.';

  const { active, settled } = getAuthoritativeObjectionsForPrompt(input);
  const activeObjectionsBlock =
    active.length > 0
      ? active
          .map(
            (o) =>
              `- [${o.effectiveStatus.toUpperCase()}] ${o.title} (${o.category}, raised Call #${o.raisedInCallNumber} by ${o.raisedBy})${
                o.resolutionTactic ? ` — Tactic tried: ${o.resolutionTactic}` : ''
              }`
          )
          .join('\n')
      : 'None active.';

  const settledObjectionsBlock =
    settled.length > 0
      ? settled
          .map(
            (o) =>
              `- [CLOSED] ${o.title} (closed Call #${
                o.closedInCallNumber ?? o.raisedInCallNumber
              }${o.resolutionTactic ? ` via: ${o.resolutionTactic}` : ''})`
          )
          .join('\n')
      : 'None settled yet.';

  const reflectionBlock = input.reflectionSummary
    ? input.reflectionSummary
    : 'No reflection summary available.';

  const focus = input.userPrompt?.trim()
    ? input.userPrompt.trim()
    : input.taskType === 'call_brief'
      ? `Prepare an actionable pre-call strategy brief for the next ${input.account.name} stakeholder call.`
      : `Draft a crisp, personalized follow-up email for ${input.account.name} addressing active objections and next steps.`;

  const stageLabel =
    input.account.origin === 'example' && input.stageCallLimit !== undefined
      ? `Up to Call ${input.stageCallLimit}`
      : isZeroCalls
        ? '0 Logged Calls (Cold-Start Discovery)'
        : `All ${input.account.calls.length} Logged Calls${
            input.includePlaybook === false ? ' (Playbook Excluded)' : ' + Playbook'
          }`;

  return {
    system: [
      'You are DealMemory Copilot, an enterprise B2B sales strategist powered by Hindsight longitudinal memory.',
      'Ground every recommendation strictly in the recalled Account Facts, Authoritative Objection Statuses, Stakeholder profiles, and Cross-Deal Win Patterns provided below.',
      'Treat the Authoritative Objection Statuses section as the source of truth: focus strategy on Active (OPEN / MITIGATED) objections and do NOT treat Settled (CLOSED) objections as active blockers.',
      'Explicitly cite stakeholder names, past call objections/resolutions, pricing context, and proven cross-deal tactics when present.',
      'Keep output crisp, structured with clear markdown headings or bullets, and immediately usable by an Account Executive.',
      'Be concise (aim for under 500 words) so the response finishes cleanly without filler.',
    ].join(' '),
    user: [
      `Task: ${taskLabel}`,
      `Account: ${input.account.name} (${input.account.industry}, ${input.account.dealValueArr}, target close ${input.account.targetCloseQuarter})`,
      `Account Summary: ${input.account.summary}`,
      `Interaction Scope: ${stageLabel}`,
      '',
      '### Known Stakeholders',
      stakeholderBlock,
      '',
      '### Authoritative Objection Statuses',
      'Active (Open / Mitigated):',
      activeObjectionsBlock,
      'Settled (Closed):',
      settledObjectionsBlock,
      '',
      '### Recalled Account Facts (from deal bank)',
      factBlock,
      '',
      '### Cross-Deal Win Patterns (from playbook-global)',
      patternBlock,
      '',
      '### Hindsight Reflection Insight',
      reflectionBlock,
      '',
      '### Executive Request',
      focus,
    ].join('\n'),
  };
}

function buildDeterministicFallback(input: GenerateCopilotInput): string {
  if (!input.memoryEnabled) {
    if (input.taskType === 'call_brief') {
      return [
        `## Generic Pre-Call Brief — ${input.account.name} (Memory OFF)`,
        '',
        `**Industry:** ${input.account.industry}`,
        '',
        '### Standard Discovery Agenda',
        '- Confirm current business priorities and quarterly initiatives.',
        '- Review high-level platform capabilities and standard security posture.',
        '- Discuss general implementation timeline and typical procurement steps.',
        '- Align on next check-in date with evaluation stakeholders.',
        '',
        '_Note: Hindsight Memory is OFF — no prior call notes, stakeholder stances, open objections, or cross-deal win patterns were recalled._',
      ].join('\n');
    }

    return [
      `Subject: Following up on our ${input.account.name} discussion`,
      '',
      'Hi Team,',
      '',
      `Thank you for taking the time to speak with us regarding ${input.account.name}'s ${input.account.industry} workflow goals.`,
      '',
      'As a quick follow-up, we would love to share an overview of our standard enterprise capabilities, implementation timeline, and pricing tiers.',
      '',
      'Please let us know a good time next week to continue the conversation and align on next steps.',
      '',
      'Best regards,',
      'Account Executive',
      '',
      '_Note: Hindsight Memory is OFF — generic follow-up without recalled stakeholder context or objection tactics._',
    ].join('\n');
  }

  const isZeroCalls = input.account.calls.length === 0;
  const isStagedColdStart =
    input.account.origin === 'example' &&
    input.stageCallLimit !== undefined &&
    input.stageCallLimit <= 1;
  const topFacts = input.recalledAccountFacts.slice(0, 5);
  const topPatterns = input.crossDealPatterns.slice(0, 3);
  const primaryStakeholder = isStagedColdStart
    ? undefined
    : input.account.stakeholders[0];
  const { active, settled } = getAuthoritativeObjectionsForPrompt(input);

  const stageLabel = isZeroCalls
    ? 'Cold Start (0 Logged Calls)'
    : isStagedColdStart
      ? 'Call 1: Cold Start'
      : input.account.origin === 'example' && input.stageCallLimit !== undefined
        ? `Up to Call ${input.stageCallLimit}`
        : `${input.account.calls.length} Logged Call${
            input.account.calls.length === 1 ? '' : 's'
          }`;

  if (input.taskType === 'call_brief') {
    const lines: string[] = [
      `## Grounded Pre-Call Brief — ${input.account.name} (${input.account.dealValueArr})`,
      '',
      `**Target Close:** ${input.account.targetCloseQuarter} | **Scope:** ${stageLabel}`,
      '',
      '### Key Account Memory Recalled',
    ];

    if (isZeroCalls) {
      lines.push(
        `- Cold Start (0 logged calls): ${input.account.summary}`,
        '- Focus Call #1 on discovering technical architecture, compliance gates, and economic buyer priorities.'
      );
    } else if (topFacts.length > 0) {
      for (const fact of topFacts) {
        lines.push(`- ${fact.text}`);
      }
    } else {
      lines.push(
        '- Cold Start (Call 1): Limited historical memory available; focus on discovery and capturing baseline stakeholder priorities.'
      );
    }

    if (active.length > 0 || settled.length > 0) {
      lines.push('', '### Current Objection Posture');
      for (const obj of active) {
        lines.push(
          `- **${obj.effectiveStatus.toUpperCase()}**: ${obj.title}${
            obj.resolutionTactic ? ` (Tactic: ${obj.resolutionTactic})` : ''
          }`
        );
      }
      for (const obj of settled) {
        lines.push(
          `- **CLOSED**: ${obj.title} (resolved${
            obj.closedInCallNumber ? ` in Call #${obj.closedInCallNumber}` : ''
          })`
        );
      }
    }

    if (topPatterns.length > 0) {
      lines.push('', '### Applicable Cross-Deal Win Patterns (`playbook-global`)');
      for (const pattern of topPatterns) {
        lines.push(
          `- **${pattern.industry} (${pattern.persona}) — ${pattern.objection}:** ${pattern.tactic} → *${pattern.outcome}*`
        );
      }
    }

    if (input.reflectionSummary) {
      lines.push('', '### Hindsight Strategic Reflection', input.reflectionSummary);
    }

    lines.push('', '### Recommended Call Gameplan');
    if (topPatterns.length > 0) {
      lines.push(
        `- Lead with proven playbook tactic: ${topPatterns[0].tactic}.`
      );
    }
    if (isZeroCalls || isStagedColdStart) {
      lines.push(
        topFacts.length > 0
          ? '- Build on the Call 1 discovery context recalled above and validate technical/workflow fit.'
          : '- Run baseline discovery to uncover technical stack, security requirements, and evaluation criteria.',
        '- Confirm primary evaluation sponsor and agree on concrete sandbox / technical validation next steps.'
      );
    } else {
      if (primaryStakeholder) {
        lines.push(
          `- Tailor framing for ${primaryStakeholder.name} (${primaryStakeholder.role}, ${primaryStakeholder.stance}): ${primaryStakeholder.communicationPreference}`
        );
      }
      if (active.length > 0) {
        lines.push(
          `- Prioritize resolving active (${active[0].effectiveStatus}) objection: ${active[0].title}.`
        );
      }
      lines.push(
        '- Confirm owner and exact date for closing any remaining commercial/legal action items.'
      );
    }

    return lines.join('\n');
  }

  const recipient = primaryStakeholder
    ? `${primaryStakeholder.name} (${primaryStakeholder.role})`
    : `${input.account.name} ${
        isZeroCalls || isStagedColdStart ? 'Discovery' : 'Evaluation'
      } Team`;

  const lines: string[] = [
    `Subject: ${input.account.name} Next Steps — ${
      isZeroCalls || isStagedColdStart
        ? 'Discovery Plan & Evaluation Priorities'
        : 'Addressing Key Priorities & Execution Plan'
    }`,
    '',
    `Hi ${primaryStakeholder ? primaryStakeholder.name : 'Team'},`,
    '',
    isZeroCalls
      ? `Ahead of our initial ${input.account.name} (${input.account.industry}) discussion, here is a focused agenda aligned with your ${input.account.targetCloseQuarter} goals:`
      : isStagedColdStart
        ? `Thank you for the initial discovery conversation with ${input.account.name}. Based on our first discussion, here is a brief recap of where we are starting:`
        : `Thank you for the productive discussion on ${input.account.name}'s ${input.account.targetCloseQuarter} rollout (${input.account.dealValueArr}). Based on our work together so far, here is a concise summary of where we stand:`,
    '',
  ];

  if (topFacts.length > 0) {
    lines.push('**Key Context & Decisions:**');
    for (const fact of topFacts.slice(0, 3)) {
      lines.push(`- ${fact.text}`);
    }
    lines.push('');
  }

  if (active.length > 0) {
    lines.push('**Open Priorities to Align On:**');
    for (const obj of active.slice(0, 3)) {
      lines.push(
        `- [${obj.effectiveStatus.toUpperCase()}] ${obj.title}${
          obj.resolutionTactic ? ` — ${obj.resolutionTactic}` : ''
        }`
      );
    }
    lines.push('');
  }

  if (topPatterns.length > 0) {
    lines.push('**Recommended Path Forward (Proven Across Similar Deployments):**');
    for (const pattern of topPatterns.slice(0, 2)) {
      lines.push(`- ${pattern.tactic} (${pattern.outcome})`);
    }
    lines.push('');
  }

  if (input.reflectionSummary) {
    lines.push(`**Alignment Note:** ${input.reflectionSummary.split('\n')[0]}`, '');
  }

  lines.push(
    isZeroCalls || isStagedColdStart
      ? `Let's confirm alignment with ${recipient} on our initial technical validation milestones.`
      : `Let's confirm alignment with ${recipient} so we stay on track for ${input.account.targetCloseQuarter}.`,
    '',
    'Best regards,',
    'Account Executive'
  );

  return lines.join('\n');
}

async function callGroqModel(
  apiKey: string,
  model: string,
  messages: Array<{ role: 'system' | 'user'; content: string }>,
  options?: {
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
  }
): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  try {
    const res = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: options?.temperature ?? 0.35,
        max_tokens: options?.maxTokens ?? 6144,
      }),
      signal: AbortSignal.timeout(options?.timeoutMs ?? 30000),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return {
        ok: false,
        reason: `Groq model ${model} returned ${res.status}: ${detail.slice(0, 180)}`,
      };
    }

    const data = (await res.json()) as {
      choices?: Array<{
        finish_reason?: string | null;
        message?: {
          content?: string | null;
        };
      }>;
    };

    const choice = data.choices?.[0];
    if (choice?.finish_reason === 'length') {
      return {
        ok: false,
        reason: `Groq model ${model} truncated output (finish_reason=length).`,
      };
    }

    const rawContent = choice?.message?.content;
    if (typeof rawContent !== 'string') {
      return {
        ok: false,
        reason: `Groq model ${model} returned missing message content.`,
      };
    }

    const sanitized = sanitizeModelOutput(rawContent);
    if (!sanitized) {
      return {
        ok: false,
        reason: `Groq model ${model} returned empty content after reasoning sanitization.`,
      };
    }

    return { ok: true, text: sanitized };
  } catch (err) {
    return {
      ok: false,
      reason: `Groq model ${model} request error: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
}

export async function generateDealCopilotResponse(
  input: GenerateCopilotInput
): Promise<GenerateCopilotResult> {
  const warnings: string[] = [];

  if (!isGroqConfigured()) {
    warnings.push(
      'GROQ_API_KEY is not configured; using deterministic local synthesis.'
    );
    recordGroqTelemetry('fallback');
    return {
      text: buildDeterministicFallback(input),
      modelUsed: 'deterministic-local-fallback',
      mode: 'fallback',
      warnings,
    };
  }

  const apiKey = getGroqApiKey();
  const prompt = input.memoryEnabled
    ? buildMemoryGroundedPrompt(input)
    : buildGenericPrompt(input);

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [
    { role: 'system', content: prompt.system },
    { role: 'user', content: prompt.user },
  ];

  const primary = await callGroqModel(apiKey, GROQ_PRIMARY_MODEL, messages);
  if (primary.ok) {
    recordGroqTelemetry('live');
    return {
      text: primary.text,
      modelUsed: GROQ_PRIMARY_MODEL,
      mode: 'live',
      warnings,
    };
  }
  warnings.push(primary.reason);

  const secondary = await callGroqModel(apiKey, GROQ_FALLBACK_MODEL, messages);
  if (secondary.ok) {
    recordGroqTelemetry('live');
    return {
      text: secondary.text,
      modelUsed: GROQ_FALLBACK_MODEL,
      mode: 'live',
      warnings,
    };
  }
  warnings.push(secondary.reason);

  recordGroqTelemetry('fallback', secondary.reason);
  return {
    text: buildDeterministicFallback(input),
    modelUsed: 'deterministic-local-fallback',
    mode: 'fallback',
    warnings,
  };
}

function detectObjectionCategory(
  text: string
): DealObjection['category'] | undefined {
  const lower = text.toLowerCase();
  if (
    /\b(soc2|soc 2|hipaa|pci|infosec|security|baa|iso\s*27001|gdpr|pen-?test|encryption)\b/.test(
      lower
    )
  ) {
    return 'security_compliance';
  }
  if (
    /\b(msa|legal|indemnity|indemnification|redline|liability|super-?cap|docusign|subprocessor|contract)\b/.test(
      lower
    )
  ) {
    return 'procurement_legal';
  }
  if (
    /\b(sso|saml|scim|api|webhook|fhir|hl7|latency|privatelink|sandbox|integration|connector)\b/.test(
      lower
    )
  ) {
    return 'integration';
  }
  if (
    /\b(freeze|deadline|timeline|cutover|nov\s*15|launch|quarter|q[1-4]|schedule|delay)\b/.test(
      lower
    )
  ) {
    return 'timeline';
  }
  if (
    /\b(price|pricing|budget|arr|cost|discount|payback|roi|tco|floor|fee|payment|net-?\d+)\b/.test(
      lower
    )
  ) {
    return 'pricing_budget';
  }
  return undefined;
}

const REP_SPEAKER_LABELS = new Set([
  'ae',
  'rep',
  'sales rep',
  'account executive',
  'host',
  'moderator',
  'interviewer',
  'me',
  'speaker',
]);

function buildHeuristicDraft(
  account: DealAccount,
  rawText: string
): ExtractedCallDraft {
  const cleanText = rawText.trim();
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const speakers = extractSpeakersFromText(cleanText);
  const buyerSpeakers = speakers.filter(
    (s) => !REP_SPEAKER_LABELS.has(s.name.trim().toLowerCase())
  );
  const matchedExisting = account.stakeholders.find((s) =>
    cleanText.toLowerCase().includes(s.name.toLowerCase())
  );

  const primarySpeaker =
    buyerSpeakers[0] ??
    (matchedExisting
      ? { name: matchedExisting.name, role: matchedExisting.role }
      : account.stakeholders[0]
        ? {
            name: account.stakeholders[0].name,
            role: account.stakeholders[0].role,
          }
        : speakers[0] ?? { name: 'Primary Stakeholder', role: 'Executive Buyer' });

  const sentences = cleanText
    .replace(/\r?\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const firstLine = lines[0] ?? 'Stakeholder Call Notes';
  const title =
    firstLine.length <= 72 && !firstLine.includes(':')
      ? firstLine
      : `Call #${account.calls.length + 1}: ${primarySpeaker.name} Alignment`;

  const summary = sentences.slice(0, 3).join(' ').slice(0, 400) || cleanText.slice(0, 300);

  const pricingMatches = cleanText.match(
    /(?:\$[\d,.]+\s*[kKmMbB]?(?:\s*ARR)?|\b\d+%\s*(?:discount|cap|burst|sla)\b)/gi
  );
  const pricingDiscussed = pricingMatches
    ? Array.from(new Set(pricingMatches)).slice(0, 3).join(', ')
    : undefined;

  const objectionSentence = sentences.find((s) =>
    /\b(objection|concern|blocker|blocked|pushback|paused|demanded|freeze|risk|issue|delay|held)\b/i.test(
      s
    )
  );
  const tacticSentence = sentences.find((s) =>
    /\b(shared|sent|delivered|proposed|offered|provided|walked through|committed|addendum|brief|ramp|benchmark)\b/i.test(
      s
    )
  );
  const outcomeSentence =
    sentences.find((s) =>
      /\b(approved|signed off|agreed|cleared|closed|aligned|pending|outcome|unblocked|resolved)\b/i.test(
        s
      )
    ) ??
    sentences[sentences.length - 1] ??
    'Reviewed priorities and aligned on follow-up actions.';
  const nextStepSentence = sentences.find((s) =>
    /\b(next step|follow up|send|schedule|by friday|by monday|execute|deliver)\b/i.test(
      s
    )
  );

  const category = detectObjectionCategory(cleanText);

  // Check if text resolves an active objection on the account
  const activeObjections = account.objections.filter(
    (o) => o.status !== 'closed'
  );
  const lower = cleanText.toLowerCase();
  let resolvesObjectionId: string | undefined;
  let suggestedObjectionStatus: ObjectionStatus | undefined;

  const hasCloseCue =
    /\b(closed|resolved|cleared|signed off|approved|accepted)\b/i.test(lower);
  const hasMitigateCue = /\b(mitigated|unblocked|conditionally|working through)\b/i.test(
    lower
  );

  if (hasCloseCue || hasMitigateCue) {
    for (const obj of activeObjections) {
      const keywords = obj.title
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4);
      const hits = keywords.filter((kw) => lower.includes(kw)).length;
      if (hits >= 2 || (category && obj.category === category && hits >= 1)) {
        resolvesObjectionId = obj.id;
        suggestedObjectionStatus = hasCloseCue ? 'closed' : 'mitigated';
        break;
      }
    }
  }

  return {
    title,
    stakeholderName: primarySpeaker.name,
    stakeholderRole: primarySpeaker.role || 'Executive Buyer',
    summary,
    pricingDiscussed,
    objectionRaised: objectionSentence
      ? objectionSentence.slice(0, 220)
      : undefined,
    objectionCategory: objectionSentence ? category ?? 'pricing_budget' : category,
    tacticUsed: tacticSentence ? tacticSentence.slice(0, 220) : undefined,
    outcome: outcomeSentence.slice(0, 240),
    nextStep: nextStepSentence
      ? nextStepSentence.slice(0, 180)
      : 'Send follow-up summary and confirm next milestone.',
    resolvesObjectionId,
    suggestedObjectionStatus,
    detectedSpeakers: speakers,
  };
}

function validateExtractedDraft(
  parsed: unknown,
  account: DealAccount
): ExtractedCallDraft | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const obj = parsed as Record<string, unknown>;

  const reqStr = (key: string): string | null => {
    const val = obj[key];
    return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
  };
  const optStr = (key: string): string | undefined => {
    const val = obj[key];
    return typeof val === 'string' && val.trim().length > 0
      ? val.trim()
      : undefined;
  };

  const stakeholderName = reqStr('stakeholderName');
  const summary = reqStr('summary');

  if (!stakeholderName || !summary) {
    return null;
  }

  const matchedStakeholder = account.stakeholders.find(
    (s) => s.name.trim().toLowerCase() === stakeholderName.toLowerCase()
  );
  const stakeholderRole =
    optStr('stakeholderRole') ?? matchedStakeholder?.role ?? 'Executive Buyer';
  const title =
    optStr('title') ??
    `Call #${account.calls.length + 1}: ${stakeholderName} Alignment`;
  const outcome =
    optStr('outcome') ?? 'Reviewed deal priorities and agreed on next steps.';

  const rawCategory = optStr('objectionCategory');
  const objectionCategory =
    rawCategory &&
    VALID_OBJECTION_CATEGORIES.has(rawCategory as DealObjection['category'])
      ? (rawCategory as DealObjection['category'])
      : undefined;

  const rawResolvesId = optStr('resolvesObjectionId');
  const validObj = rawResolvesId
    ? account.objections.find((o) => o.id === rawResolvesId)
    : undefined;

  const rawStatus = optStr('suggestedObjectionStatus');
  const suggestedObjectionStatus: ObjectionStatus | undefined =
    validObj &&
    (rawStatus === 'open' || rawStatus === 'mitigated' || rawStatus === 'closed')
      ? rawStatus
      : undefined;

  const detectedSpeakers: Array<{ name: string; role?: string }> = [];
  if (Array.isArray(obj.detectedSpeakers)) {
    for (const sp of obj.detectedSpeakers) {
      if (sp && typeof sp === 'object' && !Array.isArray(sp)) {
        const rec = sp as Record<string, unknown>;
        if (typeof rec.name === 'string' && rec.name.trim().length > 0) {
          detectedSpeakers.push({
            name: rec.name.trim(),
            role:
              typeof rec.role === 'string' && rec.role.trim().length > 0
                ? rec.role.trim()
                : undefined,
          });
        }
      }
    }
  }

  return {
    title,
    stakeholderName,
    stakeholderRole,
    summary,
    pricingDiscussed: optStr('pricingDiscussed'),
    objectionRaised: optStr('objectionRaised'),
    objectionCategory,
    tacticUsed: optStr('tacticUsed'),
    outcome,
    nextStep: optStr('nextStep') ?? 'Follow up with stakeholder summary',
    resolvesObjectionId: validObj?.id,
    suggestedObjectionStatus,
    detectedSpeakers,
  };
}

export async function extractCallFromRawText({
  account,
  rawText,
}: {
  account: DealAccount;
  rawText: string;
}): Promise<ExtractCallResult> {
  const warnings: string[] = [];
  const trimmed = rawText.trim();

  if (trimmed.length === 0 || trimmed.length > 35000) {
    throw new Error('rawText must be between 1 and 35,000 characters.');
  }

  if (!isGroqConfigured()) {
    warnings.push(
      'GROQ_API_KEY is not configured; used local heuristic transcript extractor. Review fields carefully before saving.'
    );
    recordGroqTelemetry('fallback');
    return {
      draft: buildHeuristicDraft(account, trimmed),
      extractionMode: 'fallback',
      modelUsed: 'deterministic-local-extractor',
      warnings,
    };
  }

  const stakeholderContext =
    account.stakeholders.length > 0
      ? account.stakeholders
          .map((s) => `- ${s.name} (${s.role})`)
          .join('\n')
      : 'None logged yet.';

  const objectionContext =
    account.objections.length > 0
      ? account.objections
          .map(
            (o) =>
              `- id="${o.id}" | status=${o.status} | category=${o.category} | title="${o.title}"`
          )
          .join('\n')
      : 'None logged yet.';

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [
    {
      role: 'system',
      content: [
        'You extract structured B2B sales call notes from raw transcripts or meeting notes.',
        'Return ONLY a valid JSON object (no markdown commentary) with keys:',
        'title (non-empty string), stakeholderName (buyer stakeholder, non-empty), stakeholderRole (non-empty, use "Executive Buyer" if unspecified), summary (non-empty), pricingDiscussed, objectionRaised, objectionCategory (one of security_compliance, pricing_budget, integration, procurement_legal, timeline, or empty string), tacticUsed, outcome (non-empty), nextStep, resolvesObjectionId (must exactly match an existing objection id below if this call mitigates/closes it, else empty string), suggestedObjectionStatus (open | mitigated | closed if resolvesObjectionId is set, else empty string), detectedSpeakers (array of {name, role}).',
        'Never invent facts not grounded in the raw notes.',
      ].join(' '),
    },
    {
      role: 'user',
      content: [
        `Account: ${account.name} (${account.industry}, ${account.dealValueArr})`,
        'Known Stakeholders:',
        stakeholderContext,
        'Existing Tracked Objections:',
        objectionContext,
        '',
        'Raw Call Notes / Transcript:',
        trimmed,
      ].join('\n'),
    },
  ];

  const apiKey = getGroqApiKey();
  const candidates = [GROQ_PRIMARY_MODEL, GROQ_FALLBACK_MODEL];

  for (const model of candidates) {
    const res = await callGroqModel(apiKey, model, messages, {
      temperature: 0.15,
      maxTokens: 4096,
      timeoutMs: 30000,
    });
    if (!res.ok) {
      warnings.push(res.reason);
      continue;
    }

    try {
      const jsonText = stripJsonCodeFences(res.text);
      const parsed = JSON.parse(jsonText) as unknown;
      const draft = validateExtractedDraft(parsed, account);
      if (draft) {
        recordGroqTelemetry('live');
        return {
          draft,
          extractionMode: 'live',
          modelUsed: model,
          warnings,
        };
      }
      warnings.push(`Groq model ${model} returned JSON missing required call fields.`);
    } catch {
      warnings.push(`Groq model ${model} returned unparseable JSON for extraction.`);
    }
  }

  warnings.push(
    'Fell back to local heuristic transcript extractor; review all fields before saving.'
  );
  recordGroqTelemetry('fallback', warnings[warnings.length - 1]);
  return {
    draft: buildHeuristicDraft(account, trimmed),
    extractionMode: 'fallback',
    modelUsed: 'deterministic-local-extractor',
    warnings,
  };
}
