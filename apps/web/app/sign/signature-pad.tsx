'use client';
import { SIGN_BOX } from '@opshub/shared';
import { Button } from '@opshub/ui';
import { useRef, type PointerEvent } from 'react';

export type Strokes = Array<Array<[number, number]>>;
// The API's limits (SignContractInput).
const MAX_STROKES = 80;
const MAX_POINTS = 1500;
const within = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(n)));

/** Sign with a finger, pen or mouse. Points are kept in SIGN_BOX units, whatever the size on screen. */
export function SignaturePad({ value, onChange }: { value: Strokes; onChange: (s: Strokes) => void }) {
  const drawing = useRef<number | null>(null);
  // Several moves can come before the next render, so the newest strokes are kept here.
  const latest = useRef(value);
  latest.current = value;
  const set = (s: Strokes) => {
    latest.current = s;
    onChange(s);
  };
  const at = (e: PointerEvent<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [within(((e.clientX - r.left) / r.width) * SIGN_BOX.w, SIGN_BOX.w), within(((e.clientY - r.top) / r.height) * SIGN_BOX.h, SIGN_BOX.h)];
  };
  const stop = () => {
    drawing.current = null;
  };
  return (
    <div>
      <svg
        role="img"
        aria-label="Signature box: draw with your finger or mouse"
        data-testid="signature-pad"
        viewBox={`0 0 ${SIGN_BOX.w} ${SIGN_BOX.h}`}
        className="w-full cursor-crosshair touch-none rounded-md border border-border-strong bg-canvas"
        onPointerDown={(e) => {
          if (drawing.current !== null || latest.current.length >= MAX_STROKES) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = e.pointerId;
          set([...latest.current, [at(e)]]);
        }}
        onPointerMove={(e) => {
          if (drawing.current !== e.pointerId) return;
          const all = latest.current;
          const line = all.at(-1)!;
          const p = at(e);
          const last = line.at(-1)!;
          if (line.length >= MAX_POINTS || (p[0] === last[0] && p[1] === last[1])) return;
          set([...all.slice(0, -1), [...line, p]]);
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
      >
        <line x1="24" x2={SIGN_BOX.w - 24} y1="160" y2="160" className="stroke-border" strokeWidth="2" />
        {value.map((s, i) => (
          <polyline key={i} points={(s.length > 1 ? s : [s[0]!, [s[0]![0] + 1, s[0]![1]]]).map((p) => p.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        ))}
      </svg>
      <Button type="button" variant="link" size="inline" className="mt-1" disabled={!value.length} onClick={() => set([])}>
        Clear
      </Button>
    </div>
  );
}
