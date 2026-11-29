/** localStorage key: "light" | "dark"; missing = follow the device setting. */
export const THEME_KEY = "theme";

/** Runs before the page paints so a saved choice never flashes the wrong theme. */
export const themeScript = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch(e){}`;
