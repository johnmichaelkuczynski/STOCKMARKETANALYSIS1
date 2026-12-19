import { motion } from 'framer-motion';
import { C, MINT_GRAD, Scene, display, gradText, mono } from './kit';

export function HookScene() {
  return (
    <Scene exit={{ scale: 1.06 }}>
      <motion.div style={{ ...mono, color: C.mint, fontSize: '3.6vw' }} initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1, duration: 0.5 }}>
        The stock · after earnings
      </motion.div>
      <svg viewBox="0 0 400 300" style={{ position: 'absolute', left: 0, right: 0, bottom: '24vh', width: '100%', height: '46vh' }} preserveAspectRatio="none">
        <defs>
          <linearGradient id="hk" x1="0" x2="1"><stop stopColor="#2edbbc" /><stop offset="1" stopColor="#adff8a" /></linearGradient>
        </defs>
        <motion.path d="M0 250 L60 238 L110 246 L160 230 L200 236 L215 120 L270 104 L320 112 L400 70" fill="none" stroke="url(#hk)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: [0.45, 0, 0.2, 1] }} />
        <motion.circle cx="215" cy="120" r="9" fill={C.paper} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.95, type: 'spring', stiffness: 400, damping: 14 }} />
      </svg>
      <motion.div
        style={{ ...display, ...gradText(MINT_GRAD), fontSize: '36vw', letterSpacing: '0.03em', whiteSpace: 'nowrap', paddingRight: '0.06em', alignSelf: 'flex-start', maxWidth: '100%', marginTop: '6vh', transformOrigin: '0% 100%' }}
        initial={{ scale: 0.7, opacity: 0, y: 40 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ delay: 0.35, type: 'spring', stiffness: 260, damping: 26 }}
      >
        +5%
      </motion.div>
      <motion.div style={{ ...display, fontWeight: 700, color: C.paper, fontSize: '7vw', letterSpacing: '-0.02em' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.1, duration: 0.5 }}>
        You called it.
      </motion.div>
    </Scene>
  );
}
