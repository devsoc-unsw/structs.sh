import '@fontsource-variable/fredoka';
import { ReactNode, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Theme, useTheme } from '@/ui/theme';
import Stage from './Stage';
import VisualiserHeader from './VisualiserHeader';
import Operations from './Operations';
import DataActions from './DataActions';
import ZoomControls from './ZoomControls';
import Transport from './Transport';
import CodePanel from './CodePanel';
import VariantPicker from './VariantPicker';
import { TopicRoute, VisualiserProvider } from './VisualiserProvider';
import { Topic } from './topics';
import { canvasThemes } from './canvasThemes';
import styles from './Visualiser.module.css';

interface WorkspaceProps {
  topic: Topic;
  variantSlot: HTMLElement | null;
}

const Workspace = ({ topic, variantSlot }: WorkspaceProps) => (
  <div className={styles.main}>
    {topic.variants &&
      variantSlot &&
      createPortal(<VariantPicker variants={topic.variants} />, variantSlot)}
    <Operations topic={topic} />
    <div className={styles.stageWrap}>
      <Stage label={`${topic.name} drawing`} className={styles.stage}>
        {(view) => (
          <>
            <DataActions topic={topic} />
            <ZoomControls view={view} />
          </>
        )}
      </Stage>
      <Transport />
    </div>
    <CodePanel topic={topic} />
  </div>
);

interface PageProps {
  topic: Topic;
  theme: Theme;
  children: (variantSlot: HTMLElement | null) => ReactNode;
}

const Page = ({ topic, theme, children }: PageProps) => {
  const [variantSlot, setVariantSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.structsTheme = theme;
    return () => {
      delete root.dataset.structsTheme;
    };
  }, [theme]);

  return (
    <div className={styles.page} data-theme={theme}>
      <title>{`${topic.name} visualiser | structs.sh`}</title>
      <VisualiserHeader topic={topic} variantSlotRef={setVariantSlot} />
      {children(variantSlot)}
    </div>
  );
};

const PHONE = '(max-width: 700px)';

const phoneCounts: Record<string, number> = { 'Linked Lists': 5, 'Sorting Algorithms': 7 };

const getPhoneInitialData = (topicTitle: string) => {
  const count = phoneCounts[topicTitle];
  if (!count || !window.matchMedia?.(PHONE).matches) return undefined;
  const values = new Set<number>();
  while (values.size < count) values.add(Math.ceil(Math.random() * 99));
  return [...values];
};

const Visualiser = () => {
  const theme = useTheme();
  return (
    <TopicRoute>
      {(topic) => (
        <Page topic={topic} theme={theme}>
          {(variantSlot) => (
            <VisualiserProvider
              key={topic.slug}
              topic={topic}
              canvasTheme={canvasThemes[theme]}
              getInitialData={getPhoneInitialData}
            >
              <Workspace topic={topic} variantSlot={variantSlot} />
            </VisualiserProvider>
          )}
        </Page>
      )}
    </TopicRoute>
  );
};

export default Visualiser;
