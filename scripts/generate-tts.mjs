import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const parts = [
  "Have you ever wanted to master psychoanalysis? Head to nano freud dot x y z.",
  "It is a focused four to six hour course in psychoanalytic theory and clinical interpretation.",
  "You will learn about the unconscious, repression, dream interpretation, transference, defense mechanisms, and psychic determinism.",
  "With interactive practice, an A I tutor, and built in integrity grading, you will actually understand these concepts.",
  "This course is built by Z H I Systems, creating customized certifications and apps for colleges and organizations.",
  "Start learning today at nano freud dot x y z."
];

async function generateTTS() {
  const dir = path.resolve('artifacts/nanofreud-tiktok/public/audio');
  fs.mkdirSync(dir, { recursive: true });

  const files = [];

  for (let i = 0; i < parts.length; i++) {
    const text = encodeURIComponent(parts[i]);
    const file = path.join(dir, `part${i}.mp3`);
    execSync(`curl -s "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en-GB&q=${text}" -o ${file}`);
    files.push(file);
  }

  // Concatenate them
  // Wait, instead of concat, I can just load them separately in each scene! That's synchronized to scene timing!
  console.log("Audio parts generated at", dir);
}

generateTTS();
