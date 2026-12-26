import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import InsertDriveFileIcon from '@mui/icons-material/InsertDriveFile';
import { IFileFileNode } from './FS/IFileSystem';
import { useUserFsStateStore } from '../../Store/userFsStateStore';

export interface LeafFileParam {
  file: IFileFileNode;
  depth: number;
  onOpenFile?: () => void;
}

const LeafFile = ({ file, depth, onOpenFile }: LeafFileParam) => {
  const { currFocusFilePath, setFocusFilePath, setFocusDirPath } = useUserFsStateStore();
  const isHighlighted = currFocusFilePath === file.path;

  const indentStyle = {
    marginLeft: `${10 + depth * 12}px`,
    color: 'inherit',
    border: 0,
    padding: 0,
    textAlign: 'left',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    width: `calc(100% - ${10 + depth * 12}px)`,
    '@media (max-width: 860px)': {
      minHeight: '44px',
      gap: '4px',
      overflowWrap: 'anywhere',
    },
    backgroundColor: isHighlighted ? '#AAAAAA80' : 'transparent',
    '&:hover': {
      backgroundColor: '#AAAAAA80',
    },
  };

  const handleFileClick = () => {
    setFocusFilePath(file.path);
    setFocusDirPath(file.parentPath);
    onOpenFile?.();
  };

  return (
    <Box component="button" type="button" sx={indentStyle} onClick={handleFileClick}>
      <InsertDriveFileIcon fontSize="small" style={{ fontSize: '12px' }} />
      <Typography
        component="span"
        variant="body2"
        sx={{ marginLeft: '5px', userSelect: 'none', fontSize: '0.85rem' }}
      >
        {file.name}
      </Typography>
    </Box>
  );
};

export default LeafFile;
