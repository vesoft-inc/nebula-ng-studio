import { useEffect, useState } from 'react';

type ReadComment = () => Promise<string>;
type CommentResult = { read?: ReadComment; value?: string; error?: unknown; failed?: boolean };

export function useCatalogComment(read?: ReadComment) {
  const [result, setResult] = useState<CommentResult>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!read) return;
    let active = true;
    setResult({});
    void read().then(
      (value) => {
        if (active) setResult({ read, value });
      },
      (error) => {
        if (active) setResult({ read, error, failed: true });
      }
    );
    return () => {
      active = false;
    };
  }, [read, attempt]);
  return {
    ...(result.read === read ? result : {}),
    retry: () => setAttempt((previous) => previous + 1),
  };
}
