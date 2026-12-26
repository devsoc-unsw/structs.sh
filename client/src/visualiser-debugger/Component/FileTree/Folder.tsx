import { useState } from 'react';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { advanceRootPrompt } from '@/visualiser-debugger/Store/onboardingStore';
import { IFileDirNode } from './FS/IFileSystem';
import LeafFile from './LeafFile';
import { useUserFsStateStore } from '../../Store/userFsStateStore';
import { assertUnreachable } from '../Visualizer/Util/util';

export interface FolderParam {
  folder: IFileDirNode;
  depth: number;
  onOpenFile?: () => void;
}

const Folder = ({ folder, depth, onOpenFile }: FolderParam) => {
  const { setFocusDirPath } = useUserFsStateStore();
  const [isExpanded, setExpanded] = useState<boolean>(false);
  const expandFolder = () => {
    const keepOpen = depth === 0 && advanceRootPrompt();
    const expand = keepOpen || !isExpanded;
    if (expand) setFocusDirPath(folder.path);
    setExpanded(expand);
  };

  const indentStyle = {
    margin: '0px',
    padding: '0px',
    marginLeft: `${depth * 12}px`,
    display: 'flex',
    alignItems: 'center',
    width: '100%',
    '&:hover': {
      backgroundColor: '#AAAAAA33',
    },
    height: '20px',
    '@media (max-width: 860px)': { height: '44px', width: 'auto', cursor: 'pointer' },
  };

  const iconStyle = {
    transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
    transition: 'transform 0.3s',
  };

  const showChildren = () => {
    const children: React.ReactNode[] = [];

    Object.keys(folder.children).forEach((key) => {
      const child = folder.children[key];
      if (Object.prototype.hasOwnProperty.call(folder.children, key)) {
        switch (child.type) {
          case 'file':
            children.push(
              <LeafFile file={child} depth={depth + 1} key={key} onOpenFile={onOpenFile} />
            );
            break;
          case 'dir':
            children.push(
              <Folder folder={child} depth={depth + 1} key={key} onOpenFile={onOpenFile} />
            );
            break;
          default:
            assertUnreachable(child);
            break;
        }
      }
    });

    return children;
  };

  return (
    <Box>
      <Box sx={indentStyle} component="div" onClick={expandFolder}>
        <IconButton
          size="small"
          style={iconStyle}
          aria-label={folder.name}
          aria-expanded={isExpanded}
        >
          <ExpandMoreIcon
            fontSize="inherit"
            style={{ fontSize: '16px', color: 'var(--text-primary)' }}
          />
        </IconButton>
        <Typography variant="body2" sx={{ flexGrow: 1, userSelect: 'none', fontSize: '0.85rem' }}>
          {folder.name}
        </Typography>
      </Box>
      {isExpanded && <Box>{showChildren()}</Box>}
    </Box>
  );
};

export default Folder;
