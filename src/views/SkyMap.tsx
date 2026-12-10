/*
 * The Sky as a map. It fills the screen; the thesis is at the centre of a
 * 1000 × 1000 sky, and claims sit around it. Everything is drawn in screen
 * space from one view transform, so stars keep the same size and the same
 * large touch target at any zoom.
 *
 * One set of pointer handlers serves mouse, touch and pen:
 *  - drag empty sky to pan (with momentum), wheel or pinch to zoom,
 *    double-tap empty sky to zoom in
 *  - tap a star to open it, tap empty sky to close the card
 *  - drag a star to move it. Moving a star changes its position only.
 */
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type ClaimState, type Project, type StarPosition, STATE_PLAIN, claimName, clip } from '../model';
import { type Assessment } from '../rules';

type View = { x: number; y: number; k: number }; // screen = world * k + (x, y)

const CENTRE = 500;
const MIN_K = 0.12;
const MAX_K = 5;
const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));

/** Room taken at the top by the floating pills and search box. */
export function topInset(w: number): number {
  if (w < 400) return 148; // search + menu, count, then tabs
  if (w < 720) return 112; // search + menu, then count + tabs
  if (w < 1100) return 120; // count + tabs, then search
  return 72; // one row
}

export function defaultView(w: number, h: number): View {
  const top = topInset(w);
  const availH = Math.max(160, h - top - 24);
  const k = Math.min(1.25, Math.max(0.2, Math.min(w - 24, availH) / 960));
  return { k, x: w / 2 - CENTRE * k, y: top + availH / 2 - CENTRE * k };
}

/* ---------------------------------------------------------------- layout */

/**
 * A radial tree: claims directly under the thesis on the first ring, the
 * claims they rest on further out. A claim that two claims rest on is placed
 * once, under the first, and linked to both.
 */
function layout(project: Project, topLevelIds: string[]): Map<string, StarPosition> {
  const byId = new Map(project.claims.map((c) => [c.id, c]));
  const children = new Map<string, string[]>();
  const depth = new Map<string, number>();
  const queue = topLevelIds.map((id) => ({ id, d: 1 }));
  for (const id of topLevelIds) depth.set(id, 1);
  while (queue.length) {
    const { id, d } = queue.shift()!;
    const kids: string[] = [];
    for (const child of byId.get(id)?.restsOnClaimIds ?? []) {
      if (depth.has(child)) continue;
      depth.set(child, d + 1);
      kids.push(child);
      queue.push({ id: child, d: d + 1 });
    }
    children.set(id, kids);
  }

  const weight = new Map<string, number>();
  const w = (id: string): number => {
    if (!weight.has(id)) weight.set(id, Math.max(1, (children.get(id) ?? []).reduce((s, k) => s + w(k), 0)));
    return weight.get(id)!;
  };
  const ring = Math.min(210, 400 / Math.max(1, ...depth.values()));

  const placed = new Map<string, StarPosition>();
  const place = (ids: string[], from: number, to: number) => {
    const total = ids.reduce((s, id) => s + w(id), 0) || 1;
    let at = from;
    for (const id of ids) {
      const span = ((to - from) * w(id)) / total;
      const angle = at + span / 2;
      const r = depth.get(id)! * ring;
      placed.set(id, { x: CENTRE + r * Math.cos(angle), y: CENTRE + r * Math.sin(angle) });
      place(children.get(id) ?? [], at, at + span);
      at += span;
    }
  };
  place(topLevelIds, -Math.PI / 2, (3 * Math.PI) / 2);
  return placed;
}

