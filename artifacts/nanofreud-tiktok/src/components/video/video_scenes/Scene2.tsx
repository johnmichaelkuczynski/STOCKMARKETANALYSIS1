import { motion } from "framer-motion";
import { VideoText, MediaFrame } from "@/lib/video/layout";
import { useEffect, useState } from "react";

const topics = [
  "The Unconscious",
  "Repression",
  "Dream Interpretation",
  "Transference",
  "Defense Mechanisms",
  "Psychic Determinism",
];

export function Scene2() {
  const [activeTopic, setActiveTopic] = useState(-1);

  useEffect(() => {
    // 10500ms total. Stagger topics every ~1400ms
    const timers = topics.map((_, i) =>
      setTimeout(() => setActiveTopic(i), 500 + i * 1400)
    );
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <motion.div
      className="absolute inset-0 bg-[var(--color-primary)] flex flex-col overflow-hidden"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ x: "-100%", opacity: 0 }}
      transition={{ duration: 0.8 }}
    >
      <audio src={`${import.meta.env.BASE_URL}audio/part2.mp3`} autoPlay />

      <motion.div
        className="absolute right-[-10vw] top-[10vh] w-[70vw] h-[40vh] rounded-xl shadow-2xl opacity-60 border-2 border-white/20 overflow-hidden"
        initial={{ x: 100, rotate: 5 }}
        animate={{ x: 0, rotate: 5 }}
        transition={{ duration: 1 }}
      >
        <MediaFrame fit="cover" position="top">
          <img src={`${import.meta.env.BASE_URL}images/lecture-bulletin-links.jpg`} alt="Lecture Links" />
        </MediaFrame>
      </motion.div>

      <motion.div
        className="absolute left-[-5vw] bottom-[15vh] w-[65vw] h-[35vh] rounded-xl shadow-2xl opacity-80 border-2 border-white/20 overflow-hidden"
        initial={{ x: -100, rotate: -5 }}
        animate={{ x: 0, rotate: -5 }}
        transition={{ duration: 1.2, delay: 0.3 }}
      >
        <MediaFrame fit="cover" position="top">
          <img src={`${import.meta.env.BASE_URL}images/repression-assignment-affirmative.jpg`} alt="Repression Assignment" />
        </MediaFrame>
      </motion.div>

      <div className="z-20 flex flex-col justify-center h-full px-[8vw] bg-black/40 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="mb-[4vh]"
        >
          <VideoText scale="heading" className="font-display text-[var(--color-accent)] italic">
            Curriculum
          </VideoText>
        </motion.div>

        <div className="flex flex-col gap-[2.5vh]">
          {topics.map((topic, i) => {
            const isActive = activeTopic >= i;
            const isCurrent = activeTopic === i;
            return (
              <motion.div
                key={topic}
                initial={{ opacity: 0, x: -30 }}
                animate={{
                  opacity: isActive ? 1 : 0.2,
                  x: isActive ? 0 : -30,
                  scale: isCurrent ? 1.05 : 1,
                  color: isCurrent ? "var(--color-text-inverse)" : "var(--color-text-muted)"
                }}
                transition={{ duration: 0.4 }}
                className="flex items-center gap-4"
              >
                <div className={`w-2 h-2 rounded-full ${isActive ? 'bg-[var(--color-accent)]' : 'bg-white/20'}`} />
                <VideoText scale="body" className={`font-body ${isCurrent ? 'font-bold' : 'font-medium'}`}>
                  {topic}
                </VideoText>
              </motion.div>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
}
