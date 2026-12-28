import { ChevronDownIcon } from '@radix-ui/react-icons';
import { ReactNode } from 'react';
import styles from '@/styles/Configuration.module.css';
import {
  toggleConfigSection,
  useConfigSectionsStore,
  type ConfigSection,
} from '../../Store/configSectionsStore';
import { MotionCollapse } from './MotionCollapse';

type CollapsibleSectionProps = {
  section: ConfigSection;
  title: string;
  children: ReactNode;
};

export const CollapsibleSection = ({ section, title, children }: CollapsibleSectionProps) => {
  const isOpen = useConfigSectionsStore((sections) => sections[section] === 'open');

  return (
    <div>
      <button type="button" aria-expanded={isOpen} onClick={() => toggleConfigSection(section)}>
        <ChevronDownIcon
          fontWeight="bold"
          style={{
            transform: `rotate(${isOpen ? 180 : 0}deg)`,
            transition: 'transform 0.3s',
            marginRight: '10px',
            scale: '1.35',
          }}
        />
        {title}
      </button>

      <MotionCollapse isOpen={isOpen}>
        {isOpen ? <div className={styles.indentedAnnotationArea}>{children}</div> : null}
      </MotionCollapse>
    </div>
  );
};
