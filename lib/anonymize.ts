import type { DealAccount } from '@/types/deal';

export interface AnonymizationResult {
  redactedText: string;
  redactionsApplied: number;
  redactionCategories: string[];
}

const IGNORED_TITLES = new Set([
  'dr',
  'mr',
  'ms',
  'mrs',
  'prof',
  'jr',
  'sr',
  'phd',
  'md',
]);

// Common words that can overlap with first/last names; only scrub these when
// matched as a full name ("Mark Chen") or speaker prefix ("Mark:" / "Mark (CFO):")
const COMMON_WORD_GUARD = new Set([
  'mark',
  'will',
  'grant',
  'may',
  'march',
  'april',
  'june',
  'bill',
  'bob',
  'pat',
  'art',
  'rob',
  'sue',
  'ray',
  'lee',
  'max',
  'grace',
  'hope',
  'faith',
  'joy',
  'lane',
  'park',
  'reed',
  'stone',
  'ward',
  'west',
  'north',
  'south',
  'east',
  'king',
  'young',
  'long',
  'short',
  'brown',
  'white',
  'black',
  'green',
  'gray',
  'grey',
  'hall',
  'hill',
  'wood',
  'ford',
  'cole',
  'price',
  'chase',
  'dean',
  'page',
  'cross',
  'bond',
  'cook',
  'baker',
  'fisher',
  'mason',
  'miller',
  'taylor',
  'walker',
  'wright',
  'clark',
  'lewis',
  'scott',
  'adams',
  'allen',
  'day',
  'new',
  'good',
  'best',
  'first',
  'last',
  'case',
  'lead',
  'deal',
  'call',
  'note',
  'plan',
  'team',
  'work',
  'time',
  'line',
  'form',
  'high',
  'fast',
  'open',
  'real',
  'true',
  'free',
  'full',
  'hard',
  'deep',
  'well',
  'just',
  'back',
  'even',
  'still',
  'most',
  'some',
  'such',
  'more',
  'very',
  'much',
  'many',
  'only',
  'also',
  'then',
  'than',
  'when',
  'what',
  'that',
  'this',
  'with',
  'from',
  'they',
  'them',
  'have',
  'were',
  'been',
  'said',
  'each',
  'made',
  'over',
  'into',
  'your',
  'down',
  'take',
  'give',
  'make',
  'know',
  'need',
  'want',
  'used',
  'user',
  'role',
  'risk',
  'cost',
  'rate',
  'term',
  'data',
  'code',
  'test',
  'sign',
  'move',
  'step',
  'next',
  'week',
  'year',
  'days',
]);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildBoundaryRegex(term: string, caseSensitive = false): RegExp {
  const escaped = escapeRegExp(term);
  const startsWord = /^[a-z0-9]/i.test(term);
  const endsWord = /[a-z0-9]$/i.test(term);
  return new RegExp(
    `${startsWord ? '\\b' : ''}${escaped}${endsWord ? '\\b' : ''}`,
    caseSensitive ? 'g' : 'gi'
  );
}

function getCompanyCoreVariants(name: string): {
  fullAndMultiWord: string[];
  singleCoreWord?: string;
} {
  let current = name.trim();
  const variants: string[] = [];
  if (current.length >= 2) {
    variants.push(current);
  }
  const suffixRegex =
    /(?:,\s*|\s+)(?:inc|llc|corp|corporation|ltd|limited|technologies|systems|cloud|co|lp|llp|plc|gmbh)\.?\s*$/i;

  for (let i = 0; i < 3; i += 1) {
    const stripped = current.replace(suffixRegex, '').trim();
    if (stripped === current || stripped.length < 2) {
      break;
    }
    current = stripped;
    if (current.length >= 3) {
      variants.push(current);
    }
  }

  const fullAndMultiWord: string[] = [];
  let singleCoreWord: string | undefined;
  for (const v of variants) {
    if (!v.includes(' ') && COMMON_WORD_GUARD.has(v.toLowerCase())) {
      singleCoreWord = v;
    } else {
      fullAndMultiWord.push(v);
    }
  }

  return { fullAndMultiWord, singleCoreWord };
}

function stripLeadingTitle(name: string): string {
  return name
    .trim()
    .replace(/^(?:dr|mr|ms|mrs|prof)\.?\s+/i, '')
    .trim();
}

function replaceWithCount(
  text: string,
  regex: RegExp,
  replacement: string
): { next: string; count: number } {
  let count = 0;
  const next = text.replace(regex, () => {
    count += 1;
    return replacement;
  });
  return { next, count };
}

export function extractSpeakersFromText(
  text: string
): Array<{ name: string; role?: string }> {
  const found = new Map<string, { name: string; role?: string }>();
  const ignoredLabels = new Set([
    'summary',
    'outcome',
    'tactic',
    'tactic used',
    'objection',
    'objection raised',
    'pricing',
    'pricing discussed',
    'next step',
    'stakeholder',
    'date',
    'title',
    'note',
    'action',
    'agenda',
    'attendees',
  ]);

  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(
      /^\s*(?:[-*]\s+)?(?:\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s*(?:[-–—]\s*)?)?([A-Z][a-zA-Z'.-]+(?:\s+[A-Z][a-zA-Z'.-]+){0,3})(?:\s*\(([^)]+)\))?\s*:/
    );
    if (!match?.[1]) continue;
    const candidateName = match[1].trim();
    const lower = candidateName.toLowerCase();
    if (ignoredLabels.has(lower)) continue;
    if (candidateName.length < 2) continue;

    const role = match[2]?.trim() || undefined;
    if (!found.has(lower)) {
      found.set(lower, { name: candidateName, role });
    }
  }

  return Array.from(found.values());
}

