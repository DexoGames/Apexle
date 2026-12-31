import { useCallback, useEffect, useState } from "react";
import { readHash, type ApexleResult } from "../../account/dexo-results.js";

function read(): ApexleResult | null {
  const result = readHash(location.hash);
  return result?.game === "apexle" ? result : null;
}

/** The result in a share.dexo.games link, which arrives after the # in the address. */
export function useSharedResult(): [ApexleResult | null, () => void] {
  const [result, setResult] = useState(read);
  useEffect(() => {
    const onHash = () => setResult(read());
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  const close = useCallback(() => {
    history.replaceState(history.state, "", location.pathname + location.search);
    setResult(null);
  }, []);
  return [result, close];
}
