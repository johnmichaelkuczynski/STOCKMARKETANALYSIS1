import { motion } from 'framer-motion';
import { C, Scene, Tag, display, mono, serif, EASE_OUT } from './kit';

// VO 0.4–6.9s: "But a sale hits the bid. 2.20. That's a twenty-cent loss per share, twenty dollars a contract."
function Row({ label, value, color, delay }: { label: string; value: string; color: string; delay: number }) {
  return (
    <motion.div
      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: `0.4vw solid ${C.ink}`, padding: '2.2vw 0' }}
      initial={{ opacity: 0, x: 60 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay, duration: 0.55, ease: EASE_OUT }}
    >
      <span style={{ ...mono, fontSize: '4vw', color: C.inkSoft }}>{label}</span>
      <span style={{ ...display, fontSize: '14vw', color }}>{value}</span>
    </motion.div>
  );
}

export function SellScene() {
  return (
    <Scene exit={{ scale: 0.9, y: 0 }} style={{ background: C.paper }}>
      <Tag delay={0.1} color={C.ask}>But you sell at the bid</Tag>
      <motion.div
        style={{ ...serif, fontSize: '10vw', color: C.ink, marginTop: '2vh', lineHeight: 1.05 }}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3, duration: 0.6, ease: EASE_OUT }}
      >
        not the midpoint.
      </motion.div>

      <div style={{ marginTop: '4vh', borderTop: `0.9vw solid ${C.ink}` }}>
        <Row label="Bought (ask)" value="2.40" color={C.ink} delay={0.9} />
        <Row label="Sold (bid)" value="2.20" color={C.bid} delay={1.6} />
        <Row label="Per share" value="−0.20" color={C.ask} delay={2.8} />
      </div>

      <motion.div
        style={{ marginTop: '5vh', background: C.ask, color: C.paper, padding: '4vw 5vw', transformOrigin: 'left' }}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ delay: 4.2, duration: 0.5, ease: EASE_OUT }}
      >
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 4.6, duration: 0.3 }}>
          <div style={{ ...mono, fontSize: '3.6vw' }}>× 100 shares per contract</div>
          <div style={{ ...display, fontSize: '24vw', marginTop: '1.5vw' }}>−$20</div>
        </motion.div>
      </motion.div>
    </Scene>
  );
}
