/*
 * The Sky picture: a 1600 × 1000 PNG of the whole sky, drawn on a canvas
 * from the record (not a screenshot), with the big idea, the count and the
 * Asterism name. Made in the browser; nothing is uploaded.
 */
import { type ClaimState, type Project, STATE_PLAIN, STATE_SHORT, TEMPLATE_INFO, claimName, clip } from './model';
import { CENTRE, positions } from './layout';
import { type Assessment, assess, countLine, progress } from './rules';

export const PICTURE = { w: 1600, h: 1000 };

const C = {
  bg: '#020308',
  ink: '#f3eddf',
  dim: '#aeaaa2',
  faint: '#7d7a74',
  gold: '#f3d58a',
  hot: '#fff0c9',
  blue: '#9fd2f0',
  coral: '#f2a58d',
  line: 'rgba(240, 214, 160, 0.2)',
};
const COLOUR: Record<ClaimState, string> = { HOLDS: C.gold, THIN: C.blue, OPEN: C.coral };

const SERIF = "'Newsreader', Georgia, serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";
const DISPLAY = "'Syncopate', 'Arial Narrow', Arial, sans-serif";

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= maxW || !line) line = next;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last.trimEnd()}…`;
    return kept;
  }
  return lines;
}

function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  let at = x;
  for (const ch of text) {
    ctx.fillText(ch, at, y);
    at += ctx.measureText(ch).width + spacing;
  }
}

/** Draws the picture onto a canvas of PICTURE size. */
export function drawSkyPicture(canvas: HTMLCanvasElement, project: Project, a: Assessment = assess(project)): void {
  const { w, h } = PICTURE;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Night sky
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(1060, 500, 40, 1060, 500, 720);
  glow.addColorStop(0, 'rgba(26, 38, 82, 0.55)');
  glow.addColorStop(1, 'rgba(2, 3, 8, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const r = (n: number) => {
      const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
      return x - Math.floor(x);
    };
    ctx.fillStyle = `rgba(243, 237, 223, ${0.08 + r(4) * 0.35})`;
    ctx.beginPath();
    ctx.arc(r(1) * w, r(2) * h, 0.5 + r(3) * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // The sky, fitted to the right-hand side
  const pos = positions(project, a.topLevelIds);
  const pts = [{ x: CENTRE, y: CENTRE }, ...pos.values()];
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const area = { x: 660, y: 70, w: 880, h: 860 };
  const k = Math.min(1.5, (area.w - 160) / Math.max(1, maxX - minX), (area.h - 120) / Math.max(1, maxY - minY));
  const ox = area.x + area.w / 2 - ((minX + maxX) / 2) * k;
  const oy = area.y + area.h / 2 - ((minY + maxY) / 2) * k;
  const at = (p: { x: number; y: number }) => ({ x: p.x * k + ox, y: p.y * k + oy });
  const centre = at({ x: CENTRE, y: CENTRE });

  const link = (p: { x: number; y: number }, q: { x: number; y: number }, st: ClaimState) => {
    ctx.save();
    ctx.strokeStyle = COLOUR[st];
    ctx.globalAlpha = st === 'HOLDS' ? 0.6 : 0.32;
    ctx.lineWidth = st === 'HOLDS' ? 1.6 : 1.1;
    if (st !== 'HOLDS') ctx.setLineDash(st === 'THIN' ? [5, 5] : [2, 5]);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
    ctx.restore();
  };
  for (const id of a.topLevelIds) link(centre, at(pos.get(id)!), a.byId[id].state);
  for (const c of project.claims) for (const child of c.restsOnClaimIds) if (pos.has(child)) link(at(pos.get(c.id)!), at(pos.get(child)!), a.byId[child].state);

  // The big idea
  ctx.save();
  ctx.translate(centre.x, centre.y);
  ctx.shadowColor = 'rgba(255, 240, 201, 0.9)';
  ctx.shadowBlur = 30;
  ctx.fillStyle = C.hot;
  ctx.beginPath();
  const s = 26;
  ctx.moveTo(0, -s);
  ctx.lineTo(s * 0.19, -s * 0.19);
  ctx.lineTo(s, 0);
  ctx.lineTo(s * 0.19, s * 0.19);
  ctx.lineTo(0, s);
  ctx.lineTo(-s * 0.19, s * 0.19);
  ctx.lineTo(-s, 0);
  ctx.lineTo(-s * 0.19, -s * 0.19);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Points
  ctx.textAlign = 'center';
  for (const c of project.claims) {
    const p = pos.get(c.id);
    if (!p) continue;
    const q = at(p);
    const st = a.byId[c.id].state;
    ctx.save();
    if (st === 'OPEN') {
      ctx.strokeStyle = C.coral;
      ctx.lineWidth = 2;
      ctx.fillStyle = C.bg;
      ctx.beginPath();
      ctx.arc(q.x, q.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.shadowColor = COLOUR[st];
      ctx.shadowBlur = st === 'HOLDS' ? 22 : 12;
      ctx.fillStyle = COLOUR[st];
      ctx.beginPath();
      ctx.arc(q.x, q.y, st === 'HOLDS' ? 9 : 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = C.dim;
    ctx.font = `400 13px ${MONO}`;
    ctx.fillText(clip(claimName(c), 30), q.x, q.y + (q.y >= centre.y - 4 ? 28 : -18));
  }

  // The words, on the left
  ctx.textAlign = 'left';
  ctx.fillStyle = C.gold;
  ctx.font = `700 15px ${DISPLAY}`;
  spaced(ctx, 'ASTERISM', 72, 96, 6);

  ctx.fillStyle = C.faint;
  ctx.font = `400 12px ${DISPLAY}`;
  spaced(ctx, `${TEMPLATE_INFO[project.template].centre.toUpperCase()} · ${a.thesis.state}`, 72, 178, 4);

  ctx.fillStyle = C.ink;
  ctx.font = `400 42px ${SERIF}`;
  const lines = wrap(ctx, project.thesis.title || 'Untitled big idea', 540, 5);
  lines.forEach((l, i) => ctx.fillText(l, 72, 236 + i * 52));
  let y = 236 + lines.length * 52 + 18;
  ctx.fillStyle = COLOUR[a.thesis.state];
  ctx.font = `italic 400 24px ${SERIF}`;
  ctx.fillText(STATE_PLAIN[a.thesis.state], 72, y);

  // Progress ring and count
  const pr = progress(a);
  y = Math.max(y + 90, 700);
  ctx.save();
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(243, 237, 223, 0.12)';
  ctx.beginPath();
  ctx.arc(104, y, 30, 0, Math.PI * 2);
  ctx.stroke();
  if (pr.pct) {
    ctx.strokeStyle = C.gold;
    ctx.lineCap = 'round';
    ctx.shadowColor = C.gold;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(104, y, 30, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * pr.pct) / 100);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = C.ink;
  ctx.font = `500 15px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${pr.pct}%`, 104, y + 5);
  ctx.textAlign = 'left';
  ctx.font = `400 26px ${SERIF}`;
  ctx.fillText(pr.line, 156, y - 4);
  ctx.fillStyle = C.dim;
  ctx.font = `400 15px ${MONO}`;
  ctx.fillText(countLine(a.counts), 156, y + 24);

  // Legend
  y += 92;
  let x = 72;
  ctx.font = `400 14px ${MONO}`;
  for (const st of ['HOLDS', 'THIN', 'OPEN'] as ClaimState[]) {
    ctx.save();
    if (st === 'OPEN') {
      ctx.strokeStyle = C.coral;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(x + 6, y - 5, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = COLOUR[st];
      ctx.beginPath();
      ctx.arc(x + 6, y - 5, st === 'HOLDS' ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = C.dim;
    ctx.fillText(STATE_SHORT[st], x + 20, y);
    x += 40 + ctx.measureText(STATE_SHORT[st]).width + 20;
  }
  ctx.fillStyle = C.faint;
  ctx.font = `400 12px ${MONO}`;
  ctx.fillText('States from fixed rules. Made in the browser with Asterism.', 72, h - 48);
}

/** Draws the picture and downloads it as a .png. Waits for the fonts first. */
export async function downloadSkyPicture(project: Project, fileBase: string): Promise<void> {
  try {
    await Promise.all(
      ['15px Syncopate', '42px Newsreader', 'italic 24px Newsreader', '15px "IBM Plex Mono"', '500 15px "IBM Plex Mono"'].map((f) =>
        document.fonts.load(f),
      ),
    );
  } catch {
    /* fonts are a nicety: draw with the fallbacks */
  }
  const canvas = document.createElement('canvas');
  drawSkyPicture(canvas, project);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) throw new Error('This browser could not make the picture.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileBase}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
