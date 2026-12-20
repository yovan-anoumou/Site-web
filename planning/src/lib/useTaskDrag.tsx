import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Glisser-déposer d'une tâche sur la timeline du jour (doigt ou souris).
 * - On démarre depuis une poignée (touch-action: none, donc pas de défilement parasite).
 * - Au lâcher, si le doigt est au-dessus de la colonne, on calcule l'heure (pas de 15 min).
 * - Près des bords de l'écran, la page défile toute seule.
 */
export interface DragInfo {
  taskId: string;
  title: string;
  color: string;
  duration: number;
  /** Décalage entre le doigt et le haut du bloc (0 depuis la liste « Sans heure »). */
  offsetY: number;
}

interface Options {
  column: () => HTMLElement | null;
  scroller: () => HTMLElement | null;
  startHour: number;
  endHour: number;
  hourHeight: number;
  onDrop: (taskId: string, minutes: number) => void;
}

export function useTaskDrag(opts: Options) {
  const [drag, setDrag] = useState<(DragInfo & { x: number; y: number }) | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  /** Minutes depuis minuit visées par le doigt, ou null hors de la timeline. */
  const minutesAt = useCallback((clientX: number, clientY: number, info: DragInfo) => {
    const o = optsRef.current;
    const col = o.column();
    if (!col) return null;
    const r = col.getBoundingClientRect();
    if (clientX < r.left - 60 || clientX > r.right || clientY < r.top - 20 || clientY > r.bottom) return null;
    const raw = ((clientY - info.offsetY - r.top) / o.hourHeight) * 60 + o.startHour * 60;
    const snapped = Math.round(raw / 15) * 15;
    return Math.min(Math.max(snapped, o.startHour * 60), o.endHour * 60 - info.duration);
  }, []);

  const start = useCallback(
    (e: React.PointerEvent, info: DragInfo) => {
      e.preventDefault();
      e.stopPropagation();
      setDrag({ ...info, x: e.clientX, y: e.clientY });

      const move = (ev: PointerEvent) => {
        setDrag((d) => (d ? { ...d, x: ev.clientX, y: ev.clientY } : d));
        const sc = optsRef.current.scroller();
        if (sc) {
          if (ev.clientY < 110) sc.scrollBy(0, -14);
          else if (ev.clientY > window.innerHeight - 90) sc.scrollBy(0, 14);
        }
      };
      const end = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', cancel);
        const m = minutesAt(ev.clientX, ev.clientY, info);
        if (m !== null) optsRef.current.onDrop(info.taskId, m);
        setDrag(null);
      };
      const cancel = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', cancel);
        setDrag(null);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', cancel);
    },
    [minutesAt],
  );

  // Pendant un glisser, on bloque la sélection de texte.
  useEffect(() => {
    document.body.style.userSelect = drag ? 'none' : '';
  }, [drag]);

  const target = drag ? minutesAt(drag.x, drag.y, drag) : null;
  return { drag, target, start };
}

/** Vignette qui suit le doigt, avec l'heure visée. */
export function DragGhost({
  drag,
  target,
  hourHeight,
}: {
  drag: (DragInfo & { x: number; y: number }) | null;
  target: number | null;
  hourHeight: number;
}) {
  if (!drag) return null;
  const h = Math.max((drag.duration / 60) * hourHeight, 40);
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return (
    <div
      className="pointer-events-none fixed left-14 right-4 z-50 rounded-xl px-3 py-2 shadow-2xl"
      style={{
        top: drag.y - drag.offsetY,
        height: h,
        background: `${drag.color}55`,
        border: `2px solid ${drag.color}`,
        backdropFilter: 'blur(6px)',
      }}
    >
      <div className="truncate text-[15px] font-semibold">{drag.title}</div>
      <div className="text-[13px] font-semibold tabular-nums" style={{ color: drag.color }}>
        {target !== null ? `${hhmm(target)} – ${hhmm(target + drag.duration)}` : 'Lâche sur la timeline'}
      </div>
    </div>
  );
}
