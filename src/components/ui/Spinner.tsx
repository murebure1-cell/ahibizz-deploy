import styles from "./spinner.module.css";

/**
 * The small ring a button shows while it sends (Ucitavanje ld-spin, AnimUspjeh). It takes the
 * button's text colour and is hidden from screen readers; the button's own label says what happens.
 */
export function Spinner() {
  return <span className={styles.spinner} data-spinner="" aria-hidden="true" />;
}
