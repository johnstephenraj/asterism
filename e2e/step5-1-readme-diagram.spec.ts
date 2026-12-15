/*
 * Step 5.1: renders the README's architecture diagram with the real Mermaid
 * library (the renderer GitHub uses for ```mermaid blocks), in a real browser,
 * offline from node_modules. The unit test in src/readme.test.ts checks the
 * diagram's meaning; this one proves Mermaid itself accepts and draws it.
 */
import { expect, test } from '@playwright/test';

type Fs = { readFileSync: (p: string, enc: string) => string };

async function readmeDiagram(): Promise<string> {
  const fs = (await import('node:' + 'fs')) as Fs;
  const readme = fs.readFileSync('README.md', 'utf8');
  const blocks = [...readme.matchAll(/^```mermaid\r?\n([\s\S]*?)^```$/gm)].map((m) => m[1]);
  expect(blocks).toHaveLength(1);
  return blocks[0];
}

interface Rendered {
  ok: boolean;
  error?: string;
  svg?: string;
  nodes?: string[];
  clusters?: string[];
  edges?: number;
  dashedEdges?: number;
  version?: string;
}

test('the README diagram renders with the real Mermaid renderer', async ({ page }) => {
  const source = await readmeDiagram();
  await page.setContent('<!doctype html><html><body><div id="out"></div></body></html>');
  await page.addScriptTag({ path: 'node_modules/mermaid/dist/mermaid.min.js' });

  const result: Rendered = await page.evaluate(async (src) => {
    const mermaid = (window as unknown as { mermaid: any }).mermaid;
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
    try {
      await mermaid.parse(src);
      const { svg } = await mermaid.render('architecture', src);
      const out = document.getElementById('out')!;
      out.innerHTML = svg;
      const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      const edgePaths = [...out.querySelectorAll('path.flowchart-link')];
      return {
        ok: true,
        svg,
        version: mermaid.version?.() ?? '',
        nodes: [...out.querySelectorAll('g.node')].map(text),
        clusters: [...out.querySelectorAll('g.cluster')].map(text),
        edges: edgePaths.length,
        dashedEdges: edgePaths.filter((p) => /dotted|dashed/.test(p.getAttribute('class') ?? '')).length,
      };
    } catch (e) {
      return { ok: false, error: String((e as Error)?.message ?? e) };
    }
  }, source);

  expect(result.error).toBeUndefined();
  expect(result.ok).toBe(true);
  expect(result.svg).toMatch(/^<svg/);
  expect(result.svg).not.toMatch(/Syntax error/i);

  // Every node and subgraph the README declares is drawn.
  expect(result.nodes).toHaveLength(14);
  for (const label of [
    'React UI',
    'store.ts',
    'rules.ts',
    'model.ts',
    'storage.ts',
    'localStorage',
    'scripts/team-loop.sh',
    'GitHub repository',
    'GitHub Actions CI',
    'Manual deploy, human approved',
    'Vercel Hobby',
    'Backend API',
    'Hosted database',
    'Platform phase',
  ]) {
    expect(result.nodes!.some((n) => n.includes(label)), label).toBe(true);
  }
  expect(result.clusters).toHaveLength(4);
  for (const title of ['Browser: the whole product today', 'Pure core', 'Build and delivery', 'Planned, not built']) {
    expect(result.clusters!.some((c) => c.includes(title)), title).toBe(true);
  }
  // 14 links, of which the 3 planned ones are drawn dotted.
  expect(result.edges).toBe(14);
  expect(result.dashedEdges).toBe(3);

  await page.locator('#out svg').screenshot({ path: 'test-results/readme-diagram.png' });
});

test('the same renderer rejects a broken diagram, so the check above can fail', async ({ page }) => {
  await page.setContent('<!doctype html><html><body></body></html>');
  await page.addScriptTag({ path: 'node_modules/mermaid/dist/mermaid.min.js' });
  const error = await page.evaluate(async () => {
    const mermaid = (window as unknown as { mermaid: any }).mermaid;
    mermaid.initialize({ startOnLoad: false });
    try {
      await mermaid.parse('flowchart LR\n  a["A"] --> \n  subgraph s["S"]\n  b[[[["B"');
      return null;
    } catch (e) {
      return String((e as Error)?.message ?? e);
    }
  });
  expect(error).toBeTruthy();
});