/** Faint background stars, the same every time, spread well past the sky's edge. */
const DUST = Array.from({ length: 320 }, (_, i) => {
  const r = (n: number) => {
    const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return { x: -1200 + r(1) * 3400, y: -1200 + r(2) * 3400, r: 0.5 + r(3) * 1.1, o: 0.12 + r(4) * 0.4 };
});

/* ------------------------------------------------------------- component */

type Gesture =
  | {
      kind: 'pan' | 'star' | 'thesis';
      id?: string;
      pointerType: string;
      sx: number;
      sy: number;
      start: View;
      startWorld?: StarPosition;
      moved: boolean;
      lastX: number;
      lastY: number;
      lastT: number;
      vx: number;
      vy: number;
    }
  | { kind: 'pinch'; d0: number; m0: { x: number; y: number }; start: View };

export interface SkyMapProps {
  /** The project to draw: the real one, or the preview of it. */
  project: Project;
  a: Assessment;
  /** A claim id, 'thesis', or null. */
  selectedId: string | null;
  /** Claims whose state differs in the preview. */
  previewChanged: Set<string>;
  /** The tour's target: a claim id, 'thesis', or null. */
  highlight: string | null;
  /** Fly to this star (claim id or 'thesis') whenever nonce changes. */
  flyTo: { id: string; nonce: number } | null;
  resetNonce: number;
  /** Height covered by the card at the bottom, in pixels. */
  bottomInset: number;
  /** Extra height covered at the top (the tour bubble, the preview banner). */
  topExtra: number;
  /** Floats at the bottom-left, rising with the controls above a card on phones. */
  bottomLeft?: ReactNode;
  onSelect: (id: string | null) => void;
  onMoveStar: (id: string, p: StarPosition) => void;
}

export function SkyMap(props: SkyMapProps) {
  const { project, a, selectedId, previewChanged, highlight, flyTo, resetNonce, bottomInset, topExtra, bottomLeft, onSelect, onMoveStar } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setViewState] = useState<View | null>(null);
  const viewRef = useRef<View | null>(null);
  const userMoved = useRef(false);
  const anim = useRef<number | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  const setView = (v: View) => {
    viewRef.current = v;
    setViewState(v);
  };

  /* size: refit until the user moves the sky themselves */
  useLayoutEffect(() => {
    const el = wrapRef.current!;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setSize({ w, h });
      if (w && h && (!viewRef.current || !userMoved.current)) setView(defaultView(w, h));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { w, h } = size;
  const top = topInset(w) + topExtra;
  const visibleCentreY = (top + (h - bottomInset)) / 2;

  /* ------------------------------------------------------------ motion */

  /** Where a running animation is heading, so quick repeated taps add up. */
  const animTarget = useRef<View | null>(null);
  const stopAnim = () => {
    if (anim.current) cancelAnimationFrame(anim.current);
    anim.current = null;
    animTarget.current = null;
  };

  /** Animate to a view, moving the point at the screen's centre in a straight line. */
  const animateTo = (to: View, ms = 480) => {
    stopAnim();
    const from = viewRef.current;
    if (!from) return setView(to);
    const sc = { x: w / 2, y: h / 2 };
    const c0 = { x: (sc.x - from.x) / from.k, y: (sc.y - from.y) / from.k };
    const c1 = { x: (sc.x - to.x) / to.k, y: (sc.y - to.y) / to.k };
    const t0 = performance.now();
    animTarget.current = to;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      const k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * e);
      const cx = c0.x + (c1.x - c0.x) * e;
      const cy = c0.y + (c1.y - c0.y) * e;
      setView({ k, x: sc.x - cx * k, y: sc.y - cy * k });
      anim.current = p < 1 ? requestAnimationFrame(step) : null;
      if (p >= 1) animTarget.current = null;
    };
    anim.current = requestAnimationFrame(step);
  };

  const zoomAt = (px: number, py: number, factor: number, animated: boolean) => {
    const v = (anim.current && animTarget.current) || viewRef.current;
    if (!v) return;
    userMoved.current = true;
    const k = clampK(v.k * factor);
    const to = { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k };
    if (animated) animateTo(to, 280);
    else {
      stopAnim();
      setView(to);
    }
  };

  /* ---------------------------------------------------------- positions */

  const base = useMemo(() => layout(project, a.topLevelIds), [project, a.topLevelIds]);
  const worldPos = (id: string): StarPosition | undefined =>
    drag?.id === id ? drag : (project.starPositions[id] ?? base.get(id));

  const focusOn = (id: string) => {
    const v = viewRef.current;
    const p = id === 'thesis' ? { x: CENTRE, y: CENTRE } : worldPos(id);
    if (!v || !p || !w) return;
    userMoved.current = true;
    const k = Math.max(v.k, defaultView(w, h).k);
    animateTo({ k, x: w / 2 - p.x * k, y: visibleCentreY - p.y * k });
  };

  useEffect(() => {
    if (flyTo) focusOn(flyTo.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flyTo?.nonce]);

  useEffect(() => {
    if (!resetNonce || !w) return;
    userMoved.current = false;
    animateTo(defaultView(w, h));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetNonce]);

  // A star just opened, but hidden under the card or off screen: bring it into view.
  const ensured = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedId || !bottomInset || ensured.current === selectedId) {
      if (!selectedId) ensured.current = null;
      return;
    }
    ensured.current = selectedId;
    const v = viewRef.current;
    const p = selectedId === 'thesis' ? { x: CENTRE, y: CENTRE } : worldPos(selectedId);
    if (!v || !p) return;
    const sx = p.x * v.k + v.x;
    const sy = p.y * v.k + v.y;
    if (sy > h - bottomInset - 36 || sy < top + 20 || sx < 24 || sx > w - 24) focusOn(selectedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, bottomInset]);

  /* wheel: zoom at the cursor. Native listener, so it can stop the page scrolling. */
  useEffect(() => {
    const svg = svgRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016));
      zoomAt(e.clientX - r.left, e.clientY - r.top, factor, false);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  });

  /* ------------------------------------------------- state-change pulses */

  const prevStates = useRef<Record<string, ClaimState>>({});
  const [pulses, setPulses] = useState<Record<string, number>>({});
  useEffect(() => {
    const next: Record<string, number> = {};
    const now: Record<string, ClaimState> = { thesis: a.thesis.state };
    for (const c of project.claims) now[c.id] = a.byId[c.id].state;
    for (const [id, st] of Object.entries(now)) {
      if (prevStates.current[id] && prevStates.current[id] !== st) next[id] = performance.now();
    }
    prevStates.current = now;
    if (Object.keys(next).length) setPulses((p) => ({ ...p, ...next }));
  }, [a, project.claims]);

  /* ------------------------------------------------------------ pointers */

  const local = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    stopAnim();
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    svgRef.current!.setPointerCapture(e.pointerId);
    const v = viewRef.current!;

    if (pointers.current.size === 2) {
      const [p1, p2] = [...pointers.current.values()];
      gesture.current = {
        kind: 'pinch',
        d0: Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1,
        m0: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
        start: v,
      };
      setDrag(null);
      return;
    }
    if (pointers.current.size > 2) return;

    const target = e.target as Element;
    const starId = target.closest('[data-star]')?.getAttribute('data-star') ?? undefined;
    const onThesis = !!target.closest('[data-thesis]');
    gesture.current = {
      kind: starId ? 'star' : onThesis ? 'thesis' : 'pan',
      id: starId,
      pointerType: e.pointerType,
      sx: p.x,
      sy: p.y,
      start: v,
      startWorld: starId ? worldPos(starId) : undefined,
      moved: false,
      lastX: p.x,
      lastY: p.y,
      lastT: performance.now(),
      vx: 0,
      vy: 0,
    };
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (!g) return;

    if (g.kind === 'pinch') {
      if (pointers.current.size < 2) return;
      const [p1, p2] = [...pointers.current.values()];
      const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const m = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const k = clampK(g.start.k * (d / g.d0));
      const wx = (g.m0.x - g.start.x) / g.start.k;
      const wy = (g.m0.y - g.start.y) / g.start.k;
      userMoved.current = true;
      setView({ k, x: m.x - wx * k, y: m.y - wy * k });
      return;
    }

    const dx = p.x - g.sx;
    const dy = p.y - g.sy;
    if (!g.moved) {
      if (Math.hypot(dx, dy) < (g.pointerType === 'mouse' ? 4 : 10)) return;
      g.moved = true;
      setHover(null);
    }
    const now = performance.now();
    const dt = now - g.lastT;
    if (dt > 0) {
      g.vx = 0.8 * ((p.x - g.lastX) / dt) + 0.2 * g.vx;
      g.vy = 0.8 * ((p.y - g.lastY) / dt) + 0.2 * g.vy;
    }
    g.lastX = p.x;
    g.lastY = p.y;
    g.lastT = now;

    if (g.kind === 'star' && g.id && g.startWorld) {
      setDrag({ id: g.id, x: g.startWorld.x + dx / g.start.k, y: g.startWorld.y + dy / g.start.k });
    } else {
      userMoved.current = true;
      setView({ ...g.start, x: g.start.x + dx, y: g.start.y + dy });
    }
  };

  const glide = (vx: number, vy: number) => {
    let last = performance.now();
    const step = (t: number) => {
      const dt = t - last;
      last = t;
      const v = viewRef.current!;
      setView({ ...v, x: v.x + vx * dt, y: v.y + vy * dt });
      const decay = Math.pow(0.93, dt / 16);
      vx *= decay;
      vy *= decay;
      anim.current = Math.hypot(vx, vy) > 0.02 ? requestAnimationFrame(step) : null;
    };
    anim.current = requestAnimationFrame(step);
  };

  const endPointer = (e: PointerEvent<SVGSVGElement>, cancelled: boolean) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'pinch') {
      // Lifting one finger of a pinch ends the gesture; no jump to a pan.
      if (pointers.current.size === 0) gesture.current = null;
      return;
    }
    gesture.current = null;
    if (cancelled) {
      setDrag(null);
      return;
    }
    const p = local(e);

    if (!g.moved) {
      if (g.kind === 'star' && g.id) onSelect(selectedId === g.id ? null : g.id);
      else if (g.kind === 'thesis') onSelect(selectedId === 'thesis' ? null : 'thesis');
      else {
        const t = performance.now();
        const last = lastTap.current;
        if (last && t - last.t < 320 && Math.hypot(p.x - last.x, p.y - last.y) < 30) {
          lastTap.current = null;
          zoomAt(p.x, p.y, 2, true);
        } else {
          lastTap.current = { t, x: p.x, y: p.y };
          onSelect(null);
        }
      }
      return;
    }

    if (g.kind === 'star' && g.id && drag) {
      onMoveStar(g.id, { x: Math.round(drag.x * 10) / 10, y: Math.round(drag.y * 10) / 10 });
      setDrag(null);
      return;
    }
    if (g.kind !== 'star' && performance.now() - g.lastT < 80 && Math.hypot(g.vx, g.vy) > 0.1) glide(g.vx, g.vy);
  };

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const target = e.target as Element;
    const starId = target.closest?.('[data-star]')?.getAttribute('data-star');
    if ((e.key === 'Enter' || e.key === ' ') && (starId || target.closest?.('[data-thesis]'))) {
      e.preventDefault();
      onSelect(starId ?? 'thesis');
      return;
    }
    if (e.key === '+' || e.key === '=') zoomAt(w / 2, visibleCentreY, 1.5, true);
    else if (e.key === '-') zoomAt(w / 2, visibleCentreY, 1 / 1.5, true);
    else if (e.key === '0') {
      userMoved.current = false;
      animateTo(defaultView(w, h));
    } else if (e.key === 'Escape') onSelect(null);
  };

  /* -------------------------------------------------------------- render */

  const v = view;
  const toScreen = (p: StarPosition) => ({ x: p.x * v!.k + v!.x, y: p.y * v!.k + v!.y });
  const showLabels = !!v && v.k >= 0.55;
  const thesisScreen = v ? toScreen({ x: CENTRE, y: CENTRE }) : { x: 0, y: 0 };
  const hovered = hover ? project.claims.find((c) => c.id === hover) : undefined;
  const hoverPos = hovered && v ? toScreen(worldPos(hovered.id)!) : null;
  const narrow = w < 760;
  const controlsBottom = (narrow && bottomInset ? bottomInset : 0) + 16;

  return (
    <div className="map" ref={wrapRef}>
      <svg
        ref={svgRef}
        className={`map-svg${drag ? ' dragging' : ''}`}
        width={w}
        height={h}
        role="application"
        aria-label="The sky: your thesis and its claims as stars. Drag to move around, scroll or pinch to zoom."
        data-view={v ? `${v.k.toFixed(4)},${v.x.toFixed(1)},${v.y.toFixed(1)}` : ''}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPointer(e, false)}
        onPointerCancel={(e) => endPointer(e, true)}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => e.preventDefault()}
      >
        {v && (
          <>
            {DUST.map((d, i) => {
              const s = toScreen(d);
              return s.x < -4 || s.y < -4 || s.x > w + 4 || s.y > h + 4 ? null : (
                <circle key={i} cx={s.x} cy={s.y} r={d.r} className="dust" opacity={d.o} />
              );
            })}

            {/* what rests on what */}
            {a.topLevelIds.map((id) => {
              const p = worldPos(id);
              if (!p) return null;
              const s = toScreen(p);
              return (
                <line
                  key={`t-${id}`}
                  x1={thesisScreen.x}
                  y1={thesisScreen.y}
                  x2={s.x}
                  y2={s.y}
                  className={`link link-${a.byId[id].state.toLowerCase()}${selectedId === id || selectedId === 'thesis' ? ' lit' : ''}`}
                />
              );
            })}
            {project.claims.flatMap((c) =>
              c.restsOnClaimIds.map((child) => {
                const p = worldPos(c.id);
                const q = worldPos(child);
                if (!p || !q) return null;
                const s = toScreen(p);
                const t = toScreen(q);
                return (
                  <line
                    key={`${c.id}-${child}`}
                    x1={s.x}
                    y1={s.y}
                    x2={t.x}
                    y2={t.y}
                    className={`link link-${a.byId[child].state.toLowerCase()}${selectedId === c.id || selectedId === child ? ' lit' : ''}`}
                  />
                );
              }),
            )}

            {/* the thesis */}
            <g
              className={`thesis st-${a.thesis.state.toLowerCase()}${selectedId === 'thesis' ? ' is-sel' : ''}`}
              transform={`translate(${thesisScreen.x} ${thesisScreen.y})`}
              data-thesis=""
              data-testid="thesis-star"
              data-state={a.thesis.state}
              role="button"
              tabIndex={0}
              aria-label={`The thesis: ${a.thesis.state}`}
            >
              <circle r={34} className="hit" />
              <circle r={30} className="halo" />
              <path className="core" d="M0 -24 L4.6 -4.6 L24 0 L4.6 4.6 L0 24 L-4.6 4.6 L-24 0 L-4.6 -4.6Z" />
              {selectedId === 'thesis' && <circle r={38} className="sel-ring" />}
              {highlight === 'thesis' && <circle r={44} className="tour-ring" />}
              {pulses.thesis && <circle key={pulses.thesis} r={20} className="pulse" />}
              <text y={50} textAnchor="middle" className="thesis-label">
                THESIS · {a.thesis.state}
              </text>
            </g>

            {/* the claims */}
            {project.claims.map((c) => {
              const p = worldPos(c.id);
              if (!p) return null;
              const s = toScreen(p);
              const st = a.byId[c.id].state;
              const sel = selectedId === c.id;
              const below = s.y >= thesisScreen.y - 4;
              return (
                <g
                  key={c.id}
                  className={`star st-${st.toLowerCase()}${sel ? ' is-sel' : ''}${previewChanged.has(c.id) ? ' is-pv' : ''}${drag?.id === c.id ? ' is-drag' : ''}`}
                  transform={`translate(${s.x} ${s.y})`}
                  data-star={c.id}
                  data-testid={`star-${c.id}`}
                  data-state={st}
                  data-tour-target={highlight === c.id ? '' : undefined}
                  role="button"
                  tabIndex={0}
                  aria-label={`${claimName(c)}: ${st}`}
                  onPointerEnter={(e) => e.pointerType === 'mouse' && !gesture.current && setHover(c.id)}
                  onPointerLeave={() => setHover((h) => (h === c.id ? null : h))}
                >
                  <circle r={24} className="hit" />
                  <circle r={16} className="glow" />
                  <circle r={13} className="aura" />
                  <circle r={8} className="body" />
                  {sel && <circle r={19} className="sel-ring" />}
                  {previewChanged.has(c.id) && <circle r={17} className="pv-ring" />}
                  {highlight === c.id && <circle r={24} className="tour-ring" />}
                  {pulses[c.id] && <circle key={pulses[c.id]} r={10} className="pulse" data-testid={`pulse-${c.id}`} />}
                  {(showLabels || sel || hover === c.id) && (
                    <text y={below ? 31 : -22} textAnchor="middle" className="label">
                      {clip(claimName(c), 30)}
                    </text>
                  )}
                </g>
              );
            })}
            {/* the tour's pointer: a gold arrow over the star to tap */}
            {highlight && highlight !== 'thesis' && worldPos(highlight) && (() => {
              const s = toScreen(worldPos(highlight)!);
              return (
                <g className="tour-arrow" transform={`translate(${s.x} ${s.y - 34})`} data-testid="tour-arrow" aria-hidden="true">
                  <path d="M0 0 L-9 -13 L-3 -13 L-3 -30 L3 -30 L3 -13 L9 -13 Z" />
                </g>
              );
            })()}
          </>
        )}
      </svg>

      {hovered && hoverPos && !drag && (
        <div className="tooltip" style={{ left: hoverPos.x, top: hoverPos.y }} role="tooltip">
          <span>{clip(hovered.text.split('\n')[0], 90)}</span>
          <b className={`tt-${a.byId[hovered.id].state.toLowerCase()}`}>
            {STATE_PLAIN[a.byId[hovered.id].state]} · {a.byId[hovered.id].state}
          </b>
        </div>
      )}

      {bottomLeft && (
        <div className="map-left" style={{ bottom: controlsBottom }}>
          {bottomLeft}
        </div>
      )}

      <div className="map-controls" style={{ bottom: controlsBottom }}>
        <div className="zoom-pair">
          <button type="button" aria-label="Zoom in" onClick={() => zoomAt(w / 2, visibleCentreY, 1.6, true)}>
            +
          </button>
          <button type="button" aria-label="Zoom out" onClick={() => zoomAt(w / 2, visibleCentreY, 1 / 1.6, true)}>
            −
          </button>
        </div>
        <button type="button" className="round" aria-label="Centre on thesis" title="Centre on thesis" onClick={() => focusOn('thesis')}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M12 3.5 13.4 10.6 20.5 12 13.4 13.4 12 20.5 10.6 13.4 3.5 12 10.6 10.6Z" fill="currentColor" />
          </svg>
        </button>
        <button
          type="button"
          className="pill-btn"
          onClick={() => {
            userMoved.current = false;
            animateTo(defaultView(w, h));
          }}
        >
          Reset view
        </button>
      </div>
    </div>
  );
}
