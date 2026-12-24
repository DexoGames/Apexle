import { useEffect, useRef } from "react";
import { configured } from "./dexo-account-config.js";
import { fillFriend, fillRecord } from "./rows";
import { loadAccount } from "./useAccount";

/** Friends (once signed in) and the account, for the header. */
export function AccountButtons({ className }: { className?: string }) {
  const friends = useRef<HTMLDivElement>(null);
  const account = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!configured) return;
    let off = () => {};
    let gone = false;
    void loadAccount()
      .then((m) => {
        if (gone || !friends.current || !account.current) return;
        const offs = [
          m.mountFriends(friends.current, { app: "apexle", view: (friend, box) => void fillFriend(friend, box) }),
          m.mountAccount(account.current, { why: "Keep your streaks on every device.", extra: fillRecord }),
        ];
        off = () => offs.forEach((fn) => fn());
      })
      .catch(() => {});
    return () => {
      gone = true;
      off();
    };
  }, []);
  if (!configured) return null;
  return (
    <>
      <div ref={friends} className={className} hidden />
      <div ref={account} className={className} />
    </>
  );
}
