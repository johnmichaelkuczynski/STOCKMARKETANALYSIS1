import { motion } from "framer-motion";
import { VideoText } from "@/lib/video/layout";
import { useEffect, useState } from "react";

export function Scene3() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 1000);
    const t2 = setTimeout(() => setPhase(2), 2500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <motion.div
      className="absolute inset-0 bg-[var(--color-bg-muted)] overflow-hidden"
      initial={{ opacity: 0, y: "100%" }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ scale: 0.9, opacity: 0 }}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="absolute inset-0 z-20 flex flex-col items-center pt-[12vh] px-[8vw] text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.8, filter: "blur(10px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          transition={{ duration: 1, type: "spring" }}
        >
          <VideoText size="4xl" className="font-display text-[var(--color-primary)] font-bold">
            Adaptive Practice
          </VideoText>
        </motion.div>
        
        <motion.div
          initial={{ opacity: 0, scale: 0.8, filter: "blur(10px)" }}
          animate={{ opacity: phase >= 2 ? 1 : 0, scale: phase >= 2 ? 1 : 0.8, filter: phase >= 2 ? "blur(0px)" : "blur(10px)" }}
          transition={{ duration: 1, type: "spring" }}
          className="mt-[2vh]"
        >
          <VideoText size="4xl" className="font-display text-[var(--color-accent)] font-bold italic">
            & AI-Graded Work
          </VideoText>
        </motion.div>
      </div>

      {/* Image 1: Practice */}
      <motion.div
        className="absolute top-[35vh] left-[5vw] w-[90vw] h-[30vh] rounded-xl shadow-xl overflow-hidden border border-white z-10"
        initial={{ y: 100, opacity: 0, rotate: -3 }}
        animate={{ y: 0, opacity: 1, rotate: -3 }}
        transition={{ duration: 1, delay: 0.5, type: "spring" }}
      >
        <img 
          src={`${import.meta.env.BASE_URL}images/psychoanalysis-mixed-practice.jpg`}
          alt="Practice Interface"
          className="w-full h-full object-cover object-top"
        />
      </motion.div>

      {/* Image 2: Assignment */}
      <motion.div
        className="absolute bottom-[8vh] right-[5vw] w-[85vw] h-[35vh] rounded-xl shadow-2xl overflow-hidden border border-white z-15"
        initial={{ y: 100, opacity: 0, rotate: 4 }}
        animate={{ 
          y: phase >= 1 ? 0 : 100, 
          opacity: phase >= 1 ? 1 : 0,
          rotate: phase >= 1 ? 4 : 8
        }}
        transition={{ duration: 1, type: "spring", bounce: 0.3 }}
      >
        <img 
          src={`${import.meta.env.BASE_URL}images/repression-assignment-affirmative.jpg`}
          alt="Assignment Interface"
          className="w-full h-full object-cover object-left-top"
        />
      </motion.div>

    </motion.div>
  );
}
