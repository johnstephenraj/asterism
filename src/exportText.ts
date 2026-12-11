/*
 * Taking a sky elsewhere, as text. Both exports are built here, in the
 * browser, from the record and the fixed rules: nothing is sent anywhere and
 * no model writes any of it.
 *
 *  - toMarkdown: a readable .md file. Points link to each other with
 *    Obsidian-style [[wikilinks]].
 *  - agentSummary: plain structured text, weakest point first, to paste into
 *    an AI agent so it knows exactly what is solid and what is not.
 */
import { type Claim, type Project, LEVEL_INFO, STATE_PLAIN, TEMPLATE_INFO, TYPE_INFO, claimName, sourceName } from './model';
import { type Assessment, assess, countLine, nextStep, plainAction, progress, thesisNextStep, weakestFirst } from './rules';

/** Names safe inside [[...]]: Obsidian does not allow [ ] # ^ | in a link. Unique within the file. */
function linkNames(project: Project): Map<string, string> {
  const used = new Map<string, number>();
  const out = new Map<string, string>();
  for (const c of project.claims) {
    const base = claimName(c).replace(/[[\]#^|\\/:]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Point';
    const n = (used.get(base.toLowerCase()) ?? 0) + 1;
    used.set(base.toLowerCase(), n);
    out.set(c.id, n === 1 ? base : `${base} (${n})`);
  }
  return out;
}

function parentsOf(project: Project): Map<string, Claim[]> {
  const out = new Map<string, Claim[]>();
  for (const c of project.claims)
    for (const child of c.restsOnClaimIds) {
      if (!out.has(child)) out.set(child, []);
      out.get(child)!.push(c);
    }
  return out;
}

const oneLine = (t: string) => t.replace(/\s+/g, ' ').trim();

export function toMarkdown(project: Project, a: Assessment = assess(project)): string {
  const names = linkNames(project);
  const link = (id: string) => `[[${names.get(id)}]]`;
  const sources = new Map(project.sources.map((s) => [s.id, s]));
  const parents = parentsOf(project);
  const centre = TEMPLATE_INFO[project.template].centre;
  const title = oneLine(project.thesis.title) || 'Untitled big idea';
  const pr = progress(a);
  const L: string[] = [];

  L.push(`# ${title}`, '');
  L.push(`- ${centre}: ${STATE_PLAIN[a.thesis.state]} (${a.thesis.state})`);
  L.push(`- ${pr.line} · ${countLine(a.counts)}`);
  L.push(`- Next: ${thesisNextStep(project, a).text}`);
  L.push('', '> Made with Asterism. States come from fixed rules: proof marked Part read or Read makes a point solid; an abstract does not; a point resting on a weaker one is weak too. Notes never make a point solid.', '');

  L.push('## Points, weakest first', '');
  if (!project.claims.length) L.push('No points yet.', '');
  for (const c of weakestFirst(project, a)) {
    const st = a.byId[c.id].state;
    L.push(`### ${names.get(c.id)}`, '');
    if (oneLine(c.text) && oneLine(c.text) !== names.get(c.id)) L.push(oneLine(c.text), '');
    L.push(`- State: ${STATE_PLAIN[st]} (${st})`);
    L.push(`- Kind: ${TYPE_INFO[c.type].name}`);
    const up = parents.get(c.id) ?? [];
    L.push(`- Supports: ${up.length ? up.map((p) => link(p.id)).join(', ') : `the ${centre.toLowerCase()} directly`}`);
    if (c.restsOnClaimIds.length) L.push(`- Rests on: ${c.restsOnClaimIds.map(link).join(', ')}`);
    if (c.sourceIds.length) {
      L.push('- Proof:');
      for (const sid of c.sourceIds) {
        const s = sources.get(sid)!;
        L.push(`  - ${sourceName(s)}${s.title && s.title !== sourceName(s) ? `: ${oneLine(s.title)}` : ''} (${LEVEL_INFO[s.readingLevel].name})${s.url ? ` ${s.url}` : ''}`);
      }
    } else L.push('- Proof: none yet');
    if (st !== 'HOLDS') L.push(`- Next: ${nextStep(project, a, c.id).text}`);
    const notes = project.notes.filter((n) => n.claimId === c.id);
    if (notes.length) {
      L.push('- Notes:');
      for (const n of notes) L.push(`  - ${n.title.trim() ? `**${oneLine(n.title)}**${n.text.trim() ? ': ' : ''}` : ''}${oneLine(n.text)}`);
    }
    L.push('');
  }

  L.push('## Proof', '');
  if (!project.sources.length) L.push('No proof yet.', '');
  for (const s of project.sources) {
    const backs = project.claims.filter((c) => c.sourceIds.includes(s.id));
    L.push(`- **${sourceName(s)}**${s.title && s.title !== sourceName(s) ? `: ${oneLine(s.title)}` : ''}`);
    L.push(`  - Read: ${LEVEL_INFO[s.readingLevel].name}`);
    if (s.url) L.push(`  - Link: ${s.url}`);
    if (s.doi) L.push(`  - DOI: ${s.doi}`);
    L.push(`  - Backs: ${backs.length ? backs.map((c) => link(c.id)).join(', ') : 'nothing yet'}`);
  }
  L.push('');
  return L.join('\n');
}

export function agentSummary(project: Project, a: Assessment = assess(project)): string {
  const sources = new Map(project.sources.map((s) => [s.id, s]));
  const claims = new Map(project.claims.map((c) => [c.id, c]));
  const parents = parentsOf(project);
  const centre = TEMPLATE_INFO[project.template].centre;
  const pr = progress(a);
  const L: string[] = [];

  L.push('ASTERISM SUMMARY');
  L.push('Made locally by fixed rules in the Asterism app. No AI wrote or judged any of this.');
  L.push('');
  L.push(`${centre.toUpperCase()}: ${oneLine(project.thesis.title) || '(not written yet)'}`);
  L.push(`OVERALL: ${a.thesis.state} (${STATE_PLAIN[a.thesis.state]}). ${pr.line}. ${countLine(a.counts)}.`);
  L.push(`NEXT STEP: ${thesisNextStep(project, a).text}`);
  L.push('');
  L.push('RULES');
  L.push('- HOLDS: backed by proof marked Part read or Read, and nothing it rests on is weak.');
  L.push('- THIN: backed, but no proof behind it is read (an abstract does not count), or it rests on a THIN or OPEN point.');
  L.push('- OPEN: nothing behind it yet.');
  L.push('- Notes never change a state.');
  L.push('');
  L.push('POINTS, WEAKEST FIRST');
  if (!project.claims.length) L.push('(none yet)');
  weakestFirst(project, a).forEach((c, i) => {
    const st = a.byId[c.id].state;
    const up = parents.get(c.id) ?? [];
    L.push(`${i + 1}. [${st}] ${claimName(c)}`);
    if (oneLine(c.text) !== claimName(c)) L.push(`   Says: ${oneLine(c.text)}`);
    L.push(`   Kind: ${TYPE_INFO[c.type].name}. Supports: ${up.length ? up.map(claimName).join('; ') : `the ${centre.toLowerCase()} directly`}.`);
    L.push(`   Rests on: ${c.restsOnClaimIds.length ? c.restsOnClaimIds.map((id) => `${claimName(claims.get(id)!)} [${a.byId[id].state}]`).join('; ') : 'no other points'}.`);
    L.push(
      `   Proof: ${c.sourceIds.length ? c.sourceIds.map((id) => `${sourceName(sources.get(id)!)} (${LEVEL_INFO[sources.get(id)!.readingLevel].name})`).join('; ') : 'none'}.`,
    );
    if (st !== 'HOLDS') {
      L.push(`   Why: ${a.byId[c.id].reasons.map((r) => r.text).join(' ')}`);
      L.push(`   Do next: ${plainAction(project, a, c.id).label}. ${nextStep(project, a, c.id).text}`);
    }
    for (const n of project.notes.filter((x) => x.claimId === c.id))
      L.push(`   Note: ${[oneLine(n.title), oneLine(n.text)].filter(Boolean).join(' - ')}`);
  });
  L.push('');
  L.push('PROOF');
  if (!project.sources.length) L.push('(none yet)');
  for (const s of project.sources) {
    const backs = project.claims.filter((c) => c.sourceIds.includes(s.id)).map(claimName);
    L.push(
      `- ${sourceName(s)}${s.title && s.title !== sourceName(s) ? `: ${oneLine(s.title)}` : ''}. Read: ${LEVEL_INFO[s.readingLevel].name}.${s.url ? ` ${s.url}` : ''} Backs: ${backs.length ? backs.join('; ') : 'nothing yet'}.`,
    );
  }
  L.push('');
  L.push('Please treat THIN and OPEN points as unproven. Do not present them as established.');
  return L.join('\n');
}
