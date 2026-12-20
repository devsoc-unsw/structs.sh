import { Ref } from 'react';
import { Link } from 'react-router-dom';
import logo from '@/assets/img/structs.png';
import { crumbsEnabled } from '@/features';
import { CrumbsIcon, PlusIcon, TerminalIcon } from '@/ui/icons';
import StructureArt from '@/ui/StructureArt';
import { ThemeMenuItem, ThemeToggle } from '@/ui/theme';
import StructureNav from './StructureNav';
import Shortcuts from './Shortcuts';
import { useMediaQuery } from './useVisualiser';
import { Topic } from './topics';
import styles from './VisualiserHeader.module.css';

const HEADER_COLLAPSE_QUERY = '(max-width: 560px)';
const HEADER_WRAP_QUERY = '(max-width: 1120px)';

interface VisualiserHeaderProps {
  topic: Topic;
  /** Receives the element the topic's variant picker is drawn into, when the topic has variants. */
  variantSlotRef?: Ref<HTMLDivElement>;
}

const VisualiserHeader = ({ topic, variantSlotRef }: VisualiserHeaderProps) => {
  const collapsed = useMediaQuery(HEADER_COLLAPSE_QUERY);
  const wrapped = useMediaQuery(HEADER_WRAP_QUERY);
  const variantSlot = topic.variants && (
    <div key="variants" ref={variantSlotRef} className={styles.variants} />
  );

  return (
    <header className={styles.header}>
      <Link to="/" className={styles.brand} aria-label="structs.sh home">
        <img src={logo} alt="" width={34} height={34} />
        <span className={styles.brandText}>structs.sh</span>
      </Link>
      <StructureNav
        current={topic.slug}
        classes={{
          root: styles.structures,
          list: styles.structureList,
          link: styles.structure,
          more: styles.more,
          menu: styles.moreMenu,
          menuItem: styles.moreItem,
          menuSeparator: styles.moreSeparator,
        }}
        extraMenuItems={
          collapsed && (
            <ThemeMenuItem className={styles.moreItem} indicatorClassName={styles.moreCheck} />
          )
        }
        renderLink={(t) => (
          <>
            <StructureArt id={t.slug} className={styles.structureArt} />
            <span>{t.title}</span>
          </>
        )}
        moreLabel={
          <>
            <PlusIcon size={16} />
            <span>More</span>
          </>
        }
      />
      {!wrapped && variantSlot}
      <Link to="/debugger" className={styles.debugger}>
        <TerminalIcon size={18} />
        <span className={styles.actionText}>Debugger</span>
      </Link>
      {crumbsEnabled && (
        <Link to="/crumbs" className={styles.crumbs}>
          <CrumbsIcon size={18} />
          <span className={styles.actionText}>Crumbs</span>
        </Link>
      )}
      <Shortcuts triggerClassName={`${styles.iconButton} ${styles.shortcuts}`} />
      {!collapsed && <ThemeToggle className={styles.iconButton} />}
      {wrapped && variantSlot}
    </header>
  );
};

export default VisualiserHeader;
