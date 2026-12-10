/*
 * The basic draft check. It compares pasted text with two things only: the
 * passages saved in Sources and the reading record. It does not search the
 * web, and it does not guess whether a person or a machine wrote the text.
 *
 * It finds, sentence by sentence:
 *  copied       6+ words in a row from a saved passage, not in quotation marks
 *  quoted       the same, but inside quotation marks (reported as fine)
 *  not-in-record  an author–date citation that matches no source
 *  not-read     a citation to a source marked Not read or Abstract
 *  figure       a number or percentage in a sentence with no citation
 */
import { type Project, type Source, LEVEL_INFO, countsAsRead, sourceName } from './model';

export type FindingKind = 'copied' | 'quoted' | 'not-in-record' | 'not-read' | 'figure';
export type FindingLevel = 'fix' | 'look' | 'fine';

export interface Finding {
  kind: FindingKind;
  level: FindingLevel;
  sentenceIndex: number;
  /** The words in the draft the finding is about. */
  excerpt: string;
  title: string;
  detail: string;
  sourceId?: string;
}

export interface DraftResult {
  sentences: string[];
  findings: Finding[];
  counts: Record<FindingLevel, number>;
}

/** Words in a row that count as copied. */
export const MIN_COPIED_WORDS = 6;

/* --------------------------------------------------------------- sentences */

const NO_BREAK_AFTER = /(?:\bal|\be\.g|\bi\.e|\bn\.d|\bcf|\bpp?|\bvs|\bFig|\bNo|\bDr|\bMr|\bMs|\bMrs|\bProf|\b[A-Z])\.$/;

