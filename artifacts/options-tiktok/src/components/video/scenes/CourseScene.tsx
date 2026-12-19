import { motion } from 'framer-motion';
import { C, MINT_GRAD, Scene, Words, display, gradText, mono } from './kit';

const SESSIONS = [
  { n: '01', t: 'Pricing and the Greeks', q: 'Why did my call lose money?', c: C.mint },
  { n: '02', t: 'Implied vs. realized volatility', q: 'Was it expensive to begin with?', c: C.violet },
  { n: '03', t: 'The final challenge', q: 'Does my reasoning hold up?', c: C.amber },
];

export function CourseScene() {
  return (
    <Scene exit={{ x: -80 }}>
      <motion.div style={{ ...mono, color: C.mint, fontSize: '3.4vw' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
        Stock Market Analysis 1
      </motion.div>
      <Words text="Options &" delay={0.3} style={{ ...display, color: C.paper, fontSize: '17vw', marginTop: '1.5vh' }} />
      <Words text="Volatility" delay={0.45} style={{ ...display, fontSize: '17vw' }} wordStyle={() => gradText(MINT_GRAD)} />
      <div style={{ marginTop: '4vh', display: 'flex', flexDirection: 'column', gap: '2.2vh' }}>
        {SESSIONS.map((s, k) => (
          <motion.div key={s.n} style={{ display: 'flex', gap: '4vw', alignItems: 'flex-start', paddingLeft: '4vw', borderLeft: `1.2vw solid ${s.c}` }}
            initial={{ opacity: 0, x: 90 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.6 + k * 0.55, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
            <span style={{ ...mono, color: s.c, fontSize: '4vw', paddingTop: '0.6vh' }}>{s.n}</span>
            <div>
              <div style={{ ...display, fontWeight: 700, color: C.paper, fontSize: '6.6vw', letterSpacing: '-0.02em', lineHeight: 1.05 }}>{s.t}</div>
              <div style={{ fontFamily: 'var(--font-body)', color: C.soft, fontSize: '4vw', marginTop: '0.6vh' }}>{s.q}</div>
            </div>
          </motion.div>
        ))}
      </div>
      <motion.div style={{ ...mono, alignSelf: 'flex-start', marginTop: '4vh', fontSize: '3.4vw', color: C.navy, background: C.lime, padding: '1.4vw 3vw', borderRadius: '99px' }}
        initial={{ scale: 0, rotate: -6 }} animate={{ scale: 1, rotate: -3 }} transition={{ delay: 3.6, type: 'spring', stiffness: 380, damping: 14 }}>
        One day · Interactive
      </motion.div>
    </Scene>
  );
}
