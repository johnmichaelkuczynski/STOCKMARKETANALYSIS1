import { motion } from 'framer-motion';
import { useState } from 'react';
import { useSceneTimer } from '@/lib/video';
import { C, HEAT_GRAD, MINT_GRAD, Scene, Words, display, gradText, mono } from './kit';

const VALUES = ['4.80', '4.52', '4.17', '3.86', '3.54', '3.31', '3.12'];

export function TwistScene() {
  const [i, setI] = useState(0);
  useSceneTimer(VALUES.slice(1).map((_, k) => ({ time: 700 + k * 170, callback: () => setI(k + 1) })));
  return (
    <Scene>
      <motion.div style={{ display: 'flex', alignItems: 'center', gap: '3vw' }} initial={{ opacity: 0, y: 60, scale: 1.4 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
        <span style={{ ...display, ...gradText(MINT_GRAD), fontSize: '14vw' }}>+5%</span>
        <span style={{ ...mono, color: C.soft, fontSize: '3vw' }}>stock</span>
      </motion.div>
      <motion.div
        style={{ marginTop: '4vh', borderRadius: '4vw', padding: '5vw', background: 'rgba(255,103,125,0.08)', border: '2px solid rgba(255,103,125,0.45)' }}
        initial={{ y: 120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.25, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      >
        <div style={{ ...mono, color: C.heat, fontSize: '3.4vw' }}>Your call option</div>
        <div style={{ ...display, ...gradText(HEAT_GRAD), fontSize: '26vw', fontVariantNumeric: 'tabular-nums' }}>${VALUES[i]}</div>
        <svg viewBox="0 0 300 80" style={{ width: '100%', height: '7vh' }} preserveAspectRatio="none">
          <motion.path d="M0 10 L60 14 L110 28 L170 40 L230 58 L300 72" fill="none" stroke={C.heat} strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.7, duration: 1.1 }} />
        </svg>
        <div style={{ ...mono, color: C.soft, fontSize: '2.8vw', marginTop: '1vh' }}>was $4.80 yesterday · illustration</div>
      </motion.div>
      <Words text="So why did the call lose money?" delay={0.9} step={0.09} style={{ ...display, color: C.paper, fontSize: '11vw', marginTop: '4vh' }}
        wordStyle={(k) => (k >= 5 ? { color: C.heat } : {})} />
    </Scene>
  );
}
