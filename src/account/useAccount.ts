import { useEffect, useState } from "react";
import type { Friend, Player } from "./dexo-account.js";

/** Loads the shared sign-in module (built in the Accounts project) on its own, after the page. */
export const loadAccount = () => import("./dexo-account.js");

/** The signed-in player, null while signed out, or undefined until we know. */
export function useAccount(): Player | null | undefined {
  const [player, setPlayer] = useState<Player | null | undefined>(undefined);
  useEffect(() => {
    let off = () => {};
    let gone = false;
    void loadAccount()
      .then((m) => {
        if (!gone && m.configured) off = m.onUser(setPlayer);
      })
      .catch(() => {});
    return () => {
      gone = true;
      off();
    };
  }, []);
  return player;
}

export interface FriendResult {
  id: string;
  name: string;
  src: string;
  result: unknown;
}

/** Me, and how each friend who has finished this daily got on. Null while signed out. */
export function useFriendsToday(app: string, doc: string, day: string) {
  const me = useAccount();
  const id = me?.id;
  const [friends, setFriends] = useState<FriendResult[]>([]);
  const [src, setSrc] = useState("");
  useEffect(() => {
    setFriends([]);
    if (!id) return;
    let gone = false;
    void loadAccount()
      .then(async (m) => {
        const got = await m.rpc<(Friend & { result: unknown })[]>("daily_friends", {
          app_name: app,
          doc_name: doc,
          day,
        });
        if (gone) return;
        setFriends(got.map((f) => ({ id: f.id, name: f.username, src: m.pictureOf(f), result: f.result })));
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [id, app, doc, day]);
  useEffect(() => {
    if (me) void loadAccount().then((m) => setSrc(m.pictureOf(me as unknown as Friend)));
  }, [me]);
  return me && friends.length > 0 ? { src, friends } : null;
}
