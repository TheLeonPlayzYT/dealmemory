'use client';

import React from 'react';

function renderInlineTokens(text: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  // Word-boundary guards on _italic_ prevent eating underscores inside snake_case identifiers
  const tokenRegex =
    /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*|(?<![A-Za-z0-9_])_([^\s_](?:[^_\n]*[^\s_])?)_(?![A-Za-z0-9_]))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = tokenRegex.exec(text);
  let keyCounter = 0;

  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    keyCounter += 1;
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b-${keyCounter}`} className="font-semibold text-zinc-100">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${keyCounter}`}
          className="rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[11px] text-zinc-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (
      (token.startsWith('*') && token.endsWith('*')) ||
      (token.startsWith('_') && token.endsWith('_'))
    ) {
      parts.push(
        <em key={`${keyPrefix}-i-${keyCounter}`} className="italic text-zinc-300">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
    match = tokenRegex.exec(text);
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export function renderInlineFormatting(
  text: string,
  keyPrefix = 'in'
): React.ReactNode[] {
  const segments = text.split(/<br\s*\/?>/gi);
  if (segments.length === 1) {
    return renderInlineTokens(text, keyPrefix);
  }
  const nodes: React.ReactNode[] = [];
  segments.forEach((seg, idx) => {
    if (idx > 0) {
      nodes.push(<br key={`${keyPrefix}-br-${idx}`} />);
    }
    nodes.push(...renderInlineTokens(seg, `${keyPrefix}-s${idx}`));
  });
  return nodes;
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

function isHorizontalRule(line: string): boolean {
  return /^(?:-{3,}|\*{3,}|_{3,})$/.test(line.trim());
}

export default function FormattedMarkdown({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      blocks.push(<div key={`sp-${i}`} className="h-1" />);
      i += 1;
      continue;
    }

    // Horizontal rule
    if (isHorizontalRule(line)) {
      blocks.push(
        <hr key={`hr-${i}`} className="my-2 border-white/[0.08]" />
      );
      i += 1;
      continue;
    }

    // GFM Markdown table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      const tableStart = i;
      i += 2; // Skip header and separator row
      const rows: string[][] = [];
      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (!rowLine || !rowLine.includes('|')) break;
        rows.push(splitTableRow(rowLine));
        i += 1;
      }

      blocks.push(
        <div
          key={`tbl-${tableStart}`}
          className="pane-scroll my-1.5 overflow-x-auto rounded-lg border border-white/[0.08]"
        >
          <table className="w-full border-collapse text-left text-[11px]">
            <thead className="bg-white/[0.04] text-zinc-200">
              <tr>
                {headers.map((header, hIdx) => (
                  <th
                    key={`th-${tableStart}-${hIdx}`}
                    className="border-b border-white/[0.08] px-2.5 py-1.5 font-semibold"
                  >
                    {renderInlineFormatting(header, `th-${tableStart}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {rows.map((row, rIdx) => (
                <tr key={`tr-${tableStart}-${rIdx}`} className="bg-zinc-950/30">
                  {headers.map((_, cIdx) => (
                    <td
                      key={`td-${tableStart}-${rIdx}-${cIdx}`}
                      className="align-top px-2.5 py-1.5 text-zinc-300"
                    >
                      {renderInlineFormatting(
                        row[cIdx] ?? '',
                        `td-${tableStart}-${rIdx}-${cIdx}`
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote (group consecutive '>' lines)
    if (line.startsWith('>')) {
      const quoteStart = i;
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`bq-${quoteStart}`}
          className="space-y-1 border-l-2 border-white/[0.16] pl-3 text-zinc-300/90"
        >
          {quoteLines.map((qLine, qIdx) =>
            qLine ? (
              <p key={`bqp-${quoteStart}-${qIdx}`}>
                {renderInlineFormatting(qLine, `bqp-${quoteStart}-${qIdx}`)}
              </p>
            ) : (
              <div key={`bqsp-${quoteStart}-${qIdx}`} className="h-1" />
            )
          )}
        </blockquote>
      );
      continue;
    }

    // Headings (# .. ######)
    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      if (level <= 2) {
        blocks.push(
          <h3
            key={`h-${i}`}
            className="border-b border-white/[0.08] pb-1 text-sm font-semibold text-zinc-100"
          >
            {renderInlineFormatting(headingText, `h-${i}`)}
          </h3>
        );
      } else if (level === 3) {
        blocks.push(
          <h4 key={`h-${i}`} className="pt-1.5 text-xs font-semibold text-zinc-100">
            {renderInlineFormatting(headingText, `h-${i}`)}
          </h4>
        );
      } else {
        blocks.push(
          <h5
            key={`h-${i}`}
            className="pt-1 text-[11px] font-semibold text-zinc-200"
          >
            {renderInlineFormatting(headingText, `h-${i}`)}
          </h5>
        );
      }
      i += 1;
      continue;
    }

    // Email Subject line
    if (line.startsWith('Subject:')) {
      blocks.push(
        <div
          key={`subj-${i}`}
          className="rounded-lg border border-white/[0.08] bg-zinc-900/70 px-2.5 py-1.5 font-medium text-zinc-100"
        >
          {renderInlineFormatting(line, `subj-${i}`)}
        </div>
      );
      i += 1;
      continue;
    }

    // Unordered list item
    if (/^[-*•]\s+/.test(line)) {
      const indent = rawLine.match(/^(\s*)/)?.[1].length ?? 0;
      const isNested = indent >= 2;
      blocks.push(
        <div
          key={`li-${i}`}
          className={`flex items-start gap-2 ${isNested ? 'pl-5' : 'pl-1'}`}
        >
          <span
            className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
              isNested ? 'bg-zinc-600' : 'bg-zinc-500'
            }`}
            aria-hidden="true"
          />
          <span className="min-w-0">
            {renderInlineFormatting(line.replace(/^[-*•]\s+/, ''), `li-${i}`)}
          </span>
        </div>
      );
      i += 1;
      continue;
    }

    // Ordered list item
    if (/^\d+\.\s+/.test(line)) {
      const numMatch = line.match(/^(\d+\.)\s+(.*)$/);
      blocks.push(
        <div key={`ol-${i}`} className="flex items-start gap-2 pl-1">
          <span className="shrink-0 font-mono text-[11px] font-semibold text-zinc-400 tabular-nums">
            {numMatch?.[1]}
          </span>
          <span className="min-w-0">
            {renderInlineFormatting(numMatch?.[2] ?? line, `ol-${i}`)}
          </span>
        </div>
      );
      i += 1;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`}>{renderInlineFormatting(line, `p-${i}`)}</p>
    );
    i += 1;
  }

  return (
    <div className="space-y-2 text-xs leading-relaxed text-zinc-300">
      {blocks}
    </div>
  );
}
