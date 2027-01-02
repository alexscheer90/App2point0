import { useCallback } from "react";
import { useLocation } from "wouter";
import { openArticleForReading, type OpenArticleInput } from "../lib/articleLauncher";

export type ArticleTapInput = Omit<OpenArticleInput, "navigate" | "returnTo"> & {
  returnTo?: string;
};

/** Shared article tap handler for every feed and page card. */
export function useArticleOpener() {
  const [location, navigate] = useLocation();
  return useCallback(
    (input: ArticleTapInput) =>
      openArticleForReading({
        ...input,
        returnTo: input.returnTo ?? location,
        navigate,
      }),
    [location, navigate],
  );
}
