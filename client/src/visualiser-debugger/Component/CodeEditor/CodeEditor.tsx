import type { Ace } from 'ace-builds';
import ReactAce, { type IMarker } from 'react-ace';
import '@/styles/CodeEditor.css';
import 'ace-builds/src-noconflict/mode-c_cpp';
import 'ace-builds/src-noconflict/snippets/c_cpp';
import 'ace-builds/src-noconflict/ext-language_tools';
import 'ace-builds/src-noconflict/theme-tomorrow';
import 'ace-builds/src-noconflict/theme-tomorrow_night';
import { useLayoutEffect, useReducer, useRef } from 'react';
import { useUserFsStateStore } from '@/visualiser-debugger/Store/userFsStateStore';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import { useTheme } from '@/visualiser-debugger/Contexts/ThemeContexts';

const AceEditor = (ReactAce as { default?: typeof ReactAce }).default ?? ReactAce;

const CodeEditor: React.FC = () => {
  const currentProgramState = useFrontendStateStore((store) => store.getCurrentStep().programState);
  const { fileSystem, currFocusFilePath, debuggedFile } = useUserFsStateStore();
  const currFile = fileSystem.getFileFromPath(currFocusFilePath);
  const [, triggerRender] = useReducer((n: number) => n + 1, 0);
  const editorRef = useRef<Ace.Editor | null>(null);
  const { darkMode } = useTheme();
  const code = currFile?.data ?? '';

  // react-ace loads a new `value` via editor.setValue() in componentDidUpdate, which records a
  // remove+insert delta and leaves mergeUndoDeltas true on a timer. Clear both right after commit.
  useLayoutEffect(() => {
    const session = editorRef.current?.getSession();
    if (!session) return;
    session.markUndoGroup();
    session.getUndoManager().reset();
  }, [currFile]);

  const currentRow = currentProgramState.location.lineNumber - 1;
  const markers: IMarker[] =
    currFile && currFile.path === debuggedFile?.path
      ? [
          {
            startRow: currentRow,
            startCol: 0,
            endRow: currentRow,
            endCol: 100,
            className: 'current-line-marker',
            type: 'fullLine',
          },
        ]
      : [];

  // Function to handle code changes from the editor
  const handleSetCode = (newCode: string) => {
    if (currFile && currFile.data !== newCode) {
      currFile.data = newCode;
      // Pasting over a selection arrives as two changes, a removal and an insertion. Save after both: if the new
      // text doesn't fit in storage, the copy saved before must not have been replaced by an emptied file.
      queueMicrotask(() => fileSystem.saveChanges());
      triggerRender();
    }
  };

  return (
    <AceEditor
      value={code}
      readOnly={!currFile}
      onChange={handleSetCode}
      onLoad={(editor) => {
        editorRef.current = editor;
      }}
      mode="c_cpp"
      theme={darkMode ? 'tomorrow_night' : 'tomorrow'}
      height="100%"
      width="100%"
      markers={markers}
      enableSnippets
      enableLiveAutocompletion
      enableBasicAutocompletion
    />
  );
};

export default CodeEditor;
