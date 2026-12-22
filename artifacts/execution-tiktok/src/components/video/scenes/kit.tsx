import { motion } from 'framer-motion';
import type { CSSProperties, ReactNode } from 'react';

export const C = {
  paper: '#efe9dc',
  paperDeep: '#e2dac8',
  ink: '#1c1a26',
  inkSoft: '#4a4556',
  muted: '#8a8272',
  ask: '#e5482b',
  bid: '#2b4fd8',
  mid: '#f2b632',
  gain: '#1f8a5b',
};

export const EASE_OUT = [0.16, 1, 0.3, 1] as const;
export const EASE_IN = [0.7, 0, 0.84, 0] as const;

export const display: CSSProperties = {
  fontFamily: 'var(--font-display)',
  fontWeight: 900,
  fontStretch: '72%',
  letterSpacing: '-0.035em',
  lineHeight: 0.88,
  textTransform: 'uppercase',
};
export const mono: CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontWeight: 700,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
};
export const serif: CSSProperties = { fontFamily: "'Instrument Serif', serif", fontStyle: 'italic', fontWeight: 400 };

export function Scene({ children, exit, style }: { children: ReactNode; exit?: Record<string, number | string>; style?: CSSProperties }) {
  return (
    <motion.div
      className="absolute inset-0 flex flex-col"
      style={{ padding: '17vh 8vw 18vh', ...style }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.3 } }}
      exit={{ opacity: 0, ...(exit ?? { y: -80 }), transition: { duration: 0.45, ease: EASE_IN } }}
    >
      {children}
    </motion.div>
  );
}

export function Words({ text, delay = 0, step = 0.08, style, wordStyle }: { text: string; delay?: number; step?: number; style?: CSSProperties; wordStyle?: (i: number) => CSSProperties }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: '0.22em', ...style }}>
      {text.split(' ').map((w, i) => (
        <span key={i} style={{ overflow: 'hidden', display: 'inline-block', paddingBottom: '0.06em' }}>
          <motion.span
            style={{ display: 'inline-block', ...(wordStyle?.(i) ?? {}) }}
            initial={{ y: '110%' }}
            animate={{ y: '0%' }}
            transition={{ delay: delay + i * step, duration: 0.6, ease: EASE_OUT }}
          >
            {w}
          </motion.span>
        </span>
      ))}
    </div>
  );
}

/** Small mono label with a leading rule. */
export function Tag({ children, delay = 0, color = C.inkSoft }: { children: ReactNode; delay?: number; color?: string }) {
  return (
    <motion.div
      style={{ ...mono, fontSize: '3.4vw', color, display: 'flex', alignItems: 'center', gap: '2vw' }}
      initial={{ opacity: 0, x: -30 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay, duration: 0.5, ease: EASE_OUT }}
    >
      <span style={{ width: '7vw', height: '0.6vw', background: color, display: 'inline-block' }} />
      {children}
    </motion.div>
  );
}

/** Rubber stamp that slams in. */
export function Stamp({ children, delay, color, rotate = -8, style }: { children: ReactNode; delay: number; color: string; rotate?: number; style?: CSSProperties }) {
  return (
    <motion.div
      style={{
        ...display,
        color,
        border: `1.1vw solid ${color}`,
        padding: '1.6vw 3.6vw 1vw',
        display: 'inline-block',
        ...style,
      }}
      initial={{ opacity: 0, scale: 2.6, rotate: rotate - 10 }}
      animate={{ opacity: 1, scale: 1, rotate }}
      transition={{ delay, type: 'spring', stiffness: 420, damping: 22 }}
    >
      {children}
    </motion.div>
  );
}
