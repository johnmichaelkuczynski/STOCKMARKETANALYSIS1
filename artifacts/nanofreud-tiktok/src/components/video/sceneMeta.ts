export const SCENE_DURATIONS = [
  4000, // Scene 0: Hook - nanofreud.xyz
  5000, // Scene 1: The Promise - 4-6 hour course
  7000, // Scene 2: Topics - The curriculum
  6000, // Scene 3: Practice & Grading
  4000, // Scene 4: ZHI Systems
  4000, // Scene 5: Outro - nanofreud.xyz
];

export const TOTAL_DURATION = SCENE_DURATIONS.reduce((a, b) => a + b, 0);
