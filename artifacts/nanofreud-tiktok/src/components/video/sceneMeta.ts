export const SCENE_DURATIONS = [
  7000, // Scene 0: Hook - nanofreud.xyz
  7500, // Scene 1: The Promise - 4-6 hour course
  10500, // Scene 2: Topics - The curriculum
  9000, // Scene 3: Practice & Grading
  9500, // Scene 4: ZHI Systems
  5000, // Scene 5: Outro - nanofreud.xyz
];

export const TOTAL_DURATION = SCENE_DURATIONS.reduce((a, b) => a + b, 0);

export const SCENE_DETAILS: Record<
  string,
  { title: string; filePath: string }
> = {
  scene0: {
    title: "Nanofreud",
    filePath: "src/components/video/video_scenes/Scene0.tsx",
  },
  scene1: {
    title: "The 4–6 Hour Course",
    filePath: "src/components/video/video_scenes/Scene1.tsx",
  },
  scene2: {
    title: "Course Topics",
    filePath: "src/components/video/video_scenes/Scene2.tsx",
  },
  scene3: {
    title: "Practice and Grading",
    filePath: "src/components/video/video_scenes/Scene3.tsx",
  },
  scene4: {
    title: "ZHI Systems",
    filePath: "src/components/video/video_scenes/Scene4.tsx",
  },
  scene5: {
    title: "Visit Nanofreud",
    filePath: "src/components/video/video_scenes/Scene5.tsx",
  },
};
