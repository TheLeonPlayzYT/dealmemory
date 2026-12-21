import type { CrossDealPattern, DealAccount } from '@/types/deal';

const SEED_CREATED_AT = '2026-08-01T00:00:00.000Z';
const SEED_UPDATED_AT = '2026-10-03T00:00:00.000Z';

const RAW_SEED_ACCOUNTS: Array<
  Omit<DealAccount, 'origin' | 'archived' | 'createdAt' | 'updatedAt'>
> = [
  {
    id: 'finledger',
    name: 'FinLedger',
    industry: 'Fintech (Series B)',
    stage: 'Security Cleared / Legal Redlines',
    dealValueArr: '$180k ARR',
    targetCloseQuarter: 'Q3 2026',
    summary:
      'Series B B2B treasury & ledger automation platform evaluating DealMemory Enterprise API + SAML SSO across 45 finance ops and risk analysts.',
    stakeholders: [
      {
        id: 'fin-maya',
        name: 'Maya Lin',
        role: 'CFO',
        stance: 'skeptic',
        priorities: [
          'Hard 12-month TCO payback',
          'Zero unbudgeted Q3 cash outlay',
          'Audit-ready SOC2 vendor posture',
        ],
        communicationPreference:
          'Concise 4-bullet executive summary with ROI numbers first; no product fluff.',
      },
      {
        id: 'fin-devon',
        name: 'Devon Brooks',
        role: 'VP Engineering',
        stance: 'champion',
        priorities: [
          'Low-friction SAML 2.0 SSO & SCIM provisioning',
          'Idempotent webhook ingestion under 150ms',
          'Minimal sprint disruption for platform team',
        ],
        communicationPreference:
          'Direct technical specs, sequence diagrams, and concrete SDK examples.',
      },
      {
        id: 'fin-tariq',
        name: 'Tariq Hassan',
        role: 'CISO',
        stance: 'blocker',
        priorities: [
          'SOC2 Type II report coverage & bridge letter',
          'Customer-managed encryption / data isolation',
          'Clear subprocessor & penetration test attestations',
        ],
        communicationPreference:
          'Artifact-first security documentation; dislikes vague compliance assurances.',
      },
    ],
    objections: [
      {
        id: 'fin-obj-1',
        category: 'pricing_budget',
        title: 'Q3 budget freeze & 12-month ROI payback scrutiny',
        detail:
          'Maya Lin flagged a board-mandated Q3 opex freeze and requires proof that licensing pays back inside 12 months before approving $180k ARR.',
        raisedBy: 'Maya Lin (CFO)',
        raisedInCallNumber: 3,
        status: 'mitigated',
        mitigatedInCallNumber: 3,
        resolutionTactic:
          'Presented 12-month TCO payback model ($245k/yr manual reconciliation savings) and proposed 2-phase ramp rolling Q3 pilot credits into annual commitment.',
      },
      {
        id: 'fin-obj-2',
        category: 'security_compliance',
        title: 'SOC2 Type II audit window & InfoSec questionnaire backlog',
        detail:
          'Tariq Hassan blocked technical sign-off because our annual SOC2 Type II renewal audit closes next month and InfoSec has a 20-day review queue.',
        raisedBy: 'Tariq Hassan (CISO)',
        raisedInCallNumber: 4,
        status: 'closed',
        resolutionTactic:
          'Sent 2-page security & architecture brief alongside signed bridge letter and latest pen-test summary upfront, closing InfoSec review in 5 days instead of 20.',
        closedInCallNumber: 5,
      },
      {
        id: 'fin-obj-3',
        category: 'procurement_legal',
        title: 'MSA mutual liability cap & IP indemnity redlines',
        detail:
          'FinLedger outside counsel requested 3x ARR super-cap for data breach indemnity and 45-day net payment terms.',
        raisedBy: 'Maya Lin (CFO)',
        raisedInCallNumber: 6,
        status: 'open',
      },
    ],
    calls: [
      {
        id: 'fin-call-1',
        accountId: 'finledger',
        callNumber: 1,
        date: '2026-08-12',
        title: 'API Discovery & Ledger Reconciliation Scope',
        stakeholderName: 'Devon Brooks',
        stakeholderRole: 'VP Engineering',
        summary:
          'Mapped FinLedger multi-bank reconciliation bottlenecks. Engineering spends ~140 hours/month triaging exceptions across Stripe, SVB, and Mercury feeds.',
        pricingDiscussed: 'Initial platform tier range $150k-$190k ARR for 45 seats + API volume.',
        outcome:
          'Strong technical fit confirmed; Devon agreed to sponsor sandbox evaluation.',
        nextStep: 'Schedule SSO/SAML architecture deep dive with platform security.',
      },
      {
        id: 'fin-call-2',
        accountId: 'finledger',
        callNumber: 2,
        date: '2026-08-21',
        title: 'SAML SSO, SCIM & Sandbox Architecture Review',
        stakeholderName: 'Devon Brooks',
        stakeholderRole: 'VP Engineering',
        summary:
          'Validated Okta SAML 2.0, SCIM role mapping, and webhook retry guarantees. Devon confirmed zero blocker on engineering integration (<3 dev days).',
        objectionRaised: 'Required strict tenant isolation and SAML enforcement before production pilot.',
        objectionCategory: 'integration',
        tacticUsed: 'Walked through single-tenant key isolation diagram and live Okta test tenant.',
        outcome: 'Engineering signed off on architecture; Devon invited CFO Maya Lin to commercial review.',
        nextStep: 'Present commercial proposal and ROI model to Maya Lin.',
      },
      {
        id: 'fin-call-3',
        accountId: 'finledger',
        callNumber: 3,
        date: '2026-09-02',
        title: 'CFO Commercial & Q3 Budget Freeze Review',
        stakeholderName: 'Maya Lin',
        stakeholderRole: 'CFO',
        summary:
          'Maya Lin pushed back on full upfront $180k ARR commitment due to Q3 discretionary spend freeze and demanded hard 12-month ROI payback proof.',
        pricingDiscussed: '$180k ARR proposed; CFO asked for deferred billing or pilot credit rollover.',
        objectionRaised: 'Q3 budget freeze blocks $180k upfront PO without sub-12-month payback proof.',
        objectionCategory: 'pricing_budget',
        tacticUsed:
          'Shared TCO calculator showing $245k annual analyst-hour savings and introduced 2-phase ramp with pilot credits applied 100% to Year 1.',
        outcome: 'Maya conditionally unblocked commercial track pending CISO security sign-off.',
        nextStep: 'Run security review with CISO Tariq Hassan.',
      },
      {
        id: 'fin-call-4',
        accountId: 'finledger',
        callNumber: 4,
        date: '2026-09-10',
        title: 'InfoSec Intake & SOC2 Type II Timing Objection',
        stakeholderName: 'Tariq Hassan',
        stakeholderRole: 'CISO',
        summary:
          'Tariq halted vendor onboarding because our latest SOC2 Type II observation period closes in 3 weeks and standard InfoSec queue takes 20 business days.',
        objectionRaised: 'SOC2 Type II renewal timing gap + 20-day InfoSec questionnaire backlog.',
        objectionCategory: 'security_compliance',
        tacticUsed: 'Committed to delivering concise architecture brief + auditor bridge letter within 24 hours.',
        outcome: 'Deal placed on InfoSec hold until bridge documentation is reviewed.',
        nextStep: 'Deliver 2-page security & architecture brief + SOC2 bridge letter.',
      },
      {
        id: 'fin-call-5',
        accountId: 'finledger',
        callNumber: 5,
        date: '2026-09-15',
        title: 'Security Brief Walkthrough & InfoSec Clearance',
        stakeholderName: 'Tariq Hassan',
        stakeholderRole: 'CISO',
        summary:
          'Reviewed the 2-page security & architecture brief, SOC2 bridge letter, and annual pen-test attestation with Tariq and Devon. Answered data-residency questions live.',
        tacticUsed:
          'Delivered 2-page security & architecture brief + bridge letter upfront instead of waiting on 300-row spreadsheet.',
        outcome:
          'CISO closed the SOC2 security objection in 5 days (vs. typical 20-day cycle) and cleared production pilot.',
        nextStep: 'Send MSA redline package to FinLedger legal and CFO.',
      },
      {
        id: 'fin-call-6',
        accountId: 'finledger',
        callNumber: 6,
        date: '2026-09-24',
        title: 'MSA Indemnity Redlines & Final Commercial Alignment',
        stakeholderName: 'Maya Lin',
        stakeholderRole: 'CFO',
        summary:
          'Commercial terms ($180k ARR, 2-phase ramp) accepted in principle, but legal requested a 3x ARR data-breach super-cap and Net-45 payment terms.',
        pricingDiscussed: '$180k ARR locked; 2-phase ramp ($30k Q3 pilot credited to $180k annual contract).',
        objectionRaised: 'MSA 3x ARR super-cap indemnity and Net-45 payment terms open with legal.',
        objectionCategory: 'procurement_legal',
        tacticUsed: 'Offered 2x ARR enhanced cyber-liability cap tied to cyber insurance certificate.',
        outcome: 'Awaiting CFO + counsel sign-off on revised MSA indemnity schedule.',
        nextStep: 'Send concise executive follow-up summarizing security clearance, 2x cap counter, and Q3 close timeline.',
      },
    ],
  },
  {
    id: 'paypulse',
    name: 'PayPulse',
    industry: 'Enterprise Payments / Fintech',
    stage: 'Multi-Entity Commercial Negotiation',
    dealValueArr: '$260k ARR',
    targetCloseQuarter: 'Q4 2026',
    summary:
      'Cross-border enterprise payments processor standardizing exception workflows across US, UK, and SG acquiring entities.',
    stakeholders: [
      {
        id: 'pay-elena',
        name: 'Elena Rostova',
        role: 'Head of Procurement',
        stance: 'blocker',
        priorities: [
          'Consolidated multi-entity pricing floor',
          'Predictable SLA service credit & penalty caps',
          'Eliminating per-subsidiary setup surcharges',
        ],
        communicationPreference:
          'Structured commercial tables, clear unit economics, and zero surprise fees.',
      },
      {
        id: 'pay-marcus',
        name: 'Marcus Vance',
        role: 'VP Product',
        stance: 'champion',
        priorities: [
          'Unified merchant dispute telemetry across 3 regions',
          'Faster onboarding for enterprise PSP partners',
          'Q4 launch before holiday volume peak',
        ],
        communicationPreference:
          'Outcome-focused briefs tied to Q4 product roadmap milestones.',
      },
      {
        id: 'pay-priya',
        name: 'Priya Nair',
        role: 'Security Architect',
        stance: 'neutral',
        priorities: [
          'Zero PAN/PCI cardholder data touching vendor plane',
          'SOC2 Type II + ISO 27001 alignment',
          'Tokenized webhook payload verification',
        ],
        communicationPreference:
          'Data-flow diagrams showing exact PCI scope boundaries.',
      },
    ],
    objections: [
      {
        id: 'pay-obj-1',
        category: 'security_compliance',
        title: 'PCI-DSS scope boundary & SOC2 timing verification',
        detail:
          'Priya Nair needed proof that tokenized settlement events keep PayPulse Cardholder Data Environment (CDE) completely out of scope.',
        raisedBy: 'Priya Nair (Security Architect)',
        raisedInCallNumber: 3,
        status: 'closed',
        resolutionTactic:
          'Shared 2-page PCI boundary & security architecture brief with tokenization schema and SOC2 bridge letter.',
        closedInCallNumber: 4,
      },
      {
        id: 'pay-obj-2',
        category: 'pricing_budget',
        title: 'Multi-entity subsidiary pricing & 20% SLA penalty cap demand',
        detail:
          'Elena Rostova rejected separate $95k minimums per regional entity (US/UK/SG) and demanded uncapped SLA credits for peak-season downtime.',
        raisedBy: 'Elena Rostova (Head of Procurement)',
        raisedInCallNumber: 5,
        status: 'open',
        resolutionTactic:
          'Proposed single $260k committed multi-entity floor covering all 3 subsidiaries with quarterly true-up and 10% monthly SLA credit cap.',
      },
      {
        id: 'pay-obj-3',
        category: 'timeline',
        title: 'Pre-holiday production freeze deadline (Nov 15)',
        detail:
          'Marcus Vance warned that missing Nov 15 deployment pushes go-live into Q1 2027.',
        raisedBy: 'Marcus Vance (VP Product)',
        raisedInCallNumber: 2,
        status: 'mitigated',
        mitigatedInCallNumber: 2,
        resolutionTactic: 'Mapped parallel sandbox-to-prod cutover milestones starting Oct 10.',
      },
    ],
    calls: [
      {
        id: 'pay-call-1',
        accountId: 'paypulse',
        callNumber: 1,
        date: '2026-08-19',
        title: 'Enterprise Payments Discovery & Regional Pain Points',
        stakeholderName: 'Marcus Vance',
        stakeholderRole: 'VP Product',
        summary:
          'Discussed fragmented chargeback & settlement reconciliation across PayPulse US, UK, and Singapore entities. Ops teams lose 2 days/week reconciling cross-currency batches.',
        pricingDiscussed: 'Outlined enterprise multi-region band ($240k-$280k ARR).',
        outcome: 'Marcus prioritized Q4 launch ahead of November peak retail volume.',
        nextStep: 'Run sandbox settlement ingestion validation with Product & Eng.',
      },
      {
        id: 'pay-call-2',
        accountId: 'paypulse',
        callNumber: 2,
        date: '2026-08-27',
        title: 'Sandbox Reconciliation Validation & Q4 Freeze Timeline',
        stakeholderName: 'Marcus Vance',
        stakeholderRole: 'VP Product',
        summary:
          'Ingested 50k synthetic multi-currency settlement events cleanly in sandbox. Marcus flagged Nov 15 code freeze deadline.',
        objectionRaised: 'Strict Nov 15 holiday production freeze leaves narrow implementation window.',
        objectionCategory: 'timeline',
        tacticUsed: 'Provided 4-week milestone schedule with pre-built PSP connectors.',
        outcome: 'Product team approved functional capabilities; routed to Security Architect.',
        nextStep: 'Conduct PCI scope & security architecture review with Priya Nair.',
      },
      {
        id: 'pay-call-3',
        accountId: 'paypulse',
        callNumber: 3,
        date: '2026-09-05',
        title: 'PCI-DSS Boundary & SOC2 Architecture Review',
        stakeholderName: 'Priya Nair',
        stakeholderRole: 'Security Architect',
        summary:
          'Priya scrutinized whether dispute metadata triggers PCI-DSS CDE expansion and asked about SOC2 Type II audit coverage.',
        objectionRaised: 'Unclear PCI scope boundary for tokenized payloads + SOC2 audit timing.',
        objectionCategory: 'security_compliance',
        tacticUsed: 'Offered field-level tokenization schema and 2-page security brief.',
        outcome: 'Pending formal review of security brief by PayPulse InfoSec.',
        nextStep: 'Deliver 2-page security & architecture brief + PCI scope memo.',
      },
      {
        id: 'pay-call-4',
        accountId: 'paypulse',
        callNumber: 4,
        date: '2026-09-11',
        title: 'Security Sign-Off via Architecture Brief',
        stakeholderName: 'Priya Nair',
        stakeholderRole: 'Security Architect',
        summary:
          'Walked Priya through the 2-page security & architecture brief confirming zero PAN ingestion and HMAC-signed webhooks.',
        tacticUsed:
          'Used concise 2-page architecture brief + bridge letter to bypass 3-week vendor audit backlog.',
        outcome: 'Priya signed off on PCI-out-of-scope architecture and cleared procurement.',
        nextStep: 'Commercial & SLA negotiation with Elena Rostova (Procurement).',
      },
      {
        id: 'pay-call-5',
        accountId: 'paypulse',
        callNumber: 5,
        date: '2026-09-22',
        title: 'Procurement Pricing Floor & SLA Penalty Pushback',
        stakeholderName: 'Elena Rostova',
        stakeholderRole: 'Head of Procurement',
        summary:
          'Elena pushed back sharply on per-entity minimum fees across US/UK/SG and requested 20% SLA penalty credits plus single master order form.',
        pricingDiscussed: 'Rejected $95k x 3 entity model ($285k); demanded consolidated pricing.',
        objectionRaised:
          'Per-subsidiary minimums + aggressive 20% SLA penalty cap blocking procurement approval.',
        objectionCategory: 'pricing_budget',
        tacticUsed: 'Committed to returning with unified multi-entity bundle structure.',
        outcome: 'Procurement paused redlines pending revised multi-entity pricing schedule.',
        nextStep: 'Present single-floor multi-entity bundle with quarterly true-up.',
      },
      {
        id: 'pay-call-6',
        accountId: 'paypulse',
        callNumber: 6,
        date: '2026-10-01',
        title: 'Multi-Entity Bundle Counter-Proposal Review',
        stakeholderName: 'Elena Rostova',
        stakeholderRole: 'Head of Procurement',
        summary:
          'Proposed bundling US, UK, and SG entities under a single $260k ARR committed floor with quarterly volume true-up and tiered 10% SLA credit cap.',
        pricingDiscussed: '$260k ARR unified floor across 3 entities; preserved list unit rate.',
        objectionRaised: 'Elena still evaluating 10% vs 15% SLA credit cap before final PO release.',
        objectionCategory: 'pricing_budget',
        tacticUsed:
          'Bundled subsidiary entities under single committed floor with quarterly true-up instead of discounting unit rate.',
        outcome: 'Elena acknowledged structure solves subsidiary overhead; final SLA cap decision due this week.',
        nextStep: 'Send executive prep brief & follow-up closing SLA cap gap ahead of Nov 15 window.',
      },
    ],
  },
  {
    id: 'healthgrid',
    name: 'HealthGrid',
    industry: 'Healthcare SaaS (Series C)',
    stage: 'HIPAA BAA & Final Alignment',
    dealValueArr: '$210k ARR',
    targetCloseQuarter: 'Q4 2026',
    summary:
      'Series C care-coordination SaaS serving 90+ outpatient clinics seeking real-time HL7/FHIR workflow automation under strict HIPAA BAA guarantees.',
    stakeholders: [
      {
        id: 'hg-rachel',
        name: 'Dr. Rachel Kim',
        role: 'CMIO',
        stance: 'champion',
        priorities: [
          'Reducing clinician prior-auth turnaround by 50%',
          'Zero workflow friction inside EHR sidebar',
          'Auditability for clinical exception decisions',
        ],
        communicationPreference:
          'Clinical workflow impact first, supported by concrete latency and compliance guarantees.',
      },
      {
        id: 'hg-samir',
        name: 'Samir Patel',
        role: 'VP Engineering',
        stance: 'skeptic',
        priorities: [
          'Sub-50ms p95 HL7/FHIR webhook latency',
          'AWS PrivateLink VPC peering with zero public internet PHI hops',
          'Deterministic failover during EHR sync spikes',
        ],
        communicationPreference:
          'Benchmark telemetry, p95/p99 histograms, and Terraform PrivateLink templates.',
      },
      {
        id: 'hg-linda',
        name: 'Linda Cho',
        role: 'VP Compliance & Legal',
        stance: 'blocker',
        priorities: [
          'Signed HIPAA BAA with clear breach-notification SLA',
          '30-day advance subprocessor change notice',
          'Zero AI model training on customer PHI',
        ],
        communicationPreference:
          'Redline-ready legal addenda and explicit contractual commitments.',
      },
    ],
    objections: [
      {
        id: 'hg-obj-1',
        category: 'integration',
        title: 'HL7/FHIR ingestion latency & public-internet PHI boundary',
        detail:
          'Samir Patel refused to approve production connectivity unless p95 latency stays under 50ms over private AWS PrivateLink peering.',
        raisedBy: 'Samir Patel (VP Engineering)',
        raisedInCallNumber: 2,
        status: 'closed',
        resolutionTactic:
          'Executed 48-hour synthetic FHIR load benchmark over AWS PrivateLink achieving 31ms p95 (<35ms threshold).',
        closedInCallNumber: 3,
      },
      {
        id: 'hg-obj-2',
        category: 'procurement_legal',
        title: 'HIPAA BAA indemnification & 30-day subprocessor disclosure',
        detail:
          'Linda Cho held BAA execution over subprocessor notification windows and explicit zero-PHI-training language.',
        raisedBy: 'Linda Cho (VP Compliance & Legal)',
        raisedInCallNumber: 4,
        status: 'mitigated',
        mitigatedInCallNumber: 5,
        resolutionTactic:
          'Delivered pre-redlined HIPAA BAA addendum with 30-day subprocessor notice and zero-training covenant.',
      },
      {
        id: 'hg-obj-3',
        category: 'pricing_budget',
        title: 'Clinic seat tiering for seasonal outpatient volume',
        detail:
          'CFO/CMIO asked for elastic burst allowance for 15% Q4 flu-season clinic volume without triggering overage penalties.',
        raisedBy: 'Dr. Rachel Kim (CMIO)',
        raisedInCallNumber: 6,
        status: 'open',
      },
    ],
    calls: [
      {
        id: 'hg-call-1',
        accountId: 'healthgrid',
        callNumber: 1,
        date: '2026-08-25',
        title: 'Clinical Workflow Discovery & Prior-Auth Bottlenecks',
        stakeholderName: 'Dr. Rachel Kim',
        stakeholderRole: 'CMIO',
        summary:
          'Evaluated clinical prior-authorization exception queues across 90 outpatient clinics. Clinicians lose 45 mins/day re-verifying payer rules.',
        pricingDiscussed: 'Discussed $210k ARR enterprise clinical operations package.',
        outcome: 'Dr. Kim championed evaluation and introduced VP Engineering Samir Patel.',
        nextStep: 'Run technical HL7/FHIR architecture & VPC peering review.',
      },
      {
        id: 'hg-call-2',
        accountId: 'healthgrid',
        callNumber: 2,
        date: '2026-09-03',
        title: 'HL7/FHIR Latency & AWS PrivateLink Objection',
        stakeholderName: 'Samir Patel',
        stakeholderRole: 'VP Engineering',
        summary:
          'Samir rejected standard public HTTPS webhooks due to PHI exposure rules and expressed skepticism that FHIR enrichment can sustain <50ms p95.',
        objectionRaised: 'Required AWS PrivateLink VPC peering + proven <50ms p95 FHIR latency.',
        objectionCategory: 'integration',
        tacticUsed: 'Proposed 48-hour synthetic FHIR load benchmark inside isolated AWS PrivateLink VPC.',
        outcome: 'Technical gate opened; benchmark scheduled prior to legal/procurement.',
        nextStep: 'Execute 48-hour PrivateLink synthetic load test.',
      },
      {
        id: 'hg-call-3',
        accountId: 'healthgrid',
        callNumber: 3,
        date: '2026-09-09',
        title: 'PrivateLink Load Benchmark Results (<35ms p95)',
        stakeholderName: 'Samir Patel',
        stakeholderRole: 'VP Engineering',
        summary:
          'Presented 48-hour synthetic FHIR load test telemetry: 31ms p95 latency at 2,500 req/min over AWS PrivateLink with zero dropped events.',
        tacticUsed: 'Delivered verifiable p95/p99 benchmark telemetry and Terraform VPC peering module.',
        outcome: 'Samir closed the technical integration objection and endorsed HealthGrid rollout.',
        nextStep: 'Initiate HIPAA BAA & compliance review with Linda Cho.',
      },
      {
        id: 'hg-call-4',
        accountId: 'healthgrid',
        callNumber: 4,
        date: '2026-09-17',
        title: 'HIPAA BAA Indemnification & Subprocessor Objection',
        stakeholderName: 'Linda Cho',
        stakeholderRole: 'VP Compliance & Legal',
        summary:
          'Linda paused compliance sign-off requesting explicit subprocessor 30-day advance notice, breach reporting within 24 hours, and zero-PHI-training clauses.',
        objectionRaised: 'HIPAA BAA subprocessor notice & indemnification gaps blocking legal approval.',
        objectionCategory: 'procurement_legal',
        tacticUsed: 'Offered pre-redlined healthcare BAA addendum used in prior clinical deployments.',
        outcome: 'Legal review opened with targeted addendum rather than custom 25-page rewrite.',
        nextStep: 'Send pre-redlined HIPAA BAA addendum + subprocessor registry.',
      },
      {
        id: 'hg-call-5',
        accountId: 'healthgrid',
        callNumber: 5,
        date: '2026-09-25',
        title: 'Pre-Redlined HIPAA BAA Walkthrough',
        stakeholderName: 'Linda Cho',
        stakeholderRole: 'VP Compliance & Legal',
        summary:
          'Walked Linda through the pre-redlined BAA addendum incorporating 30-day subprocessor notice, 24-hour incident notification, and strict zero-training covenant.',
        tacticUsed:
          'Delivered pre-redlined BAA addendum + 30-day subprocessor notice commitment upfront.',
        outcome: 'Linda verbally accepted core BAA terms, trimming ~11 days off typical healthcare legal review.',
        nextStep: 'Finalize clinic burst pricing and BAA signature.',
      },
      {
        id: 'hg-call-6',
        accountId: 'healthgrid',
        callNumber: 6,
        date: '2026-10-03',
        title: 'Final BAA Sign-Off & Seasonal Burst Alignment',
        stakeholderName: 'Dr. Rachel Kim',
        stakeholderRole: 'CMIO',
        summary:
          'Confirmed clinical rollout plan for Q4. Dr. Kim asked for a 15% seasonal outpatient burst buffer at $210k ARR alongside final BAA execution.',
        pricingDiscussed: '$210k ARR base with requested 15% seasonal burst tolerance.',
        objectionRaised: '15% seasonal clinic burst allowance requested before final order signature.',
        objectionCategory: 'pricing_budget',
        tacticUsed: 'Drafting 15% quarterly burst buffer paired with annual true-up.',
        outcome: 'Final signature package in progress with CMIO and Legal aligned.',
        nextStep: 'Send closing call brief / follow-up email locking burst buffer and BAA signature.',
      },
    ],
  },
];

