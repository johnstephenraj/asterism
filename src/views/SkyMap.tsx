/*
 * The Sky as a map. It fills the screen; the thesis is at the centre of a
 * 1000 × 1000 sky, and claims sit around it. Everything is drawn in screen
 * space from one view transform, so stars keep the same size and the same
 * large touch target at any zoom.
 *
 * One set of pointer handlers serves mouse, touch and pen:
 *  - drag empty sky to pan (with momentum), wheel or pinch to zoom,
 *    double-tap empty sky to zoom in
 *  - tap a star to open it; tap empty sky to close the card, or, with no
 *    card open, to add a point there
 *  - drag a star to move it. Moving a star changes its position only.
 *  - drag from a star's edge handle to connect it to another star. The
 *    starting point backs up the target and stays in place.
 */
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type CSSProperties } from 'react';
import { type Project, type StarPosition, STATE_PLAIN, claimName, claimsAbove, clip } from '../model';
import { CENTRE, layout } from '../layout';
import { type Assessment } from '../rules';
import { connectHintSeen, markConnectHintSeen } from '../store';

type View = { x: number; y: number; k: number }; // screen = world * k + (x, y)

const MIN_K = 0.12;
const MAX_K = 5;
const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));

/** Room taken at the top by the floating pills and search box. */
export function topInset(w: number): number {
  if (w < 720) return 152; // search + menu, then the count, then the views
  if (w < 1200) return 122; // count + views, then search
  return 80; // one row
}

/** How near (in screen pixels) a dragged star must come to another star to connect. */
const CONNECT_RANGE = 34;

export function defaultView(w: number, h: number): View {
  const top = topInset(w);
  const availH = Math.max(160, h - top - 24);
  const k = Math.min(1.25, Math.max(0.2, Math.min(w - 24, availH) / 960));
  return { k, x: w / 2 - CENTRE * k, y: top + availH / 2 - CENTRE * k };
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
      kind: 'pan' | 'star' | 'connect' | 'thesis';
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
  /** Floats at the bottom centre (the + button), always above the card. */
  bottomCentre?: ReactNode;
  /** The words under the big idea star. */
  idea: { kicker: string; text: string };
  /** Points that just turned solid: a small gold burst. Keyed by when. */
  bursts: Record<string, number>;
  /** Links just made ("upper>lower"): they draw themselves in. */
  newLinks: Record<string, number>;
  /** Points just added: they pop in. */
  born: Record<string, number>;
  /** Where a point is about to be added, while its name is typed. */
  pendingSpot: StarPosition | null;
  onSelect: (id: string | null) => void;
  onMoveStar: (id: string, p: StarPosition) => void;
  /** A dragged point was dropped on another: from backs up to. */
  onConnect: (fromId: string, toId: string) => void;
  /** A tap on empty sky. Return true to show the "add here" ripple. */
  onTapEmpty: (world: StarPosition, screen: { x: number; y: number }) => boolean;
  /** The user started moving or zooming the sky. */
  onViewGesture: () => void;
  /** Keep first-time hints back (the tour is talking). */
  quiet?: boolean;
}

