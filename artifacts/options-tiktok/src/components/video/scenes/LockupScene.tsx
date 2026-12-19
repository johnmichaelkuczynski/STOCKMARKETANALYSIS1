import { motion } from 'framer-motion';
import { C, MINT_GRAD, Scene, display, gradText, mono } from './kit';

export function LockupScene() {
  return (
    <Scene exit={{ opacity: 0 }}>
      <svg viewBox="0 0 440 220" style={{ width: '84vw', height: '17vh' }}>
        <defs>
          <linearGradient id="lm"><stop stopColor="#2edbbc" /><stop offset="1" stopColor="#adff8a" /></linearGradient>
          <linearGradient id="lh"><stop stopColor="#ffbf58" /><stop offset="1" stopColor="#ff677d" /></linearGradient>
        </defs>
        <motion.path d="M10 110H130" stroke={C.violet} strokeWidth="12" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.4 }} />
        <motion.path d="M130 110Q220 110 260 30H420" stroke="url(#lm)" fill="none" strokeWidth="12" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.4, duration: 0.7 }} />
        <motion.path d="M130 110Q220 110 260 190H420" stroke="url(#lh)" fill="none" strokeWidth="12" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.4, duration: 0.7 }} />
        <motion.circle cx="130" cy="110" r="15" fill={C.paper} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.35, type: 'spring', stiffness: 400, damping: 12 }} />
      </svg>
      <motion.div style={{ ...mono, color: C.mint, fontSize: '3.4vw', marginTop: '4vh' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }}>
        Stock Market Analysis 1
      </motion.div>
      <motion.div style={{ ...display, color: C.paper, fontSize: '17vw', marginTop: '1.4vh' }} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
        Options &amp;<br /><span style={gradText(MINT_GRAD)}>Volatility</span>
      </motion.div>
      <motion.div style={{ fontFamily: 'var(--font-body)', color: C.soft, fontSize: '6vw', marginTop: '2.5vh', lineHeight: 1.15 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1 }}>
        What did the market already price in?
      </motion.div>
      <motion.div style={{ ...mono, alignSelf: 'flex-start', marginTop: '4vh', fontSize: '3.2vw', letterSpacing: '0.06em', color: C.navy, background: C.lime, padding: '1.6vw 3.2vw', borderRadius: 99 }}
        initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.6, type: 'spring', stiffness: 380, damping: 15 }}>
        Try 5 AI interactions free · no account
      </motion.div>
      <motion.div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'auto', ...mono, fontSize: '2.6vw', color: C.soft }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2 }}>
        <span>ZHI Systems</span><span>For education only</span>
      </motion.div>
    </Scene>
  );
}
