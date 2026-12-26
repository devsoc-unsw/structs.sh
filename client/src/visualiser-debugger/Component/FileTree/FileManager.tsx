import React, { useState, useReducer } from 'react';
import Alert from '@mui/material/Alert';
import Tooltip from '@mui/material/Tooltip';
import Button from '@mui/material/Button';
import Box from '@mui/material/Box';
import TextField from '@mui/material/TextField';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolder';
import AddIcon from '@mui/icons-material/Add';
import RemoveCircleOutlineIcon from '@mui/icons-material/RemoveCircleOutline';
import { useUserFsStateStore } from '@/visualiser-debugger/Store/userFsStateStore';
import { useSaveStatusStore } from '@/visualiser-debugger/Store/saveStatusStore';
import Folder from './Folder';
import './css/WorkspaceSelector.css';
import { IFileDirNode, IFileFileNode, IFileType } from './FS/IFileSystem';

type DialogKind = 'closed' | 'create' | 'delete';

const WorkspaceSelector = ({ onOpenFile }: { onOpenFile?: () => void }) => {
  const { fileSystem, currFocusDirPath, currFocusFilePath, resetRootPaths } =
    useUserFsStateStore.getState();
  const currFocus = currFocusFilePath || currFocusDirPath;
  const saveStatus = useSaveStatusStore((state) => state.status);
  const [dialog, setDialog] = useState<DialogKind>('closed');
  const [createType, setCreateType] = useState<IFileType>('File');
  const [newItemName, setNewItemName] = useState('');
  const [, forceRerender] = useReducer((x) => x + 1, 0);
  const fileButtonStyle = {
    width: 'var(--file-action-size, 30px)',
    height: 'var(--file-action-size, 30px)',
    minWidth: 0,
  };

  const handleClickOpen = (buttonType: IFileType) => {
    setCreateType(buttonType);
    setDialog('create');
  };

  const handleClose = () => {
    setDialog('closed');
    setNewItemName('');
  };

  const handleDeleteOpen = () => {
    setDialog('delete');
  };

  const handleDeleteClose = () => {
    setDialog('closed');
  };

  const handleCreate = () => {
    if (newItemName.includes('/')) {
      alert('Names cannot contain "/".');
      return;
    }
    const parentDir = fileSystem.getDirFromPath(currFocusDirPath);
    if (!parentDir) {
      alert('No directory selected or directory does not exist.');
      return;
    }
    const newPath = `${currFocusDirPath}/${newItemName}`;
    if (dialog === 'create' && createType === 'File') {
      const newFile: IFileFileNode = {
        name: newItemName,
        path: newPath,
        type: 'file',
        data: '',
        parentPath: currFocusDirPath,
      };
      if (!fileSystem.addFile(newFile)) {
        alert('File already exists.');
      }
    } else if (dialog === 'create' && createType === 'Folder') {
      const newFolder: IFileDirNode = {
        name: newItemName,
        path: newPath,
        type: 'dir',
        children: {},
        parentPath: currFocusDirPath,
      };
      if (!fileSystem.addDir(newFolder)) {
        alert('Folder already exists.');
      }
    }

    fileSystem.saveChanges();
    handleClose();
  };

  const handleDelete = () => {
    // The button can still be clicked while the closed dialog fades out.
    if (dialog !== 'delete') return;
    const dirToDelete = fileSystem.getDirFromPath(currFocus);
    const fileToDelete = fileSystem.getFileFromPath(currFocus);
    if (!dirToDelete && !fileToDelete) {
      alert('No folder selected or folder does not exist');
      return;
    }
    if (fileToDelete) {
      fileSystem.deleteFile(fileToDelete);
    } else if (dirToDelete) {
      fileSystem.deleteFile(dirToDelete);
    }
    fileSystem.saveChanges();
    resetRootPaths();
    forceRerender();
    handleDeleteClose();
  };

  return (
    <Box>
      <Box className="root-container Onboarding-workspace">
        <Box sx={{ flexGrow: 1, flexShrink: 2 }}>Root</Box>
        <Box style={{ display: 'flex' }}>
          <Tooltip title="Create new file">
            <Button
              onClick={() => handleClickOpen('File')}
              className="Onboarding-fileButton"
              style={fileButtonStyle}
            >
              <AddIcon style={{ fontSize: '20px', fill: 'var(--icon-primary)' }} />
            </Button>
          </Tooltip>
          <Tooltip title="Create new folder">
            <Button
              onClick={() => handleClickOpen('Folder')}
              className="Onboarding-folderButton"
              style={fileButtonStyle}
            >
              <CreateNewFolderIcon style={{ fontSize: '20px', fill: 'var(--icon-primary)' }} />
            </Button>
          </Tooltip>
          <Tooltip title="Delete this file">
            <Button
              onClick={() => handleDeleteOpen()}
              className="Onboarding-deleteButton"
              style={fileButtonStyle}
            >
              <RemoveCircleOutlineIcon style={{ fontSize: '20px', fill: 'var(--icon-primary)' }} />
            </Button>
          </Tooltip>
        </Box>
      </Box>
      {saveStatus === 'failed' && (
        <Alert severity="warning">
          Couldn’t save your files to this browser. Copy your code somewhere safe before you leave.
        </Alert>
      )}
      <div className="rootDirectory">
        {fileSystem ? (
          <div className="Onboarding-rootContent">
            <Folder folder={fileSystem.getRootDirectory()} depth={0} onOpenFile={onOpenFile} />
          </div>
        ) : (
          <div>Loading...</div>
        )}
      </div>

      <Dialog
        open={dialog === 'create'}
        onClose={handleClose}
        aria-labelledby="alert-dialog-title"
        aria-describedby="alert-dialog-description"
      >
        <DialogTitle>Create New {createType}</DialogTitle>
        <DialogContent>
          <DialogContentText>Please enter the name for the new {createType}:</DialogContentText>
          <TextField
            autoFocus
            margin="dense"
            id="name"
            label="Name"
            type="text"
            fullWidth
            variant="outlined"
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={handleClose} color="primary">
            Cancel
          </Button>
          <Button
            onClick={handleCreate}
            disabled={!newItemName.trim()}
            color="primary"
            variant="contained"
          >
            Create
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={dialog === 'delete'}
        onClose={handleDeleteClose}
        aria-labelledby="alert-dialog-title"
        aria-describedby="alert-dialog-description"
      >
        <DialogTitle>Are you sure you want to delete this file?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Deleting is a permanent action. Once deleted, files cannot be recovered. Are you sure
            you want to proceed?
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleDeleteClose} color="primary">
            Cancel
          </Button>
          <Button onClick={handleDelete} color="primary" variant="contained">
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default WorkspaceSelector;
