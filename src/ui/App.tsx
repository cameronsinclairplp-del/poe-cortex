import styles from "./App.module.css";

// Holding page until the main screen is laid out (BRIEF.md section 15, milestone 2).
export function App() {
  return (
    <div class={styles.page}>
      <main class={styles.main}>
        <h1 class={styles.name}>Cortex</h1>
        <p class={styles.line}>A crafting planner for Path of Exile 1 solo self-found</p>
        <p class={styles.note}>
          Being built. The game data, the roll engine and the item reader are in. The planner is not here yet.
        </p>
      </main>
      <footer class={styles.footer}>Not affiliated with or endorsed by Grinding Gear Games. MIT licence.</footer>
    </div>
  );
}
