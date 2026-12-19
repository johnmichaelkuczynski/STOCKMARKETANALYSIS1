import { motion } from 'framer-motion';
import type { CSSProperties, ReactNode } from 'react';

export const C = {
  navy: '#0a1230',
  ink: '#24255d',
  mint: '#71f5ce',
  lime: '#adff8a',
  violet: '#a09fff',
  amber: '#ffbf58',
  heat: '#ff677d',
  paper: '#f3f4ff',
  soft: '#c3c8f0',
};
export const MINT_GRAD = 'linear-gradient(90deg,#2edbbc,#adff8a)';
export const HEAT_GRAD = 'linear-gradient(90deg,#ffbf58,#ff677d)';
export const display: CSSProperties = { fontFamily: 'var(--font-display)', fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 0.95 };
export const mono: CSSProperties = { fontFamily: 'var(--font-mono)', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase' };
export const gradText = (g: string): CSSProperties => ({ backgroundImage: g, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' });

export function Scene({ children, exit, style }: { children: ReactNode; exit?: Record<string, number>; style?: CSSProperties }) {
  return (
    <motion.div
      className="absolute inset-0 flex flex-col"
      style={{ padding: '22vh 8vw 20vh', ...style }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.35 } }}
      exit={{ opacity: 0, ...(exit ?? { y: -60 }), transition: { duration: 0.45, ease: [0.7, 0, 0.84, 0] } }}
    >
      {children}
    </motion.div>
  );
}

export function Words({ text, delay = 0, step = 0.07, style, wordStyle }: { text: string; delay?: number; step?: number; style?: CSSProperties; wordStyle?: (i: number) => CSSProperties }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: '0.24em', ...style }}>
      {text.split(' ').map((w, i) => (
        <span key={i} style={{ overflow: 'hidden', display: 'inline-block', paddingBottom: '0.08em' }}>
          <motion.span
            style={{ display: 'inline-block', ...(wordStyle?.(i) ?? {}) }}
            initial={{ y: '110%' }}
            animate={{ y: '0%' }}
            transition={{ delay: delay + i * step, duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          >
            {w}
          </motion.span>
        </span>
      ))}
    </div>
  );
}
