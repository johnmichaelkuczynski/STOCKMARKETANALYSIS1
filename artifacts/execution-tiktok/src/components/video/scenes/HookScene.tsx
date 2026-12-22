import { motion } from 'framer-motion';
import { C, Scene, Stamp, Tag, Words, display, EASE_OUT } from './kit';

// VO 0.4–2.9s: "The price went up. And you still lost money."
export function HookScene() {
  return (
    <Scene exit={{ scale: 1.15, y: 0 }} style={{ justifyContent: 'center' }}>
      <Tag delay={0.1}>Options · execution</Tag>
      <div style={{ position: 'relative', marginTop: '5vh' }}>
        <Words text="The price" delay={0.35} style={{ ...display, fontSize: '19vw', color: C.ink }} />
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '3vw' }}>
          <Words text="went up." delay={0.55} style={{ ...display, fontSize: '19vw', color: C.ink }} />
          <svg viewBox="0 0 40 60" style={{ width: '12vw', marginBottom: '2vw' }}>
            <motion.path
              d="M20 58 V6 M6 20 L20 6 L34 20"
              stroke={C.bid}
              strokeWidth={6}
              fill="none"
              strokeLinecap="square"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ delay: 0.8, duration: 0.6, ease: EASE_OUT }}
            />
          </svg>
        </div>
      </div>
      <motion.div
        style={{ height: '0.7vw', background: C.ink, transformOrigin: 'left', margin: '4vh 0' }}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ delay: 1.3, duration: 0.5, ease: EASE_OUT }}
      />
      <Stamp delay={1.75} color={C.ask} rotate={-6} style={{ fontSize: '17vw', alignSelf: 'flex-start' }}>
        You lost.
      </Stamp>
    </Scene>
  );
}
