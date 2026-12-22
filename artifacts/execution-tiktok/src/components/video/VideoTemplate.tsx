import { useEffect, useRef } from 'react';
import type { ComponentType } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { VideoCanvas, VideoPausedContext, type VideoAspectRatio, useVideoPlayer } from '@/lib/video';
import { HookScene } from './scenes/HookScene';
import { QuoteScene } from './scenes/QuoteScene';
import { RiseScene } from './scenes/RiseScene';
import { SellScene } from './scenes/SellScene';
import { FixScene } from './scenes/FixScene';
import { OutroScene } from './scenes/OutroScene';

export const SCENE_DURATIONS = {
  hook: 3600,
  quote: 8200,
  rise: 8100,
  sell: 7700,
  fix: 7700,
  outro: 7400,
};

const SCENE_COMPONENTS: Record<string, ComponentType> = {
  hook: HookScene,
  quote: QuoteScene,
  rise: RiseScene,
  sell: SellScene,
  fix: FixScene,
  outro: OutroScene,
};

const VIDEO_ASPECT_RATIO: VideoAspectRatio = '9:16';

const SCENE_START_SEC: Record<string, number> = (() => {
  const out: Record<string, number> = {};
  let ms = 0;
  for (const [k, d] of Object.entries(SCENE_DURATIONS)) { out[k] = ms / 1000; ms += d; }
  return out;
})();

// Persistent ticker rail (owned here): one explicit color/position per scene index.
const RAIL = [
  { color: '#1c1a26', x: '0%' },
  { color: '#e5482b', x: '-12%' },
  { color: '#f2b632', x: '-24%' },
  { color: '#2b4fd8', x: '-36%' },
  { color: '#f2b632', x: '-48%' },
  { color: '#1c1a26', x: '-60%' },
];
const TAPE = 'BID 2.00  ASK 2.40  ·  BID 2.20  ASK 2.60  ·  MID 2.40  ·  LIMIT 2.20  ·  ';
const AUDIO_SEEK_EPSILON_SEC = 0.18;

export default function VideoTemplate({
  durations = SCENE_DURATIONS,
  loop = true,
  paused = false,
  muted = false,
  onSceneChange,
}: {
  durations?: Record<string, number>;
  loop?: boolean;
  paused?: boolean;
  muted?: boolean;
  onSceneChange?: (sceneKey: string) => void;
} = {}) {
  const { currentSceneKey } = useVideoPlayer({ durations, loop, paused });
  useEffect(() => { onSceneChange?.(currentSceneKey); }, [currentSceneKey, onSceneChange]);
  const baseSceneKey = currentSceneKey.replace(/_r[12]$/, '');
  const sceneIndex = Math.max(0, Object.keys(SCENE_DURATIONS).indexOf(baseSceneKey));
  const SceneComponent = SCENE_COMPONENTS[baseSceneKey];

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSceneKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = 1;
    if (paused) { audio.pause(); return; }
    if (lastSceneKeyRef.current !== currentSceneKey) {
      lastSceneKeyRef.current = currentSceneKey;
      const target = SCENE_START_SEC[baseSceneKey] ?? 0;
      if (Math.abs(audio.currentTime - target) > AUDIO_SEEK_EPSILON_SEC) audio.currentTime = target;
    }
    audio.play().catch(() => {});
  }, [currentSceneKey, baseSceneKey, muted, paused]);

  const rail = RAIL[sceneIndex] ?? RAIL[0];
  const dark = sceneIndex === 4;

  return (
    <VideoPausedContext.Provider value={paused}>
      <VideoCanvas aspectRatio={VIDEO_ASPECT_RATIO} style={{ background: '#efe9dc' }}>
        {/* paper grain */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ opacity: 0.5, backgroundImage: 'radial-gradient(rgba(28,26,38,0.08) 1px, transparent 1px)', backgroundSize: '1.4vw 1.4vw' }}
        />
        <AnimatePresence mode="sync">
          {SceneComponent && <SceneComponent key={currentSceneKey} />}
        </AnimatePresence>
        {/* persistent ticker tape at top */}
        <motion.div
          className="absolute left-0 right-0 overflow-hidden"
          style={{ top: '9vh', height: '4.6vh', display: 'flex', alignItems: 'center' }}
          animate={{ backgroundColor: dark ? '#efe9dc' : rail.color }}
          transition={{ duration: 0.5 }}
        >
          <motion.div
            style={{ whiteSpace: 'nowrap', fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '3vw', letterSpacing: '0.12em' }}
            animate={{ x: rail.x, color: dark || rail.color === '#f2b632' ? '#1c1a26' : '#efe9dc' }}
            transition={{ duration: 1.2, ease: [0.65, 0, 0.35, 1] }}
          >
            {TAPE.repeat(6)}
          </motion.div>
        </motion.div>
        <audio ref={audioRef} src={`${import.meta.env.BASE_URL}audio/composite_audio.mp3`} preload="auto" autoPlay muted={muted} />
      </VideoCanvas>
    </VideoPausedContext.Provider>
  );
}
