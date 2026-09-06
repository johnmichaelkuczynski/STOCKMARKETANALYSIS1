import { motion } from "framer-motion";
import { VideoText, MediaFrame } from "@/lib/video/layout";
import { useEffect, useState } from "react";

export function Scene3() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 3000);
    const t2 = setTimeout(() => setPhase(2), 6500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <motion.div
      className="absolute inset-0 bg-[var(--color-bg-muted)] flex flex-col items-center overflow-hidden"
      initial={{ opacity: 0, scale: 1.1 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ y: "-100%", opacity: 0 }}
      transition={{ duration: 0.8 }}
    >
      <audio src={`${import.meta.env.BASE_URL}audio/part3.mp3`} autoPlay />

      <div className="z-10 w-full pt-[8vh] pb-[2vh] px-[6vw] flex flex-col gap-[1vh] text-center">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.3 }}
        >
          <VideoText scale="heading" className="font-display text-[var(--color-primary)] font-bold">
            Interactive Practice
          </VideoText>
        </motion.div>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: phase >= 1 ? 1 : 0 }}
          transition={{ duration: 0.6 }}
        >
          <VideoText scale="body" className="font-body text-[var(--color-accent)] font-semibold">
            + AI Tutor &amp; Grading
          </VideoText>
        </motion.div>
      </div>

      <motion.div
        className="z-20 w-[90vw] h-[65vh] mt-[2vh] rounded-xl shadow-2xl overflow-hidden border-4 border-white bg-white"
        initial={{ y: 200, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 1, delay: 0.6, type: "spring", stiffness: 80 }}
      >
        <motion.div
          className="w-full h-[120%]"
          initial={{ y: 0 }}
          animate={{ y: phase >= 2 ? "-15%" : "0%" }}
          transition={{ duration: 2, ease: "easeInOut" }}
        >
          <MediaFrame fit="cover" position="top">
            <img src={`${import.meta.env.BASE_URL}images/psychoanalysis-mixed-practice.jpg`} alt="Interactive Practice" />
          </MediaFrame>
        </motion.div>
      </motion.div>

      <motion.div
        className="absolute bottom-[5vh] left-[5vw] right-[5vw] flex justify-between"
        initial={{ opacity: 0 }}
        animate={{ opacity: phase >= 2 ? 1 : 0 }}
        transition={{ duration: 0.8 }}
      >
        <div className="bg-white/90 backdrop-blur px-4 py-2 rounded-lg shadow-lg">
          <VideoText scale="caption" className="font-body font-bold text-green-600">✓ Integrity Grading</VideoText>
        </div>
        <div className="bg-white/90 backdrop-blur px-4 py-2 rounded-lg shadow-lg">
          <VideoText scale="caption" className="font-body font-bold text-blue-600">💬 Live Feedback</VideoText>
        </div>
      </motion.div>
    </motion.div>
  );
}
