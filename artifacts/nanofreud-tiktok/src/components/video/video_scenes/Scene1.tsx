import { motion } from "framer-motion";
import { VideoText, MediaFrame } from "@/lib/video/layout";
import { useEffect, useState } from "react";

export function Scene1() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 3000);
    const t2 = setTimeout(() => setPhase(2), 6000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <motion.div
      className="absolute inset-0 bg-[var(--color-bg-light)] flex flex-col items-center justify-center overflow-hidden"
      initial={{ y: "100%", opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
    >
      <audio src={`${import.meta.env.BASE_URL}audio/part1.mp3`} autoPlay />

      <motion.div
        className="absolute top-0 left-0 w-full h-[40vh] bg-[var(--color-bg-dark)] origin-top"
        initial={{ scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ duration: 1, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
      />

      <div className="z-10 w-full px-[8vw] flex flex-col items-center pt-[10vh] pb-[5vh] text-center">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.5 }}
        >
          <VideoText scale="display" className="font-display text-[var(--color-text-inverse)] leading-tight font-bold">
            4–6 Hour Course
          </VideoText>
        </motion.div>
        
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: phase >= 1 ? 1 : 0 }}
          transition={{ duration: 0.8 }}
          className="mt-[2vh]"
        >
          <VideoText scale="body" className="font-body text-[var(--color-text-muted)] font-medium">
            Theory &amp; Clinical Interpretation
          </VideoText>
        </motion.div>
      </div>

      <motion.div
        className="z-20 w-[85vw] h-[45vh] rounded-2xl shadow-2xl overflow-hidden mt-[2vh] border-4 border-white"
        initial={{ y: 100, opacity: 0, rotateX: 20 }}
        animate={{ y: 0, opacity: 1, rotateX: 0 }}
        transition={{ duration: 1, delay: 0.8, type: "spring", stiffness: 100 }}
        style={{ perspective: 1000 }}
      >
        <MediaFrame fit="cover" position="top">
          <img src={`${import.meta.env.BASE_URL}images/psychoanalysis-4-6-hour-course.jpg`} alt="4-6 Hour Course" />
        </MediaFrame>
      </motion.div>

      <motion.div
        className="absolute bottom-0 left-0 w-full h-2 bg-[var(--color-accent)] origin-left"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: phase >= 2 ? 1 : 0 }}
        transition={{ duration: 2.5, ease: "linear" }}
      />
    </motion.div>
  );
}