export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n\s*\n/)) {
    let start = 0;
    const re = /[.!?]["”’)]*\s+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(para))) {
      const end = m.index + m[0].length;
      const head = para.slice(start, end).trim();
      const next = para.slice(end, end + 1);
      // Only break before something that can start a sentence.
      if (!/["“(‘'A-Z0-9]/.test(next)) continue;
      if (NO_BREAK_AFTER.test(head.replace(/["”’)]+$/, ''))) continue;
      out.push(head);
      start = end;
    }
    const tail = para.slice(start).trim();
    if (tail) out.push(tail);
  }
  return out.filter((s) => s.replace(/\s/g, '').length > 0);
}

/* --------------------------------------------------------------- citations */

export interface Citation {
  raw: string;
  /** All the names before the year, such as "Okafor & Lindqvist". */
  names: string;
  /** The first author's name, such as "Okafor". */
  first: string;
  year: string;
}

const YEAR = String.raw`(?:1[5-9]\d\d|20\d\d)[a-z]?|n\.\s?d\.?`;
const NAME = String.raw`[A-Z][\p{L}’'\-]*(?:\s+(?:[A-Z][\p{L}’'\-]*|of|and|&|for|the|de|van|von|der|la))*(?:\s+et\s+al\.?)?`;

function cleanYear(y: string): string {
  return /^n/i.test(y) ? 'n.d.' : y.toLowerCase();
}

function firstName(names: string): string {
  return names
    .replace(/\s+et\s+al\.?$/, '')
    .split(/\s*,\s*|\s+&\s+|\s+and\s+/)[0]
    .trim();
}

export function findCitations(sentence: string): Citation[] {
  const found: Citation[] = [];
  // (Rivera, 2021) · (Rivera 2021, p. 4) · (Kim et al., 2020; Obi, 2019) · (Okafor & Lindqvist, 2024)
  const paren = /\(([^()]*?)\)/g;
  let m: RegExpExecArray | null;
  while ((m = paren.exec(sentence))) {
    for (const part of m[1].split(';')) {
      const one = new RegExp(String.raw`^\s*(?:see|e\.g\.,?|cf\.)?\s*(${NAME}(?:,\s*${NAME})*),?\s+(${YEAR})(?:\s*,\s*(?:pp?\.|chap\.|ch\.)?\s*[\d–\-]+)?\s*$`, 'u').exec(part);
      if (one) found.push({ raw: part.trim(), names: one[1].trim(), first: firstName(one[1]), year: cleanYear(one[2]) });
    }
  }
  // Rivera (2021) · Kim et al. (2020)
  const narrative = new RegExp(String.raw`(${NAME})\s+\((${YEAR})(?:,\s*(?:pp?\.)?\s*[\d–\-]+)?\)`, 'gu');
  while ((m = narrative.exec(sentence))) {
    // Drop a leading sentence word, such as "In Rivera (2021)".
    const names = m[1].replace(/^(?:In|As|See|By|And|The|Following|According to)\s+(?=[A-Z])/, '');
    found.push({ raw: `${names} (${m[2]})`, names, first: firstName(names), year: cleanYear(m[2]) });
  }
  return found;
}

function norm(name: string): string {
  return name
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** The names a source can be cited by, each paired with its year. */
function sourceKeys(s: Source): { name: string; year: string }[] {
  const year = s.year.trim() ? s.year.trim().toLowerCase() : 'n.d.';
  const keys: { name: string; year: string }[] = [];
  const cited = new RegExp(String.raw`^(.*?),?\s+(${YEAR})$`, 'u').exec(s.citedAs.trim());
  if (cited) keys.push({ name: norm(firstName(cited[1])), year: cleanYear(cited[2]) });
  else if (s.citedAs.trim()) keys.push({ name: norm(firstName(s.citedAs)), year });
  const author = firstName(s.authors.split(/\s*;\s*/)[0] ?? '');
  // "Rivera, Ana" → "Rivera"; an organisation keeps its whole name.
  if (author) keys.push({ name: norm(author), year });
  const surname = s.authors.split(/\s*;\s*/)[0]?.split(',')[0]?.trim();
  if (surname) keys.push({ name: norm(surname), year });
  return keys.filter((k) => k.name);
}

export function matchSource(c: Citation, sources: Source[]): Source | undefined {
  // "2021a" matches a source dated 2021.
  const year = /^\d{4}/.exec(c.year)?.[0] ?? c.year;
  // Try the whole name, then shorter tails of it, so "Detection Rivera" still
  // finds Rivera while "Times Higher Education" is tried whole first.
  const parts = norm(c.first).split(' ');
  for (let i = 0; i < parts.length; i++) {
    const name = parts.slice(i).join(' ');
    const hit = sources.find((s) => sourceKeys(s).some((k) => k.name === name && (k.year === c.year || k.year === year)));
    if (hit) return hit;
  }
  return undefined;
}

/* ----------------------------------------------------------------- copying */

interface Word {
  w: string;
  start: number;
  end: number;
  quoted: boolean;
}

function words(text: string, trackQuotes: boolean): Word[] {
  const out: Word[] = [];
  let inQuote = false;
  const re = /[\p{L}\p{N}][\p{L}\p{N}%’'.\-]*|[“”"]/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const t = m[0];
    if (t === '“') { inQuote = true; continue; }
    if (t === '”') { inQuote = false; continue; }
    if (t === '"') { inQuote = !inQuote; continue; }
    const w = t.toLowerCase().replace(/[.’'\-]+$/, '').replace(/’/g, "'");
    if (w) out.push({ w, start: m.index, end: m.index + t.length, quoted: trackQuotes && inQuote });
  }
  return out;
}

/** The longest run of words the two texts share, in order. */
function longestRun(a: Word[], b: Word[]): { aStart: number; length: number } {
  let best = { aStart: 0, length: 0 };
  let prev = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1].w === b[j - 1].w) {
        cur[j] = prev[j - 1] + 1;
        if (cur[j] > best.length) best = { aStart: i - cur[j], length: cur[j] };
      }
    }
    prev = cur;
  }
  return best;
}

/* ------------------------------------------------------------------- check */

const FIGURE = /(?<![\p{L}\p{N}.\-])\d+(?:,\d{3})*(?:\.\d+)?\s?%?(?![\p{L}\d%])/gu;

function isYear(token: string): boolean {
  return /^(1[5-9]\d\d|20\d\d)$/.test(token);
}

export function checkDraft(text: string, project: Project): DraftResult {
  const sentences = splitSentences(text);
  const findings: Finding[] = [];
  const passages = project.sources.flatMap((s) =>
    s.savedPassages.map((p) => ({ source: s, page: p.page, words: words(p.text, false) })),
  );

  sentences.forEach((sentence, i) => {
    const sw = words(sentence, true);

    // 1. Wording from a saved passage.
    for (const p of passages) {
      const need = Math.min(MIN_COPIED_WORDS, p.words.length);
      if (need < 4) continue;
      const run = longestRun(sw, p.words);
      if (run.length < need) continue;
      const span = sw.slice(run.aStart, run.aStart + run.length);
      const excerpt = sentence.slice(span[0].start, span[span.length - 1].end);
      const where = `${sourceName(p.source)}${p.page ? `, p. ${p.page}` : ''}`;
      if (span.every((w) => w.quoted)) {
        findings.push({
          kind: 'quoted', level: 'fine', sentenceIndex: i, excerpt, sourceId: p.source.id,
          title: 'Quoted wording from a saved passage',
          detail: `${run.length} words match the passage you saved from ${where}, and they are in quotation marks.`,
        });
      } else {
        findings.push({
          kind: 'copied', level: 'fix', sentenceIndex: i, excerpt, sourceId: p.source.id,
          title: 'Copied wording without quotation marks',
          detail: `${run.length} words in a row match the passage you saved from ${where.endsWith('.') ? where : `${where}.`} A citation does not make them your words: quote them or rewrite them.`,
        });
      }
    }

    // 2 and 3. Citations: in the record, and read?
    const cites = findCitations(sentence);
    for (const c of cites) {
      const s = matchSource(c, project.sources);
      if (!s) {
        findings.push({
          kind: 'not-in-record', level: 'fix', sentenceIndex: i, excerpt: c.raw,
          title: 'Cited, but not in your sources',
          detail: `“${c.raw}” matches nothing in your reading record. Add it to Sources, or do not cite it.`,
        });
      } else if (!countsAsRead(s.readingLevel)) {
        findings.push({
          kind: 'not-read', level: 'fix', sentenceIndex: i, excerpt: c.raw, sourceId: s.id,
          title: 'Cited, but not read',
          detail: `${sourceName(s)} is marked “${LEVEL_INFO[s.readingLevel].name}”. Read at least the part you cite before you cite it.`,
        });
      }
    }

    // 4. Figures with no source in the same sentence.
    if (!cites.length) {
      const masked = sentence.replace(/\([^()]*\)/g, (x) => ' '.repeat(x.length));
      const figures = [...masked.matchAll(FIGURE)]
        .map((m) => m[0].trim())
        .filter((f) => !isYear(f));
      if (figures.length) {
        findings.push({
          kind: 'figure', level: 'look', sentenceIndex: i, excerpt: figures.join(', '),
          title: 'A figure with no source',
          detail: `${figures.join(', ')}: no citation in this sentence. If it is your own result, say so; if not, say where it comes from.`,
        });
      }
    }
  });

  const counts: Record<FindingLevel, number> = { fix: 0, look: 0, fine: 0 };
  for (const f of findings) counts[f.level]++;
  return { sentences, findings, counts };
}
