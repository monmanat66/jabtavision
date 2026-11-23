"use client";
import { useEffect, useState } from "react";
export function useSceneTheme() {
  const [theme, setTheme] = useState({
    dark: false,
    reducedMotion: false,
    background: "#e8f4eb",
    ground: "#d5e4d7",
    road: "#7c8c85",
    building: "#fbfff8",
    roof: "#bfcec7",
    tree: "#4f9471",
    text: "#234836",
  });
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      const dark = document.documentElement.dataset.theme === "dark";
      const css = getComputedStyle(document.documentElement);
      setTheme({
        dark,
        reducedMotion: media.matches,
        background: css.getPropertyValue("--bg").trim(),
        ground: dark ? "#314b3e" : "#d5e4d7",
        road: dark ? "#182b24" : "#7c8c85",
        building: dark ? "#79968b" : "#fbfff8",
        roof: dark ? "#47675a" : "#bfcec7",
        tree: dark ? "#376e50" : "#4f9471",
        text:
          css.getPropertyValue("--text-primary").trim() ||
          css.getPropertyValue("--text").trim(),
      });
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    media.addEventListener("change", sync);
    sync();
    return () => {
      observer.disconnect();
      media.removeEventListener("change", sync);
    };
  }, []);
  return theme;
}
export type SceneTheme = ReturnType<typeof useSceneTheme>;
