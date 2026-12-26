import FolderOutlined from '@mui/icons-material/FolderOutlined';
import Code from '@mui/icons-material/Code';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import DataObject from '@mui/icons-material/DataObject';
import styles from '@/styles/DevelopmentMode.module.css';
import type { MobilePane } from './mobilePane';

const panes = [
  { id: 'files', label: 'Files', Icon: FolderOutlined },
  { id: 'code', label: 'Code', Icon: Code },
  { id: 'variables', label: 'Variables', Icon: DataObject },
  { id: 'diagram', label: 'Diagram', Icon: AccountTreeOutlined },
] as const;

// During the guided tour expose the pane containing the current target.
// Leave the user's selection intact when the tour ends.
export function tourPane(target: unknown): MobilePane['status'] | undefined {
  switch (target) {
    case '.Onboarding-workspace':
    case '.Onboarding-fileButton':
    case '.Onboarding-folderButton':
    case '.Onboarding-deleteButton':
    case '.Onboarding-rootContent':
    case '.Onboarding-sidebar':
      return 'files';
    case '.Onboarding-codeEditor':
    case '.Onboarding-compileButton':
      return 'code';
    case '.Onboarding-inspectionMenu':
    case '.Onboarding-configureMenu':
      return 'variables';
    case '.Onboarding-visualiserBox':
    case '.Onboarding-playButton':
      return 'diagram';
    default:
      return undefined;
  }
}

interface PaneNavProps {
  active: MobilePane['status'];
  onSelect: (pane: MobilePane['status']) => void;
}

export const MobilePaneNav = ({ active, onSelect }: PaneNavProps) => (
  <nav className={styles.paneNav} aria-label="Debugger panels">
    {panes.map(({ id, label, Icon }) => (
      <button key={id} type="button" aria-pressed={active === id} onClick={() => onSelect(id)}>
        <Icon fontSize="small" />
        {label}
      </button>
    ))}
  </nav>
);
