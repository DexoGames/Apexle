import { loadAccount, useAccount } from "./useAccount";
import styles from "./Account.module.css";

/** Offered next to a guest's stats. */
export function SignInPrompt({ onOpen }: { onOpen: () => void }) {
  if (useAccount() !== null) return null;
  const open = () =>
    void loadAccount().then((m) => {
      onOpen();
      m.openPanel();
    });
  return (
    <button type="button" className={styles.prompt} onClick={open}>
      Sign in to keep these on every device
    </button>
  );
}
