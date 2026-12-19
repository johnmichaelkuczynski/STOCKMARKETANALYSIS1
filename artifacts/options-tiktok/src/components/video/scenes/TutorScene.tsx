import { motion } from 'framer-motion';
import { useState } from 'react';
import { useSceneTimer } from '@/lib/video';
import { C, Scene, display, mono } from './kit';

const REPLY = 'Good forecast. Now check what implied volatility did after the announcement.';

export function TutorScene() {
  const [chars, setChars] = useState(0);
  const [fresh, setFresh] = useState(false);
  const steps = 26;
  useSceneTimer([
    ...Array.from({ length: steps }, (_, k) => ({ time: 1500 + k * 55, callback: () => setChars(Math.round(((k + 1) / steps) * REPLY.length)) })),
    { time: 3700, callback: () => setFresh(true) },
  ]);
  return (
    <Scene exit={{ y: -80 }}>
      <div style={{ display: 'flex', gap: '2.4vw' }}>
        {['Short', 'Medium', 'Long'].map((l, k) => (
          <motion.span key={l} style={{ ...mono, fontSize: '3vw', padding: '1.2vw 3vw', borderRadius: 99, border: `2px solid ${k === 1 ? C.mint : 'rgba(195,200,240,0.35)'}`, color: k === 1 ? C.mint : C.soft }}
            initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + k * 0.1 }}>
            {l} lecture
          </motion.span>
        ))}
      </div>
      <motion.div style={{ alignSelf: 'flex-end', maxWidth: '74vw', marginTop: '5vh', background: C.ink, color: C.paper, padding: '4vw 5vw', borderRadius: '5vw 5vw 1vw 5vw', fontSize: '5.4vw', lineHeight: 1.2 }}
        initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
        The stock went up, so my call should have gained.
      </motion.div>
      <motion.div style={{ maxWidth: '80vw', marginTop: '2.5vh', background: C.paper, color: C.navy, padding: '4vw 5vw', borderRadius: '5vw 5vw 5vw 1vw', fontSize: '5.4vw', lineHeight: 1.2, minHeight: '20vh' }}
        initial={{ opacity: 0, x: -60 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.2, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
        <div style={{ ...mono, fontSize: '2.8vw', color: '#5b2bd1', marginBottom: '1vh' }}>AI tutor</div>
        {REPLY.slice(0, chars)}
      </motion.div>
      <div style={{ marginTop: '4vh', minHeight: '18vh' }}>
        {fresh && (
          <motion.div style={{ borderRadius: '4vw', padding: '4.5vw 5vw', background: 'linear-gradient(120deg,#2edbbc,#adff8a)', color: C.navy }}
            initial={{ y: 80, rotate: 4, opacity: 0 }} animate={{ y: 0, rotate: -1.5, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 16 }}>
            <div style={{ ...mono, fontSize: '3vw' }}>Fresh case · 2 of 2</div>
            <div style={{ ...display, fontSize: '8.4vw', marginTop: '1vh' }}>New trade. Same question.</div>
          </motion.div>
        )}
      </div>
    </Scene>
  );
}
