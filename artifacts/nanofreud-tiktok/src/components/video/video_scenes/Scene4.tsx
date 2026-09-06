import { motion } from "framer-motion";
import { VideoText } from "@/lib/video/layout";
import { useEffect, useState } from "react";

export function Scene4() {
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
      className="absolute inset-0 bg-white flex flex-col items-center justify-center overflow-hidden"
      initial={{ y: "100%", opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ scale: 1.2, opacity: 0 }}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
    >
      <audio src={`${import.meta.env.BASE_URL}audio/part4.mp3`} autoPlay />

      {/* Abstract background shapes */}
      <motion.div
        className="absolute top-[-10vh] left-[-20vw] w-[60vw] h-[60vw] rounded-full bg-blue-50 opacity-50 blur-3xl"
        animate={{ scale: [1, 1.2, 1], x: [0, 20, 0] }}
        transition={{ duration: 4, repeat: Infinity, ease: "linear" }}
      />
      <motion.div
        className="absolute bottom-[-10vh] right-[-20vw] w-[70vw] h-[70vw] rounded-full bg-orange-50 opacity-50 blur-3xl"
        animate={{ scale: [1, 1.3, 1], x: [0, -20, 0] }}
        transition={{ duration: 5, repeat: Infinity, ease: "linear" }}
      />

      <motion.div
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: phase >= 1 ? 0.8 : 1, opacity: 1, y: phase >= 1 ? "-10vh" : 0 }}
        transition={{ duration: 0.8, type: "spring" }}
        className="z-10 w-[40vw] h-[40vw] flex items-center justify-center"
      >
        <img 
          src={`${import.meta.env.BASE_URL}images/zhi-logo.png`} 
          alt="ZHI Systems Logo" 
          className="w-full h-full object-contain"
        />
      </motion.div>

      <div className="z-10 flex flex-col items-center text-center px-[10vw]">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: phase >= 1 ? 1 : 0, y: phase >= 1 ? 0 : 20 }}
          transition={{ duration: 0.6 }}
        >
          <VideoText scale="heading" className="font-display text-[var(--color-primary)] font-bold">
            ZHI Systems
          </VideoText>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: phase >= 2 ? 1 : 0, y: phase >= 2 ? 0 : 20 }}
          transition={{ duration: 0.6 }}
          className="mt-[2vh] flex flex-col gap-[1vh]"
        >
          <VideoText scale="body" className="font-body text-[var(--color-text-secondary)]">
            Customized Certifications
          </VideoText>
          <VideoText scale="body" className="font-body text-[var(--color-text-secondary)]">
            &amp; Apps for Organizations
          </VideoText>
        </motion.div>
      </div>
    </motion.div>
  );
}
