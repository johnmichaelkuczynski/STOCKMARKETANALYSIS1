import { motion } from "framer-motion";
import { VideoText } from "@/lib/video/layout";
import { useEffect, useState } from "react";

export function Scene5() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 1500);
    const t2 = setTimeout(() => setPhase(2), 3500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <motion.div
      className="absolute inset-0 bg-[var(--color-bg-dark)] flex flex-col items-center justify-center overflow-hidden"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.8 }}
    >
      <audio src={`${import.meta.env.BASE_URL}audio/part5.mp3`} autoPlay />

      <motion.div
        className="absolute inset-0 z-0 opacity-40"
        style={{
          backgroundImage: `url(${import.meta.env.BASE_URL}images/final-course-app.jpg)`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
        initial={{ scale: 1.1, filter: "blur(5px)" }}
        animate={{ scale: 1, filter: "blur(2px)" }}
        transition={{ duration: 4, ease: "easeOut" }}
      />
      
      <div className="absolute inset-0 z-0 bg-gradient-to-t from-[var(--color-bg-dark)] via-[var(--color-bg-dark)]/50 to-transparent" />

      <div className="z-10 flex flex-col items-center text-center px-[8vw] mt-[10vh]">
        <motion.div
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.3 }}
        >
          <VideoText
            scale="heading"
            className="font-body text-[var(--color-text-muted)] font-medium uppercase tracking-widest"
          >
            Start Learning Today
          </VideoText>
        </motion.div>
        
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: phase >= 1 ? 1 : 0.8, opacity: phase >= 1 ? 1 : 0 }}
          transition={{ duration: 0.8, type: "spring", bounce: 0.5 }}
          className="mt-[3vh]"
        >
          <VideoText
            scale="display"
            className="font-display text-[var(--color-text-inverse)] font-bold leading-tight"
            style={{ textShadow: "0 4px 20px rgba(0,0,0,0.5)" }}
          >
            nanofreud.xyz
          </VideoText>
        </motion.div>
      </div>

      <motion.div
        className="absolute bottom-[10vh] w-[80vw] h-[2px] bg-[var(--color-accent)] origin-center"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: phase >= 2 ? 1 : 0 }}
        transition={{ duration: 1, ease: "easeInOut" }}
      />
    </motion.div>
  );
}
