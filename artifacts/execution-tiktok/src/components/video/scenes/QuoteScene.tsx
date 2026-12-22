import { motion } from 'framer-motion';
import { C, Scene, Stamp, Tag, display, mono, serif, EASE_OUT } from './kit';

// VO 0.4–7.3s: "Here's how. An option opens at 2.00 bid, 2.40 ask. You buy at the ask. 2.40."
function Cell({ label, value, color, delay, from }: { label: string; value: string; color: string; delay: number; from: number }) {
  return (
    <motion.div
      style={{ flex: 1, background: color, color: C.paper, padding: '4vw 4vw 3vw' }}
      initial={{ x: from, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ delay, duration: 0.7, ease: EASE_OUT }}
    >
      <div style={{ ...mono, fontSize: '3.6vw', opacity: 0.85 }}>{label}</div>
      <div style={{ ...display, fontSize: '22vw', marginTop: '2vw' }}>{value}</div>
    </motion.div>
  );
}

export function QuoteScene() {
  return (
    <Scene exit={{ x: '-30%' }}>
      <Tag delay={0.1}>At the open</Tag>
      <motion.div
        style={{ ...serif, fontSize: '11vw', color: C.ink, marginTop: '3vh', lineHeight: 1 }}
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3, duration: 0.7, ease: EASE_OUT }}
      >
        Here's how.
      </motion.div>

      <div style={{ display: 'flex', gap: '2vw', marginTop: '6vh' }}>
        <Cell label="Bid" value="2.00" color={C.bid} delay={1.6} from={-300} />
        <Cell label="Ask" value="2.40" color={C.ask} delay={2.6} from={300} />
      </div>

      {/* spread bracket */}
      <div style={{ position: 'relative', height: '9vh', marginTop: '1vh' }}>
        <motion.div
          style={{ position: 'absolute', left: '25%', right: '25%', top: '2vh', height: '3vh', borderLeft: `0.6vw solid ${C.ink}`, borderRight: `0.6vw solid ${C.ink}`, borderBottom: `0.6vw solid ${C.ink}`, transformOrigin: 'center' }}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ delay: 3.4, duration: 0.6, ease: EASE_OUT }}
        />
        <motion.div
          style={{ ...mono, position: 'absolute', left: 0, right: 0, top: '6vh', textAlign: 'center', fontSize: '4vw', color: C.ink }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 3.8, duration: 0.4 }}
        >
          Spread 0.40
        </motion.div>
      </div>

      <div style={{ marginTop: '5vh', display: 'flex', justifyContent: 'flex-end' }}>
        <Stamp delay={5.6} color={C.ink} rotate={-5} style={{ fontSize: '12vw' }}>
          You pay 2.40
        </Stamp>
      </div>
    </Scene>
  );
}
