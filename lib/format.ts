import { SEEDED_ACCOUNT_IDS, type CallNote, type DealAccount, type DealObjection, type ObjectionTransition } from '@/types/deal';

export const ACCOUNT_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,48}$/;

export const VALID_OBJECTION_CATEGORIES: ReadonlySet<DealObjection['category']> =
  new Set([
    'security_compliance',
    'pricing_budget',
    'integration',
    'procurement_legal',
    'timeline',
  ]);

export const CATEGORY_LABELS: Record<DealObjection['category'], string> = {
  security_compliance: 'Security & Compliance',
  pricing_budget: 'Pricing & Budget',
  integration: 'Integration',
  procurement_legal: 'Procurement & Legal',
  timeline: 'Timeline',
};

export function isValidAccountSlug(id: string): boolean {
  return ACCOUNT_SLUG_REGEX.test(id);
}

export function slugifyAccountId(
  name: string,
  existingIds: Iterable<string>
): string {
  const taken = new Set<string>([
    ...SEEDED_ACCOUNT_IDS,
    ...Array.from(existingIds, (id) => id.toLowerCase()),
  ]);

  let base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!base) {
    base = 'deal';
  }
  if (base.length < 2) {
    base = `${base}-deal`;
  }
  if (base.length > 42) {
    base = base.slice(0, 42).replace(/-+$/g, '') || 'deal';
  }

  if (!taken.has(base) && isValidAccountSlug(base)) {
    return base;
  }

  let counter = 2;
  while (counter < 10000) {
    const suffix = `-${counter}`;
    const trimmedBase = base.slice(0, 49 - suffix.length).replace(/-+$/g, '') || 'deal';
    const candidate = `${trimmedBase}${suffix}`;
    if (!taken.has(candidate) && isValidAccountSlug(candidate)) {
      return candidate;
    }
    counter += 1;
  }

  return `deal-${Date.now().toString(36).slice(-8)}`;
}

export function toIsoTimestamp(dateStr?: string): string {
  if (dateStr) {
    const parsed = Date.parse(dateStr);
    if (Number.isFinite(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date().toISOString();
}

export function formatCallContent(account: DealAccount, call: CallNote): string {
  const lines = [
    `[Call #${call.callNumber}] ${account.name} (${account.industry}, ${account.dealValueArr}, target close ${account.targetCloseQuarter})`,
    `Date: ${call.date} | Title: ${call.title}`,
    `Stakeholder: ${call.stakeholderName} (${call.stakeholderRole})`,
    `Summary: ${call.summary}`,
  ];

  if (call.pricingDiscussed) {
    lines.push(`Pricing Discussed: ${call.pricingDiscussed}`);
  }
  if (call.objectionRaised) {
    lines.push(
      `Objection Raised (${call.objectionCategory ?? 'general'}): ${call.objectionRaised}`
    );
  }
  if (call.tacticUsed) {
    lines.push(`Tactic Used: ${call.tacticUsed}`);
  }
  lines.push(`Outcome: ${call.outcome}`);
  lines.push(`Next Step: ${call.nextStep}`);

  return lines.join('\n');
}

export function formatObjectionStatusContent(
  account: DealAccount,
  objection: DealObjection,
  transition: ObjectionTransition
): string {
  const lines = [
    `[OBJECTION_STATUS] ${account.name} (${account.industry})`,
    `Objection ID: ${objection.id} | Title: ${objection.title} | Category: ${objection.category}`,
    `Status Transition: ${transition.fromStatus} -> ${transition.toStatus}${
      transition.callNumber !== undefined ? ` (Call #${transition.callNumber})` : ''
    }`,
  ];

  if (transition.tacticUsed) {
    lines.push(`Resolution Tactic: ${transition.tacticUsed}`);
  } else if (objection.resolutionTactic) {
    lines.push(`Resolution Tactic: ${objection.resolutionTactic}`);
  }

  lines.push(`Updated At: ${transition.updatedAt}`);
  return lines.join('\n');
}

export async function parsePlainJsonObject(
  request: Request
): Promise<
  { ok: true; data: Record<string, unknown> } | { ok: false; error: string }
> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false, error: 'Invalid JSON body.' };
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  return { ok: true, data: body as Record<string, unknown> };
}
