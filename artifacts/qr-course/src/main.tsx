import { createRoot } from "react-dom/client";
import { loadCourses } from "./lib/course";
import "./index.css";

const root = createRoot(document.getElementById("root")!);
loadCourses().then(async () => {
  const { default: App } = await import("./App");
  root.render(<App />);
}).catch(() => {
  root.render(<p role="alert" className="p-6">Course unavailable. <a className="underline" href={import.meta.env.BASE_URL}>Reload the course list</a></p>);
});
