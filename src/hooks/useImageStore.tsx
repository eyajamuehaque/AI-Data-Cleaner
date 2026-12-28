"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import type { UploadedImage } from "@/types/image";
import type { CleaningOptions } from "@/types/metadata";
import type { ExportSettings } from "@/types/export";
import { STANDARD_OPTIONS } from "@/lib/metadata/metadata-cleaner";
import { revokeImageUrls } from "@/lib/utils/memory-cleanup";
import { terminateWorkers } from "@/lib/processing/engine";

export const DEFAULT_EXPORT: ExportSettings = {
  format: "original",
  quality: 0.92,
  resolution: "original",
  keepAspect: true,
  background: "transparent",
  backgroundColor: "#ffffff",
  baseName: "",
  pdf: { pageSize: "a4", orientation: "portrait", fit: "fit", margin: 10, combine: true },
};

interface State {
  items: UploadedImage[];
  options: CleaningOptions;
  exportSettings: ExportSettings;
  inspectId: string | null;
}

type Action =
  | { type: "add"; items: UploadedImage[] }
  | { type: "update"; id: string; patch: Partial<UploadedImage> }
  | { type: "remove"; id: string }
  | { type: "clear" }
  | { type: "options"; options: CleaningOptions }
  | { type: "export"; settings: ExportSettings }
  | { type: "select"; id: string; selected: boolean }
  | { type: "selectAll"; selected: boolean }
  | { type: "inspect"; id: string | null };

function reducer(state: State, a: Action): State {
  switch (a.type) {
    case "add":
      return { ...state, items: [...state.items, ...a.items] };
    case "update":
      return { ...state, items: state.items.map((i) => (i.id === a.id ? { ...i, ...a.patch } : i)) };
    case "remove":
      return { ...state, items: state.items.filter((i) => i.id !== a.id), inspectId: state.inspectId === a.id ? null : state.inspectId };
    case "clear":
      return { ...state, items: [], inspectId: null };
    case "options":
      return { ...state, options: a.options };
    case "export":
      return { ...state, exportSettings: a.settings };
    case "select":
      return { ...state, items: state.items.map((i) => (i.id === a.id ? { ...i, selected: a.selected } : i)) };
    case "selectAll":
      return { ...state, items: state.items.map((i) => ({ ...i, selected: a.selected })) };
    case "inspect":
      return { ...state, inspectId: a.id };
  }
}

interface StoreApi {
  state: State;
  /** Latest state, readable from async code without stale closures. */
  getState: () => State;
  dispatch: (a: Action) => void;
  removeImage: (id: string) => void;
  clearAll: () => void;
}

const StoreContext = createContext<StoreApi | null>(null);

export function ImageStoreProvider({ children }: { children: ReactNode }) {
  const [state, rawDispatch] = useReducer(reducer, {
    items: [],
    options: STANDARD_OPTIONS,
    exportSettings: DEFAULT_EXPORT,
    inspectId: null,
  });
  const ref = useRef(state);

  // Keep the ref in sync synchronously so async batch code always sees the latest state.
  const dispatch = useCallback((a: Action) => {
    ref.current = reducer(ref.current, a);
    rawDispatch(a);
  }, []);

  const getState = useCallback(() => ref.current, []);

  const removeImage = useCallback((id: string) => {
    const item = ref.current.items.find((i) => i.id === id);
    if (item) revokeImageUrls(item);
    dispatch({ type: "remove", id });
  }, [dispatch]);

  const clearAll = useCallback(() => {
    for (const item of ref.current.items) revokeImageUrls(item);
    dispatch({ type: "clear" });
    terminateWorkers();
  }, [dispatch]);

  // Release everything if the provider unmounts (e.g. full reload handled by browser anyway).
  useEffect(() => () => ref.current.items.forEach(revokeImageUrls), []);

  const api = useMemo(() => ({ state, getState, dispatch, removeImage, clearAll }), [state, getState, dispatch, removeImage, clearAll]);
  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>;
}

export function useImageStore(): StoreApi {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useImageStore must be used inside ImageStoreProvider");
  return ctx;
}
