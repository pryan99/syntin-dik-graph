import { useCallback, useEffect, useRef, useState } from "react";

type AsyncState<T> = {
  data: T | null;
  error: Error | null;
  isLoading: boolean;
};

type AsyncFn<TArgs extends unknown[], TResult> = (...args: TArgs) => Promise<TResult>;

export const useAsync = <TArgs extends unknown[], TResult>(
  fn: AsyncFn<TArgs, TResult>,
  immediate: boolean = false,
) => {
  const [state, setState] = useState<AsyncState<TResult>>({
    data: null,
    error: null,
    isLoading: immediate,
  });
  const mounted = useRef(true);

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const execute = useCallback(
    async (...args: TArgs): Promise<TResult | null> => {
      setState((prev) => ({ ...prev, isLoading: true, error: null }));
      try {
        const result = await fn(...args);
        if (mounted.current) {
          setState({ data: result, error: null, isLoading: false });
        }
        return result;
      } catch (error) {
        if (mounted.current) {
          setState({ data: null, error: error as Error, isLoading: false });
        }
        return null;
      }
    },
    [fn],
  );

  useEffect(() => {
    if (immediate) {
      execute();
    }
  }, [execute, immediate]);

  return {
    ...state,
    execute,
  };
};
