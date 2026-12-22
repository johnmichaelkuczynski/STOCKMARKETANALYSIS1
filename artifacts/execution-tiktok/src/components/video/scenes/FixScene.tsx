import { motion } from 'framer-motion';
import { C, Scene, Tag, Words, display, mono, serif, EASE_OUT } from './kit';

// VO 0.4–6.9s: "The fix? Offer the midpoint. A limit at 2.20 caps what you pay. It just might never fill."
export function FixScene() {
  return (
    <Scene exit={{ y: '20%' }} style={{ background: C.ink }}>
      <Tag delay={0.1} color={C.mid}>The fix</Tag>
      <Words text="Offer the" delay={0.6} style={{ ...display, fontSize: '17vw', color: C.paper, marginTop: '3vh' }} />
      <Words text="midpoint." delay={0.9} style={{ ...display, fontSize: '17vw', color: C.mid }} />

      {/* order ticket */}
      <motion.div
        style={{ marginTop: '5vh', background: C.paper, padding: '5vw', position: 'relative' }}
        initial={{ y: 200, opacity: 0, rotate: 4 }}
        animate={{ y: 0, opacity: 1, rotate: -1.5 }}
        transition={{ delay: 2.0, duration: 0.8, ease: EASE_OUT }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', ...mono, fontSize: '3.4vw', color: C.inkSoft }}>
          <span>Buy to open</span>
          <span>Limit</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '3vw', marginTop: '2vw' }}>
          <span style={{ ...display, fontSize: '22vw', color: C.ink }}>2.20</span>
          <span style={{ ...mono, fontSize: '3.6vw', color: C.bid }}>bid 2.00 · ask 2.40</span>
        </div>
        <motion.div
          style={{ ...mono, fontSize: '4vw', color: C.gain, marginTop: '2vw' }}
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 3.4, duration: 0.4 }}
        >
          ✓ Caps what you pay
        </motion.div>
      </motion.div>

      {/* pending: never completes */}
      <motion.div
        style={{ display: 'flex', alignItems: 'center', gap: '4vw', marginTop: '4vh' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 4.8, duration: 0.4 }}
      >
        <svg viewBox="0 0 40 40" style={{ width: '14vw', flexShrink: 0 }}>
          <circle cx="20" cy="20" r="16" stroke="rgba(239,233,220,0.2)" strokeWidth="4" fill="none" />
          <motion.circle
            cx="20" cy="20" r="16" stroke={C.mid} strokeWidth="4" fill="none" strokeLinecap="round"
            style={{ rotate: -90, transformOrigin: '50% 50%' }}
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 0.62 }}
            transition={{ delay: 4.9, duration: 1.8, ease: [0.2, 0.8, 0.2, 1] }}
          />
        </svg>
        <div>
          <div style={{ ...mono, fontSize: '3.4vw', color: C.mid }}>Status: working</div>
          <div style={{ ...serif, fontSize: '8.5vw', color: C.paper, lineHeight: 1 }}>might never fill.</div>
        </div>
      </motion.div>
    </Scene>
  );
}
