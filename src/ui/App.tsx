import styles from "./App.module.css";

const base = import.meta.env.BASE_URL;

// Holding page until the solver is in (BRIEF.md section 15, milestone 3). The main screen is built,
// but it only runs from the sample stream, and the product page never shows the sample.
export function App() {
  return (
    <div class={styles.page}>
      <main class={styles.main}>
        <h1 class={styles.name}>Cortex</h1>
        <p class={styles.line}>A crafting planner for Path of Exile 1 solo self-found</p>
        <p class={styles.note}>
          Being built. The game data, the roll engine, the item reader and the screen are in. The solver is not here yet, so there is nothing to plan with.
        </p>
        <p class={styles.links}>
          <a href={`${base}design/screen/`}>The screen, run from a sample</a>
          <a href={`${base}design/`}>Every part of it</a>
        </p>
      </main>
      <footer class={styles.footer}>Not affiliated with or endorsed by Grinding Gear Games. MIT licence.</footer>
    </div>
  );
}
