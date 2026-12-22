import { motion } from 'framer-motion';
import { useState } from 'react';
import { useSceneTimer } from '@/lib/video';
import { C, Scene, Tag, display, mono, EASE_OUT } from './kit';

// VO 0.4–7.3s: "Later, the quote is 2.20 bid, 2.60 ask. The midpoint rose, from 2.20 to 2.40."
// Ladder 1.90 → 2.70. Price p maps to vertical % from top.
const TOP = 2.7;
const BOT = 1.9;
const y = (p: number) => ((TOP - p) / (TOP - BOT)) * 100;
const TICKS = [2.7, 2.6, 2.5, 2.4, 2.3, 2.2, 2.1, 2.0, 1.9];
const MOVE = { delay: 0.2, duration: 1.6, ease: [0.65, 0, 0.35, 1] as const };

export function RiseScene() {
  const [moved, setMoved] = useState(false);
  useSceneTimer([{ time: 2200, callback: () => setMoved(true) }]);
  const bid = moved ? 2.2 : 2.0;
  const ask = moved ? 2.6 : 2.4;
  const mid = (bid + ask) / 2;

  return (
    <Scene exit={{ y: '-25%' }}>
      <Tag delay={0.1}>Later that week</Tag>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: '2vh' }}>
        <div style={{ ...display, fontSize: '15vw', color: C.ink }}>Midpoint</div>
        <motion.div
          key={moved ? 'm2' : 'm1'}
          style={{ ...display, fontSize: '15vw', color: C.mid, WebkitTextStroke: `0.5vw ${C.ink}` }}
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.5, ease: EASE_OUT }}
        >
          {mid.toFixed(2)}
        </motion.div>
      </div>

      <div style={{ position: 'relative', flex: 1, marginTop: '4vh', marginLeft: '16vw' }}>
        {TICKS.map((t, i) => (
          <motion.div
            key={t}
            style={{ position: 'absolute', left: '-16vw', right: 0, top: `${y(t)}%`, display: 'flex', alignItems: 'center', gap: '2vw' }}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.3 + i * 0.05, duration: 0.4 }}
          >
            <span style={{ ...mono, fontSize: '3.2vw', color: C.muted, width: '12vw' }}>{t.toFixed(2)}</span>
            <span style={{ flex: 1, height: '0.25vw', background: C.paperDeep }} />
          </motion.div>
        ))}

        {/* spread band */}
        <motion.div
          style={{ position: 'absolute', left: '6vw', right: '6vw', background: 'rgba(28,26,38,0.07)', borderTop: `1vw solid ${C.ask}`, borderBottom: `1vw solid ${C.bid}` }}
          initial={{ top: `${y(2.4)}%`, height: `${y(2.0) - y(2.4)}%`, opacity: 0 }}
          animate={{ top: `${y(ask)}%`, height: `${y(bid) - y(ask)}%`, opacity: 1 }}
          transition={moved ? MOVE : { duration: 0.5, delay: 0.7 }}
        />
        {/* labels on the band */}
        <motion.div
          style={{ ...mono, position: 'absolute', right: '8vw', fontSize: '4.2vw', color: C.ask, transform: 'translateY(-130%)' }}
          animate={{ top: `${y(ask)}%` }}
          initial={{ top: `${y(2.4)}%` }}
          transition={moved ? MOVE : { duration: 0 }}
        >
          Ask {ask.toFixed(2)}
        </motion.div>
        <motion.div
          style={{ ...mono, position: 'absolute', right: '8vw', fontSize: '4.2vw', color: C.bid, transform: 'translateY(40%)' }}
          animate={{ top: `${y(bid)}%` }}
          initial={{ top: `${y(2.0)}%` }}
          transition={moved ? MOVE : { duration: 0 }}
        >
          Bid {bid.toFixed(2)}
        </motion.div>
        {/* ghost of old mid */}
        <motion.div
          style={{ position: 'absolute', left: '10vw', width: '6vw', height: '6vw', borderRadius: '50%', border: `0.5vw dashed ${C.inkSoft}`, top: `${y(2.2)}%`, transform: 'translate(-50%,-50%)' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: moved ? 0.8 : 0 }}
          transition={{ delay: moved ? 0.2 : 0, duration: 0.3 }}
        />
        {/* mid dot */}
        <motion.div
          style={{ position: 'absolute', left: '10vw', width: '8vw', height: '8vw', borderRadius: '50%', background: C.mid, border: `0.7vw solid ${C.ink}`, x: '-50%', y: '-50%' }}
          initial={{ top: `${y(2.2)}%`, scale: 0 }}
          animate={{ top: `${y(mid)}%`, scale: 1 }}
          transition={moved ? MOVE : { delay: 1.0, type: 'spring', stiffness: 300, damping: 18 }}
        />
      </div>

      <motion.div
        style={{ ...mono, fontSize: '4.4vw', color: C.ink, marginTop: '3vh' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: moved ? 1 : 0 }}
        transition={{ delay: 2.0, duration: 0.5 }}
      >
        2.20 → 2.40 &nbsp;Looks like a win.
      </motion.div>
    </Scene>
  );
}
