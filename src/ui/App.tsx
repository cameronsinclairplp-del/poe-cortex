import styles from "./App.module.css";

const base = import.meta.env.BASE_URL;

// Holding page until the item and target can be put in (BRIEF.md section 15, milestone 7).
export function App() {
  return (
    <div class={styles.page}>
      <main class={styles.main}>
        <h1 class={styles.name}>Cortex</h1>
        <p class={styles.line}>A crafting planner for Path of Exile 1 solo self-found</p>
        <p class={styles.note}>
          Being built. The solver works on three set crafts. Putting in your own item comes next.
        </p>
        <p class={styles.links}>
          <a href={`${base}design/solve/?craft=plate`}>An Astral Plate</a>
          <a href={`${base}design/solve/?craft=jewel`}>A Ghastly Eye Jewel</a>
          <a href={`${base}design/solve/?craft=ring`}>A Two-Stone Ring, the big one</a>
        </p>
      </main>
      <footer class={styles.footer}>Not affiliated with or endorsed by Grinding Gear Games. MIT licence.</footer>
    </div>
  );
}
