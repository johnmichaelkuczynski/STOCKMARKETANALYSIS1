import { motion } from "framer-motion";
import { VideoText } from "@/lib/video/layout";
import { useEffect, useState } from "react";

const TOPICS = [
  "The Unconscious",
  "Repression",
  "Dreams & Dream Work",
  "Defense Mechanisms",
  "Transference",
  "Free Association",
  "Resistance",
  "Modern Mind Sciences"
];

export function Scene2() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    // Stagger topics
    const timers = TOPICS.map((_, i) => 
      setTimeout(() => setPhase(i + 1), 600 + (i * 300))
    );
    // Show image midway
    const imgTimer = setTimeout(() => setPhase(100), 2000);
    
    return () => {
      timers.forEach(t => clearTimeout(t));
      clearTimeout(imgTimer);
    };
  }, []);

  return (
    <motion.div
      className="absolute inset-0 bg-[var(--color-bg-dark)] overflow-hidden flex flex-col"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, y: "-100%" }}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="pt-[10vh] px-[8vw] z-20">
        <motion.div
          initial={{ opacity: 0, x: -30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.8, delay: 0.2 }}
        >
          <VideoText size="5xl" className="font-display text-[var(--color-text-inverse)] font-medium">
            30 Topics
          </VideoText>
          <div className="w-[15vw] h-1 bg-[var(--color-accent)] mt-[2vh]" />
        </motion.div>

        <div className="mt-[6vh] flex flex-col gap-[2vh]">
          {TOPICS.map((topic, i) => (
            <motion.div
              key={topic}
              initial={{ opacity: 0, x: -20, filter: "blur(4px)" }}
              animate={{ 
                opacity: phase > i ? (phase === i + 1 ? 1 : 0.4) : 0, 
                x: phase > i ? 0 : -20,
                filter: phase > i ? "blur(0px)" : "blur(4px)",
                scale: phase === i + 1 ? 1.05 : 1
              }}
              transition={{ duration: 0.5 }}
            >
              <VideoText 
                size="2xl" 
                className={`font-body font-medium ${phase === i + 1 ? 'text-[var(--color-text-inverse)]' : 'text-[var(--color-text-muted)]'}`}
              >
                {topic}
              </VideoText>
            </motion.div>
          ))}
        </div>
      </div>

      <motion.div
        className="absolute bottom-0 right-0 w-[85vw] h-[50vh] rounded-tl-2xl overflow-hidden shadow-2xl z-10 border-t border-l border-[var(--color-secondary)]/30"
        initial={{ y: "100%", opacity: 0 }}
        animate={{ 
          y: phase >= 100 ? 0 : "100%", 
          opacity: phase >= 100 ? 1 : 0 
        }}
        transition={{ duration: 1, type: "spring", bounce: 0.2 }}
      >
        <img 
          src={`${import.meta.env.BASE_URL}images/psychoanalysis-access-landing.jpg`}
          alt="Topics UI"
          className="w-full h-full object-cover object-left-top"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--color-bg-dark)]/80 to-transparent" />
      </motion.div>

    </motion.div>
  );
}