export function SkyMap(props: SkyMapProps) {
  const { project, a, selectedId, previewChanged, highlight, flyTo, resetNonce, bottomInset, topExtra, bottomLeft, bottomCentre, quiet } = props;
  const { idea, bursts, newLinks, born, pendingSpot, onSelect, onMoveStar, onConnect, onTapEmpty, onViewGesture } = props;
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
  /** While dragging a star: the star it would connect to if dropped now. */
  const [connectTo, setConnectTo] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [showConnectHint, setShowConnectHint] = useState(() => !connectHintSeen());
  const [ripple, setRipple] = useState<{ x: number; y: number; t: number } | null>(null);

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
  // With a card open on a wide screen the big + sits just above the card,
  // at the bottom centre: keep a star that flies into view clear of it.
  const plusClear = bottomInset && w >= 760 ? 84 : 0;
  const visibleCentreY = (top + (h - bottomInset - plusClear)) / 2;

  // Where the big + is (with its glow). On phones with a card open it sits at
  // the right, just above the card; otherwise at the bottom centre.
  const narrow = w < 760;
  const plusSize = narrow && bottomInset ? 46 : narrow ? 56 : 60;
  const plusCx = narrow && bottomInset ? w - 14 - plusSize / 2 : w / 2;
  const plusCy = h - ((bottomInset || 0) + 16) - plusSize / 2;
  const plusR = plusSize / 2 + 6;
  /** Does a box (centre, half sizes) touch the + zone? */
  const hitsPlus = (x: number, y: number, hw: number, hh: number) =>
    Math.abs(x - plusCx) < plusR + hw && Math.abs(y - plusCy) < plusR + hh;
  /** Which side of a star its connect handle goes: right, unless that is off screen or under the +. */
  const handleDx = (sx: number, sy: number) => (sx + 38 + 16 > w - 4 || hitsPlus(sx + 38, sy, 16, 16) ? -38 : 38);
  /** A selected star, its handle and its name all on screen and clear of the +. */
  const selectionClear = (id: string, sx: number, sy: number) => {
    const c = project.claims.find((x) => x.id === id);
    const half = c ? clip(claimName(c), 30).length * 3.6 : 60;
    const dx = handleDx(sx, sy);
    const ly = sy + (sy >= thesisY() - 4 ? 31 : -22);
    return (
      sx - half >= 4 && sx + half <= w - 4 &&
      sx + dx - 16 >= 0 && sx + dx + 16 <= w &&
      !hitsPlus(sx + dx, sy, 16, 16) && !hitsPlus(sx, sy, 16, 16) && !hitsPlus(sx, ly - 5, half, 9)
    );
  };
  const thesisY = () => (viewRef.current ? CENTRE * viewRef.current.k + viewRef.current.y : 0);

  /* ------------------------------------------------------------ motion */

  /** Where a running animation is heading, so quick repeated taps add up. */
  const animTarget = useRef<View | null>(null);
  const stopAnim = () => {
    if (anim.current) cancelAnimationFrame(anim.current);
    anim.current = null;
    animTarget.current = null;
  };

  /** Animate to a view, moving the point at the screen's centre in a straight line. */
  const animateTo = (to: View, ms = 380) => {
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
  // The ripple shows once, briefly.
  useEffect(() => {
    if (!ripple) return;
    const t = setTimeout(() => setRipple(null), 700);
    return () => clearTimeout(t);
  }, [ripple]);
  const worldPos = (id: string): StarPosition | undefined =>
    drag?.id === id && gesture.current?.kind === 'star' ? drag : (project.starPositions[id] ?? base.get(id));

  const focusOn = (id: string) => {
    const v = viewRef.current;
    const p = id === 'thesis' ? { x: CENTRE, y: CENTRE } : worldPos(id);
    if (!v || !p || !w) return;
    userMoved.current = true;
    const k = Math.max(v.k, defaultView(w, h).k);
    animateTo({ k, x: w / 2 - p.x * k, y: visibleCentreY - p.y * k });
  };

  useEffect(() => {
    if (flyTo) movedForCard.current = null;
    if (flyTo) focusOn(flyTo.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flyTo?.nonce]);

  useEffect(() => {
    if (!resetNonce || !w) return;
    movedForCard.current = null;
    userMoved.current = false;
    animateTo(defaultView(w, h));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetNonce]);

  // A star just opened, but hidden under the card or off screen: bring it into view.
  // If the sky moved by itself to make room, closing the card moves it back,
  // unless the user has moved the sky since.
  const ensured = useRef<string | null>(null);
  const movedForCard = useRef<View | null>(null);
  useEffect(() => {
    if (!selectedId) {
      ensured.current = null;
      if (movedForCard.current) {
        animateTo(movedForCard.current);
        movedForCard.current = null;
      }
      return;
    }
    if (!bottomInset || ensured.current === selectedId) return;
    ensured.current = selectedId;
    const v = viewRef.current;
    const p = selectedId === 'thesis' ? { x: CENTRE, y: CENTRE } : worldPos(selectedId);
    if (!v || !p) return;
    const sx = p.x * v.k + v.x;
    const sy = p.y * v.k + v.y;
    if (sy > h - bottomInset - plusClear - 36 || sy < top + 20 || sx < 24 || sx > w - 24 || (selectedId !== 'thesis' && !selectionClear(selectedId, sx, sy))) {
      if (!movedForCard.current) movedForCard.current = animTarget.current ?? v;
      focusOn(selectedId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, bottomInset]);
  /** The user moved the sky: it stays where they put it. */
  const userGesture = () => {
    movedForCard.current = null;
    onViewGesture();
  };

  /* wheel: zoom at the cursor. Native listener, so it can stop the page scrolling. */
  useEffect(() => {
    const svg = svgRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016));
      userGesture();
      zoomAt(e.clientX - r.left, e.clientY - r.top, factor, false);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  });

  /* ------------------------------------------------- state-change pulses */

  const prevStates = useRef<Record<string, string>>({});
  const [pulses, setPulses] = useState<Record<string, number>>({});
  useEffect(() => {
    const next: Record<string, number> = {};
    const now: Record<string, string> = { thesis: a.thesis.state };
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
      setConnectTo(null);
      userGesture();
      return;
    }
    if (pointers.current.size > 2) return;

    const target = e.target as Element;
    const starId = target.closest('[data-star]')?.getAttribute('data-star') ?? undefined;
    const connecting = !!target.closest('[data-connect-handle]');
    const onThesis = !!target.closest('[data-thesis]');
    gesture.current = {
      kind: starId ? (connecting ? 'connect' : 'star') : onThesis ? 'thesis' : 'pan',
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
      if (g.kind === 'connect' && showConnectHint) {
        setShowConnectHint(false);
        markConnectHintSeen();
      }
      if (g.kind !== 'star') userGesture();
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
    } else if (g.kind === 'connect' && g.id) {
      setDrag({ id: g.id, x: (p.x - g.start.x) / g.start.k, y: (p.y - g.start.y) / g.start.k });
      let best: string | null = null;
      let bestD = CONNECT_RANGE;
      for (const c of project.claims) {
        if (c.id === g.id) continue;
        const q = worldPos(c.id);
        if (!q) continue;
        const d = Math.hypot(q.x * g.start.k + g.start.x - p.x, q.y * g.start.k + g.start.y - p.y);
        if (d < bestD) {
          bestD = d;
          best = c.id;
        }
      }
      setConnectTo(best);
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
      setConnectTo(null);
      return;
    }
    const p = local(e);

    if (!g.moved) {
      if (g.kind === 'star' && g.id) onSelect(selectedId === g.id ? null : g.id);
      else if (g.kind === 'connect') return;
      else if (g.kind === 'thesis') onSelect(selectedId === 'thesis' ? null : 'thesis');
      else {
        const t = performance.now();
        const last = lastTap.current;
        if (last && t - last.t < 320 && Math.hypot(p.x - last.x, p.y - last.y) < 30) {
          lastTap.current = null;
          setRipple(null);
          userGesture();
          zoomAt(p.x, p.y, 2, true);
        } else {
          lastTap.current = { t, x: p.x, y: p.y };
          const v = viewRef.current!;
          const world = { x: Math.round(((p.x - v.x) / v.k) * 10) / 10, y: Math.round(((p.y - v.y) / v.k) * 10) / 10 };
          if (onTapEmpty(world, p)) setRipple({ ...p, t });
        }
      }
      return;
    }

    if ((g.kind === 'star' || g.kind === 'connect') && g.id && drag) {
      if (g.kind === 'connect') { if (connectTo) onConnect(g.id, connectTo); }
      else onMoveStar(g.id, { x: Math.round(drag.x * 10) / 10, y: Math.round(drag.y * 10) / 10 });
      setDrag(null);
      setConnectTo(null);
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

  useEffect(() => {
    const cancelConnect = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || gesture.current?.kind !== 'connect') return;
      e.preventDefault();
      e.stopPropagation();
      gesture.current = null;
      pointers.current.clear();
      setDrag(null);
      setConnectTo(null);
    };
    window.addEventListener('keydown', cancelConnect, true);
    return () => window.removeEventListener('keydown', cancelConnect, true);
  }, []);

  /* -------------------------------------------------------------- render */

  const v = view;
  // The big idea's line fades, like a star name, where the + or the bottom-left
  // controls would cover it, instead of being cut mid-word.
  const ideaRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const centreRef = useRef<HTMLDivElement>(null);
  const [ideaCovered, setIdeaCovered] = useState(false);
  useLayoutEffect(() => {
    const idea = ideaRef.current?.getBoundingClientRect();
    let covered = false;
    if (idea) {
      const blockers = [
        ...(centreRef.current ? [...centreRef.current.querySelectorAll('.plus-btn')] : []),
        ...(leftRef.current ? [...leftRef.current.children] : []),
      ];
      covered = blockers.some((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && idea.left < r.right && r.left < idea.right && idea.top < r.bottom && r.top < idea.bottom;
      });
    }
    if (covered !== ideaCovered) setIdeaCovered(covered);
  });

  const toScreen = (p: StarPosition) => ({ x: p.x * v!.k + v!.x, y: p.y * v!.k + v!.y });
  const showLabels = !!v && v.k >= 0.55;
  const thesisScreen = v ? toScreen({ x: CENTRE, y: CENTRE }) : { x: 0, y: 0 };
  const hovered = hover ? project.claims.find((c) => c.id === hover) : undefined;
  const hoverPos = hovered && v ? toScreen(worldPos(hovered.id)!) : null;
  const controlsBottom = (narrow && bottomInset ? bottomInset : 0) + 16;

  // Star names next to the + fade instead of being covered mid-word.
  const nearPlus = (x: number, y: number, text: string) => {
    const half = text.length * 3.6;
    return x + half > plusCx - plusR && x - half < plusCx + plusR && y + 4 > plusCy - plusR && y - 12 < plusCy + plusR;
  };

  // Focus: a selected point, everything it supports up to the big idea, and
  // the big idea stay bright; what it rests on stays half-bright; the rest dims.
  const focus = useMemo(() => {
    if (!selectedId || selectedId === 'thesis' || !project.claims.some((c) => c.id === selectedId)) return null;
    const path = claimsAbove(project, selectedId);
    path.add(selectedId);
    const near = new Set(project.claims.find((c) => c.id === selectedId)!.restsOnClaimIds);
    return { path, near };
  }, [project, selectedId]);
  const dimmed = (id: string) => !!focus && !focus.path.has(id) && !focus.near.has(id);
  const now = performance.now();
  const dragFrom = drag && gesture.current?.kind === 'connect' ? gesture.current.startWorld : undefined;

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
                  className={`link link-${a.byId[id].state.toLowerCase()}${focus?.path.has(id) || selectedId === 'thesis' ? ' lit' : ''}${focus && !focus.path.has(id) ? ' dim' : ''}`}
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
                    className={`link link-${a.byId[child].state.toLowerCase()}${focus?.path.has(c.id) && focus.path.has(child) ? ' lit' : ''}${focus && !(focus.path.has(c.id) && (focus.path.has(child) || focus.near.has(child))) ? ' dim' : ''}`}
                  />
                );
              }),
            )}

            {/* links just made draw themselves in */}
            {Object.entries(newLinks).map(([key, t]) => {
              if (now - t > 1500) return null;
              const [up, down] = key.split('>');
              if (!project.claims.find((c) => c.id === up)?.restsOnClaimIds.includes(down)) return null;
              const p = worldPos(up);
              const q = worldPos(down);
              if (!p || !q) return null;
              const s = toScreen(p);
              const e = toScreen(q);
              return <line key={`${key}-${t}`} x1={e.x} y1={e.y} x2={s.x} y2={s.y} pathLength={1} className="link-draw" data-testid={`new-link-${key}`} />;
            })}

            {/* while carrying a star: a glowing line from where it was, and to the star it would connect to */}
            {drag && dragFrom && (() => {
              const from = toScreen(dragFrom);
              const at = toScreen(drag);
              const target = connectTo ? worldPos(connectTo) : undefined;
              return (
                <g className="tether-group" aria-hidden="true">
                  <line x1={from.x} y1={from.y} x2={at.x} y2={at.y} className={`tether${target ? ' faint' : ''}`} />
                  {target && (() => {
                    const t = toScreen(target);
                    return <line x1={at.x} y1={at.y} x2={t.x} y2={t.y} className="tether hot" data-testid="tether-target" />;
                  })()}
                </g>
              );
            })()}

            {/* where a point is about to be born */}
            {pendingSpot && (() => {
              const s = toScreen(pendingSpot);
              return (
                <g transform={`translate(${s.x} ${s.y})`} className="pending-spot" data-testid="pending-spot" aria-hidden="true">
                  <circle r={14} />
                  <circle r={4} className="pending-core" />
                </g>
              );
            })()}
            {ripple && now - ripple.t < 700 && (
              <circle key={ripple.t} cx={ripple.x} cy={ripple.y} r={10} className="ripple" data-testid="ripple" aria-hidden="true" />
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
              aria-label={`${idea.kicker}: ${idea.text}`}
            >
              <circle r={34} className="hit" />
              <circle r={30} className="halo" />
              <path className="core" d="M0 -24 L4.6 -4.6 L24 0 L4.6 4.6 L0 24 L-4.6 4.6 L-24 0 L-4.6 -4.6Z" />
              {selectedId === 'thesis' && <circle r={38} className="sel-ring" />}
              {highlight === 'thesis' && <circle r={44} className="tour-ring" />}
              {pulses.thesis && <circle key={pulses.thesis} r={20} className="pulse" />}
            </g>

            {/* the claims */}
            {project.claims.map((c, i) => {
              const p = worldPos(c.id);
              if (!p) return null;
              const s = toScreen(p);
              const st = a.byId[c.id].state;
              const sel = selectedId === c.id;
              const below = s.y >= thesisScreen.y - 4;
              const dim = dimmed(c.id) && !(drag?.id === c.id) && connectTo !== c.id;
              const isNew = born[c.id] && now - born[c.id] < 1200;
              return (
                <g
                  key={c.id}
                  className={`star st-${st.toLowerCase()}${sel ? ' is-sel' : ''}${previewChanged.has(c.id) ? ' is-pv' : ''}${drag?.id === c.id ? ' is-drag' : ''}${dim ? ' is-dim' : ''}${focus?.near.has(c.id) ? ' is-near' : ''}${connectTo === c.id ? ' is-target' : ''}`}
                  transform={`translate(${s.x} ${s.y})`}
                  style={{ '--d': `${(i * 0.61) % 3.6}s` } as CSSProperties}
                  data-star={c.id}
                  data-testid={`star-${c.id}`}
                  data-state={st}
                  data-dim={dim ? '1' : undefined}
                  data-tour-target={highlight === c.id ? '' : undefined}
                  role="button"
                  tabIndex={0}
                  aria-label={`${claimName(c)}: ${st}`}
                  onPointerEnter={(e) => e.pointerType === 'mouse' && !gesture.current && setHover(c.id)}
                  onPointerLeave={() => setHover((h) => (h === c.id ? null : h))}
                >
                  <circle r={24} className="hit" />
                  <g className={`star-inner${isNew ? ' is-born' : ''}`}>
                    <circle r={16} className="glow" />
                    <circle r={13} className="aura" />
                    <circle r={8} className="body" />
                    {sel && <circle r={15} className="sel-ring" />}
                  </g>
                  {previewChanged.has(c.id) && <circle r={17} className="pv-ring" />}
                  {highlight === c.id && <circle r={24} className="tour-ring" />}
                  {connectTo === c.id && <circle r={22} className="target-ring" data-testid="connect-target" />}
                  {pulses[c.id] && <circle key={pulses[c.id]} r={10} className="pulse" data-testid={`pulse-${c.id}`} />}
                  {bursts[c.id] && now - bursts[c.id] < 1500 && (
                    <g key={bursts[c.id]} className="burst" data-testid={`burst-${c.id}`} aria-hidden="true">
                      {Array.from({ length: 12 }, (_, j) => {
                        const ang = (j / 12) * Math.PI * 2 + 0.2;
                        const dist = 26 + (j % 3) * 8;
                        return (
                          <circle
                            key={j}
                            r={j % 2 ? 1.6 : 2.3}
                            style={{ '--dx': `${Math.cos(ang) * dist}px`, '--dy': `${Math.sin(ang) * dist}px` } as CSSProperties}
                          />
                        );
                      })}
                    </g>
                  )}
                  {(showLabels || sel || hover === c.id) && (() => {
                    const ly = below ? 31 : -22;
                    const name = clip(claimName(c), 30);
                    return (
                      <text y={ly} textAnchor="middle" className={`label${!sel && nearPlus(s.x, s.y + ly, name) ? ' near-plus' : ''}`}>
                        {name}
                      </text>
                    );
                  })()}
                  {(sel || hover === c.id) && (
                    // Beside the star, level with it: names sit above or below, so both stay readable.
                    <g data-connect-handle="" className="connect-handle" transform={`translate(${handleDx(s.x, s.y)} 0)`} aria-hidden="true">
                      <circle r={16} className="connect-hit" />
                      <circle r={8} className="connect-dot" />
                      <path d="M-3 0h6m-3 -3v6" />
                    </g>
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

      {showConnectHint && !quiet && !highlight && !drag && (hovered || (selectedId && selectedId !== 'thesis')) && (
        <p className="drag-hint connect-tip" style={{ bottom: bottomInset + 96 }}>Drag from the edge to connect</p>
      )}

      {v && (
        <div ref={ideaRef} className={`idea-label${ideaCovered ? ' near-plus' : ''}`} style={{ left: thesisScreen.x, top: thesisScreen.y + 36 }} data-testid="idea-label">
          <span className="idea-kicker">{idea.kicker}</span>
          <span className="idea-text">{idea.text}</span>
        </div>
      )}

      {drag && (
        <p className="drag-hint" role="status" data-testid="drag-hint">
          {connectTo
            ? `Let go to connect: “${clip(claimName(project.claims.find((c) => c.id === drag.id)!), 28)}” backs up “${clip(claimName(project.claims.find((c) => c.id === connectTo)!), 28)}”`
            : gesture.current?.kind === 'connect' ? 'Drag from the edge to connect. Release on empty sky or press Esc to cancel.' : 'Moving the star only. Drag from its edge handle to connect.'}
        </p>
      )}

      {bottomLeft && (
        <div ref={leftRef} className="map-left" style={{ bottom: controlsBottom }}>
          {bottomLeft}
        </div>
      )}

      {bottomCentre && (
        <div ref={centreRef} className="map-centre" style={{ bottom: (bottomInset || 0) + 16 }}>
          {bottomCentre}
        </div>
      )}

      <div className="map-controls" style={{ bottom: controlsBottom }}>
        <div className="zoom-pair">
          <button type="button" aria-label="Zoom in" onClick={() => (userGesture(), zoomAt(w / 2, visibleCentreY, 1.6, true))}>
            +
          </button>
          <button type="button" aria-label="Zoom out" onClick={() => (userGesture(), zoomAt(w / 2, visibleCentreY, 1 / 1.6, true))}>
            −
          </button>
        </div>
        <button type="button" className="round" aria-label="Centre on thesis" title="Centre on thesis" onClick={() => (userGesture(), focusOn('thesis'))}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M12 3.5 13.4 10.6 20.5 12 13.4 13.4 12 20.5 10.6 13.4 3.5 12 10.6 10.6Z" fill="currentColor" />
          </svg>
        </button>
        <button
          type="button"
          className="pill-btn"
          onClick={() => {
            userGesture();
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
