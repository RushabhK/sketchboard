import { Excalidraw, FONT_FAMILY, MainMenu } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
  LibraryItems,
  UIOptions,
} from "@excalidraw/excalidraw/types";
import { memo, useCallback, useMemo, useRef } from "react";
import { docs } from "../docs";
import { pickPersistedAppState } from "../scene";

export type Theme = "light" | "dark";

interface Props {
  path: string;
  revision: number;
  theme: Theme;
  libraryItems: LibraryItems | null;
  onApi: (api: ExcalidrawImperativeAPI | null) => void;
  onThemeChange: (theme: Theme) => void;
  onLibraryChange: (items: LibraryItems) => void;
  onMenuAction: (action: string) => void;
  onDropFiles: (files: File[]) => void;
}

const UI_OPTIONS: Partial<UIOptions> = {
  // Saving, opening and exporting go through Sketchboard (Python), not the browser.
  canvasActions: {
    loadScene: false,
    saveToActiveFile: false,
    export: false,
    saveAsImage: false,
    toggleTheme: true,
    changeViewBackgroundColor: true,
    clearCanvas: true,
  },
  tools: { image: true },
};

// New text uses Cascadia Code by default. The font and arrowheads picked during the session
// carry over to other tabs (the canvas remounts per tab) until the app restarts.
type SessionStyle = Pick<AppState, "currentItemFontFamily" | "currentItemStartArrowhead" | "currentItemEndArrowhead">;
let sessionStyle: SessionStyle = {
  currentItemFontFamily: FONT_FAMILY.Cascadia,
  currentItemStartArrowhead: null,
  currentItemEndArrowhead: "arrow",
};

function CanvasImpl(props: Props) {
  const { path, theme, onThemeChange, onApi } = props;
  const themeRef = useRef(theme);
  themeRef.current = theme;

  const initialData = useMemo<ExcalidrawInitialDataState>(() => {
    const scene = docs.scene(path);
    const view = docs.view(path);
    return {
      elements: scene?.elements ?? [],
      appState: {
        ...sessionStyle,
        ...scene?.appState,
        ...(view ?? {}),
        theme: themeRef.current,
      },
      files: scene?.files ?? {},
      libraryItems: props.libraryItems ?? [],
      scrollToContent: !view,
    };
    // Remounts (key) per path+revision; initial data is read once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, props.revision]);

  const onChange = useCallback(
    (elements: readonly ExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
      docs.update(
        path,
        { elements, appState: pickPersistedAppState(appState), files },
        { scrollX: appState.scrollX, scrollY: appState.scrollY, zoom: appState.zoom },
      );
      if (appState.theme !== themeRef.current) onThemeChange(appState.theme);
      sessionStyle = {
        currentItemFontFamily: appState.currentItemFontFamily,
        currentItemStartArrowhead: appState.currentItemStartArrowhead,
        currentItemEndArrowhead: appState.currentItemEndArrowhead,
      };
    },
    [path, onThemeChange],
  );

  // .excalidraw files dropped on the canvas open as new tabs instead of replacing this scene;
  // images fall through to Excalidraw, which inserts them.
  const onDropCapture = (e: React.DragEvent) => {
    const files = [...e.dataTransfer.files].filter((f) => f.name.endsWith(".excalidraw"));
    if (files.length) {
      e.preventDefault();
      e.stopPropagation();
      props.onDropFiles(files);
    }
  };

  return (
    <div className="canvas" onDropCapture={onDropCapture}>
      <Excalidraw
        key={`${path}#${props.revision}`}
        initialData={initialData}
        excalidrawAPI={onApi}
        onChange={onChange}
        onLibraryChange={props.onLibraryChange}
        UIOptions={UI_OPTIONS}
        handleKeyboardGlobally
        // Lists Excalidraw's older bundled fonts (Cascadia Code, Virgil, Helvetica) in the
        // font picker next to Excalifont, Nunito and Comic Shanns.
        showDeprecatedFonts
        name={path}
      >
        <MainMenu>
          <MainMenu.Item onSelect={() => props.onMenuAction("save")} shortcut="⌘S">
            Save
          </MainMenu.Item>
          <MainMenu.Item onSelect={() => props.onMenuAction("export-dialog")} shortcut="⇧⌘E">
            Export…
          </MainMenu.Item>
          <MainMenu.Item onSelect={() => props.onMenuAction("copy-png")} shortcut="⇧⌘C">
            Copy as PNG
          </MainMenu.Item>
          <MainMenu.Separator />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ToggleTheme />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
      </Excalidraw>
    </div>
  );
}

export const Canvas = memo(CanvasImpl);
