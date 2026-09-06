import { motion } from "framer-motion";
import { VideoText } from "@/lib/video/layout";
import { useEffect, useState } from "react";

export function Scene1() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 800);
    const t2 = setTimeout(() => setPhase(2), 2000);
    const t3 = setTimeout(() => setPhase(3), 3500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, []);

  return (
    <motion.div
      className="absolute inset-0 bg-[var(--color-bg-light)] overflow-hidden"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, x: "-100%" }}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
    >
      {/* Background graphic elements */}
      <motion.div 
        className="absolute top-[-10%] right-[-20%] w-[80vw] h-[80vw] rounded-full bg-[var(--color-bg-muted)] opacity-50 blur-3xl"
        animate={{ y: [0, 50, 0], x: [0, -30, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
      />

      <div className="absolute inset-0 flex flex-col pt-[15vh] px-[8vw] z-20">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.2 }}
        >
          <VideoText size="xl" className="font-body font-semibold text-[var(--color-accent)] tracking-wider uppercase mb-[2vh]">
            The Promise
          </VideoText>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.4 }}
        >
          <VideoText size="5xl" className="font-display text-[var(--color-primary)] font-medium leading-[1.1]">
            A focused <br/>
            <span className="italic">4–6 hour course</span>
          </VideoText>
        </motion.div>
        
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: phase >= 1 ? 1 : 0, y: phase >= 1 ? 0 : 20 }}
          transition={{ duration: 0.8 }}
          className="mt-[3vh]"
        >
          <VideoText size="2xl" className="font-body text-[var(--color-secondary)] font-light leading-relaxed">
            in psychoanalytic theory, technique, and clinical interpretation.
          </VideoText>
        </motion.div>
      </div>

      {/* Screenshots Floating */}
      <motion.div
        className="absolute bottom-[5vh] left-[5vw] w-[75vw] h-[45vh] rounded-xl overflow-hidden shadow-2xl z-10 border border-slate-200"
        initial={{ y: "100%", rotate: -5, opacity: 0 }}
        animate={{ 
          y: phase >= 2 ? 0 : "100%", 
          rotate: phase >= 2 ? -2 : -5,
          opacity: phase >= 2 ? 1 : 0
        }}
        transition={{ duration: 1.2, type: "spring", bounce: 0.3 }}
      >
        <img 
          src={`${import.meta.env.BASE_URL}images/psychoanalysis-4-6-hour-course.jpg`}
          alt="Course Overview"
          className="w-full h-full object-cover object-top"
        />
      </motion.div>

      <motion.div
        className="absolute bottom-[12vh] right-[-10vw] w-[60vw] h-[35vh] rounded-xl overflow-hidden shadow-2xl z-20 border border-slate-200"
        initial={{ x: "100%", rotate: 10, opacity: 0 }}
        animate={{ 
          x: phase >= 3 ? 0 : "100%", 
          rotate: phase >= 3 ? 6 : 10,
          opacity: phase >= 3 ? 1 : 0
        }}
        transition={{ duration: 1, type: "spring", bounce: 0.3 }}
      >
        <img 
          src={`${import.meta.env.BASE_URL}images/lecture-bulletin-links.jpg`}
          alt="Lecture Example"
          className="w-full h-full object-cover object-left"
        />
      </motion.div>
    </motion.div>
  );
}
