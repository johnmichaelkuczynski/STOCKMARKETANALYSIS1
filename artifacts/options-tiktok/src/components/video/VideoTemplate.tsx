import { useEffect, useRef } from 'react';
import type { ComponentType } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { VideoCanvas, VideoPausedContext, type VideoAspectRatio, useVideoPlayer } from '@/lib/video';
import { HookScene } from './scenes/HookScene';
import { TwistScene } from './scenes/TwistScene';
import { CrushScene } from './scenes/CrushScene';
import { QuestionScene } from './scenes/QuestionScene';
import { CourseScene } from './scenes/CourseScene';
import { TutorScene } from './scenes/TutorScene';
import { LockupScene } from './scenes/LockupScene';

export const SCENE_DURATIONS = {
  hook: 3000,
  twist: 4000,
  crush: 8200,
  question: 4600,
  course: 6800,
  tutor: 6200,
  lockup: 4200,
};

const SCENE_COMPONENTS: Record<string, ComponentType> = {
  hook: HookScene,
  twist: TwistScene,
  crush: CrushScene,
  question: QuestionScene,
  course: CourseScene,
  tutor: TutorScene,
  lockup: LockupScene,
};

const VIDEO_ASPECT_RATIO: VideoAspectRatio = '9:16';

const SCENE_START_SEC: Record<string, number> = (() => {
  const out: Record<string, number> = {};
  let ms = 0;
  for (const [k, d] of Object.entries(SCENE_DURATIONS)) { out[k] = ms / 1000; ms += d; }
  return out;
})();

// Persistent grid "camera": one explicit state per scene index.
const GRID = [
  { scale: 1, x: 0, y: 0 },
  { scale: 1.35, x: -40, y: -60 },
  { scale: 1.1, x: 30, y: -140 },
  { scale: 1.5, x: 0, y: 0 },
  { scale: 1, x: -60, y: 80 },
  { scale: 1.2, x: 40, y: -40 },
  { scale: 1, x: 0, y: 0 },
];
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

  const g = GRID[sceneIndex] ?? GRID[0];
  const isQuestion = sceneIndex === 3;

  return (
    <VideoPausedContext.Provider value={paused}>
      <VideoCanvas aspectRatio={VIDEO_ASPECT_RATIO} style={{ background: 'linear-gradient(160deg,#0a1230 0%,#161a48 60%,#24255d 100%)' }}>
        <motion.div
          className="absolute"
          style={{ inset: '-30%', backgroundImage: 'linear-gradient(rgba(168,189,255,0.13) 1px,transparent 1px),linear-gradient(90deg,rgba(168,189,255,0.13) 1px,transparent 1px)', backgroundSize: '9vw 9vw' }}
          animate={{ scale: g.scale, x: g.x, y: g.y }}
          transition={{ duration: 1.4, ease: [0.65, 0, 0.35, 1] }}
        />
        <motion.div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(170deg,#71f5ce,#adff8a)', transformOrigin: '50% 100%' }}
          initial={false}
          animate={{ scaleY: isQuestion ? 1 : 0 }}
          transition={{ duration: 0.55, ease: [0.76, 0, 0.24, 1] }}
        />
        <AnimatePresence mode="sync">
          {SceneComponent && <SceneComponent key={currentSceneKey} />}
        </AnimatePresence>
        <audio ref={audioRef} src={`${import.meta.env.BASE_URL}audio/composite_audio.mp3`} preload="auto" autoPlay muted={muted} />
      </VideoCanvas>
    </VideoPausedContext.Provider>
  );
}
