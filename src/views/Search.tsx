import { type KeyboardEvent, useMemo, useRef, useState } from 'react';
import { type ClaimState, type Project, type ReadingLevel, claimName, sourceName } from '../model';
import { type Assessment } from '../rules';
import { LevelTag, StateMark } from '../ui';

type Result =
  | { kind: 'claim'; id: string; name: string; sub: string; state: ClaimState }
  | { kind: 'source'; id: string; name: string; sub: string; level: ReadingLevel };

/** The floating search box: claims and sources by name. */
export function SkySearch({
  project,
  a,
  onPickClaim,
  onPickSource,
}: {
  project: Project;
  a: Assessment;
  onPickClaim: (id: string) => void;
  onPickSource: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const results = useMemo<Result[]>(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    const has = (...xs: string[]) => xs.some((x) => x.toLowerCase().includes(needle));
    const claims: Result[] = project.claims
      .filter((c) => has(claimName(c), c.text))
      .map((c) => ({ kind: 'claim', id: c.id, name: claimName(c), sub: c.label.trim() ? c.text : '', state: a.byId[c.id].state }));
    const sources: Result[] = project.sources
      .filter((s) => has(sourceName(s), s.title, s.authors))
      .map((s) => ({ kind: 'source', id: s.id, name: sourceName(s), sub: s.title, level: s.readingLevel }));
    return [...claims, ...sources].slice(0, 8);
  }, [q, project, a]);

  const pick = (r: Result) => {
    setQ('');
    setOpen(false);
    input.current?.blur();
    if (r.kind === 'claim') onPickClaim(r.id);
    else onPickSource(r.id);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault();
      pick(results[active]);
    } else if (e.key === 'Escape') {
      setQ('');
      setOpen(false);
    }
  };

  const showList = open && q.trim().length > 0;

  return (
    <div className="search" role="search">
      <svg className="search-icon" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M13 13l4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <input
        ref={input}
        type="search"
        value={q}
        placeholder="Search claims and sources"
        aria-label="Search claims and sources"
        role="combobox"
        aria-expanded={showList}
        aria-controls="search-results"
        aria-activedescendant={showList && results[active] ? `sr-${results[active].id}` : undefined}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKey}
      />
      {showList && (
        <ul className="search-results" id="search-results" role="listbox" aria-label="Results">
          {results.length === 0 && <li className="none">Nothing called that.</li>}
          {results.map((r, i) => (
            <li
              key={`${r.kind}-${r.id}`}
              id={`sr-${r.id}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : ''}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(r)}
            >
              {r.kind === 'claim' ? <StateMark state={r.state} /> : <span className="src-mark" aria-hidden="true">▤</span>}
              <span className="sr-main">
                <b>{r.name}</b>
                {r.sub && <small>{r.sub}</small>}
              </span>
              {r.kind === 'source' ? <LevelTag level={r.level} /> : <span className="sr-kind">{r.state}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
