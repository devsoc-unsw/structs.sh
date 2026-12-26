import ReactAce, { type IMarker } from 'react-ace';
import '@/styles/CodeEditor.css';
import 'ace-builds/src-noconflict/mode-c_cpp';
import 'ace-builds/src-noconflict/snippets/c_cpp';
import 'ace-builds/src-noconflict/ext-language_tools';
import 'ace-builds/src-noconflict/theme-tomorrow';
import 'ace-builds/src-noconflict/theme-tomorrow_night';
import { useState, useEffect } from 'react';
import { useUserFsStateStore } from '@/visualiser-debugger/Store/userFsStateStore';
import { IFileFileNode } from '@/visualiser-debugger/Component/FileTree/FS/IFileSystem';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import { useTheme } from '@/visualiser-debugger/Contexts/ThemeContexts';

const AceEditor = (ReactAce as { default?: typeof ReactAce }).default ?? ReactAce;

const CodeEditor: React.FC = () => {
  const currentProgramState = useFrontendStateStore((store) => store.getCurrentStep().programState);
  const { fileSystem, currFocusFilePath } = useUserFsStateStore();
  const [currFile, setCurrFile] = useState<IFileFileNode | undefined>(undefined);
  const [code, setCode] = useState('');
  const { darkMode } = useTheme();

  useEffect(() => {
    // Update currFile based on currFocusFilePath
    const file = fileSystem.getFileFromPath(currFocusFilePath);
    setCurrFile(file);
    setCode(file?.data || '');
  }, [currFocusFilePath, fileSystem]);

  const markers: IMarker[] = [
    {
      startRow: currentProgramState.location.lineNumber - 1,
      startCol: 0,
      endRow: currentProgramState.location.lineNumber - 1,
      endCol: 100,
      className: 'current-line-marker',
      type: 'fullLine',
    },
  ];

  // Function to handle code changes from the editor
  const handleSetCode = (newCode: string) => {
    if (currFile && currFile.data !== newCode) {
      currFile.data = newCode;
      // Pasting over a selection arrives as two changes, a removal and an insertion. Save after both: if the new
      // text doesn't fit in storage, the copy saved before must not have been replaced by an emptied file.
      queueMicrotask(() => fileSystem.saveChanges());
      setCode(newCode);
    }
  };

  return (
    <AceEditor
      value={code}
      readOnly={!currFile}
      onChange={handleSetCode}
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
