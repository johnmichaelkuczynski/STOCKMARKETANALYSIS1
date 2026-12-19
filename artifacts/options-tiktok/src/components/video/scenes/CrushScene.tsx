import { motion } from 'framer-motion';
import { useState } from 'react';
import { useSceneTimer } from '@/lib/video';
import { C, HEAT_GRAD, Scene, display, gradText, mono } from './kit';

const ROWS = [
  { label: 'Stock rose', sign: '+', color: C.lime },
  { label: 'Volatility fell', sign: '−', color: C.heat },
  { label: 'Time passed', sign: '−', color: C.amber },
];

export function CrushScene() {
  const [phase, setPhase] = useState(0);
  useSceneTimer([
    { time: 3600, callback: () => setPhase(1) },
    { time: 5000, callback: () => setPhase(2) },
  ]);
  const crushed = phase >= 1;
  return (
    <Scene exit={{ scale: 0.9 }}>
      <div style={{ ...mono, color: C.violet, fontSize: '3.4vw' }}>Implied volatility</div>
      <div style={{ display: 'flex', gap: '6vw', marginTop: '2vh', alignItems: 'flex-end' }}>
        <div style={{ position: 'relative', width: '26vw', height: '34vh', borderRadius: '3vw', background: 'rgba(160,159,255,0.12)', overflow: 'hidden' }}>
          <motion.div
            style={{ position: 'absolute', inset: 0, transformOrigin: '50% 100%', background: crushed ? HEAT_GRAD : 'linear-gradient(0deg,#a09fff,#71f5ce)' }}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: crushed ? 0.34 : 1 }}
            transition={crushed ? { type: 'spring', stiffness: 260, damping: 16 } : { delay: 0.3, duration: 2.3, ease: [0.3, 0, 0.2, 1] }}
          />
          {crushed && (
            <motion.div style={{ position: 'absolute', left: 0, right: 0, height: '0.6vh', background: C.paper }} initial={{ top: '0%' }} animate={{ top: '100%' }} transition={{ duration: 0.45, ease: 'easeIn' }} />
          )}
        </div>
        <div style={{ flex: 1, paddingBottom: '1vh' }}>
          <motion.div style={{ ...display, color: C.paper, fontSize: '9.5vw' }} animate={{ opacity: crushed ? 0.3 : 1 }} initial={{ opacity: 0 }} transition={{ duration: 0.5 }}>
            You paid for uncertainty.
          </motion.div>
          {crushed && (
            <motion.div style={{ ...mono, color: C.amber, fontSize: '3.2vw', marginTop: '2vh' }} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
              Earnings out ·
            </motion.div>
          )}
        </div>
      </div>
      <div style={{ height: '13vw', marginTop: '3vh' }}>
        {crushed && (
          <motion.div style={{ ...display, ...gradText(HEAT_GRAD), fontSize: '19vw' }} initial={{ scale: 1.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }}>
            IV CRUSH
          </motion.div>
        )}
      </div>
      <div style={{ marginTop: '5vh', display: 'flex', flexDirection: 'column', gap: '1.6vh' }}>
        {phase >= 2 && ROWS.map((r, k) => (
          <motion.div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: '2px solid rgba(195,200,240,0.18)', paddingBottom: '1.2vh' }}
            initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: k * 0.22, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
            <span style={{ ...display, fontWeight: 700, color: C.paper, fontSize: '7vw', letterSpacing: '-0.02em' }}>{r.label}</span>
            <span style={{ ...display, color: r.color, fontSize: '11vw' }}>{r.sign}</span>
          </motion.div>
        ))}
      </div>
    </Scene>
  );
}
