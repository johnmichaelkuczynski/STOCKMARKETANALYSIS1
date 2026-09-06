import { motion } from "framer-motion";
import { VideoText } from "@/lib/video/layout";
import { useEffect, useState } from "react";

export function Scene0() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 2500);
    const t2 = setTimeout(() => setPhase(2), 5500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <motion.div
      className="absolute inset-0 bg-[var(--color-bg-dark)] flex flex-col items-center justify-center overflow-hidden"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ scale: 1.1, opacity: 0 }}
      transition={{ duration: 0.8 }}
    >
      <audio src={`${import.meta.env.BASE_URL}audio/part0.mp3`} autoPlay />

      <motion.div
        className="absolute inset-0 z-0 opacity-20"
        style={{
          backgroundImage: `url(${import.meta.env.BASE_URL}images/psychoanalysis-access-landing.jpg)`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
        initial={{ scale: 1.2, filter: "blur(10px)" }}
        animate={{ scale: 1, filter: "blur(4px)" }}
        transition={{ duration: 4, ease: "easeOut" }}
      />
      
      <div className="z-10 flex flex-col items-center text-center px-[8vw] mt-[-10vh]">
        <motion.div
          initial={{ y: 50, opacity: 0 }}
          animate={{ y: phase >= 1 ? -20 : 0, opacity: 1 }}
          transition={{ duration: 1, type: "spring", bounce: 0.4 }}
        >
          <VideoText
            scale="display"
            className="font-display text-[var(--color-text-inverse)] font-medium leading-tight shadow-xl"
            style={{ textShadow: "0 4px 20px rgba(0,0,0,0.5)" }}
          >
            nanofreud.xyz
          </VideoText>
        </motion.div>
        
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.9 }}
          animate={{ opacity: phase >= 1 ? 1 : 0, y: phase >= 1 ? 0 : 20, scale: phase >= 1 ? 1 : 0.9 }}
          transition={{ duration: 0.8, delay: 0.2 }}
          className="mt-[4vh]"
        >
          <VideoText
            scale="body"
            className="font-body text-[var(--color-text-muted)] font-light uppercase tracking-widest"
            style={{ textShadow: "0 2px 10px rgba(0,0,0,0.8)" }}
          >
            Basic Tenets of
          </VideoText>
          <VideoText
            scale="heading"
            className="font-display text-[var(--color-accent)] italic mt-3 drop-shadow-md"
            style={{ textShadow: "0 2px 10px rgba(0,0,0,0.8)" }}
          >
            Psychoanalysis
          </VideoText>
        </motion.div>
      </div>

      <motion.div
        className="absolute bottom-[15vh] w-full flex justify-center"
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: phase >= 2 ? 1 : 0, y: phase >= 2 ? 0 : 50 }}
        transition={{ duration: 0.8, type: "spring" }}
      >
        <div className="w-[2px] h-[12vh] bg-[var(--color-accent)] origin-bottom" />
      </motion.div>
    </motion.div>
  );
}