export function anonymizeForPlaybook(
  text: string,
  account: Pick<DealAccount, 'id' | 'name' | 'industry' | 'stakeholders'>,
  stakeholderName: string,
  stakeholderRole: string,
  extraSpeakers: Array<{ name: string; role?: string }> = []
): AnonymizationResult {
  let sanitized = text;
  let redactionsApplied = 0;
  const categories = new Set<string>();

  const applyCategory = (
    regex: RegExp,
    replacement: string,
    category: string
  ) => {
    const res = replaceWithCount(sanitized, regex, replacement);
    if (res.count > 0) {
      sanitized = res.next;
      redactionsApplied += res.count;
      categories.add(category);
    }
  };

  // 1. Emails, URLs, domains, and phone numbers first
  applyCategory(
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    '[email]',
    'email'
  );
  applyCategory(/\bhttps?:\/\/[^\s)>,;]+/gi, '[url]', 'domain');
  applyCategory(
    /\b(?:[a-z0-9-]+\.)+(?:com|io|ai|co|org|net|dev|app|cloud|us|uk|tech|biz|ca|de|fr|au|in|sg|eu|edu|gov|info|me|tv|xyz|finance|health|security)\b/gi,
    '[domain]',
    'domain'
  );
  applyCategory(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
    '[phone]',
    'phone'
  );

  // 2. Company names, core stems (corporate suffixes stripped), and account ID
  const companyLabel = `${account.industry} prospect`;
  const companyTerms = new Set<string>();
  const { fullAndMultiWord, singleCoreWord } = getCompanyCoreVariants(account.name);
  for (const variant of fullAndMultiWord) {
    companyTerms.add(variant);
  }
  if (account.id.trim().length >= 2) {
    companyTerms.add(account.id.trim());
  }

  const sortedCompanyTerms = Array.from(companyTerms).sort(
    (a, b) => b.length - a.length
  );
  for (const term of sortedCompanyTerms) {
    applyCategory(buildBoundaryRegex(term), companyLabel, 'company');
  }
  if (singleCoreWord && singleCoreWord.length >= 3) {
    // Guard common English words (e.g. "Grant", "Will", "Data") with case-sensitive matching
    applyCategory(buildBoundaryRegex(singleCoreWord, true), companyLabel, 'company');
  }

  // 3. Stakeholder & transcript speaker names
  const detectedInText = extractSpeakersFromText(text);
  const rawTargets: Array<{ name: string; role: string }> = [
    {
      name: stakeholderName.trim(),
      role: stakeholderRole.trim() || 'Stakeholder',
    },
    ...account.stakeholders.map((s) => ({
      name: s.name.trim(),
      role: s.role.trim() || 'Stakeholder',
    })),
    ...extraSpeakers.map((s) => ({
      name: s.name.trim(),
      role: s.role?.trim() || 'Stakeholder',
    })),
    ...detectedInText.map((s) => ({
      name: s.name.trim(),
      role: s.role?.trim() || 'Stakeholder',
    })),
  ].filter((t) => t.name.length > 0);

  // Build full-name variants (including title-stripped and title + surname)
  const fullVariants: Array<{ patternText: string; role: string }> = [];
  const seenFull = new Set<string>();

  for (const target of rawTargets) {
    const cleanFull = target.name;
    if (!seenFull.has(cleanFull.toLowerCase())) {
      seenFull.add(cleanFull.toLowerCase());
      fullVariants.push({ patternText: cleanFull, role: target.role });
    }
    const withoutTitle = stripLeadingTitle(cleanFull);
    if (
      withoutTitle.length >= 2 &&
      !seenFull.has(withoutTitle.toLowerCase())
    ) {
      seenFull.add(withoutTitle.toLowerCase());
      fullVariants.push({ patternText: withoutTitle, role: target.role });
    }
  }

  fullVariants.sort((a, b) => b.patternText.length - a.patternText.length);
  for (const variant of fullVariants) {
    applyCategory(
      buildBoundaryRegex(variant.patternText),
      variant.role,
      'stakeholder'
    );
  }

  // Build individual name tokens (>= 3 chars, excluding titles)
  const tokenMap = new Map<string, string>();
  for (const target of rawTargets) {
    const parts = stripLeadingTitle(target.name)
      .split(/\s+/)
      .map((part) => part.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, ''))
      .filter(
        (part) =>
          part.length >= 3 && !IGNORED_TITLES.has(part.toLowerCase())
      );

    for (const part of parts) {
      const key = part.toLowerCase();
      if (!tokenMap.has(key)) {
        tokenMap.set(key, target.role);
      }
    }
  }

  for (const [token, role] of tokenMap.entries()) {
    // Always allow speaker-prefix forms (e.g. "Mark:" or "Mark (CFO):")
    applyCategory(
      new RegExp(
        `\\b${escapeRegExp(token)}(?=\\s*(?:\\([^)]+\\))?\\s*:)`,
        'gi'
      ),
      role,
      'stakeholder'
    );

    if (!COMMON_WORD_GUARD.has(token)) {
      applyCategory(buildBoundaryRegex(token), role, 'stakeholder');
    }
  }

  return {
    redactedText: sanitized.trim(),
    redactionsApplied,
    redactionCategories: Array.from(categories),
  };
}
