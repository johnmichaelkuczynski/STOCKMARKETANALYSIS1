import { motion } from 'framer-motion';
import { C, Scene, Words, display, mono, EASE_OUT } from './kit';

// VO 0.4–6.3s: "The spread is a real cost. Price every order. Lesson two: execution." Hold to 7.4s.
export function OutroScene() {
  return (
    <Scene exit={{ opacity: 0 }} style={{ justifyContent: 'center' }}>
      <div style={{ display: 'flex', gap: '1.5vw', marginBottom: '4vh' }}>
        {[C.bid, C.mid, C.ask].map((c, i) => (
          <motion.div
            key={c}
            style={{ flex: 1, height: '2.4vw', background: c, transformOrigin: 'left' }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: 0.2 + i * 0.12, duration: 0.6, ease: EASE_OUT }}
          />
        ))}
      </div>
      <Words text="The spread" delay={0.4} style={{ ...display, fontSize: '19vw', color: C.ink }} />
      <Words text="is a cost." delay={0.7} style={{ ...display, fontSize: '19vw', color: C.ask }} />
      <motion.div
        style={{ ...display, fontSize: '11vw', color: C.paper, background: C.ink, padding: '3vw 4vw 2vw', marginTop: '4vh', alignSelf: 'flex-start' }}
        initial={{ clipPath: 'inset(0 100% 0 0)' }}
        animate={{ clipPath: 'inset(0 0% 0 0)' }}
        transition={{ delay: 2.4, duration: 0.6, ease: EASE_OUT }}
      >
        Price every order.
      </motion.div>
      <motion.div
        style={{ marginTop: '7vh', borderTop: `0.5vw solid ${C.ink}`, paddingTop: '3vw' }}
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 4.4, duration: 0.6, ease: EASE_OUT }}
      >
        <div style={{ ...mono, fontSize: '3.4vw', color: C.inkSoft }}>Stock Market Analysis 7 · Lesson 2</div>
        <div style={{ ...display, fontSize: '9vw', color: C.ink, marginTop: '1.5vw' }}>Execution</div>
      </motion.div>
    </Scene>
  );
}
