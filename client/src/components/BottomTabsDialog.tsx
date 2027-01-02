import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, RotateCcw, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  BOTTOM_TAB_COUNT,
  BOTTOM_TAB_SECTIONS,
  DEFAULT_BOTTOM_TAB_IDS,
  useBottomTabs,
  type BottomTabId,
} from "../lib/bottomTabs";
import { MAC_GREEN, MAC_NAVY } from "../theme/brand";

interface BottomTabsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Lets the reader pick and order the four shortcuts in the bottom bar. */
const BottomTabsDialog = ({ open, onOpenChange }: BottomTabsDialogProps) => {
  const { ids, setBottomTabs } = useBottomTabs();
  const [draft, setDraft] = useState<BottomTabId[]>(ids);

  // Start from the saved shortcuts each time the editor opens. Closing without
  // saving throws the draft away.
  useEffect(() => {
    if (open) setDraft(ids);
    // Only reload the draft when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const full = draft.length >= BOTTOM_TAB_COUNT;

  const remove = (id: BottomTabId) => {
    setDraft((previous) => previous.filter((item) => item !== id));
  };

  const add = (id: BottomTabId) => {
    setDraft((previous) => {
      if (previous.length >= BOTTOM_TAB_COUNT || previous.includes(id)) return previous;
      return [...previous, id];
    });
  };

  const move = (index: number, offset: number) => {
    setDraft((previous) => {
      const target = index + offset;
      if (target < 0 || target >= previous.length) return previous;
      const next = [...previous];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleReset = () => {
    setDraft([...DEFAULT_BOTTOM_TAB_IDS]);
  };

  const handleSave = () => {
    if (draft.length !== BOTTOM_TAB_COUNT) return;
    setBottomTabs(draft);
    onOpenChange(false);
  };

  const addable = BOTTOM_TAB_SECTIONS.filter((section) => !draft.includes(section.id));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold" style={{ color: MAC_NAVY }}>
            Edit bottom bar
          </DialogTitle>
          <DialogDescription>
            Pick four shortcuts for the bottom of the app. More stays on the right for every other
            section.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto pr-1">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold" style={{ color: MAC_NAVY }}>
              Your shortcuts
            </h3>
            <span className="text-xs text-muted-foreground">
              {draft.length} of {BOTTOM_TAB_COUNT} picked
            </span>
          </div>

          <ol className="space-y-1.5 mb-5">
            {Array.from({ length: BOTTOM_TAB_COUNT }).map((_, index) => {
              const id = draft[index];
              if (!id) {
                return (
                  <li
                    key={`empty-${index}`}
                    className="flex items-center gap-2 rounded-lg border border-dashed border-gray-300 px-2.5 py-2.5 text-sm text-gray-500"
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[11px] font-semibold text-gray-500">
                      {index + 1}
                    </span>
                    Empty slot. Add a section below.
                  </li>
                );
              }

              const section = BOTTOM_TAB_SECTIONS.find((item) => item.id === id);
              if (!section) return null;
              const Icon = section.icon;
              return (
                <li
                  key={id}
                  className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white p-1.5"
                >
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                    style={{ backgroundColor: MAC_NAVY }}
                  >
                    {index + 1}
                  </span>
                  <Icon className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{section.name}</span>
                  <button
                    type="button"
                    onClick={() => move(index, -1)}
                    disabled={index === 0}
                    aria-label={`Move ${section.name} up`}
                    className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(index, 1)}
                    disabled={index === draft.length - 1}
                    aria-label={`Move ${section.name} down`}
                    className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(id)}
                    aria-label={`Remove ${section.name} from the bottom bar`}
                    className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-md text-gray-600 hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ol>

          <h3 className="mb-1 text-sm font-semibold" style={{ color: MAC_NAVY }}>
            Add a section
          </h3>
          <p className="mb-2 text-xs text-muted-foreground">
            {full
              ? "Remove a shortcut to add a different section."
              : "Pick a section to fill the next empty slot."}
          </p>

          <div className="space-y-1.5">
            {addable.map((section) => {
              const Icon = section.icon;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => add(section.id)}
                  disabled={full}
                  aria-label={`Add ${section.name} to the bottom bar`}
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-gray-200 px-2.5 py-2 text-left text-sm transition-colors hover:border-macgreen hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-gray-200 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-macgreen"
                >
                  <Icon className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-medium">{section.name}</span>
                  <span
                    className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold"
                    style={{ color: MAC_GREEN }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <Button variant="ghost" size="sm" className="text-gray-600" onClick={handleReset}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={draft.length !== BOTTOM_TAB_COUNT}
              className="text-white"
              style={{ backgroundColor: MAC_NAVY }}
            >
              Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default BottomTabsDialog;
