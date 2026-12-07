import { useEffect } from "react";

/**
 * A file dropped where nothing takes it would make the browser open it and
 * leave Monera, losing anything typed. Screens that take statements use this;
 * their own drop targets still get the file.
 */
export function useBlockFileDrop() {
  useEffect(() => {
    const block = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); };
    window.addEventListener("dragover", block);
    window.addEventListener("drop", block);
    return () => { window.removeEventListener("dragover", block); window.removeEventListener("drop", block); };
  }, []);
}
