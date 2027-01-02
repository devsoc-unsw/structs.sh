import React, { useReducer } from 'react';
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
import { useTreeVersionStore } from '@/visualiser-debugger/Store/treeVersionStore';
import Folder from './Folder';
import './css/WorkspaceSelector.css';
import { IFileDirNode, IFileFileNode, IFileType } from './FS/IFileSystem';
import { isReservedEntryName } from './FS/entryNames';
import {
  CLOSED_DIALOG,
  deleteDialogCopy,
  resolveDeleteTarget,
  transitionDialog,
} from './fileManagerDialog';

const WorkspaceSelector = ({ onOpenFile }: { onOpenFile?: () => void }) => {
  const { fileSystem, currFocusDirPath, selectedItem, clearDeletedDir, resetRootPaths } =
    useUserFsStateStore();
  const saveStatus = useSaveStatusStore((state) => state.status);
  const [dialog, dispatchDialog] = useReducer(transitionDialog, CLOSED_DIALOG);
  // The tree is changed in place, so this is what redraws it.
  useTreeVersionStore((state) => state.version);
  const fileButtonStyle = {
    width: 'var(--file-action-size, 30px)',
    height: 'var(--file-action-size, 30px)',
    minWidth: 0,
  };

  const handleClickOpen = (buttonType: IFileType) => {
    dispatchDialog({ type: 'openCreate', itemType: buttonType });
  };

  const handleClose = () => {
    dispatchDialog({ type: 'close' });
  };

  const handleDeleteOpen = () => {
    dispatchDialog({
      type: 'openDelete',
      target: resolveDeleteTarget(fileSystem, selectedItem),
    });
  };

  const handleCreate = () => {
    if (dialog.status !== 'create') return;
    const { itemType, name } = dialog;
    if (name.includes('/')) {
      alert('Names cannot contain "/".');
      return;
    }
    if (isReservedEntryName(name)) {
      alert(`The name "${name}" is not allowed.`);
      return;
    }
    const parentDir = fileSystem.getDirFromPath(currFocusDirPath);
    if (!parentDir) {
      alert('No directory selected or directory does not exist.');
      return;
    }
    const newPath = `${currFocusDirPath}/${name}`;
    if (itemType === 'File') {
      const newFile: IFileFileNode = {
        name,
        path: newPath,
        type: 'file',
        data: '',
        parentPath: currFocusDirPath,
      };
      if (!fileSystem.addFile(newFile)) {
        alert('File already exists.');
      }
    } else if (itemType === 'Folder') {
      const newFolder: IFileDirNode = {
        name,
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
    if (dialog.status !== 'delete') return;
    switch (dialog.target.kind) {
      case 'root':
        handleClose();
        return;
      case 'missing':
        alert('No folder selected or folder does not exist');
        return;
      case 'node': {
        const { node } = dialog.target;
        fileSystem.deleteFile(node);
        fileSystem.saveChanges();
        if (node.type === 'dir') {
          clearDeletedDir(node.path);
        } else {
          resetRootPaths();
        }
        handleClose();
        return;
      }
      default:
        dialog.target satisfies never;
    }
  };

  const deleteCopy =
    dialog.status === 'delete' ? deleteDialogCopy(dialog.target) : { title: '', description: '' };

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
        open={dialog.status === 'create'}
        onClose={handleClose}
        aria-labelledby="alert-dialog-title"
        aria-describedby="alert-dialog-description"
      >
        <DialogTitle>Create New {dialog.status === 'create' ? dialog.itemType : ''}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Please enter the name for the new {dialog.status === 'create' ? dialog.itemType : ''}:
          </DialogContentText>
          <TextField
            autoFocus
            margin="dense"
            id="name"
            label="Name"
            type="text"
            fullWidth
            variant="outlined"
            value={dialog.status === 'create' ? dialog.name : ''}
            onChange={(e) => dispatchDialog({ type: 'changeName', name: e.target.value })}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={handleClose} color="primary">
            Cancel
          </Button>
          <Button
            onClick={handleCreate}
            disabled={dialog.status !== 'create' || !dialog.name.trim()}
            color="primary"
            variant="contained"
          >
            Create
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={dialog.status === 'delete'}
        onClose={handleClose}
        aria-labelledby="alert-dialog-title"
        aria-describedby="alert-dialog-description"
      >
        <DialogTitle>{deleteCopy.title}</DialogTitle>
        <DialogContent>
          <DialogContentText>{deleteCopy.description}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleClose} color="primary">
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
