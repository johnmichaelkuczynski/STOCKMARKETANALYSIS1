import { motion } from 'framer-motion';
import { C, Scene, Words, display, mono } from './kit';

export function QuestionScene() {
  return (
    <Scene exit={{ y: -120 }} style={{ justifyContent: 'center' }}>
      <motion.div style={{ ...mono, color: C.navy, fontSize: '3.4vw', opacity: 0.7 }} initial={{ opacity: 0 }} animate={{ opacity: 0.7 }} transition={{ delay: 0.3 }}>
        The question for the next trade
      </motion.div>
      <Words
        text="How far does the stock have to move to justify the premium?"
        delay={0.45}
        step={0.2}
        style={{ ...display, color: C.navy, fontSize: '12.5vw', marginTop: '2.5vh' }}
        wordStyle={(k) => (k === 4 || k === 10 ? { fontStyle: 'italic', color: '#5b2bd1' } : {})}
      />
      <div style={{ position: 'relative', marginTop: '7vh', height: '8vh' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: '3vh', height: '0.5vh', background: 'rgba(10,18,48,0.35)' }} />
        {[0, 25, 50, 75, 100].map((p, k) => (
          <div key={p} style={{ position: 'absolute', left: `${p}%`, top: '2vh', width: 2, height: '2.4vh', background: C.navy }}>
            <span style={{ ...mono, position: 'absolute', top: '3vh', left: 0, transform: 'translateX(-50%)', fontSize: '2.6vw', color: C.navy, letterSpacing: 0 }}>+{k * 2.5}%</span>
          </div>
        ))}
        <motion.div style={{ position: 'absolute', top: '1.6vh', width: '3.4vh', height: '3.4vh', marginLeft: '-1.7vh', borderRadius: '50%', background: C.navy }}
          initial={{ left: '0%' }} animate={{ left: '78%' }} transition={{ delay: 1.2, duration: 2.6, ease: [0.3, 0, 0.2, 1] }} />
      </div>
    </Scene>
  );
}
