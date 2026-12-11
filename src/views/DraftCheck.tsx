import { type ReactNode, useMemo, useState } from 'react';
import { type Finding, checkDraft } from '../draftCheck';
import { type Project } from '../model';
import { SAMPLE_DRAFT } from '../sample';
import { loadDraft, storeDraft } from '../store';

const LEVEL_NAME = { fix: 'Fix', look: 'Look', fine: 'Fine' } as const;

/** The sentence with each finding's words marked. */
function marked(sentence: string, findings: Finding[]): ReactNode {
  const spans: { start: number; end: number; level: Finding['level'] }[] = [];
  for (const f of findings) {
    const start = sentence.indexOf(f.excerpt);
    if (start >= 0 && f.kind !== 'figure') spans.push({ start, end: start + f.excerpt.length, level: f.level });
  }
  spans.sort((x, y) => x.start - y.start);
  const out: ReactNode[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.start < at) continue;
    out.push(sentence.slice(at, s.start));
    out.push(
      <mark key={s.start} className={s.level}>
        {sentence.slice(s.start, s.end)}
      </mark>,
    );
    at = s.end;
  }
  out.push(sentence.slice(at));
  return out;
}

export function DraftCheck({ project }: { project: Project }) {
  const [text, setText] = useState(() => loadDraft() ?? '');
  const update = (t: string) => {
    setText(t);
    storeDraft(t);
  };
  const result = useMemo(() => checkDraft(text, project), [text, project]);
  const bySentence = new Map<number, Finding[]>();
  for (const f of result.findings) {
    if (!bySentence.has(f.sentenceIndex)) bySentence.set(f.sentenceIndex, []);
    bySentence.get(f.sentenceIndex)!.push(f);
  }
  const passages = project.sources.reduce((n, s) => n + s.savedPassages.length, 0);

  return (
    <section aria-label="Check my writing" className="draft">
      <div className="view-head">
        <div>
          <h2>Check my writing</h2>
          <p className="fine">
            Checks your text only against the {passages} passage{passages === 1 ? '' : 's'} saved in Sources and your
            reading record. It does not search the web, and it does not guess whether a person or a machine wrote it.
          </p>
        </div>
        <button type="button" className="btn" onClick={() => update(SAMPLE_DRAFT)}>
          Use the example draft
        </button>
      </div>

      <div className="draft-grid">
        <label className="draft-input">
          <span className="sr">Your draft</span>
          <textarea
            value={text}
            onChange={(e) => update(e.target.value)}
            placeholder="Paste a paragraph or a chapter. Author–date citations such as (Rivera, 2021) or Rivera (2021) are recognised."
            rows={18}
            data-testid="draft-input"
          />
        </label>

        <div className="draft-results" aria-live="polite">
          {!text.trim() ? (
            <p className="empty">Paste some text to check it.</p>
          ) : (
            <>
              <p className="scoreline" data-testid="draft-score">
                <span className="score fix">
                  <b>{result.counts.fix}</b> to fix
                </span>
                <span className="score look">
                  <b>{result.counts.look}</b> to look at
                </span>
                <span className="score fine">
                  <b>{result.counts.fine}</b> done right
                </span>
              </p>
              {result.findings.length === 0 && (
                <p className="empty">Nothing found in {result.sentences.length} sentences.</p>
              )}
              <ol className="draft-sentences">
                {[...bySentence.entries()].map(([i, fs]) => (
                  <li key={i}>
                    <p className="sentence">{marked(result.sentences[i], fs)}</p>
                    <ul className="findings">
                      {fs.map((f, j) => (
                        <li key={j} data-testid={`finding-${f.kind}`}>
                          <b>
                            <span className={`lv ${f.level}`}>{LEVEL_NAME[f.level]}</span>
                            {f.title}
                          </b>
                          <span>{f.detail}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