const RAW_SEED_PATTERNS: CrossDealPattern[] = [
  {
    id: 'pattern-fintech-soc2-brief',
    industry: 'Fintech',
    persona: 'CFO & CISO',
    objection: 'SOC2 Type II audit timing & enterprise security delay',
    tactic:
      'Send 2-page security & architecture brief + auditor bridge letter upfront before formal InfoSec review',
    outcome: 'Closed security objection 75% faster (5 days vs 20 days across 4 Fintech deals)',
    confidenceLabel: 'High Confidence (4/4 deals)',
    sourceDealCount: 4,
  },
  {
    id: 'pattern-fintech-budget-ramp',
    industry: 'Fintech',
    persona: 'CFO',
    objection: 'Q3/Q4 budget freeze & 12-month ROI payback scrutiny',
    tactic:
      'Propose 2-phase ramp (pilot credits rolled 100% into annual commitment) + 12-month TCO payback sheet',
    outcome: 'Unlocked CFO approval in 80% of stalled mid-cycle Fintech deals',
    confidenceLabel: 'High Confidence (5 deals)',
    sourceDealCount: 5,
  },
  {
    id: 'pattern-payments-multientity',
    industry: 'Enterprise Payments',
    persona: 'Head of Procurement',
    objection: 'Multi-entity subsidiary pricing floors & aggressive SLA penalty caps',
    tactic:
      'Bundle subsidiary entities under single committed annual floor with quarterly true-up instead of discounting unit rate',
    outcome: 'Increased enterprise close rate by 2.1x without discounting unit rate',
    confidenceLabel: 'Proven Play (3 deals)',
    sourceDealCount: 3,
  },
  {
    id: 'pattern-healthcare-baa-addendum',
    industry: 'Healthcare SaaS',
    persona: 'VP Compliance & Legal',
    objection: 'HIPAA BAA subprocessor notice & indemnification delay',
    tactic:
      'Deliver pre-redlined BAA addendum + 30-day subprocessor notice commitment with initial security packet',
    outcome: 'Cut healthcare legal cycle by 11 days on average',
    confidenceLabel: 'High Confidence (4 deals)',
    sourceDealCount: 4,
  },
  {
    id: 'pattern-healthcare-fhir-privatelink',
    industry: 'Healthcare SaaS',
    persona: 'VP Engineering',
    objection: 'HL7/FHIR integration latency & public-internet PHI boundary',
    tactic:
      'Run 48-hour synthetic FHIR load benchmark over AWS PrivateLink before procurement',
    outcome: 'Eliminated technical veto prior to commercial negotiation',
    confidenceLabel: 'Proven Play (3 deals)',
    sourceDealCount: 3,
  },
];

export const SEED_ACCOUNTS: DealAccount[] = RAW_SEED_ACCOUNTS.map((account) => ({
  ...account,
  origin: 'example',
  archived: false,
  createdAt: SEED_CREATED_AT,
  updatedAt: SEED_UPDATED_AT,
  objections: account.objections.map((obj) => ({
    ...obj,
    updatedAt: SEED_UPDATED_AT,
    syncStatus: 'fallback_only',
  })),
  calls: account.calls.map((call) => ({
    ...call,
    retainedToHindsight: false,
    syncStatus: 'fallback_only',
  })),
}));

export const SEED_PATTERNS: CrossDealPattern[] = RAW_SEED_PATTERNS.map(
  (pattern) => ({
    ...pattern,
    origin: 'example',
    sourceAccountOrigin: 'example',
    syncStatus: 'fallback_only',
  })
);

export function createInitialAccounts(): DealAccount[] {
  return structuredClone(SEED_ACCOUNTS);
}

export function createInitialPatterns(): CrossDealPattern[] {
  return structuredClone(SEED_PATTERNS);
}
